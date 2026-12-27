/* Cumi Darat — dial jarum. 270° dari kiri-bawah ke kanan-bawah. */
(function (root) {
  'use strict';
  const A0 = -135, SW = 270, pt = (r, a) => { const t = ((a - 90) * Math.PI) / 180; return `${(100 + r * Math.cos(t)).toFixed(2)} ${(100 + r * Math.sin(t)).toFixed(2)}`; };
  const arc = (r, a, b) => `M${pt(r, a)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pt(r, b)}`;
  /* key, judul, satuan, min, max, langkah angka, garis kecil, desimal label, zona [[dari, sampai, jenis]], pembagi label */
  const D = {
    speed: ['Kecepatan', 'km/jam', 0, 180, 20, 2, 0, []],
    rpm: ['Putaran mesin', 'rpm', 0, 5000, 1000, 5, 0, [[1200, 2600, 'ok'], [4200, 5000, 'bad']], 1000],
    boost: ['Boost pressure', 'bar', 0, 2, 0.5, 5, 1, [[1.7, 2, 'bad']]],
    vgtPos: ['Turbo gate position', '%', 0, 100, 25, 5, 0, []],
    egrPos: ['EGR position', '%', 0, 100, 25, 5, 0, []],
    load: ['Engine load', '%', 0, 100, 25, 5, 0, [[85, 100, 'warn']]],
    volt: ['Battery voltage', 'V', 10, 16, 2, 4, 0, [[10, 12, 'bad'], [13.2, 14.8, 'ok'], [15, 16, 'bad']]],
    coolant: ['Engine temperature', '°C', 20, 120, 20, 4, 0, [[80, 98, 'ok'], [105, 120, 'bad']]],
  };
  const ang = (k, v) => { const d = D[k]; return A0 + (Math.max(0, Math.min(1, (v - d[2]) / (d[3] - d[2]))) * SW); };
  function html(k, big) {
    const [name, unit, lo, hi, step, sub, dig, zones, div] = D[k], n = Math.round((hi - lo) / step); let t = '', l = '';
    for (let i = 0; i <= n * sub; i++) { const a = A0 + (SW * i) / (n * sub), M = i % sub === 0; t += `<path class="${M ? 'M' : 'm'}" d="M${pt(91, a)}L${pt(M ? 79 : 85, a)}"/>`; if (M && (k === 'speed' || (i > 0 && i < n * sub))) { const v = lo + (step * i) / sub, q = pt(big ? 65 : 62, a).split(' '); l += `<text x="${q[0]}" y="${+q[1] + (big ? 5 : 6.5)}">${(v / (div || 1)).toFixed(dig).replace('.', ',')}</text>`; } }
    return `<button class="dial ${big ? 'xl' : ''}" data-dial="${k}" data-info="${k}" aria-label="${name}"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="face" cx="100" cy="100" r="98"/>${zones.map((z) => `<path class="z ${z[2]}" d="${arc(94, ang(k, z[0]), ang(k, z[1]))}"/>`).join('')}${t}<g class="nums">${l}</g>${k === 'boost' ? `<path class="tgt" d="M100 4L94 -7L106 -7Z" transform="translate(0 9)"/>` : ''}<g class="needle"><path d="M97 112L98.700 17L101.300 17L103 112Z"/></g><circle class="hub" cx="100" cy="100" r="${big ? 8 : 9}"/></svg><span class="val"><b data-v="${k}">–</b><i>${unit}${div ? '' : ''}</i></span><span class="nm">${name}</span></button>`;
  }
  function set(el, k, v, target) {
    const a = v === undefined ? A0 : ang(k, v), z = v === undefined ? '' : (D[k][7].find((q) => v >= q[0] && v <= q[1]) || [])[2] || '';
    el.querySelector('.needle').style.transform = `rotate(${a.toFixed(1)}deg)`; if (el.dataset.z !== z) el.dataset.z = z;
    const t = el.querySelector('.tgt'); if (t) { const on = target > 0.08; t.style.display = on ? '' : 'none'; if (on) t.style.transform = `rotate(${ang(k, target).toFixed(1)}deg)`; }
  }
  root.DIAL = { html, set, keys: Object.keys(D) };
})(self);
