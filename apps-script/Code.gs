// Kontrol Paneli — bulut senkronizasyon backend
// Tek işi var: POST ile gelen JSON'u sakla, GET ile aynen geri ver.
// Veri Drive'da tek bir dosyada duruyor — dashboard zaten kendi çakışma
// mantığını (rev/baseRev) client tarafında çözüyor, burada iş yok.
//
// Eskiden Sheets'te tek hücredeydi (sync!A1); hücre 50.000 karakterde
// doluyordu. İlk istekte A1'deki veri Drive dosyasına kopyalanır. A1'e
// dokunulmaz: taşıma anındaki hali yedek olarak orada kalır.

const FILE_NAME = 'kontrol-paneli-sync.json';
const PROP_FILE_ID = 'SYNC_FILE_ID';   // dosya ID'si Script Properties'te, kodda değil

// Eski depo — yalnızca taşıma sırasında okunur.
const SHEET_NAME = 'sync';
const CELL = 'A1';

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Taşıma ve yazma aynı anda iki istekte çalışmasın: iki dosya oluşması ya da
// yarım yazılmış dosyanın okunması buradan engelleniyor.
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// Kilit altında çağrılır.
function getFile_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(PROP_FILE_ID);
  if (id) {
    // Dosya bulunamazsa bilerek hata fırlatıyoruz, yenisini oluşturmuyoruz:
    // boş bir dosya "bulut boş" demek, o da ilk bağlanan cihazın verisini
    // çakışma kontrolü olmadan buluta yazması demek. Dosya gerçekten gittiyse
    // SYNC_FILE_ID özelliğini elle sil, sonraki istek yeniden kurar.
    const file = DriveApp.getFileById(id);
    if (file.isTrashed()) throw new Error('sync dosyası çöp kutusunda — Drive\'dan geri yükle');
    return file;
  }
  return migrate_(props);
}

// İlk çalıştırma: A1'de ne varsa Drive dosyasına kopyala.
function migrate_(props) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  const cell = sh ? sh.getRange(CELL) : null;
  const old = cell ? String(cell.getValue() || '') : '';
  // DriveApp boş içerikle dosya oluşturmuyor; '{}' istemcide "bulut boş" sayılır.
  const content = old || '{}';
  const file = DriveApp.createFile(FILE_NAME, content, MimeType.PLAIN_TEXT);
  // Geri okuyup karşılaştırmadan ID'yi kaydetme: bozuk kopya kalıcı depo olmasın.
  if (file.getBlob().getDataAsString('UTF-8') !== content) {
    file.setTrashed(true);
    throw new Error('taşıma doğrulanamadı — veri hâlâ ' + SHEET_NAME + '!' + CELL + ' hücresinde');
  }
  props.setProperty(PROP_FILE_ID, file.getId());
  if (cell) {
    try {
      cell.setNote('Bu hücre artık kullanılmıyor (taşıma: ' + new Date().toISOString() +
        '). Güncel veri Drive\'da: ' + file.getUrl());
    } catch (err) {}
  }
  return file;
}

// Hata olursa bilerek yakalanmıyor: Apps Script HTML hata sayfası döner,
// istemcinin her sürümü bunu "eşitleme hatası" sayar. {"error":...} dönseydik
// eski istemci bunu "bulut boş" sanıp yerel veriyi buluta yazardı.
function doGet(e) {
  if (e && e.parameter && e.parameter.inbox) return json_(inbox_());
  const raw = withLock_(function () {
    return getFile_().getBlob().getDataAsString('UTF-8');
  });
  return ContentService.createTextOutput(raw ? raw : '{}')
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const body = e.postData && e.postData.contents ? e.postData.contents : '{}';
  // Basit doğrulama: geçerli JSON değilse eski veriyi koru, hata dön.
  try {
    JSON.parse(body);
  } catch (err) {
    return json_({ error: 'invalid json' });
  }
  try {
    withLock_(function () {
      getFile_().setContent(body);
    });
  } catch (err) {
    return json_({ error: String(err && err.message ? err.message : err) });
  }
  // Yazma bitti; gelen kutusu temizliği başarısız olsa da cevap değişmez.
  try { inboxCleanup_(body); } catch (err) {}
  // Widget özeti türetilmiş veri: yazılamazsa eşitleme yine başarılı sayılır.
  try { withLock_(function () { writeWidget_(body); }); } catch (err) {}
  return json_({ ok: true });
}

// ---------- Claude gelen kutusu (10 Ara 2026) ----------
// Claude komutları Drive'da INBOX_FOLDER klasörüne ayrı JSON dosyaları olarak bırakır (Claude'un Drive
// bağlantısı yalnızca kendi oluşturduğu dosyaları yazabiliyor, sync dosyasını değil). Panel GET ?inbox=1 ile
// bunları okur, uygular, işlenen dosya id'lerini data.inboxDone'a yazıp push eder; doPost o dosyaları çöpe atar.
// Sync dosyasına ve zarfa dokunulmaz. Yalnızca script sahibinin kendi dosyaları okunur: başkasının paylaştığı
// aynı adlı bir klasör komut sokamasın.
const INBOX_FOLDER = 'kontrol-paneli-inbox';
const INBOX_MAX = 50;

function inboxFolders_() {
  const me = Session.getEffectiveUser().getEmail();
  const out = [];
  const it = DriveApp.getFoldersByName(INBOX_FOLDER);
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    const o = f.getOwner();
    if (!o || o.getEmail() !== me) continue;
    out.push(f);
  }
  return { me: me, folders: out };
}

