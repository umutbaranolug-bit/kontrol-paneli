// Açık unutulan sayaç: 3 saat sorusu 15 dk cevapsız kalırsa sayaç durur, onaysız süreden en fazla 3 saat yazılır.
const { makeServer, device, sleep } = require('./harness');
let ok = 0, fail = 0;
const check = (n, c, x) => { c ? ok++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
const J = (w, k) => JSON.parse(w.localStorage.getItem(k));
const ME = '"d-me"';   // harness her değeri JSON yazar, deviceId düz metin okunur
const H = 3600e3, pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const at = (off, h) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + off, h); };
const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
const run = (start, x = {}) => ({ phase: 'study', kind: 'mola', start, day: ymd(new Date()), s: 0, b: 0, m: 0, log: [], count: 0, u: 0, su: 0, tag: 'MATH 219', bl: 10, lam: -1, auto: true, ls: 0, run: 0, nb: 0, mode: 'aktif', ph: 'uzak', dev: ME, ...x });
const errs = [];
async function open(chrono, o = {}) {
  const S = o.S || makeServer({ body: o.cloud || '{}' });
  const A = device(S, 'https://a.example/', { chrono, focusLog: {}, tagLog: {}, deviceId: 'd-me', ...(o.seed || {}) });
  if (o.sync === false) A.w.localStorage.removeItem('syncUrl');
  A.w.beep = () => {};
  await sleep(o.wait || 1700); errs.push(...A.errors); return A;
}
(async () => {
  const now = Date.now(), y = ymd(at(-1, 12)), y2 = ymd(at(-2, 12));
  await Promise.all([
    (async () => { const { w } = await open(run(now - 3.1 * H)); const c = J(w, 'chrono');
      check('3 sa 6 dk: soru var, sayaç sürüyor', c.phase === 'study' && /Hâlâ çalışıyor musun/.test(w.document.getElementById('sessCard').textContent) && !sum(J(w, 'focusLog')));
      w.eval('chLongOk()'); check('"Evet" onayı kaydedilir', J(w, 'chrono').ack >= 3 * 3600);
      w.eval('chFinish()'); check('onaydan sonra Bitir tam süreyi yazar', sum(J(w, 'focusLog')) === 186, J(w, 'focusLog')); })(),
    (async () => { const { w } = await open(run(now - 19 * H)); const c = J(w, 'chrono'), f = J(w, 'focusLog');
      check('19 saat açık: durdu, 3 saat yazıldı', c.phase === 'idle' && sum(f) === 180, [c.phase, f]);
      check('ders, mod, telefon aynı süre', Object.values(J(w, 'tagLog')).reduce((a, o) => a + (o['MATH 219'] || 0), 0) === 180 && Object.values(J(w, 'modeLog')).reduce((a, o) => a + o.aktif, 0) === 180 && Object.values(J(w, 'phoneLog')).reduce((a, o) => a + o.uzak.min, 0) === 180);
      check('kart çıktı', /kendisi durdu\. 3 sa MATH 219 yazıldı/.test(w.document.getElementById('sessCard').textContent), w.document.getElementById('sessCard').textContent.slice(0, 120));
      w.eval('chCutFix(NaN)'); check('boş düzeltme bir şey değiştirmez', sum(J(w, 'focusLog')) === 180 && !!J(w, 'chrono').cut);
      w.eval('chCutFix(40)');
      check('düzeltme bütün kayıtlara işler', sum(J(w, 'focusLog')) === 40 && Object.values(J(w, 'tagLog')).reduce((a, o) => a + (o['MATH 219'] || 0), 0) === 40 && Object.values(J(w, 'phoneLog')).reduce((a, o) => a + o.uzak.min, 0) === 40 && !J(w, 'chrono').cut, J(w, 'focusLog')); })(),
    (async () => { const { w } = await open(run(at(-2, 23).getTime(), { day: y2 })); const f = J(w, 'focusLog');
      check('panel kapalıyken gün değişti: gece yarısında bölündü', f[y2] === 60 && f[y] === 120 && sum(f) === 180, f);
      check('sayaç bugüne sıfır geçti', J(w, 'chrono').s === 0 && J(w, 'chrono').day === ymd(new Date()));
      w.eval('chCutFix(200)'); check('yukarı düzeltme son güne', J(w, 'focusLog')[y] === 140); })(),
    (async () => { const { w } = await open(run(now - 6 * H, { ack: 2 * 3600 })); check('2 saatte onay + cevapsız: 5 saat', sum(J(w, 'focusLog')) === 300, J(w, 'focusLog')); })(),
    (async () => { const { w } = await open(run(now - 6 * H, { dev: 'd-other' })); check('başka cihazın sayacına dokunmaz', J(w, 'chrono').phase === 'study' && !sum(J(w, 'focusLog')));
      w.eval('chMain()'); check('elle Mola ver de sınıra takılır', J(w, 'chrono').phase === 'idle' && sum(J(w, 'focusLog')) === 180); })(),
    (async () => { const { w } = await open(run(now - 6 * H, { dev: undefined })); check('eski sürümde başlamış sayaç yalnızca sorar', J(w, 'chrono').phase === 'study'); })(),
    (async () => { const { w } = await open(run(now - 6 * H), { sync: false }); check('senkronsuz/çevrimdışı da durur', J(w, 'chrono').phase === 'idle' && sum(J(w, 'focusLog')) === 180); })(),
    (async () => { const t = ymd(new Date()), base = { chrono: run(now - 6 * H), focusLog: {}, tagLog: {} };
      const cloud = JSON.stringify({ updatedAt: now, rev: 9, deviceId: 'd-phone', deviceName: 'Telefon', data: { chrono: { ...base.chrono, phase: 'idle', start: null, s: 3000 }, focusLog: { [t]: 50 }, tagLog: { [t]: { 'MATH 219': 50 } } } });
      const { w } = await open(base.chrono, { cloud, seed: { syncBase: base } });
      check('telefonda bitirilmiş blok: 50 dk kalır, 180 yazılmaz', J(w, 'focusLog')[t] === 50 && J(w, 'chrono').phase === 'idle' && !J(w, 'chrono').cut, J(w, 'focusLog')); })(),
    (async () => { const { w } = await open(run(now - 1 * H)); w.eval(`ch.day='${y}'; chRollDay('${y}')`); const c = J(w, 'chrono');
      check('gece yarısı: dün yazılır, 3 saat sayımı sürer', J(w, 'focusLog')[y] === 60 && c.phase === 'study' && c.ack <= -3600 && c.dev === ME, c);
      w.eval('ch.start = Date.now() - 2.3*3600e3; chCut()'); check('gece boyu toplam 3 saat', sum(J(w, 'focusLog')) === 180, J(w, 'focusLog')); })(),
    (async () => { const { w } = await open(run(now - 5 * H, { ack: 5 * 3600 })); w.eval('chFinishAs(290)'); check('"gerçekte 290 dk" kesilmez', sum(J(w, 'focusLog')) === 290, J(w, 'focusLog')); })()
  ]);
  check('konsol hatası yok', !errs.length, errs);
  console.log(`\n${ok} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
