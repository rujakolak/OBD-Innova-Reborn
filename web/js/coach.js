/* Cumi Darat — pelatih gaya berkendara. Semua rumus sengaja sederhana dan terbuka.
   Angka "terbuang" adalah perkiraan fisika, bukan pengukuran. */
(function (root) {
  'use strict';
  const interp = (typeof module !== 'undefined' ? require('./trip.js') : root.TRIP).interp;

  /* Patokan km/L menurut kecepatan rata-rata lalu lintas.
     Jangkar: 12,2 dalam kota, 15,7 luar kota (tes Otomotif), 18 tol (Tunas Toyota).
     Titik di bawah 15 km/j dan di atas 100 km/j adalah asumsi. */
  const TARGET = [[5, 6], [12, 9], [22, 12.2], [50, 15.7], [80, 18], [100, 18], [120, 15], [140, 12.5]];
  const IDLE_LPH = 0.8;
  const LHV = 35.8, EFF = 0.38;          // MJ/L, efisiensi mesin rata-rata
  const RHO = 1.15, CDA = 1.0;           // udara tropis, hambatan MPV (asumsi)
  const DEF = { mass: 1900, price: 23700, speedRef: 90, speedLimit: 100, targetAdj: 1 };
  const clamp = (x) => Math.max(0, Math.min(100, x));
  /* 100 kalau x ≤ good, 0 kalau x ≥ bad */
  const grade = (x, good, bad) => clamp(100 * (bad - x) / (bad - good));

  function analyse(trip, settings) {
    const o = Object.assign({}, DEF, settings), s = trip.s, n = s.t.length;
    const w = { idle: 0, brake: 0, accel: 0, speed: 0, rpm: 0 };
    const ev = { accel: 0, brake: 0, longIdle: 0, overSec: 0, highRpmSec: 0, coldHard: 0, coastSec: 0, moveSec: 0 };
    const marks = []; let expL = 0, stopRun = 0, inA = false, brk = null, pedSum = 0, pedN = 0;
    const cum = [0]; for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + (s.speed[i] || 0) * Math.min(5, s.t[i] - s.t[i - 1]);

    for (let i = 1; i < n; i++) {
      const dt = Math.min(5, s.t[i] - s.t[i - 1]); if (dt <= 0) continue;
      const v = s.speed[i] || 0, L = ((s.lph[i] || 0) * dt) / 3600, rpm = s.rpm[i] || 0;
      /* patokan: kecepatan rata-rata ±60 dtk menggambarkan kondisi lalu lintas */
      const a = Math.max(0, i - 60), b = Math.min(n - 1, i + 60), span = s.t[b] - s.t[a] || 1;
      const avg = (cum[b] - cum[a]) / span;
      if (rpm > 300) expL += (Math.max(IDLE_LPH, avg / (interp(TARGET, Math.max(5, avg)) * o.targetAdj)) * dt) / 3600;

      if (v < 2 && rpm > 300) {
        const was = stopRun; stopRun += dt;
        if (stopRun > 60) { w.idle += L; if (was <= 60) { ev.longIdle++; marks.push({ i, k: 'idle' }); } }
      } else stopRun = 0;
      if (v >= 5) {
        ev.moveSec += dt;
        if (rpm > 1000 && (s.pedal[i] || 0) < 3 && (s.load[i] || 0) < 8) ev.coastSec += dt;
      }
      const j = Math.max(0, i - 2), acc = (v - (s.speed[j] || 0)) / 3.6 / Math.max(1, s.t[i] - s.t[j]);
      if (acc > 1.9) { w.accel += L * 0.15; if (!inA) { ev.accel++; marks.push({ i, k: 'accel' }); inA = true; } } else if (acc < 1) inA = false;

      if (acc < -0.8) { if (!brk) brk = { v1: s.speed[j] || 0, peak: 0, i }; brk.peak = Math.min(brk.peak, acc); brk.v2 = v; }
      else if (brk) { closeBrake(); }

      if (v > o.speedLimit) ev.overSec += dt;
      if (v > o.speedRef) {
        const d = (v / 3.6) * dt, f = 0.5 * RHO * CDA * ((v / 3.6) ** 2 - (o.speedRef / 3.6) ** 2);
        if (v > o.speedLimit) w.speed += (f * d) / 1e6 / (LHV * EFF);
      }
      if (rpm > 2700) { ev.highRpmSec += dt; w.rpm += L * 0.08; }
      if (s.coolant[i] !== null && s.coolant[i] < 60 && (s.load[i] || 0) > 70) ev.coldHard += dt;
      if (v >= 5 && s.pedal[i] !== null && s.pedal[i - 1] !== null) { pedSum += Math.abs(s.pedal[i] - s.pedal[i - 1]); pedN += dt; }
    }
    if (brk) closeBrake();
    function closeBrake() {
      if (brk.peak < -2.3) {
        ev.brake++; marks.push({ i: brk.i, k: 'brake' });
        /* energi gerak yang jadi panas rem; separuhnya dianggap bisa dihindari */
        w.brake += (0.5 * 0.5 * o.mass * ((brk.v1 / 3.6) ** 2 - (brk.v2 / 3.6) ** 2)) / 1e6 / (LHV * EFF);
      }
      brk = null;
    }

    /* beban berat di menit terakhir sebelum mesin mati */
    let hot = false; const end = s.t[n - 1] || 0;
    for (let i = n - 1; i >= 0 && end - s.t[i] < 45; i--) if ((s.load[i] || 0) > 75 && (s.boost[i] || 0) > 0.6) hot = true;

    const km = Math.max(0.1, trip.km), per10 = 10 / Math.max(1, km), min = Math.max(1, trip.sec / 60);
    const jerk = pedN ? pedSum / pedN : 0;
    const parts = [
      { k: 'accel', name: 'Akselerasi', score: grade(ev.accel * per10, 0.5, 6), weight: 22 },
      { k: 'brake', name: 'Pengereman', score: grade(ev.brake * per10, 0.3, 4), weight: 22 },
      { k: 'idle', name: 'Mesin menyala diam', score: grade((trip.idleSec / 60 / min) * 100, 10, 50), weight: 18 },
      { k: 'speed', name: 'Kecepatan jelajah', score: grade((ev.overSec / Math.max(1, ev.moveSec)) * 100, 2, 50), weight: 14 },
      { k: 'rpm', name: 'Putaran mesin', score: grade((ev.highRpmSec / Math.max(1, ev.moveSec)) * 100, 2, 25), weight: 10 },
      { k: 'pedal', name: 'Kehalusan pedal gas', score: pedN ? grade(jerk, 2, 11) : 70, weight: 14 },
    ];
    const score = Math.round(parts.reduce((x, p) => x + p.score * p.weight, 0) / 100);
    const kml = trip.liters > 0.005 ? trip.km / trip.liters : 0;
    const target = expL > 0 ? trip.km / expL : 0;
    const ratio = target ? kml / target : 1;
    const verdict = !kml || trip.km < 1 ? 'pendek' : ratio >= 1.05 ? 'irit' : ratio >= 0.9 ? 'normal' : 'boros';
    const waste = w.idle + w.brake + w.accel + w.speed + w.rpm;
    return { score, parts, verdict, kml, target, ratio, w, waste: Math.min(waste, trip.liters * 0.6), ev, jerk, hot, marks, cost: trip.liters * o.price, wasteCost: Math.min(waste, trip.liters * 0.6) * o.price };
  }

  const rp = (x) => 'Rp' + Math.round(x).toLocaleString('id-ID');
  const mnt = (s) => (s < 90 ? Math.round(s) + ' detik' : Math.round(s / 60) + ' menit');

  /* Saran, urut dari yang paling banyak membuang solar. */
  function tips(a, trip, settings) {
    const p = Object.assign({}, DEF, settings).price, out = [], add = (k, L, title, body) => out.push({ k, liters: L, cost: L * p, title, body });
    if (a.ev.brake) add('brake', a.w.brake, 'Angkat gas lebih awal', `Ada ${a.ev.brake} kali rem mendadak. Begitu lampu merah atau antrean terlihat, lepas gas dan biarkan mesin menahan laju. Saat itu injektor 2GD hampir tidak menyemprot solar.`);
    if (a.w.idle > 0.005) add('idle', a.w.idle, 'Matikan mesin kalau berhenti lama', `${a.ev.longIdle} kali berhenti lebih dari satu menit dengan mesin menyala, total diam ${mnt(trip.idleSec)}. Langsam lama juga mempercepat jelaga di EGR.`);
    if (a.ev.accel) add('accel', a.w.accel, 'Dorong gas bertahap', `${a.ev.accel} kali akselerasi keras. Torsi 2GD sudah penuh sejak 1.200 rpm, jadi pedal sepertiga sudah cukup untuk menyusul arus.`);
    if (a.ev.overSec > 20) add('speed', a.w.speed, 'Tahan di 90–100 km/jam', `${mnt(a.ev.overSec)} di atas 100 km/jam. Hambatan udara naik kuadrat terhadap kecepatan, dan bodi MPV besar paling terasa.`);
    if (a.ev.highRpmSec > 15) add('rpm', a.w.rpm, 'Jaga di bawah 2.600 rpm', `${mnt(a.ev.highRpmSec)} di atas 2.700 rpm. Torsi puncak ada di 1.200–2.600 rpm, lewat dari itu solar bertambah tapi dorongan turun.`);
    if (a.jerk > 5) add('pedal', 0, 'Haluskan kaki kanan', 'Pedal gas sering naik-turun. Tahan bukaan pedal tetap beberapa detik, turbo jadi tidak bolak-balik mengisi tekanan.');
    out.sort((x, y) => y.liters - x.liters);
    if (a.ev.coldHard > 5) add('cold', 0, 'Jangan digas berat saat dingin', `${mnt(a.ev.coldHard)} beban berat sebelum mesin mencapai 60 °C. Ini soal umur mesin dan turbo, bukan irit.`);
    if (a.hot) add('hot', 0, 'Beri jeda sebelum mematikan mesin', 'Turbo masih bekerja berat kurang dari satu menit sebelum mesin mati. Langsam 30–60 detik supaya oli sempat mendinginkan turbo.');
    if (!out.length) add('ok', 0, 'Pertahankan', 'Tidak ada kebiasaan yang membuang solar secara berarti di perjalanan ini.');
    return out;
  }

  /* Gabungkan beberapa perjalanan: bobot menurut jarak. */
  function overall(list) {
    const km = list.reduce((x, t) => x + t.km, 0), L = list.reduce((x, t) => x + t.liters, 0);
    if (!km) return null;
    const wavg = (f) => list.reduce((x, t) => x + f(t) * t.km, 0) / km;
    const exp = list.reduce((x, t) => x + (t.a.target ? t.km / t.a.target : 0), 0);
    const ratio = exp && L ? exp / L : 1;
    return { km, liters: L, kml: L ? km / L : 0, target: exp ? km / exp : 0, ratio, score: Math.round(wavg((t) => t.a.score)), verdict: ratio >= 1.05 ? 'irit' : ratio >= 0.9 ? 'normal' : 'boros',
      waste: list.reduce((x, t) => x + t.a.waste, 0), parts: list[0].a.parts.map((p, i) => ({ k: p.k, name: p.name, score: wavg((t) => t.a.parts[i].score) })) };
  }

  const api = { analyse, tips, overall, TARGET, DEF, rp };
  if (typeof module !== 'undefined') module.exports = api; else root.COACH = api;
})(typeof self !== 'undefined' ? self : this);
