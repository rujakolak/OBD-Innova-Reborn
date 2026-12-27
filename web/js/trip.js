/* Cumi Darat — model data langsung + perekam perjalanan.
   Semua frame (jawaban ECU & titik GPS) diproses berurutan, jadi rekaman yang
   dikumpulkan saat app di latar belakang bisa diputar ulang dengan hasil sama. */
(function (root) {
  'use strict';
  const PID = typeof module !== 'undefined' ? require('./pid.js') : root.PID;

  const DIESEL_G_PER_L = 832;            // berat jenis solar ±0,832 kg/L
  const SFC_IND = 191;                   // g/kWh terindikasi (efisiensi ±44%)
  const GAP_MS = 5000, END_IDLE_MS = 90000, END_GAP_MS = 180000;
  const SERIES = ['t', 'speed', 'rpm', 'load', 'pedal', 'boost', 'vgt', 'egr', 'coolant', 'lph', 'lat', 'lon'];
  const DIGITS = { t: 0, speed: 0, rpm: 0, load: 0, pedal: 0, boost: 2, vgt: 0, egr: 0, coolant: 0, lph: 2, lat: 5, lon: 5 };

  /* Kurva torsi puncak 2GD-FTV matic: 360 Nm @1200–2600, 110 kW @3400. */
  const TQ = [[600, 140], [750, 170], [1200, 360], [2600, 360], [3400, 309], [4200, 200], [5000, 60]];
  const interp = (tbl, x) => {
    if (x <= tbl[0][0]) return tbl[0][1];
    for (let i = 1; i < tbl.length; i++) if (x <= tbl[i][0]) {
      const [x0, y0] = tbl[i - 1], [x1, y1] = tbl[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return tbl[tbl.length - 1][1];
  };

  class Model {
    constructor(opts) {
      this.opts = Object.assign({ fuelCal: 1, onTripEnd: null, custom: [] }, opts);
      this.v = {}; this.mis = {}; this.at = {}; this.src = {}; this.lo = {}; this.hi = {};
      this.t = 0; this.trip = null; this.lastRun = 0; this.lastEcu = 0; this.gps = null; this.errs = 0;
    }

    set(k, x, t) {
      if (x === undefined || x === null || !isFinite(x)) return;
      this.v[k] = x; this.at[k] = t;
      if (!(k in this.lo) || x < this.lo[k]) this.lo[k] = x;
      if (!(k in this.hi) || x > this.hi[k]) this.hi[k] = x;
    }

    /* f = {t, c, r} jawaban ECU, atau {t, g:{lat,lon,spd}} titik GPS */
    feed(f) {
      if (this.t && f.t - this.t > END_GAP_MS) this.endTrip(this.t);
      if (f.g) { this.gps = f.g; this.tick(f.t); return; }
      if (!f.c) return;
      let got = false; if (f.c.startsWith('01')) this.errs = PID.isError(f.r) ? this.errs + 1 : 0;
      if (/^ATRV/.test(f.c)) {
        const m = /(\d+\.\d+)\s*V/i.exec(f.r); if (m) this.set('volt', parseFloat(m[1]), f.t);
      } else if (!PID.isError(f.r)) {
        const msgs = PID.messages(f.r);
        if (f.c.startsWith('01')) {
          for (const m of msgs) for (const p of PID.splitMode01(m)) {
            const d = PID.PIDS[p.id].dec; got = true;
            if (d) { const o = d(p.data); for (const k in o) this.set(k, o[k], f.t); }
          }
        }
        for (const c of this.opts.custom) {
          if (c.cmd !== f.c || !c.fn) continue;
          const head = (parseInt(c.cmd.slice(0, 2), 16) + 0x40).toString(16).toUpperCase() + c.cmd.slice(2);
          const m = msgs.find((x) => x.startsWith(head)); if (!m) continue;
          got = true;
          try { const x = c.fn(PID.hex(m.slice(head.length))); this.set(c.key, x, f.t); if (c.target) this.custom = Object.assign(this.custom || {}, { [c.target]: c.key }); } catch (e) { c.err = e.message; }
        }
      }
      if (f.c.startsWith('06') && !PID.isError(f.r)) { const o = PID.parseMisfire(f.r); for (const c in o) this.mis[c] = Object.assign(this.mis[c] || {}, o[c]); }
      if (got) this.lastEcu = f.t;
      this.derive(f.t);
      this.tick(f.t);
    }

    fresh(k, t, ms) { return this.v[k] !== undefined && t - this.at[k] < (ms || 20000); }

    derive(t) {
      const v = this.v, cu = this.custom || {};
      const baro = v.baro || 101;
      let abs, src;
      if (cu.boost) { this.set('boost', v[cu.boost], t); this.src.boost = 'PID kustom'; }
      else {
        if (v.boostAbs !== undefined) { abs = v.boostAbs; src = 'PID 70, sensor boost'; }
        else if (v.map87 !== undefined) { abs = v.map87; src = 'PID 87, MAP presisi'; }
        else if (v.map0B !== undefined) { abs = (v.map0B * (v.mapFull || 255)) / 255; src = 'PID 0B, MAP − barometer'; }
        if (abs !== undefined) { this.set('boost', Math.round((abs - baro)) / 100, t); this.src.boost = src; }
      }
      if (v.boostCmdAbs !== undefined) this.set('boostTarget', (v.boostCmdAbs - baro) / 100, t);
      if (cu.vgt) { this.set('vgtPos', v[cu.vgt], t); this.src.vgtPos = 'PID kustom'; }
      else if (v.vgt !== undefined) { this.set('vgtPos', v.vgt, t); this.src.vgtPos = 'PID 71, posisi aktual'; }
      else if (v.vgtCmd !== undefined) { this.set('vgtPos', v.vgtCmd, t); this.src.vgtPos = 'PID 71, perintah ECU'; }
      if (cu.egr) { this.set('egrPos', v[cu.egr], t); this.src.egrPos = 'PID kustom'; }
      else if (v.egr !== undefined) { this.set('egrPos', v.egr, t); this.src.egrPos = 'PID 69, posisi aktual'; }
      else if (v.egrCmd !== undefined) { this.set('egrPos', v.egrCmd, t); this.src.egrPos = 'PID 69, perintah ECU'; }
      else if (v.egrCmd2C !== undefined) { this.set('egrPos', v.egrCmd2C, t); this.src.egrPos = 'PID 2C, perintah ECU'; }

      /* Laju solar: angka ECU kalau ada, kalau tidak dihitung dari torsi/beban × rpm. */
      const rpm = v.rpm || 0; let lph, fs;
      if (rpm < 300) { lph = 0; fs = this.src.lph; }
      else if (v.lphEcu !== undefined) { lph = v.lphEcu; fs = 'ECU (PID 5E)'; }
      else if (v.gpsFuel !== undefined) { lph = (v.gpsFuel * 3600) / DIESEL_G_PER_L; fs = 'ECU (PID 9D)'; }
      else {
        let nm;
        if (v.torquePct !== undefined && v.torqueRef) { nm = (v.torquePct / 100) * v.torqueRef; fs = 'Perkiraan dari torsi'; }
        else if (v.load !== undefined) { nm = (v.load / 100) * interp(TQ, rpm); fs = 'Perkiraan dari beban mesin'; }
        if (nm !== undefined) lph = (((Math.max(0, nm) * rpm) / 9549) * SFC_IND) / DIESEL_G_PER_L;
      }
      if (lph !== undefined) { this.set('lph', lph * (this.opts.fuelCal || 1), t); this.src.lph = fs; }
      if (v.lph !== undefined && v.speed !== undefined) {
        const sp = v.speed;
        this.set('kml', sp < 3 ? 0 : v.lph < 0.05 ? 60 : Math.min(60, sp / v.lph), t);
      }
      if (v.pedal !== undefined || v.pedalRel !== undefined || v.throttleRel !== undefined)
        this.set('accel', v.pedalRel !== undefined ? v.pedalRel : v.pedal !== undefined ? v.pedal : v.throttleRel, t);
    }

    running(t) { return this.fresh('rpm', t, 8000) && this.v.rpm > 300; }

    tick(t) {
      const run = this.running(t);
      if (run) this.lastRun = this.at.rpm;
      if (!this.trip && run) this.startTrip(t);
      const T = this.trip;
      if (T) {
        const dt = t - T.lastT;
        if (dt > 0 && dt < GAP_MS) {
          const h = dt / 3600000, sp = this.fresh('speed', t, 8000) ? this.v.speed : 0, l = run ? this.v.lph || 0 : 0;
          T.km += sp * h; T.liters += l * h; T.sec += dt / 1000;
          if (run && sp < 2) { T.idleSec += dt / 1000; T.idleL += l * h; }
          if (sp > T.top) T.top = sp;
          if ((this.v.boost || 0) > T.maxBoost) T.maxBoost = this.v.boost;
        }
        if (dt > 0) T.lastT = t;
        if (t >= T.nextS) { this.sample(t); T.nextS = t + 1000; }
        if (!run && t - this.lastRun > END_IDLE_MS) this.endTrip(this.lastRun);
      }
      if (t > this.t) this.t = t;
    }

    startTrip(t) {
      const s = {}; for (const k of SERIES) s[k] = [];
      this.lo = {}; this.hi = {};
      this.trip = { id: String(Math.round(t)), start: t, lastT: t, nextS: t, km: 0, liters: 0, sec: 0, idleSec: 0, idleL: 0, top: 0, maxBoost: 0, s };
    }

    sample(t) {
      const T = this.trip, v = this.v;
      const row = { t: (t - T.start) / 1000, speed: v.speed, rpm: v.rpm, load: v.load, pedal: v.accel, boost: v.boost, vgt: v.vgtPos, egr: v.egrPos, coolant: v.coolant, lph: v.lph, lat: this.gps && this.gps.lat, lon: this.gps && this.gps.lon };
      for (const k of SERIES) { const x = row[k]; T.s[k].push(x === undefined || x === null ? null : +x.toFixed(DIGITS[k])); }
    }

    endTrip(end) {
      const T = this.trip; if (!T) return null;
      this.trip = null;
      const cut = (end - T.start) / 1000 + 1; let n = T.s.t.length;
      while (n && T.s.t[n - 1] > cut) n--;
      for (const k of SERIES) T.s[k].length = n;
      const drop = Math.max(0, T.sec - cut); T.idleSec = Math.max(0, T.idleSec); T.sec -= drop;
      if (T.km < 0.3 && T.sec < 120) return null;
      const out = { id: T.id, start: T.start, end, km: +T.km.toFixed(2), liters: +T.liters.toFixed(3), sec: Math.round(T.sec), idleSec: Math.round(T.idleSec), idleL: +T.idleL.toFixed(3), top: T.top, maxBoost: +T.maxBoost.toFixed(2), fuelSrc: this.src.lph || '', s: T.s };
      if (this.opts.onTripEnd) this.opts.onTripEnd(out);
      return out;
    }
  }

  function toCsv(trip) {
    const head = ['waktu', ...SERIES.slice(1)];
    const rows = trip.s.t.map((x, i) => [new Date(trip.start + x * 1000).toISOString(), ...SERIES.slice(1).map((k) => (trip.s[k][i] === null ? '' : trip.s[k][i]))].join(','));
    return head.join(',') + '\n' + rows.join('\n') + '\n';
  }

  const api = { Model, SERIES, toCsv, interp };
  if (typeof module !== 'undefined') module.exports = api; else root.TRIP = api;
})(typeof self !== 'undefined' ? self : this);
