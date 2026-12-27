/* Cumi Darat — penghubung ke perangkat.
   native : app iPad (Swift) lewat WKWebView
   web    : browser dengan Web Bluetooth (Chrome di laptop, Bluefy di iPad)
   demo   : mobil simulasi */
(function (root) {
  'use strict';
  const handlers = {}; const on = (e, f) => ((handlers[e] = handlers[e] || []).push(f)); const emit = (e, d) => (handlers[e] || []).forEach((f) => f(d));
  /* Android: jembatan Java dibuat menyerupai jembatan iPad, jadi sisanya sama persis. */
  const droid = root.CumiAndroid;
  if (droid) { let n = 0; const wait = {}; root.cumiReply = (id, ok, v) => { const w = wait[id]; delete wait[id]; if (w) ok ? w[0](v) : w[1](new Error(v)); }; root.webkit = { messageHandlers: { cumi: { postMessage: (m) => new Promise((a, b) => { const id = ++n; wait[id] = [a, b]; droid.post(id, JSON.stringify(m)); }) } } }; }
  const mh = root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.cumi;
  const call = (op, args) => mh.postMessage(Object.assign({ op }, args || {}));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  root.cumiNative = (e, d) => emit(e, d);

  /* ---------- penyimpanan ---------- */
  const mem = {}; let db = null;
  const idb = () => db || (db = new Promise((ok) => {
    try { const r = indexedDB.open('cumi', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch (e) { ok(null); }
  }));
  const tx = async (mode, f) => { const d = await idb(); if (!d) return null; return new Promise((ok) => { try { const r = f(d.transaction('f', mode).objectStore('f')); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch (e) { ok(null); } }); };
  const store = mh ? {
    read: async (n) => { const r = await call('file.read', { name: n }).catch(() => null); return typeof r === 'string' ? r : null; },
    write: (n, s) => call('file.write', { name: n, text: s }), del: (n) => call('file.delete', { name: n }), list: (p) => call('file.list', { prefix: p }),
  } : {
    read: async (n) => { const r = await tx('readonly', (s) => s.get(n)); return r == null ? (n in mem ? mem[n] : null) : r; },
    write: async (n, s) => { mem[n] = s; await tx('readwrite', (o) => o.put(s, n)); }, del: async (n) => { delete mem[n]; await tx('readwrite', (o) => o.delete(n)); },
    list: async (p) => { const k = (await tx('readonly', (s) => s.getAllKeys())) || []; return [...new Set([...k, ...Object.keys(mem)])].filter((x) => x.startsWith(p)); },
  };

  /* ---------- polling di JavaScript, dipakai web & demo ---------- */
  function poller(exec) {
    let run = 0;
    return {
      stop: () => { run++; },
      async start(plan, prep) {
        const me = ++run, last = {}; let head = plan.base, bad = 0;
        if (prep !== false) for (const c of plan.init) await exec(c);
        while (me === run) {
          let did = false;
          for (const p of plan.polls) {
            if (me !== run) return;
            const now = Date.now(); if (now - (last[p.c] || 0) < p.ms) continue;
            const want = p.h || plan.base;
            if (want && want !== head) { await exec('ATSH' + want); head = want; }
            const r = await exec(p.c, 3000).catch(() => null); if (me !== run) return; last[p.c] = Date.now(); did = true;
            if (r === null) { await sleep(300); bad++; } else { emit('frame', { t: Date.now(), c: p.c, r }); if (p.c !== 'ATRV') bad = PID.isError(r) ? bad + 1 : 0; }
            if (bad > 12) { emit('parked', true); await sleep(10000); }
          }
          if (!did) await sleep(20);
        }
      },
    };
  }

  /* ---------- demo ---------- */
  const car = new SIM.Car(); let carT = 0;
  const demoExec = async (c) => { const n = performance.now(); if (carT) car.step(Math.min(2, (n - carT) / 1000)); carT = n; await sleep(/^01/.test(c) ? 55 : 12); return SIM.reply(car, c); };
  let demoGps = 0; const demoPoll = poller(demoExec);
  const demo = {
    kind: 'demo', exec: demoExec, connect: async () => { emit('ble', { state: 'ready', name: 'Mobil simulasi' }); },
    start: (p) => { demoGps = setInterval(() => emit('frame', { t: Date.now(), g: { lat: car.lat, lon: car.lon, spd: car.v, crs: car.hdg } }), 1000); demoPoll.start(p); },
    stop: () => { clearInterval(demoGps); demoPoll.stop(); }, disconnect: () => { demo.stop(); emit('ble', { state: 'off' }); },
  };

  /* ---------- Web Bluetooth ---------- */
  const SVC = [0x18f0, 0xfff0, 0xffe0, 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
  let wr = null, buf = '', wait = null, dev = null, chain = Promise.resolve();
  const webExec = (cmd, ms) => (chain = chain.catch(() => {}).then(() => new Promise((ok, no) => {
    if (!wr) return no(new Error('Scanner belum tersambung'));
    if (!PID.isReadOnly(cmd)) return no(new Error('Perintah ditolak: hanya perintah baca yang boleh dikirim'));
    buf = ''; const to = setTimeout(() => { wait = null; no(new Error('Scanner tidak menjawab')); }, ms || 4000);
    wait = (s) => { clearTimeout(to); wait = null; ok(s); };
    const b = new TextEncoder().encode(cmd + '\r'); (wr.properties.write ? wr.writeValueWithResponse(b) : wr.writeValueWithoutResponse(b)).catch((e) => { clearTimeout(to); wait = null; no(e); });
  })));
  const webPoll = poller(webExec);
  const web = {
    kind: 'web', exec: webExec, supported: !!(navigator.bluetooth && navigator.bluetooth.requestDevice),
    async connect() {
      dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SVC });
      emit('ble', { state: 'connecting', name: dev.name });
      dev.ongattserverdisconnected = () => { wr = null; webPoll.stop(); emit('ble', { state: 'off', name: dev.name }); };
      const srv = await dev.gatt.connect(); let nt = null; wr = null;
      for (const s of await srv.getPrimaryServices()) {
        const cs = await s.getCharacteristics(); const n = cs.find((c) => c.properties.notify || c.properties.indicate), w = cs.find((c) => c.properties.write || c.properties.writeWithoutResponse);
        if (n && w) { nt = n; wr = w; if (/18f0/.test(s.uuid)) break; }
      }
      if (!wr) throw new Error('Perangkat ini bukan scanner OBD yang dikenali');
      nt.addEventListener('characteristicvaluechanged', (e) => { buf += new TextDecoder().decode(e.target.value); if (buf.includes('>') && wait) wait(buf); });
      await nt.startNotifications(); emit('ble', { state: 'ready', name: dev.name || 'Scanner' });
    },
    start: (p) => webPoll.start(p), stop: () => webPoll.stop(), disconnect: () => { webPoll.stop(); if (dev && dev.gatt.connected) dev.gatt.disconnect(); },
  };

  /* ---------- native ---------- */
  const native = {
    kind: 'native', exec: (cmd, timeout) => call('elm.exec', { cmd, timeout: timeout || 4000 }), scan: () => call('ble.scan'), stopScan: () => call('ble.stopScan'),
    connect: (id) => call('ble.connect', { dev: id }), start: (plan) => call('plan.start', { plan: JSON.stringify(plan) }), stop: () => call('plan.stop'), disconnect: () => call('ble.disconnect'),
  };

  root.HOST = { isNative: !!mh, isAndroid: !!droid, on, emit, call, store, demo, web, native, simCar: car,
    beep: () => { if (mh) return call('alarm'); try { const C = (root._ac = root._ac || new (root.AudioContext || root.webkitAudioContext)()); [0, 0.22, 0.44].forEach((d) => { const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 1180; g.gain.setValueAtTime(0.25, C.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, C.currentTime + d + 0.18); o.connect(g).connect(C.destination); o.start(C.currentTime + d); o.stop(C.currentTime + d + 0.2); }); } catch (e) { /* tanpa suara */ } },
    share: async (name, text) => {
      if (mh) return call('share', { name, text });
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click();
    } };
})(self);
