// Boş bir cihaz (yeni telefon, temizlenmiş tarayıcı) senkrona katılınca bulutu boşaltmamalı.
const { makeServer, device, sleep } = require('./harness');
let ok = 0, fail = 0;
const check = (n, c, x) => { c ? ok++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
(async () => {
  const data = { focusLog: { '2026-11-09': 215 }, tagLog: { '2026-11-09': { X: 215 } }, mistakes: [{ id: 1, course: 'X', note: 'n', se: '', date: '2026-11-09' }],
    deadlines: [{ id: 5, title: 'D', date: '2099-01-01', type: 'exam', done: false }], courses: [{ code: 'X', comps: [] }], triage: { 5: [{ id: 9, topic: 't', color: 'r' }] }, settings: { minDay: 25 } };
  const S = makeServer({ body: JSON.stringify({ updatedAt: 1, rev: 9, deviceId: 'd-eski', deviceName: 'Eski', data }) });
  const A = device(S, 'https://yeni.example/'); await sleep(1500);
  A.w.eval('pushSync()'); await sleep(500);
  const c = JSON.parse(S.body).data;
  Object.keys(data).forEach(k => check('bulutta duruyor: ' + k, JSON.stringify(c[k]) === JSON.stringify(data[k]), c[k]));
  check('yeni cihaz veriyi aldı', JSON.parse(A.w.localStorage.getItem('mistakes')).length === 1);
  // Eski sürümün yazdığı, yeni anahtarı bilmeyen paket yereldeki anahtarı silmemeli
  const e = JSON.parse(S.body); delete e.data.fixLog; e.rev += 1; e.deviceId = 'd-eski'; S.body = JSON.stringify(e);
  A.w.eval(`fixLog=[{id:1,date:'2026-11-09',from:{f:1},to:2}]; ssetRaw('fixLog', fixLog); const b=syncBaseData(); b.fixLog=fixLog; setSyncBase(b);`);
  A.w.eval('pullSync()'); await sleep(800);
  check('eksik anahtar yereli silmedi', JSON.parse(A.w.localStorage.getItem('fixLog')).length === 1);
  check('konsol hatası yok', !A.errors.length, A.errors);
  console.log(`\n${ok} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