function inbox_() {
  const r = inboxFolders_();
  const items = [];
  r.folders.forEach(function (folder) {
    const files = folder.getFiles();
    while (files.hasNext() && items.length < INBOX_MAX) {
      const file = files.next();
      if (file.isTrashed()) continue;
      const o = file.getOwner();
      if (!o || o.getEmail() !== r.me) continue;
      if (file.getSize() > 200000) continue;
      items.push({
        id: file.getId(),
        name: file.getName(),
        created: file.getDateCreated().toISOString(),
        text: file.getBlob().getDataAsString('UTF-8')
      });
    }
  });
  return { kind: 'claude-inbox', v: 1, items: items };
}

// Yalnızca panelin "işlendi" dediği dosyalar çöpe gider (silinmez; Drive çöp kutusundan geri alınabilir).
function inboxCleanup_(body) {
  const env = JSON.parse(body);
  const done = env && env.data && Array.isArray(env.data.inboxDone) ? env.data.inboxDone : [];
  if (!done.length) return;
  const ids = {};
  done.forEach(function (x) { if (x && typeof x.id === 'string') ids[x.id] = true; });
  inboxFolders_().folders.forEach(function (folder) {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      if (ids[file.getId()] && !file.isTrashed()) file.setTrashed(true);
    }
  });
}

// ---------- Telefon widget'ı özeti (25 Ara 2026) ----------
// Widget Drive bağlantısından en fazla 256 KB okuyabiliyor, sync dosyası bunu aştı. Her push'ta widget'ın
// gösterdiği alanlar ayrı, küçük bir dosyaya yazılır. Panel bu dosyayı okumaz.
const WIDGET_FILE_NAME = 'kontrol-paneli-widget.json';
const PROP_WIDGET_ID = 'WIDGET_FILE_ID';

function widgetData_(d) {
  const deadlines = d.deadlines.filter(function (x) { return x && !x.done; })
    .map(function (x) { return { id: x.id, title: x.title, date: x.date, type: x.type }; });
  const triage = {};
  deadlines.forEach(function (x) {
    const list = d.triage && d.triage[x.id];
    if (Array.isArray(list)) triage[x.id] = list.map(function (t) {
      return { color: t.color, topic: String(t.topic).slice(0, 160) };
    });
  });
  const courses = (Array.isArray(d.courses) ? d.courses : []).map(function (c) {
    return { code: c.code, pri: c.pri, comps: (c.comps || []).map(function (k) {
      return { n: k.n, w: k.w, date: k.date };
    }) };
  });
  const focusLog = {};
  Object.keys(d.focusLog || {}).sort().slice(-8).forEach(function (k) { focusLog[k] = d.focusLog[k]; });
  const ch = d.chrono || {};
  return {
    deadlines: deadlines, triage: triage, courses: courses, focusLog: focusLog,
    chrono: { phase: ch.phase, start: ch.start, day: ch.day, s: ch.s },
    settings: { planOv: (d.settings && d.settings.planOv) || {} }
  };
}

// Kilit altında çağrılır. Dosya silinmişse yenisi açılır (sync dosyasının aksine kaybolacak veri yok).
function writeWidget_(body) {
  const env = JSON.parse(body);
  if (!env || !env.data || !Array.isArray(env.data.deadlines)) return;
  const content = JSON.stringify({ data: widgetData_(env.data) });
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(PROP_WIDGET_ID);
  let file = null;
  if (id) {
    try { file = DriveApp.getFileById(id); } catch (err) {}
    if (file && file.isTrashed()) file = null;
  }
  if (!file) {
    props.setProperty(PROP_WIDGET_ID, DriveApp.createFile(WIDGET_FILE_NAME, content, MimeType.PLAIN_TEXT).getId());
  } else if (file.getBlob().getDataAsString('UTF-8') !== content) {
    file.setContent(content);
  }
}

// ---------- Editörden elle çalıştırılanlar ----------

// Yeni sürümü dağıtmadan ÖNCE bir kez çalıştır: Drive iznini ister.
// Bilerek taşıma yapmıyor — eski sürüm hâlâ A1'e yazarken taşınırsa aradaki
// push'lar Drive dosyasına girmez. Taşıma, yeni sürümün ilk isteğinde olur.
function yetkiVer() {
  DriveApp.getRootFolder();
  SpreadsheetApp.getActiveSpreadsheet();
  Logger.log('İzinler tamam. Şimdi yeni sürümü dağıt.');
}

// Dağıtımdan sonra kontrol: taşıma oldu mu, dosya nerede, kaç karakter.
function durum() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  const a1 = sh ? String(sh.getRange(CELL).getValue() || '') : '';
  Logger.log('Eski A1: ' + a1.length + ' karakter');
  const id = PropertiesService.getScriptProperties().getProperty(PROP_FILE_ID);
  if (!id) {
    Logger.log('Henüz taşınmadı — ilk GET/POST isteğinde taşınacak.');
    return;
  }
  const file = DriveApp.getFileById(id);
  Logger.log('Drive dosyası: ' + file.getUrl());
  Logger.log('İçerik: ' + file.getBlob().getDataAsString('UTF-8').length + ' karakter' +
    (file.isTrashed() ? ' — ÇÖP KUTUSUNDA' : ''));
}
