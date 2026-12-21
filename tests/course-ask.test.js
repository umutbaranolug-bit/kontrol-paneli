// Sayaç başlarken "Ne çalışıyorsun?": ders tek dokunuşla etikete yazılır, bilinen derste sorulmaz.
const { makeServer, device, sleep } = require('./harness');
let ok = 0, fail = 0;
const check = (n, c, x) => { c ? ok++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
const J = (w, k) => JSON.parse(w.localStorage.getItem(k));
const C = (id, code) => ({ id, code, name: '', credit: 3, comps: [] });
(async () => {
  const now = new Date(), day = n => { const d = new Date(now); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const seed = {
    courses: [C(1, 'MATH 219'), C(2, 'ES 221'), C(3, 'PETE 220')], settings: { floatAuto: false },
    deadlines: [{ id: 11, title: 'MATH 219 Final', date: day(16), type: 'exam', done: false }, { id: 12, title: 'ES 221 Final', date: day(15), type: 'exam', done: false }]
  };
  const { w, errors } = device(makeServer(), 'https://a.example/', seed); await sleep(1200);
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const $ = id => w.document.getElementById(id), ch = () => w.eval('ch');
  const names = () => [...$('crsGrid').querySelectorAll('button')].map(b => b.firstChild.textContent);
  const pick = t => [...$('crsGrid').querySelectorAll('button')].find(b => b.firstChild.textContent === t).click();
  const back = s => w.eval(`ch.start -= ${s * 1000}`);

  w.eval('chMain()');
  check('önce ders soruluyor, sayaç başlamadı', $('crsDlg').open && !$('phoneDlg').open && ch().phase === 'idle');
  check('dersler hazır, sınavı yakın olan önce, sonda Diğer', names().join() === 'ES 221,MATH 219,PETE 220,Diğer', names());
  $('crsDlg').close(); check('vazgeçince başlamaz', ch().phase === 'idle' && !ch().tag);
  w.eval('chMain()'); pick('PETE 220');
  check('sonra telefon, seçilen ders görünüyor', $('phoneDlg').open && /PETE 220/.test($('phoneCrs').textContent));
  w.eval("phonePick('uzak')");
  check('sayaç seçilen dersle başladı', ch().phase === 'study' && ch().tag === 'PETE 220');

  back(600); w.eval('chAskTag()'); pick('MATH 219');
  const t1 = J(w, 'tagLog')[day(0)];
  check('ders değişince eski süre eski derste', t1['PETE 220'] === 10 && !t1['MATH 219'] && ch().tag === 'MATH 219', t1);
  check('blok sürüyor', ch().phase === 'study' && w.eval('chBlock()') >= 600);
  back(1200); w.eval('chFinish()');
  check('sonraki süre yeni derste, toplam tutuyor', J(w, 'tagLog')[day(0)]['MATH 219'] === 20 && J(w, 'focusLog')[day(0)] === 30, J(w, 'tagLog'));

  w.eval('chMain()');
  check('aynı gün yeniden sorulur, son ders başta', $('crsDlg').open && names()[0] === 'MATH 219', names());
  $('crsDlg').close();
  w.eval('heroStart(12)');
  check('sınav kartından ders sorulmaz', !$('crsDlg').open && $('phoneDlg').open && ch().tag === 'ES 221');
  w.eval('phoneBack()');
  check('"değiştir" ders sorusuna döner', $('crsDlg').open && !$('phoneDlg').open); pick('Diğer'); w.eval("phonePick('yanimda')");
  check('Diğer seçilebilir', ch().phase === 'study' && ch().tag === 'Diğer');

  w.eval("ch.tag=''"); w.eval('chMain()'); back(300); w.eval('chMain()');
  check('moladan derssiz dönüş: sayaç işler, ders sorulur', ch().phase === 'study' && $('crsDlg').open);
  back(600); pick('ES 221'); w.eval('chFinish()');
  check('etiketsiz blok seçilen derse yazılır', J(w, 'tagLog')[day(0)]['ES 221'] === 10, J(w, 'tagLog'));

  w.prompt = () => '45'; w.eval("chManual('study')"); pick('PETE 220');
  check('elle eklenen dakika da dersini sorar', J(w, 'tagLog')[day(0)]['PETE 220'] === 55, J(w, 'tagLog'));
  check('konsol hatası yok', !errors.length, errors);

  const B = device(makeServer(), 'https://b.example/', { settings: { floatAuto: false } }); await sleep(1200);
  B.w.eval('chMain()');
  check('ders listesi boşsa doğrudan telefona geçer', !B.w.document.getElementById('crsDlg').open && B.w.document.getElementById('phoneDlg').open);
  console.log(`\n${ok} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
