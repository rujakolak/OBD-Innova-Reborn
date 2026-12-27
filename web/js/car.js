/* Cumi Darat — panggung mobil. Innova dari foto pemiliknya dianimasikan di canvas:
   velg berputar, bodi mengayun, lampu menyala, jalan bergerak, dan "tinta" knalpot menebal saat boros.
   Koordinat memakai ruang gambar asli 1680×900. */
(function (root) {
  'use strict';
  const IW = 1680, IH = 900, N = 12;
  const WHEELS = [{ src: 'img/velg-f.webp', x: 650, y: 556, w: 156, h: 284 }, { src: 'img/velg-r.webp', x: 102, y: 508, w: 102, h: 228 }];
  /* Titik hilang dihitung dari garis atap dan garis tapak roda di foto. */
  const VX = -1797, VY = 364, ZX = 25700, xOf = (z) => VX + ZX / z, yOf = (k, x) => VY + k * (x - VX);
  const load = (s) => { const i = new Image(); i.src = s; return i; };

  class Stage {
    constructor(box, canvas) {
      this.box = box; this.cv = canvas; this.body = load('img/innova.webp'); this.wh = WHEELS.map((w) => Object.assign({ im: load(w.src) }, w)); this.user = null;
      this.ang = 0; this.road = 0; this.p = []; this.last = 0; this.ink = 0; this.speed = 0; this.vis = 0; this.pitch = 0; this.pv = 0; this.lamp = 0;
      this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.theme();
      new ResizeObserver(() => this.size()).observe(box); requestAnimationFrame((t) => this.loop(t));
    }
    photo(url) { this.user = url ? load(url) : null; }
    size() {
      const w = this.box.clientWidth, h = this.box.clientHeight, d = Math.min(2, devicePixelRatio || 1);
      this.w = w; this.h = h; this.d = d; this.cv.width = Math.max(1, Math.round(w * d)); this.cv.height = Math.max(1, Math.round(h * d));
      this.k = Math.min((w * 0.86) / IW, (h * (w < 560 ? 0.5 : 0.62)) / IH); this.ox = w * 0.54 - (IW * this.k) / 2; this.oy = h - 912 * this.k - h * 0.015;
    }
    theme() {
      const c = getComputedStyle(document.documentElement), v = (n, d) => c.getPropertyValue(n).trim() || d, col = v('--ink-rgb', '14,14,12');
      this.roadc = v('--road', '#e3ae00'); this.lane = v('--lane', '#fff3c4');
      const s = (this.sp = document.createElement('canvas')); s.width = s.height = 128; const g = s.getContext('2d'), G = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      G.addColorStop(0, `rgba(${col},.85)`); G.addColorStop(0.55, `rgba(${col},.5)`); G.addColorStop(1, `rgba(${col},0)`); g.fillStyle = G; g.fillRect(0, 0, 128, 128);
    }
    set(o) { Object.assign(this, { speed: o.speed || 0, on: !!o.on, ink: o.ink || 0, night: !!o.night, rpm: o.rpm || 0 }); }
    dash(g, k, z0, len, gap, half) {
      const step = len + gap, off = this.road % step;
      for (let z = z0 - step + off; z < 60; z += step) {
        const a = Math.max(5.6, z), b = z + len; if (b <= 5.6) continue; const xa = xOf(a), xb = xOf(b), t = (x) => half * ((x - VX) / 2545);
        g.beginPath(); g.moveTo(xa, yOf(k, xa) - t(xa)); g.lineTo(xb, yOf(k, xb) - t(xb)); g.lineTo(xb, yOf(k, xb) + t(xb)); g.lineTo(xa, yOf(k, xa) + t(xa)); g.fill();
      }
    }
    glow(g, x, y, r, a, c) { const G = g.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, `rgba(${c},${a})`); G.addColorStop(0.25, `rgba(${c},${a * 0.45})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.fillRect(x - r, y - r, r * 2, r * 2); }
    loop(t) {
      requestAnimationFrame((x) => this.loop(x));
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0); this.last = t; if (!this.w || this.box.offsetParent === null) return;
      const was = this.vis; this.vis += (this.speed - this.vis) * Math.min(1, dt * 3); const acc = dt ? (this.vis - was) / 3.6 / dt : 0, mv = this.still ? 0 : 1;
      this.ang += Math.min(330, this.vis * 9) * dt * mv; this.road += (this.vis / 3.6) * dt * 0.55 * mv; this.lamp += ((this.on ? 1 : 0) - this.lamp) * Math.min(1, dt * 2.5);
      this.pv += (-acc * 0.9 - this.pitch * 30 - this.pv * 7) * dt; this.pitch = Math.max(-0.9, Math.min(0.9, this.pitch + this.pv * dt * 9));
      const g = this.cv.getContext('2d'), s = this.k * this.d; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.setTransform(s, 0, 0, s, this.ox * this.d, this.oy * this.d);
      const L = -this.ox / this.k - 40, R = (this.w - this.ox) / this.k + 40, B = (this.h - this.oy) / this.k + 40;
      if (this.user) { const i = this.user; if (i.naturalWidth) { const f = Math.min(IW / i.naturalWidth, IH / i.naturalHeight), w = i.naturalWidth * f, h = i.naturalHeight * f; g.fillStyle = this.roadc; g.fillRect(L, 700, R - L, B - 700); this.smoke(g, dt, 60, 740); g.drawImage(i, (IW - w) / 2, IH - h, w, h); } return; }
      g.fillStyle = this.roadc; g.beginPath(); g.moveTo(L, yOf(0.118, L)); g.lineTo(R, yOf(0.118, R)); g.lineTo(R, B + 200); g.lineTo(L, B + 200); g.fill();
      g.fillStyle = this.lane; this.dash(g, 0.13, 5.6, 2.6, 2.6, 5); this.dash(g, 0.228, 5.6, 2.6, 2.6, 8);
      /* bayangan */
      g.save(); g.filter = 'none'; g.fillStyle = 'rgba(0,0,0,.42)'; g.beginPath(); g.moveTo(90, 742); g.lineTo(300, 700); g.lineTo(1560, 800); g.quadraticCurveTo(1640, 838, 1500, 852); g.lineTo(840, 884); g.quadraticCurveTo(730, 896, 660, 860); g.closePath(); g.fill(); g.restore();
      this.smoke(g, dt, 58, 700);
      const idle = this.on && mv ? Math.sin(t / 21) * 0.7 * (this.rpm < 1100 ? 1 : 0.35) : 0, sway = mv ? Math.sin(t / 310) * Math.min(1, this.vis / 60) * 2.2 : 0;
      g.save(); g.translate(730, 860); g.rotate((this.pitch * Math.PI) / 180 * 0.8); g.translate(-730, -860 + idle + sway);
      if (this.body.complete) g.drawImage(this.body, 0, 0, IW, IH);
      const f = Math.floor((this.ang % 36) / 3) % N, blur = Math.min(0.72, Math.max(0, (this.vis - 12) / 70));
      for (const w of this.wh) if (w.im.complete && w.im.naturalWidth) { const fw = w.im.naturalWidth / (N + 1); g.drawImage(w.im, f * fw, 0, fw, w.im.naturalHeight, w.x, w.y, w.w, w.h); if (blur > 0.02) { g.globalAlpha = blur; g.drawImage(w.im, N * fw, 0, fw, w.im.naturalHeight, w.x, w.y, w.w, w.h); g.globalAlpha = 1; } }
      if (this.lamp > 0.02) {
        const a = this.lamp * (this.night ? 1 : 0.8), c = '255,250,226'; g.globalCompositeOperation = 'lighter';
        this.glow(g, 985, 432, this.night ? 190 : 120, a, c); this.glow(g, 1592, 440, this.night ? 120 : 70, a * 0.9, c); this.glow(g, 962, 612, 60, a * 0.5, c);
        g.strokeStyle = `rgba(${c},${a * 0.9})`; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(870, 392); g.lineTo(935, 462); g.lineTo(1175, 488); g.stroke();
        if (this.night) { const G = g.createLinearGradient(1000, 440, 1900, 760); G.addColorStop(0, `rgba(${c},${0.3 * a})`); G.addColorStop(1, `rgba(${c},0)`); g.fillStyle = G; g.beginPath(); g.moveTo(1592, 430); g.lineTo(2300, 420); g.lineTo(2300, 820); g.lineTo(1592, 452); g.fill(); }
        g.globalCompositeOperation = 'source-over';
      }
      g.restore();
    }
    smoke(g, dt, x, y) {
      const I = this.ink, rate = this.on && !this.still ? 9 + I * 62 : 0;
      if (Math.random() < dt * rate) this.p.push({ x, y, r: 16 + 34 * I, a: 0.14 + I * 0.86, l: 0, vx: -(90 + Math.random() * 110) - this.vis * 1.6, vy: -(20 + Math.random() * (50 + 120 * I)), s: Math.random() * 6 });
      for (const p of this.p) { p.l += dt; p.x += p.vx * dt; p.y += (p.vy + Math.sin(p.l * 3 + p.s) * 26) * dt; p.vx *= 1 - dt * 0.5; p.r += (58 + 95 * p.a) * dt; g.globalAlpha = p.a * Math.max(0, 1 - p.l / 3.2) * Math.min(1, p.l * 6); g.drawImage(this.sp, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
      g.globalAlpha = 1; this.p = this.p.filter((p) => p.l < 3.2).slice(-220);
    }
  }
  root.STAGE = Stage;
})(self);
