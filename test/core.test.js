const t = require('node:test'), A = require('node:assert/strict');
const P = require('../web/js/pid.js'), E = require('../web/js/elm.js'), T = require('../web/js/trip.js'), C = require('../web/js/coach.js'), S = require('../web/js/sim.js');
const near = (a, b, e) => A.ok(Math.abs(a - b) <= e, `${a} ≉ ${b} (±${e})`);

t('PID 70 boost, 71 VGT, 69 EGR', () => {
  // baro 100 kPa; aktual 220 kPa → 1,20 bar; target 230 kPa → 1,30 bar
  const m = new T.Model(); let k = 1000;
  m.feed({ t: k, c: '0133', r: '413364\r\r>' });
  m.feed({ t: k + 50, c: '0170', r: '00C\r0:4170031CC01B\r1:80000000000000\r\r>' });
  near(m.v.boost, 1.2, 0.001); near(m.v.boostTarget, 1.3, 0.001); A.match(m.src.boost, /70/);
  m.feed({ t: k + 100, c: '0171', r: '008\r0:4171038066000\r1:0000AAAAAAAAAA\r\r>'.replace('8066000', '80660000') });
  near(m.v.vgtPos, 40, 0.01);
  m.feed({ t: k + 150, c: '0169', r: '009\r0:416907334D81\r1:000000AAAAAAAA\r\r>' });
  near(m.v.egrPos, 30.2, 0.05); near(m.v.egrCmd, 20, 0.01);
});
t('boost cadangan dari PID 0B, dengan skala penuh dari 4F', () => {
  const m = new T.Model();
  m.feed({ t: 1, c: '0133', r: '413365' }); m.feed({ t: 2, c: '010B', r: '410BC8' }); near(m.v.boost, 0.99, 0.001);
  m.feed({ t: 3, c: '014F', r: '414F0000001E' }); m.feed({ t: 4, c: '010B', r: '410BC8' }); near(m.v.boost, (200 * 300 / 255 - 101) / 100, 0.01);
});
t('jawaban gabungan 6 PID terurai utuh', () => {
  const car = new S.Car(); car.step(30); const r = S.reply(car, '010C0D040B7071');
  const got = P.messages(r).flatMap(P.splitMode01).map((x) => x.id); A.deepEqual(got, ['0C', '0D', '04', '0B', '70', '71']);
});
t('jawaban error tidak jadi data', () => { for (const r of ['NO DATA\r>', '?\r>', 'UNABLE TO CONNECT\r>', 'CAN ERROR', '']) A.ok(P.isError(r)); A.deepEqual(P.splitMode01('7F0112'), []); });
t('hanya-baca: perintah tulis ditolak', () => {
  for (const c of ['04', '14FFFFFF', '2E0101FF', '2F0101', '3101', '1003', '2701', '1101', 'ATMA', '0400']) A.equal(P.isReadOnly(c), false, c);
  for (const c of ['010C', '2101', '221234', '03', '07', '0A', '0902', 'ATRV', 'ATSH7E0', 'ATCRA7E8', 'ATSP6', 'ATAT1', 'ATZ', 'ATDPN']) A.equal(P.isReadOnly(c), true, c);
});
t('rumus PID kustom', () => { const f = (s, d) => P.compileFormula(s)(d); A.equal(f('A*256+B', [1, 2]), 258); A.equal(f('(A-40)/2', [60]), 10); near(f('C/2.55', [0, 0, 255]), 100, 1e-9); A.equal(f('10-A-B', [3, 2]), 5); A.throws(() => P.compileFormula('alert(1)')); A.throws(() => P.compileFormula('A+')); });
t('DTC & VIN', () => {
  A.deepEqual(P.parseDtc('43020401' + '2563', '03'), ['P0401', 'P2563']); A.deepEqual(P.parseDtc('4300', '03'), []);
  A.equal(P.parseVin(S.reply(new S.Car(), '0902')), 'MHFJB8EM0DEMO0001');
});
t('sesi penuh: deteksi → polling → perjalanan → evaluasi', async () => {
  const car = new S.Car(); let now = 1.8e12; const link = { exec: async (c) => { car.step(0.05); now += 50; return S.reply(car, c); } };
  const info = await E.discover(link); A.ok(info.can); A.deepEqual(info.pids.sort(), [...S.HAVE].sort());
  const pl = E.plan(info, []); for (const p of pl.polls) A.ok(P.isReadOnly(p.c), p.c); for (const c of pl.init) A.ok(P.isReadOnly(c), c);
  A.equal(pl.polls[0].ms, 0);
  let done = null; const m = new T.Model({ onTripEnd: (x) => { done = x; } }); const last = {};
  const f0 = car.fuel, d0 = car.dist, t0 = now;
  const run = async (until) => { while (now < until) for (const p of pl.polls) if (now - (last[p.c] || 0) >= p.ms) { const r = await link.exec(p.c); last[p.c] = now; m.feed({ t: now, c: p.c, r }); } };
  await run(t0 + 440000); const fuel = car.fuel - f0, dist = car.dist - d0; car.on = false; await run(now + 120000);
  A.ok(done, 'perjalanan ditutup otomatis setelah mesin mati'); near(done.km, dist, dist * 0.03); near(done.liters, fuel, fuel * 0.05);
  A.ok(Math.abs(done.sec - 440) < 5, String(done.sec));
  const a = C.analyse(done, {}); console.log({ km: done.km, L: done.liters, kml: a.kml, target: a.target, verdict: a.verdict, score: a.score, waste: a.waste, ev: a.ev, w: a.w, parts: a.parts.map((p) => p.name + ' ' + Math.round(p.score)).join(', ') });
  A.ok(a.ev.brake >= 1 && a.ev.accel >= 1 && a.ev.longIdle >= 1 && a.ev.overSec > 10); A.ok(a.waste < done.liters);
  A.ok(C.tips(a, done, {}).length > 2); A.match(T.toCsv(done), /^waktu,speed/);
});
t('mobil halus dinilai lebih tinggi daripada mobil kasar', () => {
  const mk = (f) => { const s = {}; T.SERIES.forEach((k) => (s[k] = [])); let km = 0, L = 0; for (let i = 0; i < 900; i++) { const v = f(i); km += v / 3600; const l = v < 1 ? 0.7 : v / 16; L += l / 3600; Object.entries({ t: i, speed: v, rpm: 1500, load: 35, pedal: 15, boost: .3, vgt: 50, egr: 20, coolant: 88, lph: l, lat: null, lon: null }).forEach(([k, x]) => s[k].push(x)); } return { km, liters: L, sec: 900, idleSec: 0, s }; };
  const calm = C.analyse(mk(() => 60)), rough = C.analyse(mk((i) => { const p = i % 40; return p < 6 ? p * 11 : p < 30 ? 62 : p < 34 ? 62 - (p - 29) * 14 : 0; }));
  A.ok(calm.score > 90, String(calm.score)); A.ok(rough.score < calm.score - 25, String(rough.score)); A.equal(calm.ev.brake, 0);
});
const { TurboTimer, wasHot } = require('../web/js/timer.js');
t('turbo timer: hitung mundur, tahan, batal, mati', () => {
  const idle = { ok: true, rpm: 780, speed: 0 }; let T = new TurboTimer(60), k = 0; const run = (s, d) => { for (let i = 0; i < s * 4; i++) T.tick((k += 250), d); return T.state; };
  A.equal(run(30, idle), 'jalan'); near(T.left, 30, 0.6); A.equal(run(5, { ok: true, rpm: 2000, speed: 0 }), 'tahan'); near(T.left, 30, 0.6); A.equal(run(31, idle), 'selesai'); A.equal(run(3, { ok: true, rpm: 0, speed: 0 }), 'mati');
  T = new TurboTimer(60); run(5, idle); A.equal(run(3, { ok: true, rpm: 1300, speed: 12 }), 'batal'); T = new TurboTimer(60); A.equal(run(61, { ok: false }), 'selesai');
  A.equal(wasHot(Array(30).fill(1), Array(30).fill(80)), true); A.equal(wasHot(Array(30).fill(0.1), Array(30).fill(20)), false);
});
t('misfire per silinder dari mode 06', async () => {
  const car = new S.Car(); car.mis = [0, 3, 300, 0]; const link = { exec: async (c) => S.reply(car, c) }, info = await E.discover(link); A.deepEqual(info.mis, ['06A2', '06A3', '06A4', '06A5']);
  const m = new T.Model(); for (const p of E.plan(info, []).polls) { A.ok(P.isReadOnly(p.c)); m.feed({ t: 1000, c: p.c, r: S.reply(car, p.c) }); }
  A.deepEqual([1, 2, 3, 4].map((i) => m.mis[i].now), [0, 3, 300, 0]); A.equal(m.mis[3].avg, 2);
  A.deepEqual(P.parseMisfire('46A20C24000500000FFFF'), {}); const none = await E.discover({ exec: async (c) => (c === '06A0' ? 'NO DATA\r>' : S.reply(car, c)) }); A.deepEqual(none.mis, []);
});
