// Sınav planı (planMap) ve günün tekrarları (reviewsToday): arka arkaya sınavlar, 22 Ara 2026.
const { makeServer, device, sleep } = require('./harness');
let ok = 0, fail = 0;
const check = (n, c, x) => { c ? ok++ : fail++; console.log((c ? '  ok   ' : '  FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
const pad = n => String(n).padStart(2, '0');
// Test hangi gün koşulursa koşulsun aynı: tarihler bugüne göre
const at = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const EX = [['ES 221 Final', 15], ['MATH219 Final', 16], ['GEOE 201 Final', 19], ['CHEM 111 Final', 20]];
const CODES = ['ES 221', 'MATH 219', 'GEOE 201', 'CHEM 111'];
const seed = (shift = 0, extra = {}) => ({
  deadlines: EX.map(([title, d], i) => ({ id: i + 1, title, date: at(d - shift), type: 'exam', done: false })).filter(d => d.date >= at(0)),
  courses: CODES.map((code, i) => ({ code, credit: 4, comps: [{ n: 'Final', w: 40, date: at(EX[i][1] - shift), s: null }] })),
  reviews: CODES.flatMap((course, c) => Array.from({ length: 10 }, (_, i) => ({ id: (c + 1) * 100 + i, topic: course + ' konu ' + i, course, level: 0, due: at(-40), count: 0 }))),
  ...extra
});
const open = async s => { const D = device(makeServer(), 'https://a.example/', s); await sleep(300); return D; };
const J = (w, code) => JSON.parse(w.eval('JSON.stringify(' + code + ')'));
(async () => {
  const A = await open(seed());
  const m = J(A.w, 'planMap()'), seq = Array.from({ length: 20 }, (_, i) => m[at(i)].e.title.split(' Final')[0]);
  const n = {}; seq.forEach(c => n[c] = (n[c] || 0) + 1);
  check('her gün bir ders alır, dört sınav eşit paylaşır', Object.values(n).length === 4 && Math.max(...Object.values(n)) - Math.min(...Object.values(n)) <= 1, n);
  check('sınavdan önceki gün o sınavın', EX.every(([t, d]) => seq[d - 1] === t.split(' Final')[0]), seq);
  check('sonraki sınav, öncekinin son gününden önce de çalışılıyor', seq.slice(0, 14).filter(c => c === 'MATH219').length >= 3, seq);
  // Asıl hata: şerit "yarın MATH" deyip yarın yine ES veriyordu
  const got = [];
  for (let i = 0; i < 20; i++) { const D = await open(seed(i)); got.push(J(D.w, 'planDay(isoToday())').e.title.split(' Final')[0]); D.w.close(); }
  check('bugünkü plan, o gün gelince de aynı', got.join() === seq.join(), [seq, got]);

  const r = J(A.w, 'reviewsToday()'), code = J(A.w, 'codeOf(planDay(isoToday()).e.title)');
  check('yalnızca günün dersi, en fazla 3', r.items.length === 3 && r.items.every(x => x.course === code), r);
  const other = J(A.w, 'reviewsToday().items.map(x=>x.id)');
  A.w.eval(`rateReview(${other[0]}, 0)`);
  check('biri yapılınca yerine yenisi gelmez', J(A.w, 'dueReviews().map(x=>x.id)').join() === other.slice(1).join());
  A.w.eval(`rateReview(${other[1]}, -1); rateReview(${other[2]}, 1)`);
  check('üçü bitince liste biter', J(A.w, 'dueReviews().length') === 0 && /bitti/.test(A.w.document.getElementById('todayReviews').textContent));
  check('hiçbir kayıt silinmedi', JSON.parse(A.w.localStorage.getItem('reviews')).length === 40);
  check('Notlar: gerisi havuzda', /Havuz/.test(A.w.document.getElementById('rvUpcoming').textContent));

  const ov = await open(seed(0, { settings: { planOv: { [at(0)]: 4 } } }));
  check('elle seçilen gün planı ve tekrarı değiştirir', J(ov.w, 'reviewsToday()').items.every(x => x.course === 'CHEM 111') && J(ov.w, 'weekPlan(weekCluster(), 7).days[0].ov') === true);
  const last = await open(seed(20));
  check('son sınav günü tekrar yok', J(last.w, 'dueReviews().length') === 0 && J(last.w, 'upcomingExams().length') === 1);
  const none = await open({ ...seed(), deadlines: [], reviews: [...seed().reviews, ...[1, 2, 3, 4].map(i => ({ id: i, topic: 'yeni ' + i, course: 'X 101', level: 0, due: at(-1), count: 0 }))] });
  check('sınav yokken eski kalemler yığılmaz, yeniler 3 ile sınırlı', J(none.w, 'dueReviews().map(x=>x.id)').join() === '1,2,3');
  none.w.eval('rateReview(1, 0)');
  check('sınav yokken de günlük sınır tutar', J(none.w, 'dueReviews().length') === 2);
  // Tarihi boş bileşen adla bulunur; eşleşme yoksa varsayılan ağırlık
  const nd = seed(); nd.courses[0].comps[0].date = ''; nd.courses[1].comps[0] = { n: 'MT1', w: 30, date: '', s: null };
  const D = await open(nd);
  check('tarihsiz bileşenin ağırlığı adından bulunur', J(D.w, 'upcomingExams().slice(0,2).map(examWeight)').join() === '40,15', J(D.w, 'upcomingExams().map(examWeight)'));
  // Öteki sekme yazdı: bu sekmenin sonraki kaydı onu ezmemeli
  const nc = seed().courses; nc[3].comps[0].w = 35;
  D.w.localStorage.setItem('courses', JSON.stringify(nc));
  D.w.dispatchEvent(new D.w.StorageEvent('storage', { key: 'courses' })); await sleep(150);
  D.w.eval("runClaudeCmds([{action:'set_grade',course:'MATH 219',comp:'Final',score:80}])");
  const after = JSON.parse(D.w.localStorage.getItem('courses'));
  check('başka sekmenin yazdığı korunur', after[3].comps[0].w === 35 && after[0].comps[0].date === at(15) && after[1].comps[0].s === 80, after);
  // Quiz sınav sayılmaz; eski "exam" kaydı değişmeden quiz okunur
  const qs = seed(); qs.deadlines.push({ id: 9, title: 'PETE220 Quiz 5', date: at(1), type: 'exam', done: false }, { id: 10, title: 'PETE 220 Quiz 6', date: at(6), type: 'other', done: false });
  qs.reviews.push(...[1, 2, 3, 4].map(i => ({ id: i, topic: 'p' + i, course: 'PETE 220', level: 0, due: at(-9), count: 0 })));
  const Q = await open(qs);
  check('quiz sınav listesinde, planda ve sayımda yok', J(Q.w, 'upcomingExams().length') === 4 && J(Q.w, 'termExams().length') === 4 && !/Quiz/.test(Q.w.document.getElementById('examHero').textContent));
  check('quiz planı değiştirmez', J(Q.w, 'Object.values(planMap()).map(x=>x.e.id)').join() === J(A.w, 'Object.values(planMap()).map(x=>x.e.id)').join());
  check('deadline listesinde QUIZ etiketi', Q.w.document.querySelectorAll('#dlList .tag.quiz').length === 2);
  check('quizden önceki gün tekrar o dersten', J(Q.w, 'reviewsToday().items.map(x=>x.id)').join() === '4,3,2');
  // Quizin kendi konuları girilmişse eski tekrar kalemleri yerine onlar
  Q.w.eval("triage[9]=[{id:91,topic:'Kılcal basınç: eğri',color:'r'},{id:92,topic:'<b>Islatma</b>',color:'g'}]; renderToday()");
  const box = () => Q.w.document.getElementById('todayReviews');
  check('quizin konuları varsa liste onlar', J(Q.w, 'dueReviews().length') === 0 && /Quiz hazırlığı · 1 konu/.test(box().textContent) && box().querySelectorAll('.v2-trow').length === 2 && !/p4/.test(box().textContent));
  check('quiz konusu metni kaçışlı', /<b>Islatma<\/b>/.test(box().textContent));
  box().querySelector('.v2-pill').click();
  check('quiz konusu Bugün kartından işaretlenir', J(Q.w, 'triage[9][0].color') === 'y' && /Yarım/.test(box().textContent));
  Q.w.eval("delete triage[9]");
  check('kapatılmış gelecek sınav sayılmaz', J(Q.w, "(deadlines.push({id:11,title:'Finaller',date:'" + at(9) + "',type:'exam',done:true}), termExams().length)") === 4);
  check('kayıt türü saklandığı gibi durur', JSON.parse(Q.w.localStorage.getItem('deadlines')).find(d => d.id === 9).type === 'exam');
  Q.w.eval("deadlines.find(d=>d.id===1).date = '" + at(1) + "'");
  check('ertesi gün sınav varsa quiz araya girmez', J(Q.w, 'reviewsToday().items').every(x => x.course === 'ES 221'));
  const qr = J(Q.w, "runClaudeCmds([{action:'add_deadline',title:'CHEM kısa sınav',date:'" + at(3) + "',type:'quiz'}])");
  check('add_deadline quiz türünü kabul eder', qr.applied === 1 && J(Q.w, 'deadlines[deadlines.length-1].type') === 'quiz');
  const errs = [A, D, Q, ov, last, none].flatMap(D => D.errors);
  check('konsol hatası yok', !errs.length, errs);
  console.log(`\n${ok} ok, ${fail} fail`); process.exit(fail ? 1 : 0);
})();
