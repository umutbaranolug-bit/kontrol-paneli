// set_focus_day + add_mistake.date: unutulmuş sayaç günleri ve kayıp kayıtlar gelen kutusundan düzeltilir.
const { makeServer, device, sleep } = require('./harness');
let ok = 0, fail = 0;
const check = (n, c, x) => { c ? ok++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
const J = (w, k) => JSON.parse(w.localStorage.getItem(k));
(async () => {
  const data = {
    focusLog: { '2026-11-08': 1139, '2026-11-09': 215, '2026-11-13': 1162, '2026-11-26': 159 },
    tagLog: { '2026-11-08': { 'GEOE 201': 1139 }, '2026-11-13': { 'MATH 219': 1162 }, '2026-11-26': { 'PETE 220': 66 } },
    modeLog: { '2026-11-08': { aktif: 0, pasif: 1139 }, '2026-11-13': { aktif: 1162, pasif: 0 }, '2026-11-26': { aktif: 100, pasif: 59 } },
    phoneLog: { '2026-11-08': { uzak: { n: 2, min: 1139, u: 0 } }, '2026-11-13': { uzak: { n: 1, min: 431, u: 0 } } },
    mistakes: [{ id: 2, course: 'X', note: 'yeni', se: '', date: '2026-11-25' }, { id: 1, course: 'X', note: 'eski', se: '', date: '2026-11-17' }]
  };
  const cmds = [
    { action: 'set_focus_day', date: '2026-11-08', from: 1139, min: 300 },
    { action: 'set_focus_day', date: '2026-11-13', from: 1162, min: 431 },
    { action: 'set_focus_day', date: '2026-11-18', from: 0, min: 80 },
    { action: 'set_focus_day', date: '2026-11-21', from: 0, min: 370, course: 'ES 221' },
    { action: 'set_focus_day', date: '2026-11-26', from: 159, min: 80 },
    { action: 'set_focus_day', date: '2026-11-09', from: 999, min: 10 },
    { action: 'set_focus_day', date: '2099-01-01', from: 0, min: 10 },
    { action: 'add_mistake', course: 'ES 221', note: 'kayıp', why: 'w', date: '2026-11-19' },
    { action: 'add_mistake', course: 'ES 221', note: 'bozuk', date: '2026-13-01' }
  ];
  const env = JSON.stringify({ updatedAt: 1, rev: 5, deviceId: 'd-x', deviceName: 'X', data });
  // B cihazı eski veriyi tanıyor ve taban olarak tutuyor: düzeltmeyi "büyük olan kalır" kuralı geri almamalı
  const S = makeServer({ body: env, files: [{ id: 'f1', name: 'duzelt.json', created: 1, text: JSON.stringify(cmds) }] });
  const A = device(S, 'https://a.example/', { ...data, syncBase: data }); await sleep(1500);
  A.w.eval('pushSync()'); await sleep(500);
  const f = J(A.w, 'focusLog'), t = J(A.w, 'tagLog'), m = J(A.w, 'modeLog'), p = J(A.w, 'phoneLog'), x = J(A.w, 'fixLog');
  check('dakikalar düzeldi', f['2026-11-08'] === 300 && f['2026-11-13'] === 431, f);
  check('ders, mod, telefon toplamı tutuyor', t['2026-11-08']['GEOE 201'] === 300 && m['2026-11-08'].pasif === 300 && p['2026-11-08'].uzak.min === 300, [t, m, p]);
  check('zaten küçük olan telefon süresine dokunulmadı', p['2026-11-13'].uzak.min === 431);
  check('kayıp gün dersiz eklendi', f['2026-11-18'] === 80 && !t['2026-11-18'] && m['2026-11-18'].aktif === 80);
  check('kayıp gün dersle eklendi', t['2026-11-21']['ES 221'] === 370);
  check('etiketsiz pay korunur, mod toplamı tam', t['2026-11-26']['PETE 220'] === 33 && m['2026-11-26'].aktif + m['2026-11-26'].pasif === 80, [t['2026-11-26'], m['2026-11-26']]);
  check('from tutmayınca gün değişmez', f['2026-11-09'] === 215);
  check('eski değerler fixLog\'da', x.length === 5 && x[0].from.f === 1139 && x[0].from.p.uzak.min === 1139, x);
  check('3 hatalı komut bildirildi', /3 hata/.test(A.w.document.getElementById('inboxNote').textContent), A.w.document.getElementById('inboxNote').textContent);
  check('hata kaydı kendi tarihinde ve sırada', J(A.w, 'mistakes').map(y => y.note).join() === 'yeni,kayıp,eski', J(A.w, 'mistakes'));
  const cloud = JSON.parse(S.body).data;
  check('buluta gitti', cloud.focusLog['2026-11-08'] === 300 && cloud.fixLog.length === 5);
  const B = device(S, 'https://b.example/', { ...data, syncBase: data }); await sleep(1500);
  B.w.eval('pushSync()'); await sleep(500);
  check('öteki cihaz düzeltilmiş değeri aldı', J(B.w, 'focusLog')['2026-11-08'] === 300 && J(B.w, 'tagLog')['2026-11-08']['GEOE 201'] === 300);
  check('bulut geri dönmedi', JSON.parse(S.body).data.focusLog['2026-11-08'] === 300);
  const r = A.w.eval(`runClaudeCmds([{action:'set_focus_day',date:'2026-11-08',from:1139,min:300}])`);
  check('ikinci kez uygulanmaz', r.applied === 0 && r.dups.length === 1, r);
  check('konsol hatası yok', !A.errors.length && !B.errors.length, [A.errors, B.errors]);
  console.log(`\n${ok} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
