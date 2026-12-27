/* Cumi Darat — empat silinder 2GD. Urutan pembakaran 1-3-4-2, piston 1&4 naik bersama, 2&3 berlawanan. */
(function (root) {
  'use strict';
  const PH = [0, 540, 180, 360];               // derajat engkol (dari 720) saat silinder 1..4 menyala
  const col = (i) => `<g transform="translate(${20 + i * 100} 0)" data-cy="${i}"><path class="wall" d="M8 26V150M72 26V150"/><path class="head" d="M4 14H76V28H4Z"/><path class="inj" d="M36 2H44V24L40 32L36 24Z"/><path class="spray" d="M40 32L24 52H56Z"/><ellipse class="fire" cx="40" cy="44" rx="29" ry="15"/>
    <g class="pis"><path class="p" d="M10 40H70V74H10Z"/><path class="ring" d="M10 47H70M10 53H70"/><circle class="pin" cx="40" cy="64" r="5"/></g><path class="rod"/><circle class="crk" cx="40" cy="184" r="24"/><circle class="cp" r="6"/></g>`;
  class Cylinders {
    constructor(svg) { svg.setAttribute('viewBox', '0 0 420 216'); svg.innerHTML = `<path class="shaft" d="M6 184H414"/>${[0, 1, 2, 3].map(col).join('')}`; this.svg = svg; this.g = [...svg.querySelectorAll('[data-cy]')].map((e) => ({ pis: e.querySelector('.pis'), rod: e.querySelector('.rod'), cp: e.querySelector('.cp'), fire: e.querySelector('.fire'), spray: e.querySelector('.spray'), el: e })); this.a = 0; this.rpm = 0; this.load = 0; this.miss = [0, 0, 0, 0]; this.last = 0; this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.draw(); requestAnimationFrame((t) => this.loop(t)); }
    misfire(i, n) { this.miss[i] = Math.min(6, this.miss[i] + n); }
    loop(t) { if (!this.svg.isConnected) return; requestAnimationFrame((x) => this.loop(x)); const dt = Math.min(0.05, (t - this.last) / 1000 || 0); this.last = t; if (this.svg.closest('[hidden]') || this.still || this.rpm < 100) { if (this.rpm < 100) this.draw(true); return; } const was = this.a; this.a = (this.a + Math.min(620, this.rpm * 0.3) * dt) % 720; for (let i = 0; i < 4; i++) { const p = (this.a - PH[i] + 720) % 720, q = (was - PH[i] + 720) % 720; if (q > p) { this.g[i].skip = this.miss[i] > 0; if (this.g[i].skip) this.miss[i]--; } } this.draw(); }
    draw(off) {
      for (let i = 0; i < 4; i++) {
        const g = this.g[i], p = (this.a - PH[i] + 720) % 720, r = (p * Math.PI) / 180, R = 15, L = 92, cx = 40 + R * Math.sin(r), cy = 184 - R * Math.cos(r), py = cy - Math.sqrt(L * L - (cx - 40) ** 2), y = py - 64;
        g.pis.setAttribute('transform', `translate(0 ${(y).toFixed(1)})`); g.rod.setAttribute('d', `M40 ${py.toFixed(1)}L${cx.toFixed(1)} ${cy.toFixed(1)}`); g.cp.setAttribute('cx', cx.toFixed(1)); g.cp.setAttribute('cy', cy.toFixed(1));
        const f = off ? 0 : p < 110 ? 1 - p / 110 : 0, s = !off && (p > 690 || p < 25) ? 1 : 0; g.fire.style.opacity = (f * (g.skip ? 0.55 : 0.55 + this.load / 220)).toFixed(2); g.fire.classList.toggle('bad', !!g.skip); g.spray.style.opacity = s * 0.8; g.el.classList.toggle('mis', !!g.skip && p < 300);
      }
    }
  }
  root.CYL = Cylinders;
})(self);
