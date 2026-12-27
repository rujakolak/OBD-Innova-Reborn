/* Cumi Darat — mobil simulasi untuk mode demo dan pengujian.
   Menjawab perintah ELM327 dalam format mentah yang sama seperti scanner asli,
   jadi demo melewati jalur kode yang sama dengan mobil sungguhan. */
(function (root) {
  'use strict';
  const GEARS = [3.6, 2.09, 1.49, 1.0, 0.69, 0.58], FINAL = 3.9, TIRE = 2.12;
  const h2 = (x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).toUpperCase().padStart(2, '0');
  const h4 = (x) => Math.max(0, Math.min(65535, Math.round(x))).toString(16).toUpperCase().padStart(4, '0');
  /* [detik, target km/j, sifat pedal] */
  const SCRIPT = [
    [8, 0, 1], [16, 38, 1], [10, 42, 1], [7, 0, 1.1], [14, 0, 1], [13, 52, 1.2], [22, 55, 1], [8, 20, 1], [18, 60, 1], [9, 0, 2.6], [20, 0, 1],
    [9, 62, 2.4], [30, 66, 1], [14, 78, 1.3], [40, 88, 1], [14, 108, 1.8], [30, 112, 1], [26, 84, .8], [30, 80, 1], [16, 40, 1], [12, 0, 1.2], [70, 0, 1],
  ];

  class Car {
    constructor(seed) {
      this.t = 0; this.v = 0; this.rpm = 780; this.gear = 1; this.pedal = 0; this.load = 18; this.boost = 0; this.vgt = 62; this.egr = 38; this.coolant = 34; this.on = true;
      this.mis = [0, 0, 0, 0]; this.fuel = 0; this.dist = 0; this.i = 0; this.left = SCRIPT[0][0]; this.seed = seed || 7; this.lat = -5.1477; this.lon = 119.4327; this.hdg = 40;
    }
    rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
    step(dt) {
      while (dt > 0) { const d = Math.min(0.1, dt); this.sub(d); dt -= d; }
    }
    sub(dt) {
      this.t += dt;
      if (!this.on) { this.rpm = 0; this.v = 0; this.load = 0; this.boost = 0; return; }
      this.left -= dt; if (this.left <= 0) { this.i = (this.i + 1) % SCRIPT.length; this.left = SCRIPT[this.i][0]; }
      const [, tg0, hard] = SCRIPT[this.i], tgt = this.park ? 0 : tg0;
      const err = tgt - this.v; let a;
      if (err > 0.5) a = Math.min(1.35 * hard, 0.25 + err * 0.12) * (1 - this.v / 260);
      else if (err < -1) a = Math.max(-1.35 * hard, err * 0.14 - 0.3); else a = err * 0.1;
      const wind = 0.05 * Math.sin(this.t / 5) + 0.03 * Math.sin(this.t / 1.7);
      this.v = Math.max(0, this.v + (a + (this.v > 10 ? wind : 0)) * 3.6 * dt); if (tgt === 0 && this.v < 0.8) this.v = 0;
      const vm = this.v / 3.6;
      const F = 1900 * a + 1900 * 9.81 * 0.011 * (vm > 0) + 0.5 * 1.15 * 1.0 * vm * vm, P = Math.max(0, F * vm) / 0.9;
      const up = P > 45000 ? 2700 : P > 25000 ? 2200 : 1850, r = (g) => (vm / TIRE) * 60 * GEARS[g - 1] * FINAL;
      if (r(this.gear) > up && this.gear < 6) this.gear++; else if (this.gear > 1 && r(this.gear) < 1050) this.gear--;
      const rt = Math.max(780 + (P > 3000 ? 500 : 0), r(this.gear));
      this.rpm += (rt - this.rpm) * Math.min(1, dt * 5);
      const w = (this.rpm * 2 * Math.PI) / 60, peak = this.rpm < 1200 ? 120 + (this.rpm - 600) * 0.4 : this.rpm < 2600 ? 360 : 360 - (this.rpm - 2600) * 0.065;
      const coast = a < -0.35 && this.v > 12;
      const ld = coast ? 0 : Math.min(100, (100 * (P / w + 30)) / peak);
      this.load += (ld - this.load) * Math.min(1, dt * 6);
      this.pedal += ((coast || this.v === 0 ? 0 : Math.min(100, 6 + P / 1050)) - this.pedal) * Math.min(1, dt * 4);
      const bt = Math.max(0, Math.min(1.55, ((this.load - 22) / 60) * Math.min(1.5, (this.rpm - 700) / 900)));
      this.bt = bt; this.boost += (bt - this.boost) * Math.min(1, dt * (bt > this.boost ? 1.1 : 2.4));
      const vt = Math.max(18, Math.min(88, 78 - (this.rpm - 800) / 45 - this.load * 0.12 + (bt - this.boost) * 26)); this.vgt += (vt - this.vgt) * Math.min(1, dt * 5);
      const et = this.load > 62 ? 0 : coast ? 6 : Math.max(0, 44 - this.load * 0.62); this.egr += (et - this.egr) * Math.min(1, dt * 3);
      this.coolant += (89 - this.coolant) * dt * 0.012;
      this.lph = ((this.load / 100) * peak * this.rpm) / 9549 * 191 / 832;
      this.fuel += (this.lph * dt) / 3600; this.dist += (vm * dt) / 1000;
      if (this.v > 5 && this.load > 40 && this.rnd() < dt * 0.05) this.mis[this.rnd() < 0.85 ? 2 : 0] += 1 + Math.floor(this.rnd() * 2);
      this.hdg += (Math.sin(this.t / 37) * 5 + (this.rnd() - 0.5) * 2) * dt * (this.v > 5);
      this.lat += (vm * dt * Math.cos((this.hdg * Math.PI) / 180)) / 111320; this.lon += (vm * dt * Math.sin((this.hdg * Math.PI) / 180)) / 110900;
    }
    enc(id) {
      const b = 100.8;
      switch (id) {
        case '01': return '000F8811'; case '04': return h2(this.load * 2.55); case '05': return h2(this.coolant + 40);
        case '0B': return h2((b + this.boost * 100) * 255 / 300); case '0C': return h4(this.rpm * 4); case '0D': return h2(this.v);
        case '0F': return h2(34 + this.boost * 14 + 40); case '10': return h4((this.rpm / 2 / 60) * 2.393 * 1.12 * (1 + this.boost) * 0.88 * (1 - this.egr / 160) * 100);
        case '11': return h2(this.load > 5 ? 215 : 60); case '1F': return h4(this.t); case '21': return '0000'; case '23': return h4((32 + this.load * 1.3 + this.rpm / 60) * 100);
        case '2C': return h2(this.egr * 2.55); case '2F': return h2(0.64 * 255); case '30': return '2A'; case '31': return h4(1840); case '33': return h2(b);
        case '42': return h4(14100 + 60 * Math.sin(this.t)); case '46': return h2(31 + 40); case '49': return h2(this.pedal * 2.55); case '4F': return '0000001E'; case '5C': return h2(this.coolant + 3 + 40);
        case '69': return '07' + h2((this.egr + 1) * 2.55) + h2(this.egr * 2.55) + h2(129) + '000000';
        case '70': return '03' + h4((b + (this.bt || 0) * 100) * 32) + h4((b + this.boost * 100) * 32) + '0000000000';
        case '71': return '03' + h2((this.vgt + 1) * 2.55) + h2(this.vgt * 2.55) + '000000';
        case '78': return '01' + h4((180 + this.load * 3.6 + 40) * 10) + '000000000000';
      }
      return null;
    }
  }
  const HAVE = ['01', '04', '05', '0B', '0C', '0D', '0F', '10', '11', '1F', '20', '21', '23', '2C', '2F', '30', '31', '33', '40', '42', '46', '49', '4F', '5C', '60', '69', '70', '71', '78'];
  const mask = (base, have) => { const b = [0, 0, 0, 0], b0 = parseInt(base, 16); for (const x of have) { const n = parseInt(x, 16) - b0 - 1; if (n >= 0 && n < 32) b[n >> 3] |= 1 << (7 - (n % 8)); } return b.map(h2).join(''); };
  /* bungkus jawaban jadi baris ISO-TP seperti keluaran ELM327 */
  const frame = (hex) => {
    const n = hex.length / 2; if (n <= 7) return hex + '\r\r>';
    let out = n.toString(16).toUpperCase().padStart(3, '0') + '\r', i = 0, k = 0;
    while (i < hex.length) { const l = k ? 14 : 12; out += (k % 16).toString(16).toUpperCase() + ':' + hex.substr(i, l).padEnd(l, 'A') + '\r'; i += l; k++; }
    return out + '\r>';
  };
  function reply(car, cmd, have) {
    const H = have || HAVE, c = cmd.replace(/\s/g, '').toUpperCase();
    if (c === 'ATZ' || c === 'ATI') return 'ELM327 v2.2\r\r>';
    if (c === 'ATRV') return '14.1V\r\r>'; if (c === 'ATDPN') return 'A6\r\r>'; if (/^AT/.test(c)) return 'OK\r\r>';
    if (!car.on) return 'NO DATA\r\r>';
    if (c === '03') return '4300\r\r>'; if (c === '07') return '470104' + '01\r\r>'; if (c === '0A') return '4A00\r\r>';
    if (c === '0902') return frame('490201' + Array.from('MHFJB8EM0DEMO0001').map((x) => h2(x.charCodeAt(0))).join(''));
    if (c === '2100') return '6100' + '80000000\r\r>'; if (c === '2101') return frame('6101' + h2(car.vgt * 2.55) + h2(car.egr * 2.55) + h4(car.rpm * 4) + h2(car.load * 2.55) + '00FF10');
    if (c === '06A0') return '46A0' + mask('A0', ['A1', 'A2', 'A3', 'A4', 'A5']) + '\r\r>';
    if (/^06A[2-5]$/.test(c)) { const m = c.slice(2), n = car.mis[parseInt(m, 16) - 0xa2]; return frame('46' + m + '0B24' + h4(m === 'A4' ? 2 : 0) + '0000FFFF' + m + '0C24' + h4(n) + '0000FFFF'); }
    if (/^01/.test(c)) {
      let out = '41';
      for (let i = 2; i < c.length; i += 2) {
        const id = c.substr(i, 2); if (/^[02468A]0$/.test(id)) { if (id !== '00' && !H.includes(id)) continue; out += id + mask(id, H); continue; }
        const e = H.includes(id) && car.enc(id); if (e) out += id + e;
      }
      return out === '41' ? 'NO DATA\r\r>' : frame(out);
    }
    return 'NO DATA\r\r>';
  }
  const api = { Car, reply, HAVE, SCRIPT };
  if (typeof module !== 'undefined') module.exports = api; else root.SIM = api;
})(typeof self !== 'undefined' ? self : this);
