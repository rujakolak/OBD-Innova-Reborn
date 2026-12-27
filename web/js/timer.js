/* Cumi Darat — turbo timer. Menghitung mundur saat mesin langsam supaya oli mendinginkan turbo.
   App TIDAK mematikan mesin: port OBD Innova tidak menerima perintah itu, dan app ini hanya membaca.
   status: jalan · tahan (gas masih ditekan) · selesai · mati (mesin sudah dimatikan) · batal (mobil jalan) */
(function (root) {
  'use strict';
  class TurboTimer {
    constructor(sec) { this.total = sec; this.left = sec; this.state = 'jalan'; this.last = null; this.off = 0; this.go = 0; }
    /* d: {rpm, speed, load, ok}; ok = data mesin masih segar */
    tick(t, d) {
      const dt = this.last === null ? 0 : Math.max(0, (t - this.last) / 1000); this.last = t;
      if (this.state === 'batal' || this.state === 'mati') return this.state;
      this.go = d.ok && d.speed > 3 ? this.go + dt : 0; this.off = d.rpm !== undefined && d.rpm < 300 ? this.off + dt : 0;
      if (this.off > 1.5) return (this.state = 'mati');
      if (this.go > 1.5) return (this.state = 'batal');
      if (this.state === 'selesai') return this.state;
      if (d.ok && d.rpm > 1200) return (this.state = 'tahan');
      this.state = 'jalan'; this.left = Math.max(0, this.left - dt); if (this.left <= 0) this.state = 'selesai';
      return this.state;
    }
  }
  /* Apakah turbo baru saja bekerja berat? hist: contoh 1 Hz terbaru di akhir. */
  const wasHot = (boost, load) => { let n = 0; const m = Math.max(0, (boost || []).length - 90); for (let i = m; i < (boost || []).length; i++) if (boost[i] > 0.6 && (load || [])[i] > 55) n++; return n >= 5; };
  const api = { TurboTimer, wasHot };
  if (typeof module !== 'undefined') module.exports = api; else root.TIMER = api;
})(typeof self !== 'undefined' ? self : this);
