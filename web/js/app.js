/* Cumi Darat — antarmuka utama. */
{
  /* eslint strict */
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (x, d) => (x === undefined || x === null || !isFinite(x) ? '–' : (Math.abs(x) < 0.5 / 10 ** (d || 0) ? 0 : Number(x)).toLocaleString('id-ID', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const rp = COACH.rp, dur = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} j ${m} m` : m ? `${m} m` : `${Math.round(s)} dtk`; };
  const tgl = (t) => new Date(t).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }), jam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const VERD = { irit: 'Irit', normal: 'Normal', boros: 'Boros', pendek: 'Terlalu pendek' };

  const S = {
    mode: 'off', tab: 'kokpit', ble: { state: 'off' }, found: [], trips: [], range: '7', sel: null, off: 0, catching: false, health: null, blocks: null, info: null, busy: '', parked: false, music: null, hist: {}, roll: [], shown: {},
    set: { price: COACH.DEF.price, fuel: 'Dexlite', mass: COACH.DEF.mass, fuelCal: 1, theme: 'auto', speedLimit: 100, targetAdj: 1, timer: 60, custom: [], musicSrc: 'apple', lastDev: '', lastDevName: '', photo: '', fillFrom: 0 },
  };
  const link = () => (S.mode === 'demo' ? HOST.demo : HOST.isNative ? HOST.native : HOST.web);
  const pre = () => (S.mode === 'demo' ? 'demo-' : '');
  let model = newModel(), stage;

  function newModel() {
    const custom = S ? S.set.custom.filter((c) => c.on !== false).map((c) => { let fn = null; try { fn = PID.compileFormula(c.formula); } catch (e) { /* rumus rusak dilewati */ } return Object.assign({ fn }, c); }) : [];
    return new TRIP.Model({ fuelCal: S.set.fuelCal, custom, onTripEnd: saveTrip });
  }

  /* ---------- simpan ---------- */
  const saveSet = () => HOST.store.write('settings.json', JSON.stringify(S.set));
  const saveIdx = () => HOST.store.write(pre() + 'index.json', JSON.stringify(S.trips));
  async function loadTrips() { try { S.trips = JSON.parse((await HOST.store.read(pre() + 'index.json')) || '[]'); } catch (e) { S.trips = []; } S.sel = null; }
  function saveTrip(t) {
    const a = COACH.analyse(t, S.set), tips = COACH.tips(a, t, S.set);
    const sum = Object.assign({}, t, { s: undefined, a: Object.assign({}, a, { marks: undefined }), tips });
    S.trips = [sum, ...S.trips.filter((x) => x.id !== t.id)].sort((x, y) => y.start - x.start);
    HOST.store.write(pre() + 'trip-' + t.id + '.json', JSON.stringify(Object.assign({ marks: a.marks }, t))); saveIdx();
    if (S.tab === 'perjalanan' || S.tab === 'evaluasi') render();
  }

  /* ---------- data masuk ---------- */
  function feed(f) { model.feed(f); if (f.c && f.c !== 'ATRV' && !PID.isError(f.r || '')) S.parked = false; }
  HOST.on('frame', (f) => {
    if (S.mode === 'live' && HOST.isNative) {
      if (S.catching || f.o === undefined) return;
      if (f.o === S.off) { S.off = f.n; feed(f); } else catchUp();
    } else if (S.mode !== 'off') feed(f);
  });
  /* Rekaman native ditulis ke jurnal, termasuk saat layar beralih ke app lain. */
  async function catchUp() {
    if (S.catching || !HOST.isNative) return; S.catching = true;
    try {
      for (;;) {
        const r = await HOST.call('journal.read', { off: S.off, max: 300000 });
        for (const l of r.text.split('\n')) if (l) { try { feed(JSON.parse(l)); } catch (e) { /* baris terpotong */ } }
        const moved = r.next > S.off; S.off = r.next; if (r.next >= r.size || !moved) break;
        await new Promise((ok) => setTimeout(ok, 0));
      }
      if (model.trip && Date.now() - model.t > 180000) model.endTrip(model.lastRun);
      if (!model.trip && S.off > 0) await HOST.call('journal.trim', { off: S.off });
    } finally { S.catching = false; }
  }
  HOST.on('resume', () => { if (S.mode === 'live') catchUp(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mode === 'live') catchUp(); });

  /* ---------- sambungan ---------- */
  HOST.on('found', (d) => { if (!S.found.some((x) => x.id === d.id)) { S.found.push(d); if (S.tab === 'setelan') render(); } });
  HOST.on('parked', (x) => { S.parked = x; });
  HOST.on('ble', async (d) => {
    if (S.mode === 'demo' && d.name !== 'Mobil simulasi') return;
    S.ble = Object.assign({}, S.ble, d); S.err = d.message || '';
    if (d.state === 'ready') { if (d.id) { S.set.lastDev = d.id; S.set.lastDevName = d.name; saveSet(); } await begin(); }
    if (S.tab === 'setelan') render();
  });
  async function begin() {
    try {
      const l = link(); S.info = await ELM.discover(l, (m) => { S.busy = m; paint(true); });
      if (S.mode === 'live' && HOST.isNative) await catchUp();
      l.start(ELM.plan(S.info, S.set.custom)); S.busy = ''; S.ble.state = 'live';
    } catch (e) {
      S.busy = ''; S.err = e.message; S.ble.state = 'error';
      if (S.mode === 'live' && HOST.isNative) setTimeout(() => { if (S.ble.state === 'error') begin(); }, 8000);
    }
    render();
  }
  async function goLive(id) {
    stopAll(); S.mode = 'live'; await loadTrips(); model = newModel(); S.err = ''; S.found = [];
    if (HOST.isNative) { const j = await HOST.call('journal.info'); S.off = j.base; await catchUp(); }
    try {
      if (HOST.isNative) { if (id) { S.ble = { state: 'connecting', name: S.set.lastDevName }; await HOST.native.connect(id); } else { S.ble = { state: 'scanning' }; await HOST.native.scan(); } }
      else { S.ble = { state: 'connecting' }; await HOST.web.connect(); }
    } catch (e) { S.ble = { state: 'error' }; S.err = e.name === 'NotFoundError' ? 'Pencarian dibatalkan.' : e.message; }
    render();
  }
  async function goDemo() { stopAll(); S.mode = 'demo'; S.err = ''; await loadTrips(); seedDemo(); model = newModel(); await HOST.demo.connect(); render(); }
  function stopAll() { if (S.mode === 'demo') HOST.demo.disconnect(); else if (S.mode === 'live') link().disconnect(); if (model.trip) model.endTrip(model.lastRun); S.mode = 'off'; S.info = null; S.hist = {}; S.roll = []; S.ble = { state: 'off' }; }

  /* Lima perjalanan contoh dari mobil simulasi, supaya halaman evaluasi demo ada isinya. */
  function seedDemo() {
    if (S.trips.length) return;
    const real = SIM.SCRIPT.map((x) => x.slice()), day = 864e5, H = [0.7, 1.35, 0.95, 1.5, 0.8], from = [0, 9, 3, 11, 14], pids = SIM.HAVE.filter((x) => PID.PIDS[x] && PID.PIDS[x].dec);
    const cmds = []; for (let i = 0; i < pids.length; i += 6) cmds.push('01' + pids.slice(i, i + 6).join(''));
    H.forEach((h, n) => {
      const c = new SIM.Car(11 + n * 7); SIM.SCRIPT.forEach((x, i) => { x[2] = real[i][2] * h; x[1] = Math.min(118, real[i][1] * (n === 4 ? 0.85 : 1)); }); c.i = from[n]; c.left = SIM.SCRIPT[c.i][0]; c.coolant = 45 + n * 8; c.lat += n * 0.01;
      const base = new Date(Date.now() - (5 - n) * day); base.setHours(7 + ((n * 5) % 12), 12 + n * 7, 0, 0); let t = +base; const m = new TRIP.Model({ onTripEnd: saveTrip, fuelCal: [0.93, 1.16, 1.02, 1.12, 0.9][n] }), end = t + (620 + n * 170) * 1000;
      while (t < end) { c.step(0.5); t += 500; for (const q of cmds) m.feed({ t, c: q, r: SIM.reply(c, q) }); if (t % 1000 === 0) m.feed({ t, g: { lat: c.lat, lon: c.lon } }); }
      m.endTrip(t);
    });
    real.forEach((x, i) => { SIM.SCRIPT[i] = x; });
  }

  /* ---------- kerangka ---------- */
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const TABS = [
    ['kokpit', 'Kokpit', ic('<path d="M3 17a9 9 0 1 1 18 0"/><path d="M12 17l4-6"/>')], ['mesin', 'Mesin', ic('<path d="M4 9h3l2-3h6v3h3l2 3v6h-4l-2 2H9l-2-2H4z"/><path d="M12 6V3M9.500 3h5"/>')],
    ['peta', 'Peta', ic('<path d="M12 21s7-6.500 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>')], ['perjalanan', 'Perjalanan', ic('<path d="M5 20c0-6 14-6 14-12a4 4 0 0 0-8 0"/><circle cx="5" cy="20" r="1.500"/><path d="M8 8l3 1 1-3"/>')],
    ['evaluasi', 'Evaluasi', ic('<path d="M5 20V11M12 20V4M19 20v-6"/>')], ['kesehatan', 'Kesehatan', ic('<path d="M3 13h4l2-6 4 11 2.500-7H21"/>')], ['setelan', 'Setelan', ic('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>')],
  ];
  $('#rail').innerHTML = TABS.map(([k, n, i]) => `<button data-tab="${k}">${i}<span>${n}</span></button>`).join('');
  $('#rail').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  function show(tab) { S.tab = tab; $$('#rail button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.tab === tab)); $$('main > section').forEach((s) => { s.hidden = s.id !== tab; }); render(); $('main').scrollTop = 0; placeMap(); }

  /* ---------- kokpit ---------- */
  const READY_C = 40;                          // mesin ready kalau suhu di atas ini (°C)
  $('#d-speed').innerHTML = DIAL.html('speed', 1); $('#d-rpm').innerHTML = DIAL.html('rpm', 1);
  $('#dials').innerHTML = ['boost', 'vgtPos', 'egrPos', 'load', 'volt', 'coolant'].map((k) => DIAL.html(k)).join('');

  function tick1() {
    const v = model.v, live = S.mode !== 'off' && model.t && Date.now() - model.t < 6000 && !document.hidden; if (!live) return;
    for (const p of PARAMS) if (v[p.k] !== undefined) { const h = (S.hist[p.k] = S.hist[p.k] || []); h.push(v[p.k]); if (h.length > 90) h.shift(); }
    const sp = v.speed || 0, tg = TRIP.interp(COACH.TARGET, Math.max(5, sp)) * S.set.targetAdj;
    if (model.running(model.t)) { S.roll.push([sp / 3600, (v.lph || 0) / 3600, Math.max(0.8, sp / tg) / 3600]); if (S.roll.length > 60) S.roll.shift(); }
  }
  setInterval(tick1, 1000);

  function warn() {
    const v = model.v, w = [];
    if (v.coolant > 105) w.push(['Suhu mesin ' + num(v.coolant) + ' °C. Menepi dan biarkan dingin.', 1]);
    if (v.boostTarget > 0.6 && v.boost < v.boostTarget - 0.45) { S.under = (S.under || 0) + 1; if (S.under > 40) w.push(['Boost ' + num(v.boost, 2) + ' bar, target ' + num(v.boostTarget, 2) + ' bar. Turbo tertinggal.', 0]); } else S.under = 0;
    if (v.volt && v.volt < 12.8 && model.running(model.t)) w.push(['Tegangan ' + num(v.volt, 1) + ' V. Pengisian aki lemah.', 0]);
    return w[0];
  }

  let lastPaint = 0, lastSlow = 0;
  function paint(force) {
    const n = performance.now(); if (!force && n - lastPaint < 110) return; lastPaint = n; const slow = force || n - lastSlow > 900; if (slow) lastSlow = n;
    const v = model.v, on = S.mode !== 'off' && model.t && Date.now() - model.t < 8000 && model.errs < 5;
    const st = S.busy ? ['wait', S.busy] : S.ble.state === 'live' ? (S.parked ? ['wait', 'Mesin mati, menunggu'] : S.mode === 'demo' ? ['demo', 'Mode demo'] : ['ok', S.ble.name || 'Scanner tersambung'])
      : S.ble.state === 'connecting' || S.ble.state === 'ready' ? ['wait', 'Menyambung…'] : S.ble.state === 'scanning' ? ['wait', 'Mencari scanner…'] : S.ble.state === 'error' ? ['bad', 'Gagal tersambung'] : ['bad', 'Hubungkan scanner'];
    const pill = $('#pill'); if (S.shown.pill !== st.join()) { S.shown.pill = st.join(); pill.className = 'pill ' + st[0]; pill.textContent = st[1]; }
    if (slow) $('#clock').textContent = jam(Date.now()).replace('.', ':');

    if (S.tab === 'kokpit' || S.tab === 'peta') {
      $$('[data-v]').forEach((e) => { const k = e.dataset.v, p = PARAM[k], x = on && v[k] !== undefined ? num(v[k], p.dig) : '–'; if (e.textContent !== x) e.textContent = x; });
      $$('[data-dial]').forEach((e) => { const k = e.dataset.dial; DIAL.set(e, k, on ? v[k] : undefined, on ? v.boostTarget : 0); });
      const r = S.roll, km = r.reduce((a, x) => a + x[0], 0), L = r.reduce((a, x) => a + x[1], 0), X = r.reduce((a, x) => a + x[2], 0), ratio = L ? X / L : 1, moving = km > 0.05;
      const vd = !on || r.length < 8 ? '' : !moving ? (v.speed >= 3 ? 'ukur' : 'diam') : ratio >= 1.05 ? 'irit' : ratio >= 0.9 ? 'normal' : 'boros';
      const e = $('#econ'); if (slow || e.dataset.s !== vd) { e.dataset.s = vd; $('b', e).textContent = moving && L ? num(Math.min(60, km / L), 1) : '–'; $('strong', e).textContent = vd === 'diam' ? 'Diam' : vd === 'ukur' ? 'Mulai' : VERD[vd] || 'Belum ada data'; }
      const inkNow = on ? Math.max(0, Math.min(1, (v.load || 0) / 100 * 0.7 + (moving ? Math.max(0, 1.05 - ratio) * 1.1 : 0.03) - 0.12)) : 0;
      S.ink = (S.ink || 0) + (inkNow - (S.ink || 0)) * 0.12; 
      stage.set({ speed: on ? v.speed : 0, on: on && v.rpm > 300, rpm: v.rpm, ink: S.ink, night: document.documentElement.dataset.tema === 'gelap' });
      if (slow) {
        const T = model.trip; $('#trip').innerHTML = T ? `<span><b>${num(T.km, 1)}</b> km</span><span><b>${dur(T.sec)}</b></span><span><b>${num(T.liters, 2)}</b> L</span><span><b>${rp(T.liters * S.set.price)}</b></span>` : `<span>${on ? 'Menunggu mesin menyala' : 'Belum ada perjalanan berjalan'}</span>`;
        const R = $('#ready'), c = v.coolant, ok = c > READY_C; R.hidden = !on || c === undefined; if (!R.hidden) { const x = ok ? 'Mesin ready' : 'Mesin not ready'; R.className = ok ? 'ok' : 'no'; if (R.textContent !== x) R.textContent = x; }
        const w = on && warn(), W = $('#warn'); W.hidden = !w; if (w) { W.textContent = w[0]; W.className = w[1] ? 'crit' : ''; }
        paintMusic();
      }
    }
    if (S.tab === 'mesin' && slow) { paintCyl(on); paintEngine(on); }
    timerTick(on);
  }
  setInterval(() => paint(false), 120);

  function spark(svg, h, max) { const pl = svg.firstElementChild; if (!h || h.length < 2) return pl.setAttribute('points', ''); const lo = max ? 0 : Math.min(...h), hi = max || Math.max(...h), d = hi - lo || 1; pl.setAttribute('points', h.map((y, i) => `${((i + 90 - h.length) / 89 * 120).toFixed(1)},${(25 - Math.max(0, Math.min(1, (y - lo) / d)) * 24).toFixed(1)}`).join(' ')); }

  /* ---------- turbo timer ---------- */
  let TT = null, beeps = 0, lastBeep = 0;
  const alarmOn = () => { if (HOST.isNative) HOST.call('timer.start', { sec: Math.ceil(TT.left) }); }, alarmOff = () => { if (HOST.isNative) HOST.call('timer.cancel'); };
  function timerStart() {
    if (TT) return timerEnd(); const v = model.v;
    if (S.mode === 'live' && model.fresh('speed', Date.now(), 6000) && v.speed > 3) return dialog('Turbo timer', '<p>Berhenti dulu. Turbo timer dipakai saat mobil sudah parkir dan mesin langsam.</p>');
    if (S.mode === 'demo') { HOST.simCar.park = true; HOST.simCar.v = 0; model.v.speed = 0; } TT = new TIMER.TurboTimer(S.set.timer); beeps = 0; alarmOn(); show('kokpit'); timerTick(true);
  }
  function timerEnd() { TT = null; alarmOff(); HOST.simCar.park = false; $('#tt').hidden = true; }
  function timerTick(on) {
    const hot = !TT && on && (model.v.speed || 0) < 2 && model.v.rpm > 300 && TIMER.wasHot(S.hist.boost, S.hist.load), b = $('#ttb'); b.classList.toggle('hot', !!hot); const lab = TT ? 'Batalkan timer' : hot ? 'Turbo panas, nyalakan timer' : 'Turbo timer'; if (b.lastChild.textContent !== lab) b.lastChild.textContent = lab;
    if (!TT) return; const was = TT.state, v = model.v, st = TT.tick(Date.now(), { ok: !!on, rpm: model.errs >= 5 ? 0 : on ? v.rpm : undefined, speed: v.speed || 0 });
    if (st !== was) { if (st === 'tahan' || st === 'batal' || st === 'mati') alarmOff(); if (st === 'jalan') alarmOn(); }
    const el = $('#tt'), n = Math.ceil(TT.left), M = { jalan: ['Turbo sedang didinginkan', 'Biarkan mesin langsam, jangan injak gas.'], tahan: ['Lepas gas dulu', 'Hitungan dilanjutkan saat mesin kembali langsam.'], selesai: ['Matikan mesin sekarang', 'Turbo sudah cukup dingin.'], mati: ['Mesin sudah mati', TT.left > 0 ? `Lebih cepat ${n} detik dari rencana.` : 'Selesai. Turbo didinginkan dengan benar.'], batal: ['Timer dibatalkan', 'Mobil mulai berjalan lagi.'] }[st];
    el.hidden = false; el.className = st; $('#tt b').textContent = st === 'selesai' || st === 'mati' ? '✓' : st === 'batal' ? '–' : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; $('#tt h2').textContent = M[0]; $('#tt p').textContent = M[1]; $('#ttr').style.strokeDashoffset = (st === 'selesai' || st === 'mati' ? 0 : 578 * (1 - TT.left / TT.total)).toFixed(0);
    if (st === 'selesai') { const t = Date.now(); if (beeps < 6 && t - lastBeep > 3000) { lastBeep = t; beeps++; HOST.beep(); } }
    if ((st === 'mati' || st === 'batal') && was !== st) setTimeout(() => { if (TT && TT.state === st) timerEnd(); }, 5000);
  }
  $('#ttb').addEventListener('click', timerStart); $('#ttx').addEventListener('click', timerEnd);

  /* ---------- mesin ---------- */
  function paintEngine(on) {
    const have = PARAMS.filter((p) => model.v[p.k] !== undefined), key = have.map((p) => p.k).join() + S.set.custom.length, box = $('#mesin .body');
    if (S.shown.eng !== key) {
      S.shown.eng = key; const cust = S.set.custom.filter((c) => c.on !== false && !c.target);
      box.innerHTML = have.length || cust.length ? [...new Set(have.map((p) => p.group))].map((g) => `<h2>${g}</h2><div class="grid">${have.filter((p) => p.group === g).map((p) => card(p)).join('')}</div>`).join('')
        + (cust.length ? `<h2>PID kustom</h2><div class="grid">${cust.map((c) => card({ k: c.key, name: c.name, unit: c.unit })).join('')}</div>` : '') : '<p class="empty">Data mesin muncul di sini setelah scanner tersambung.</p>';
    }
    $$('[data-e]', box).forEach((c) => {
      const k = c.dataset.e, p = PARAM[k] || { dig: 1 }; $('b', c).textContent = on ? num(model.v[k], p.dig) : '–'; $('.lohi', c).textContent = model.lo[k] !== undefined ? `${num(model.lo[k], p.dig)} – ${num(model.hi[k], p.dig)}` : '';
      spark($('svg', c), S.hist[k]);
    });
  }
  /* ---------- silinder ---------- */
  $('#cyl').innerHTML = `<div class="cylbox"><svg id="cysvg" role="img" aria-label="Animasi empat silinder"></svg></div><div class="cyls">${[1, 2, 3, 4].map((i) => `<div class="cy" data-c="${i}"><span>Silinder ${i}</span><b>–</b><small></small></div>`).join('')}</div><p class="note" id="cynote"></p>`;
  const cyl = new CYL($('#cysvg')); let seen = {};
  function paintCyl(on) {
    const m = model.mis, has = Object.keys(m).length, dtc = S.health ? [...S.health.confirmed, ...S.health.pending] : [], tot = [1, 2, 3, 4].reduce((a, i) => a + ((m[i] || {}).now || 0), 0); cyl.rpm = on ? model.v.rpm || 0 : 0; cyl.load = model.v.load || 0;
    $$('.cy').forEach((e) => {
      const i = +e.dataset.c, d = m[i] || {}, inj = S.set.custom.find((c) => c.target === 'cyl' + i && c.on !== false), code = dtc.includes('P030' + i), n = d.now; if (n > (seen[i] || 0)) cyl.misfire(i - 1, n - (seen[i] || 0)); seen[i] = n;
      const cls = code || n >= 20 ? 'boros' : n > 0 ? 'normal' : n === 0 ? 'irit' : ''; e.className = 'cy ' + cls; $('b', e).textContent = n === undefined ? (code ? 'P030' + i : '–') : num(n);
      $('small', e).textContent = (n === undefined ? (code ? 'kode misfire tercatat' : on ? 'tidak dilaporkan ECU' : 'belum ada data') : (n === 0 ? 'misfire, sehat' : 'misfire perjalanan ini') + (d.avg !== undefined ? `, rata-rata 10 perjalanan ${num(d.avg)}` : '')) + (inj && model.v[inj.key] !== undefined ? `. Koreksi injektor ${num(model.v[inj.key], 1)} ${inj.unit}` : '');
    });
    $('#cynote').textContent = has ? (tot ? 'Silinder yang gagal membakar berkedip merah di animasi. Satu-dua kejadian masih wajar. Kalau selalu di silinder yang sama, periksa injektornya.' : 'Semua silinder membakar dengan normal di perjalanan ini.') : on ? 'ECU ini tidak melaporkan hitungan misfire per silinder. Kode P0300–P0304 tetap terbaca di menu Kesehatan, dan koreksi injektor bisa didaftarkan sebagai PID kustom.' : 'Hitungan misfire muncul setelah scanner tersambung. Animasi diperlambat supaya urutan pembakaran 1-3-4-2 terlihat.';
  }
  const card = (p) => `<button class="read" data-e="${esc(p.k)}" data-info="${esc(p.k)}"><span class="lb">${esc(p.name)}</span><span class="big"><b>–</b><i>${esc(p.unit)}</i></span><svg class="spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><polyline/></svg><small class="lohi"></small></button>`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-info]'); if (!b) return; const p = PARAM[b.dataset.info]; if (!p) return;
    const src = model.src[p.k]; dialog(p.name, `<p>${p.info}</p>${p.normal ? `<p><b>Wajarnya:</b> ${p.normal}</p>` : ''}${src ? `<p><b>Sumber:</b> ${esc(src)}</p>` : model.v[p.k] === undefined ? '<p><b>Sumber:</b> mobil belum mengirim parameter ini. Lihat Setelan, bagian PID.</p>' : ''}`);
  });
  function dialog(title, html) { $('#dlg h3').textContent = title; $('#dlg div').innerHTML = html; $('#dlg').showModal(); placeMap(); }
  $('#dlg').addEventListener('close', () => placeMap()); $('#dlg').addEventListener('click', (e) => { if (e.target.id === 'dlg' || e.target.closest('[data-close]')) $('#dlg').close(); });

  /* ---------- peta ---------- */
  function placeMap() {
    const el = S.tab === 'kokpit' ? $('#map-mini') : S.tab === 'peta' ? $('#map-full') : null;
    if (HOST.isNative) { if (!el || $('#dlg').open) return HOST.call('map.hide'); const r = el.getBoundingClientRect(); return HOST.call('map.show', { x: r.left, y: r.top, w: r.width, h: r.height, r: 14 }); }
    drawMap();
  }
  addEventListener('resize', () => setTimeout(placeMap, 60));
  const trail = [];
  function drawMap() {
    const el = S.tab === 'kokpit' ? $('#map-mini') : S.tab === 'peta' ? $('#map-full') : null; if (!el || HOST.isNative) return;
    let cv = $('canvas', el); if (!cv) { cv = document.createElement('canvas'); el.prepend(cv); el.insertAdjacentHTML('beforeend', '<small class="tag">Peta contoh. Di app, di sini Google Maps.</small>'); } const w = el.clientWidth, h = el.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w) return;
    if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); } if (cv.height !== Math.round(h * d)) cv.height = Math.round(h * d);
    const g = cv.getContext('2d'), dk = document.documentElement.dataset.tema === 'gelap', c = model.gps || { lat: -5.1477, lon: 119.4327, crs: 40 }; g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = dk ? '#26282a' : '#e9ece6'; g.fillRect(0, 0, w, h); const z = 9000 * 11.1, X = c.lon * z, Y = -c.lat * z, B = 170, x0 = Math.floor((X - w / 2) / B) - 1, y0 = Math.floor((Y - h / 2) / B) - 1, rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };
    g.save(); g.translate(w / 2 - X, h / 2 - Y);
    for (let i = x0; i < x0 + w / B + 3; i++) for (let j = y0; j < y0 + h / B + 3; j++) if (rnd(i, j) > 0.78) { g.fillStyle = dk ? '#26352b' : '#cfe3c6'; g.fillRect(i * B + 8, j * B + 8, B - 16, B - 16); }
    const road = (big) => { for (let i = x0; i < x0 + w / B + 3; i++) if ((i % 4 === 0) === big) g.fillRect(i * B - (big ? 8 : 4), y0 * B, big ? 16 : 8, h + 3 * B); for (let j = y0; j < y0 + h / B + 3; j++) if ((j % 3 === 0) === big) g.fillRect(x0 * B, j * B - (big ? 8 : 4), w + 3 * B, big ? 16 : 8); };
    g.fillStyle = dk ? '#3a3d3f' : '#fff'; road(false); g.fillStyle = dk ? '#5b5636' : '#f6dc84'; road(true);
    if (model.gps) { const l = trail[trail.length - 1]; if (!l || l[0] !== c.lon || l[1] !== c.lat) trail.push([c.lon, c.lat]); if (trail.length > 600) trail.shift(); }
    g.strokeStyle = '#1a73e8'; g.lineWidth = 7; g.lineJoin = g.lineCap = 'round'; g.beginPath(); trail.forEach((p, i) => (i ? g.lineTo(p[0] * z, -p[1] * z) : g.moveTo(p[0] * z, -p[1] * z))); g.stroke(); g.restore();
    g.save(); g.translate(w / 2, h / 2); g.rotate(((c.crs || 0) * Math.PI) / 180); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fill(); g.fillStyle = '#1a73e8'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 5); g.lineTo(-8, 9); g.fill(); g.restore();
  }
  setInterval(() => { if (!HOST.isNative && !document.hidden) drawMap(); }, 500);
  $('#go').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#dest').value.trim(); if (!q) return; if (HOST.isNative) HOST.call('map.route', { q }); else dialog('Rute ke ' + q, '<p>Di app, rute Google Maps langsung tampil di panel ini.</p>'); });
  $('#nav').addEventListener('click', () => { const q = $('#dest').value.trim(); if (HOST.isNative) HOST.call('map.nav', { q }); else dialog('Navigasi suara', '<p>Di app, tombol ini membuka app Google Maps untuk panduan belok demi belok. Cumi Darat tetap merekam di belakang.</p>'); });

  /* ---------- musik ---------- */
  const DEMO_Q = [['Jalan Poros Malam', 'Contoh Musisi', 214], ['Solar Terakhir', 'Contoh Musisi', 187], ['Pantai Losari 05.30', 'Contoh Musisi', 241]]; let dq = 0, dp = 42, dplay = true;
  HOST.on('music', (m) => { S.music = m; paintMusic(); });
  setInterval(() => { if (!HOST.isNative && dplay) { dp++; if (dp > DEMO_Q[dq][2]) { dp = 0; dq = (dq + 1) % DEMO_Q.length; } } }, 1000);
  function paintMusic() {
    const m = HOST.isNative ? S.music || { title: '', artist: '' } : { title: DEMO_Q[dq][0], artist: DEMO_Q[dq][1], dur: DEMO_Q[dq][2], pos: dp, playing: dplay };
    $$('.music').forEach((e) => {
      $('.mt', e).textContent = m.title || (S.set.musicSrc === 'other' ? 'Musik dari app lain' : 'Belum ada lagu'); $('.ma', e).textContent = m.title ? m.artist || '' : S.set.musicSrc === 'other' ? 'Tetap berbunyi di belakang' : 'Ketuk putar untuk mulai';
      $('.mp u', e).style.width = (m.dur ? (100 * m.pos) / m.dur : 0) + '%'; $('[data-m=toggle]', e).innerHTML = ic(m.playing ? '<path d="M8 5v14M16 5v14"/>' : '<path class="f" d="M7 4l13 8-13 8z"/>'); $('[data-m=toggle]', e).setAttribute('aria-label', m.playing ? 'Jeda' : 'Putar');
      const a = $('.art', e); if (a.dataset.a !== (m.art || '')) { a.dataset.a = m.art || ''; a.style.backgroundImage = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.art || '') ? `url(${m.art})` : ''; }
    });
  }
  $$('.music').forEach((e) => { e.innerHTML = `<span class="art">${ic('<path d="M9 18V5l10-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>')}</span><span class="tx"><b class="mt"></b><small class="ma"></small><span class="mp"><u></u></span></span><button data-m="prev" aria-label="Lagu sebelumnya">${ic('<path class="f" d="M19 5v14L8 12z"/><path d="M5 5v14"/>')}</button><button data-m="toggle" class="pl"></button><button data-m="next" aria-label="Lagu berikutnya">${ic('<path class="f" d="M5 5v14l11-7z"/><path d="M19 5v14"/>')}</button>`; });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const c = b.dataset.m; if (HOST.isNative) return HOST.call('music.cmd', { cmd: c, src: S.set.musicSrc }); if (c === 'toggle') dplay = !dplay; else { dq = (dq + (c === 'next' ? 1 : DEMO_Q.length - 1)) % DEMO_Q.length; dp = 0; } paintMusic(); });

  /* ---------- perjalanan ---------- */
  const chip = (v) => `<span class="chip ${v}">${VERD[v]}</span>`;
  function rTrips() {
    const L = S.trips, box = $('#perjalanan .body'); if (!L.length) { box.innerHTML = '<p class="empty">Belum ada perjalanan. Rekaman mulai sendiri begitu mesin menyala dan ditutup 90 detik setelah mesin mati.</p>'; return; }
    if (!S.sel || !L.some((t) => t.id === S.sel)) S.sel = L[0].id;
    box.innerHTML = `<div class="split"><div class="list">${L.map((t) => `<button data-trip="${t.id}" ${t.id === S.sel ? 'aria-current' : ''}><span><b>${tgl(t.start)}, ${jam(t.start)}</b><small>${num(t.km, 1)} km, ${dur(t.sec)}</small></span><span class="r"><b>${num(t.a.kml, 1)}</b><small>km/L</small></span>${chip(t.a.verdict)}</button>`).join('')}</div><div class="detail" id="td"></div></div>`; rTrip();
  }
  async function rTrip() {
    const t = S.trips.find((x) => x.id === S.sel), box = $('#td'); let f = null; try { f = JSON.parse(await HOST.store.read(pre() + 'trip-' + t.id + '.json')); } catch (e) { /* berkas hilang */ }
    if (!box.isConnected) return;
    box.innerHTML = `<div class="facts"><div><b>${num(t.a.kml, 1)}</b><small>km/L, patokan ${num(t.a.target, 1)}</small></div><div><b>${num(t.km, 1)}</b><small>km</small></div><div><b>${num(t.liters, 2)}</b><small>liter</small></div><div><b>${rp(t.a.cost)}</b><small>biaya solar</small></div><div><b>${num(t.maxBoost, 2)}</b><small>bar boost tertinggi</small></div><div><b>${dur(t.idleSec)}</b><small>mesin menyala diam</small></div></div>
      ${f ? `<div class="charts" id="ch"></div><div class="row"><svg id="route" viewBox="0 0 320 220" role="img" aria-label="Bentuk rute, warna menurut konsumsi"></svg><div class="tips">${t.tips.slice(0, 3).map(tip).join('')}</div></div><div class="acts"><button class="btn" data-csv>${HOST.isNative ? 'Ekspor CSV' : 'Salin CSV'}</button><button class="btn q" data-del>Hapus perjalanan</button></div>` : '<p class="empty">Rincian per detik tidak tersedia untuk perjalanan ini.</p>'}`;
    if (!f) return; charts($('#ch'), f); route($('#route'), f);
    $('[data-csv]', box).onclick = async (e) => { const csv = TRIP.toCsv(f); if (HOST.isNative) return HOST.share('cumi-darat-' + t.id + '.csv', csv); try { await navigator.clipboard.writeText(csv); e.target.textContent = 'Tersalin'; } catch (x) { e.target.textContent = 'Tidak bisa menyalin di sini'; } };
    $('[data-del]', box).onclick = (e) => { if (e.target.dataset.sure) { S.trips = S.trips.filter((x) => x.id !== t.id); HOST.store.del(pre() + 'trip-' + t.id + '.json'); saveIdx(); rTrips(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Ketuk lagi untuk menghapus'; } };
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-trip]'); if (b) { S.sel = b.dataset.trip; if (S.tab !== 'perjalanan') show('perjalanan'); else { $$('[data-trip]').forEach((x) => x.toggleAttribute('aria-current', x === b)); rTrip(); } } });
  function charts(box, f) {
    const D = [['speed', 'Kecepatan', 'km/jam', 0], ['rpm', 'Putaran mesin', 'rpm', 0], ['lph', 'Laju solar', 'L/jam', 1], ['boost', 'Boost', 'bar', 2], ['vgt', 'Turbo gate', '%', 0], ['egr', 'EGR', '%', 0]], n = f.s.t.length, step = Math.max(1, Math.floor(n / 500)), T = f.s.t[n - 1] || 1;
    box.innerHTML = D.filter((d) => f.s[d[0]].some((x) => x !== null)).map(([k, nm, u, dg]) => { const a = f.s[k], hi = Math.max(...a.map((x) => x || 0)) || 1; let p = ''; for (let i = 0; i < n; i += step) { let m = a[i]; for (let j = i; j < Math.min(n, i + step); j++) if ((a[j] || 0) > (m || 0)) m = a[j]; if (m !== null) p += `${(f.s.t[i] / T * 1000).toFixed(1)},${(58 - Math.max(0, m) / hi * 54).toFixed(1)} `; } return `<div class="ch" data-k="${k}" data-d="${dg}"><span class="lb">${nm}</span><span class="cv"><b></b> ${u}</span><svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><polyline points="${p}"/></svg></div>`; }).join('') + '<i class="cross" hidden></i><small class="ct"></small>';
    const at = (i) => { $$('.ch', box).forEach((c) => { $('b', c).textContent = i === null ? 'maks ' + num(Math.max(...f.s[c.dataset.k].map((x) => x || 0)), +c.dataset.d) : num(f.s[c.dataset.k][i], +c.dataset.d); }); $('.ct', box).textContent = i === null ? `${jam(f.start)} sampai ${jam(f.end)}. Geser jari di grafik untuk melihat nilai per detik.` : new Date(f.start + f.s.t[i] * 1000).toLocaleTimeString('id-ID'); }; at(null);
    box.onpointermove = box.onpointerdown = (e) => { const r = box.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); let i = f.s.t.findIndex((q) => q >= x * T); if (i < 0) i = n - 1; const c = $('.cross', box); c.hidden = false; c.style.left = x * 100 + '%'; at(i); }; box.onpointerleave = () => { $('.cross', box).hidden = true; at(null); };
  }
  function route(svg, f) {
    const P = []; f.s.lat.forEach((la, i) => { if (la !== null && f.s.lon[i] !== null) P.push([f.s.lon[i], -la, f.s.speed[i] || 0, f.s.lph[i] || 0]); });
    if (P.length < 10) { svg.outerHTML = '<p class="empty">Rute tidak terekam. Tablet versi Wi-Fi sering tidak punya GPS sendiri.</p>'; return; }
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = Math.min(296 / (Math.max(...xs) - x0 || 1e-6), 196 / (Math.max(...ys) - y0 || 1e-6)), ox = (320 - (Math.max(...xs) - x0) * k) / 2, oy = (220 - (Math.max(...ys) - y0) * k) / 2, st = Math.max(5, Math.floor(P.length / 80)); let h = '';
    for (let i = 0; i + st < P.length; i += st) { const s = P.slice(i, i + st + 1), km = s.reduce((a, p) => a + p[2], 0), L = s.reduce((a, p) => a + p[3], 0), tg = TRIP.interp(COACH.TARGET, Math.max(5, km / s.length)), q = L ? km / L / tg : 2; h += `<polyline class="${q >= 1.05 ? 'irit' : q >= 0.9 ? 'normal' : 'boros'}" points="${s.map((p) => `${(ox + (p[0] - x0) * k).toFixed(1)},${(oy + (p[1] - y0) * k).toFixed(1)}`).join(' ')}"/>`; }
    const e = P[P.length - 1]; svg.innerHTML = h + `<circle cx="${ox + (P[0][0] - x0) * k}" cy="${oy + (P[0][1] - y0) * k}" r="5"/><circle class="end" cx="${ox + (e[0] - x0) * k}" cy="${oy + (e[1] - y0) * k}" r="6"/>`;
  }
  const tip = (t) => `<article class="tip"><h4>${t.title}</h4><p>${t.body}</p>${t.liters > 0.004 ? `<b>±${num(t.liters * 1000)} mL, ${rp(t.cost)}</b>` : ''}</article>`;

  /* ---------- evaluasi ---------- */
  function rEval() {
    const box = $('#evaluasi .body'), lim = S.range === 'all' ? 0 : Date.now() - S.range * 864e5, L = S.trips.filter((t) => t.start >= lim && t.a.verdict !== 'pendek'), O = COACH.overall(L);
    $$('#evaluasi [data-range]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.range === S.range));
    if (!O) { box.innerHTML = '<p class="empty">Belum ada perjalanan di atas 1 km pada rentang ini.</p>'; return; }
    const agg = {}; L.forEach((t) => t.tips.forEach((x) => { const g = (agg[x.k] = agg[x.k] || { title: x.title, body: '', liters: 0, cost: 0, n: 0 }); g.liters += x.liters; g.cost += x.cost; g.n++; if (!g.body) g.body = x.body; }));
    const T = Object.values(agg).sort((a, b) => b.liters - a.liters || b.n - a.n).slice(0, 4), hi = Math.max(...L.map((t) => Math.max(t.a.kml, t.a.target))) * 1.05, bars = L.slice(0, 14).reverse(), d = (O.ratio - 1) * 100;
    box.innerHTML = `<div class="hero"><div><p class="lb">Gaya berkendaramu</p><p class="verd ${O.verdict}">${VERD[O.verdict]}</p><p>${num(O.kml, 1)} km/L dari ${num(O.km, 1)} km. Itu ${Math.abs(d) < 1 ? 'setara' : num(Math.abs(d)) + '% ' + (d > 0 ? 'lebih irit dari' : 'lebih boros dari')} patokan Innova 2GD di kondisi jalan yang sama (${num(O.target, 1)} km/L).</p></div><div class="score"><b>${O.score}</b><small>dari 100</small></div><div class="save"><b>${rp(O.waste * S.set.price)}</b><small>perkiraan solar terbuang karena gaya berkendara, dari total ${rp(O.liters * S.set.price)}</small></div></div>
      <div class="cols"><section><h2>Nilai per kebiasaan</h2>${O.parts.slice().sort((a, b) => a.score - b.score).map((p) => `<div class="pb"><span>${p.name}</span><i><u class="${p.score >= 75 ? 'irit' : p.score >= 50 ? 'normal' : 'boros'}" style="width:${Math.max(2, p.score)}%"></u></i><b>${Math.round(p.score)}</b></div>`).join('')}</section>
      <section><h2>Konsumsi tiap perjalanan</h2><div class="bars">${bars.map((t) => `<button data-trip="${t.id}" aria-label="${tgl(t.start)}, ${num(t.a.kml, 1)} km/L, ${VERD[t.a.verdict]}"><i style="height:calc(${t.a.kml / hi} * (100% - 22px))" class="${t.a.verdict}"><span>${num(t.a.kml, 1)}</span></i><em style="bottom:calc(22px + ${t.a.target / hi} * (100% - 22px))"></em><small>${new Date(t.start).getDate()}/${new Date(t.start).getMonth() + 1}</small></button>`).join('')}</div><p class="note">Garis mendatar adalah patokan menurut kecepatan lalu lintas saat itu.</p></section></div>
      <h2>Yang paling layak diperbaiki</h2><div class="tips four">${T.map((x) => tip(x)).join('')}</div>`;
  }
  $('#evaluasi').addEventListener('click', (e) => { const b = e.target.closest('[data-range]'); if (b) { S.range = b.dataset.range; rEval(); } });

  /* ---------- kesehatan ---------- */
  function rHealth() {
    const h = S.health, box = $('#kesehatan .body'), can = S.ble.state === 'live'; const lst = (t, a, none) => `<section><h2>${t}</h2>${a.length ? a.map((c) => `<div class="dtc"><b>${c}</b><span>${PID.DTC[c] || 'Kode ini belum ada di kamus app. Cari kodenya di buku servis atau bengkel.'}</span></div>`).join('') : `<p class="empty">${none}</p>`}</section>`;
    box.innerHTML = `<div class="acts"><button class="btn" id="hc" ${can ? '' : 'disabled'}>${S.busyH ? 'Memeriksa…' : h ? 'Periksa ulang' : 'Mulai pemeriksaan'}</button>${can ? '' : '<p>Hubungkan scanner dulu di Setelan.</p>'}</div>` + (S.hErr ? `<p class="err">${esc(S.hErr)}</p>` : '') + (h ? `<div class="hero"><div><p class="lb">Hasil ${jam(h.at)}</p><p class="verd ${h.confirmed.length ? 'boros' : 'irit'}">${h.confirmed.length ? h.confirmed.length + ' kode masalah' : 'Tidak ada kode masalah'}</p><p>${h.mil ? 'Lampu check engine menyala.' : 'Lampu check engine mati.'}${h.vin ? ' Nomor rangka ' + esc(h.vin) + '.' : ''}</p></div></div><div class="cols">${lst('Terkonfirmasi', h.confirmed, 'Kosong')}${lst('Baru terdeteksi, belum pasti', h.pending, 'Kosong')}${lst('Permanen', h.permanent, 'Kosong')}<section><h2>Uji mandiri ECU</h2>${(h.monitors || []).map((m) => `<div class="dtc"><b>${m.done ? 'Selesai' : 'Belum'}</b><span>${m.name}</span></div>`).join('') || '<p class="empty">Tidak dilaporkan mobil</p>'}</section></div><p class="note">App ini hanya membaca. Menghapus kode sengaja tidak disediakan, supaya jejak masalah tidak hilang sebelum diperiksa bengkel.</p>` : '<p class="empty">Pemeriksaan membaca kode masalah (DTC), hasil uji mandiri ECU, dan nomor rangka. Butuh sekitar 10 detik.</p>');
    const b = $('#hc'); if (b) b.onclick = async () => { S.busyH = true; S.hErr = ''; rHealth(); try { S.health = await paused(() => ELM.health(link())); } catch (e) { S.hErr = e.message; } S.busyH = false; rHealth(); };
  }
  /* Perintah sekali jalan: polling dihentikan dulu lalu dilanjutkan. */
  async function paused(fn) { const l = link(); await l.stop(); await new Promise((r) => setTimeout(r, 250)); try { return await fn(); } finally { l.start(ELM.plan(S.info, S.set.custom)); } }

  /* ---------- setelan ---------- */
  function rSet() {
    const s = S.set, st = S.ble.state, box = $('#setelan .body'), sup = S.info ? S.info.pids : [];
    const src = [['Boost pressure', 'boost', ['70', '87', '0B']], ['Turbo gate position', 'vgtPos', ['71']], ['EGR position', 'egrPos', ['69', '2C']], ['Laju solar', 'lph', ['5E', '9D']]];
    const f = (id, lb, val, un, step) => `<label class="fld"><span>${lb}</span><input id="${id}" type="number" inputmode="decimal" step="${step || 1}" value="${val}"><i>${un}</i></label>`;
    box.innerHTML = `<div class="cols"><section><h2>Scanner</h2><p>${st === 'live' ? `Tersambung ke <b>${esc(S.ble.name)}</b>${S.info ? `, ${sup.length} parameter didukung mobil` : ''}.` : st === 'scanning' ? 'Mencari scanner di sekitar…' : st === 'connecting' || st === 'ready' ? 'Menyambung… ' + esc(S.busy) : 'Colokkan Vgate iCar Pro ke port OBD, nyalakan kunci kontak, lalu hubungkan. Jangan pasangkan dari menu Bluetooth ' + (HOST.isAndroid ? 'tablet atau HP.' : 'iPad.')}</p>${S.err ? `<p class="err">${esc(S.err)}</p>` : ''}
        ${S.found.map((d) => `<button class="btn dev" data-dev="${esc(d.id)}">${esc(d.name || 'Tanpa nama')}<small>${/vlink|vgate|obd|icar/i.test(d.name || '') ? 'kemungkinan scanner OBD' : 'perangkat Bluetooth lain'}</small></button>`).join('')}
        <div class="acts">${S.mode === 'live' && st !== 'off' && st !== 'error' ? '<button class="btn q" data-a="off">Putuskan</button>' : HOST.isNative || HOST.web.supported ? '<button class="btn" data-a="live">Hubungkan scanner</button>' : ''}${S.mode === 'demo' ? '<button class="btn q" data-a="off">Hentikan demo</button>' : '<button class="btn q" data-a="demo">Coba mode demo</button>'}</div>${!HOST.isNative && !HOST.web.supported ? '<p class="note">Browser ini tidak bisa mengakses Bluetooth. Scanner tersambung lewat app iPad atau Android.</p>' : ''}</section>
      <section><h2>Foto Innova-mu</h2><p>Tampilan utama memakai Innova dari fotomu. Mau ganti foto lain? Pilih gambar yang latarnya sudah dihapus (PNG). Foto pengganti tampil tanpa putaran velg.</p><div class="acts"><label class="btn">Pilih foto<input type="file" id="ph" accept="image/*" hidden></label>${s.photo ? '<button class="btn q" data-a="nophoto">Kembali ke Innova animasi</button>' : ''}</div><h2>Tampilan</h2><div class="seg">${[['auto', 'Otomatis'], ['terang', 'Siang'], ['gelap', 'Malam']].map(([k, n]) => `<button data-theme-set="${k}" ${s.theme === k ? 'aria-current' : ''}>${n}</button>`).join('')}</div></section>
      <section><h2>Solar dan patokan</h2>${f('price', 'Harga solar per liter', s.price, 'Rp', 50)}${f('mass', 'Bobot mobil dan isinya', s.mass, 'kg', 10)}${f('speedLimit', 'Batas kecepatan irit', s.speedLimit, 'km/jam', 5)}${f('targetAdj', 'Penyesuai patokan', s.targetAdj, '×', 0.05)}<p class="note">Harga awal memakai Dexlite Rp23.700 (Jawa, Desember 2026). Sesuaikan dengan SPBU-mu.</p></section>
      <section><h2>Kalibrasi isi penuh</h2><p>Faktor sekarang <b>${num(s.fuelCal, 2)}×</b>. Isi tangki sampai penuh dan tekan “Mulai hitung”. Saat isi penuh berikutnya, masukkan liter di struk.</p>${s.fillFrom ? `<p>Tercatat sejak ${tgl(s.fillFrom)}: <b>${num(fillL(), 2)} L</b></p>${f('fill', 'Liter di struk', '', 'L', 0.01)}` : ''}<div class="acts">${s.fillFrom ? '<button class="btn" data-a="fill">Simpan kalibrasi</button>' : ''}<button class="btn q" data-a="fill0">${s.fillFrom ? 'Ulang dari sekarang' : 'Mulai hitung'}</button></div></section>
      <section><h2>Turbo timer</h2><div class="seg">${[[30, '30 dtk'], [60, '1 menit'], [120, '2 menit'], [180, '3 menit']].map(([k, n]) => `<button data-timer="${k}" ${s.timer === k ? 'aria-current' : ''}>${n}</button>`).join('')}</div><p class="note">Alarm berbunyi saat hitungan selesai, lalu kamu yang mematikan mesin. App tidak bisa mematikan mesin lewat scanner OBD. Untuk mati otomatis dibutuhkan modul turbo timer yang dipasang bengkel di kelistrikan kunci kontak.</p></section>
      <section><h2>Musik</h2>${HOST.isAndroid ? `<p>${S.music && S.music.access ? 'Judul dan tombol mengikuti app musik yang sedang berbunyi, termasuk Spotify dan YouTube Music.' : 'Tombol putar sudah mengendalikan app musik apa pun. Supaya judul lagu ikut tampil, beri akses notifikasi untuk Cumi Darat.'}</p><div class="acts"><button class="btn q" data-open="access">Buka izin akses notifikasi</button></div></section><section hidden>` : ''}<div class="seg">${[['apple', 'Apple Music'], ['file', 'File lokal'], ['other', 'App lain']].map(([k, n]) => `<button data-src="${k}" ${s.musicSrc === k ? 'aria-current' : ''}>${n}</button>`).join('')}</div><p class="note">${{ apple: 'Judul, sampul, dan tombol putar mengendalikan app Musik di iPad.', file: 'Taruh file MP3 atau M4A di folder Cumi Darat lewat app File.', other: 'Spotify dan YouTube Music tetap berbunyi di belakang. iPadOS tidak mengizinkan app lain membaca judul atau menekan tombolnya, jadi gantinya dari Control Center.' }[s.musicSrc]}</p>${s.musicSrc === 'other' ? '<div class="acts"><button class="btn q" data-open="spotify">Buka Spotify</button><button class="btn q" data-open="youtubemusic">Buka YouTube Music</button></div>' : ''}</section>
      <section><h2>Sumber parameter turbo dan solar</h2>${src.map(([n, k, ids]) => { const c = s.custom.find((x) => x.target === k.replace('Pos', '') && x.on !== false), a = ids.filter((i) => sup.includes(i)); return `<div class="dtc"><b>${n}</b><span>${c ? 'PID kustom ' + esc(c.cmd) : model.src[k] ? esc(model.src[k]) : S.info ? (a.length ? 'PID ' + a.join(', ') : k === 'lph' ? 'Dihitung dari torsi dan putaran mesin' : 'Tidak ada di PID standar mobil ini. Pakai pencari di bawah.') : 'Diketahui setelah tersambung'}</span></div>`; }).join('')}</section></div>
      <h2>PID kustom</h2><p>Kalau ECU-mu menyimpan posisi turbo atau EGR di blok khusus Toyota, daftarkan di sini. Huruf A, B, C adalah byte data pertama, kedua, ketiga.</p>
      ${s.custom.map((c, i) => `<div class="dtc"><b>${esc(c.name)}</b><span>${esc(c.cmd)} → ${esc(c.formula)} ${esc(c.unit)}${c.target ? ', dipakai untuk ' + ({ boost: 'boost', vgt: 'turbo gate', egr: 'EGR' }[c.target] || 'silinder ' + c.target.slice(3)) : ''}</span><button class="btn q" data-rm="${i}">Hapus</button></div>`).join('')}
      <form id="cf" class="cform"><input id="cn" placeholder="Nama" aria-label="Nama" required><input id="cc" placeholder="Perintah, mis. 2101" aria-label="Perintah" required><input id="cr" placeholder="Rumus, mis. A/2.55" aria-label="Rumus" required><input id="cu" placeholder="Satuan" aria-label="Satuan"><select id="ct" aria-label="Dipakai untuk"><option value="">Kartu biasa</option><option value="boost">Boost pressure</option><option value="vgt">Turbo gate position</option><option value="egr">EGR position</option>${[1, 2, 3, 4].map((i) => `<option value="cyl${i}">Koreksi injektor ${i}</option>`).join('')}</select><button class="btn">Tambah</button></form><p class="err" id="ce"></p>
      <div class="acts"><button class="btn q" data-a="blocks" ${st === 'live' ? '' : 'disabled'}>${S.busyB ? esc(S.busyB) : 'Baca blok khusus Toyota'}</button></div>${S.blocks ? (S.blocks.length ? `<p class="note">Baca sekali saat langsam dan sekali saat gas ditahan. Byte yang berubah ditandai. Byte yang bergerak searah turbo atau EGR adalah kandidatnya.</p><div class="scroll"><table>${S.blocks.map((b) => `<tr><th>${b.cmd}</th><td>${PID.hex(b.data).map((x, i) => `<span class="${b.old && PID.hex(b.old)[i] !== x ? 'chg' : ''}"><small>${String.fromCharCode(65 + (i % 26))}${i > 25 ? '+' : ''}</small>${x}</span>`).join('')}</td></tr>`).join('')}</table></div>` : '<p class="empty">ECU tidak membalas permintaan blok mode 21.</p>') : ''}`;
  }
  const fillL = () => S.trips.filter((t) => t.start >= S.set.fillFrom).reduce((a, t) => a + t.liters, 0);
  $('#setelan').addEventListener('change', async (e) => {
    const id = e.target.id, s = S.set;
    if (['price', 'mass', 'speedLimit', 'targetAdj'].includes(id)) { const x = parseFloat(e.target.value); if (x > 0) { s[id] = x; saveSet(); } }
    if (id === 'ph' && e.target.files[0]) { const im = new Image(); im.onload = () => { const k = Math.min(1, 1600 / im.width), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); s.photo = c.toDataURL('image/png'); stage.photo(s.photo); saveSet(); rSet(); }; im.onerror = () => { S.err = 'Foto ini tidak bisa dibuka. Coba JPG atau PNG.'; rSet(); }; im.src = URL.createObjectURL(e.target.files[0]); }
  });
  $('#setelan').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const s = S.set, a = b.dataset.a;
    if (b.dataset.dev) { HOST.native.stopScan(); S.ble = { state: 'connecting', name: b.textContent }; HOST.native.connect(b.dataset.dev).catch((x) => { S.err = String(x.message || x); rSet(); }); return rSet(); }
    if (a === 'live') return goLive(); if (a === 'demo') return goDemo(); if (a === 'off') { stopAll(); s.lastDev = ''; saveSet(); await loadTrips(); return rSet(); }
    if (a === 'nophoto') { s.photo = ''; stage.photo(null); } if (a === 'fill0') s.fillFrom = Date.now();
    if (a === 'fill') { const L = parseFloat($('#fill').value), r = fillL(); if (!(L > 0) || r < 3) { S.err = ''; b.insertAdjacentHTML('beforebegin', `<p class="err">${r < 3 ? 'Rekaman baru ' + num(r, 1) + ' L. Tunggu minimal 3 L supaya kalibrasinya berarti.' : 'Isi jumlah liter dulu.'}</p>`); return; } s.fuelCal = Math.max(0.5, Math.min(2, (s.fuelCal * L) / r)); s.fillFrom = Date.now(); model.opts.fuelCal = s.fuelCal; }
    if (b.dataset.themeSet) { s.theme = b.dataset.themeSet; theme(); } if (b.dataset.timer) s.timer = +b.dataset.timer; if (b.dataset.src) { s.musicSrc = b.dataset.src; if (HOST.isNative) HOST.call('music.src', { src: s.musicSrc }); } if (b.dataset.open && HOST.isNative) HOST.call('open', { app: b.dataset.open });
    if (b.dataset.rm) { s.custom.splice(+b.dataset.rm, 1); restart(); }
    if (a === 'blocks') { const old = Object.fromEntries((S.blocks || []).map((x) => [x.cmd, x.data])); S.busyB = 'Membaca…'; rSet(); try { S.blocks = (await paused(() => ELM.toyotaBlocks(link(), (m) => { S.busyB = m; }))).map((x) => Object.assign(x, { old: old[x.cmd] })); } catch (x) { S.err = x.message; } S.busyB = ''; return rSet(); }
    if (a || b.dataset.timer || b.dataset.themeSet || b.dataset.src || b.dataset.rm) { saveSet(); rSet(); }
  });
  $('#setelan').addEventListener('submit', (e) => {
    e.preventDefault(); const cmd = $('#cc').value.toUpperCase().replace(/\s/g, ''); try { if (!/^(01|21|22)/.test(cmd) || !PID.isReadOnly(cmd)) throw new Error('Hanya perintah baca mode 01, 21, atau 22 yang diterima.'); PID.compileFormula($('#cr').value); }
    catch (x) { $('#ce').textContent = x.message; return; }
    S.set.custom.push({ key: 'c' + Date.now(), name: $('#cn').value.trim(), cmd, formula: $('#cr').value, unit: $('#cu').value.trim(), target: $('#ct').value }); saveSet(); restart(); rSet();
  });
  async function restart() { const old = model; model = newModel(); ['v', 'mis', 'at', 'src', 'lo', 'hi', 't', 'trip', 'lastRun', 'gps'].forEach((k) => { model[k] = old[k]; }); if (S.ble.state === 'live') { await link().stop(); link().start(ELM.plan(S.info, S.set.custom)); } }

  /* ---------- umum ---------- */
  function theme() { const forced = document.documentElement.dataset.theme, h = new Date().getHours(), t = S.set.theme !== 'auto' ? S.set.theme : forced ? (forced === 'dark' ? 'gelap' : 'terang') : h >= 18 || h < 6 ? 'gelap' : 'terang'; if (document.documentElement.dataset.tema !== t) { document.documentElement.dataset.tema = t; if (stage) stage.theme(); if (HOST.isNative) HOST.call('ui.dark', { on: t === 'gelap' }); } }
  function render() { S.shown.eng = ''; ({ perjalanan: rTrips, evaluasi: rEval, kesehatan: rHealth, setelan: rSet }[S.tab] || (() => {}))(); paint(true); }
  $('#pill').addEventListener('click', () => show('setelan'));
  setInterval(theme, 60000); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  (async () => {
    try { Object.assign(S.set, JSON.parse((await HOST.store.read('settings.json')) || '{}')); } catch (e) { /* pakai bawaan */ }
    theme(); stage = new STAGE($('#stage'), $('#ink')); if (S.set.photo) stage.photo(S.set.photo); show('kokpit');
    if (HOST.isNative) { HOST.call('music.src', { src: S.set.musicSrc }); if (S.set.lastDev) goLive(S.set.lastDev); else { await goDemo(); } } else await goDemo();
    Object.defineProperty(S, 'model', { get: () => model }); window.CUMI = S;
  })();
}
