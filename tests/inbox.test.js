const { makeServer, device, sleep } = require('./harness.js');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ok  ', m); } else { fails++; console.log('  FAIL', m); } };
const get = (d, k) => JSON.parse(d.w.localStorage.getItem(k));
const ymdOff = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const SEED = { deadlines: [], reviews: [], mistakes: [], triage: {} };
const NEW = process.env.KP_BASELINE !== '1';

(async () => {
  // Seed: a remote envelope from another device with one deadline
  const env = { updatedAt: 1, rev: 3, baseRev: 2, deviceId: 'd-other', deviceName: 'Telefon',
    data: { deadlines: [{ id: 1, title: 'ES 221 MT2', date: '2026-12-20', type: 'exam', done: false }], reviews: [], mistakes: [], triage: {} } };

  console.log('1) Eski Apps Script (?inbox tanınmaz)');
  { const S = makeServer({ body: JSON.stringify(env), inbox: false });
    const A = device(S, 'https://a.test/', SEED); await sleep(400);
    ok(get(A, 'deadlines').length === 1, 'pull birleşti, deadline geldi');
    if (NEW) ok(A.w.eval('inboxOff') === true, 'eski sunucu: gelen kutusu bu oturumda kapandı');
    ok(get(A, 'inboxDone') === null, 'inboxDone yazılmadı');
    ok(A.errors.length === 0, 'konsol hatası yok ' + A.errors.join('\n')); A.w.close(); }

  if (!NEW) { console.log(`\n${passes} ok, ${fails} fail`); process.exit(fails ? 1 : 0); }

  console.log('2) Yeni sunucu, gelen kutusunda 2 dosya (biri bozuk)');
  const cmds = [16, 17, 18, 19, 20].map(g => ({ action: 'add_review', topic: 'Blok ' + g, course: 'ES 221', date: '2026-12-' + g }));
  const S = makeServer({ body: JSON.stringify(env), files: [
    { id: 'f1', name: 'es221.json', created: '2026-12-10T21:00:00Z', text: JSON.stringify(cmds) },
    { id: 'f0', name: 'bozuk.json', created: '2026-12-10T20:00:00Z', text: '{nope' } ] });
  const A = device(S, 'https://a.test/', SEED); await sleep(600);
  const rv = get(A, 'reviews');
  ok(rv.length === 5, '5 tekrar kartı eklendi');
  ok(rv.map(r => r.due).join(',') === '2026-12-16,2026-12-17,2026-12-18,2026-12-19,2026-12-20', 'vadeler verilen tarihler: ' + rv.map(r => r.due));
  const done = get(A, 'inboxDone');
  ok(done.length === 2 && done.find(x => x.id === 'f1').ok === 5 && done.find(x => x.id === 'f0').err[0] === 'geçersiz JSON', 'inboxDone: f1 ok=5, f0 hata');
  ok(S.files.every(f => f.trashed), 'push sonrası sunucu iki dosyayı çöpe attı');
  const pushed = JSON.parse(S.body);
  ok(pushed.data.reviews.length === 5 && pushed.data.inboxDone.length === 2 && pushed.deviceId !== 'd-other', 'buluttaki zarf kartları ve inboxDone içeriyor');
  ok(pushed.data.deadlines.length === 1, 'öteki cihazın deadline\'ı korunuyor');
  const note = A.w.document.getElementById('inboxNote');
  ok(note.style.display === 'block' && /5 komut işlendi/.test(note.textContent) && /16 Ara/.test(note.textContent), 'not kartı: ' + note.textContent);
  ok(A.errors.length === 0, 'konsol hatası yok ' + A.errors.join('\n'));

  console.log('3) Aynı oturumda tekrar pull: yeniden uygulanmaz');
  A.w.eval('inboxLast = 0'); S.files.forEach(f => f.trashed = false);  // çöpe atma başarısız olmuş gibi
  await A.w.eval('pullSync(true)'); await sleep(400);
  ok(get(A, 'reviews').length === 5, 'kart sayısı hâlâ 5');
  A.w.close();

  console.log('4) İkinci cihaz: dosyalar çöpe atılamamış olsa da uygulamaz');
  const B = device(S, 'https://b.test/', SEED); await sleep(600);
  ok(get(B, 'reviews').length === 5, 'B kartları buluttan aldı (5)');
  ok(get(B, 'inboxDone').length === 2, 'B inboxDone\'ı buluttan aldı');
  ok(B.errors.length === 0, 'konsol hatası yok ' + B.errors.join('\n'));

  console.log('5) Yeni dosya B\'de işlenir, eskiler değil');
  S.files.push({ id: 'f2', name: 'x.json', created: '2026-12-10T22:00:00Z', text: JSON.stringify({ action: 'add_mistake', note: 'V işareti', course: 'ES 221' }) });
  B.w.eval('inboxLast = 0'); await B.w.eval('pullSync(true)'); await sleep(500);
  ok(get(B, 'mistakes').length === 1 && get(B, 'reviews').length === 5, 'yalnızca yeni dosya uygulandı');
  ok(get(B, 'inboxDone').length === 3, 'inboxDone 3');

  console.log('6) Yapıştırma yolu (regresyon)');
  const paste = (o) => { B.w.document.getElementById('claudeApplyInp').value = JSON.stringify(o); B.w.applyClaudeAction(); return B.w.document.getElementById('claudeApplyStatus').textContent; };
  let st = paste({ action: 'add_review', topic: 'Tarihsiz', course: 'MATH 219' });
  ok(get(B, 'reviews').find(r => r.topic === 'Tarihsiz').due === ymdOff(1), 'tarihsiz add_review → yarın (' + st + ')');
  st = paste({ action: 'add_review', topic: 'Kötü tarih', course: 'MATH 219', date: '2026-13-40' });
  ok(!get(B, 'reviews').find(r => r.topic === 'Kötü tarih') && /date formatı/.test(st), 'geçersiz tarih hata verir: ' + st);
  st = paste({ action: 'add_review', topic: 'Blok 16', course: 'ES 221', date: '2026-12-16' });
  ok(/zaten vardı/.test(st), 'çift kart eklenmez: ' + st);
  st = paste([{ action: 'add_deadline', title: 'Test', date: '2026-12-30', type: 'exam' }, { action: 'add_triage', deadline_title: 'Test', topic: 'Konu' }]);
  ok(/2 eylem uygulandı/.test(st), 'deadline + triyaj: ' + st);
  st = paste({ action: 'nope' });
  ok(/bilinmeyen action/.test(st), 'bilinmeyen action hatası');
  ok(B.errors.length === 0, 'konsol hatası yok ' + B.errors.join('\n'));
  B.w.close();

  console.log(`\n${passes} ok, ${fails} fail`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
