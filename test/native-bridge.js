/* Uji jalur native dengan jembatan Swift tiruan: sambung, rekam di latar belakang, lanjut setelah app dimatikan.
   Butuh playwright: node test/native-bridge.js (server statis folder web di :8123) */
const { chromium } = require(process.env.PW || 'playwright'); const A = require('node:assert/strict');
const mock = () => {
  const J = { base: 0, text: sessionStorage.j || '' }, F = JSON.parse(sessionStorage.f || '{}'), st = (window.MOCK = { J, F, calls: [], bg: false, car: null, plan: null });
  const save = () => { sessionStorage.j = J.text; sessionStorage.f = JSON.stringify(F); };
  const send = (e, d) => { if (!st.bg) window.cumiNative && cumiNative(e, d); };
  const rec = (o) => { const s = J.base + J.text.length; J.text += JSON.stringify(o) + '\n'; const n = J.base + J.text.length; send('frame', Object.assign({ o: s, n }, o)); };
  st.fast = (sec, dt) => { let t = st.t || Date.now() - sec * 1000; const end = t + sec * 1000; const last = {}; while (t < end) { for (const p of st.plan.polls) if (t - (last[p.c] || 0) >= p.ms) { last[p.c] = t; rec({ t, c: p.c, r: SIM.reply(st.car, p.c) }); } rec({ t, g: { lat: st.car.lat, lon: st.car.lon, spd: st.car.v, crs: 1 } }); st.car.step(dt || 0.5); t += (dt || 0.5) * 1000; } st.t = t; save(); };
  const op = {
    'ble.scan': () => { send('ble', { state: 'scanning' }); send('found', { id: 'X1', name: 'IOS-Vlink', rssi: -50 }); send('found', { id: 'X2', name: 'TV <b>Kamar</b>', rssi: -80 }); }, 'ble.stopScan': () => {},
    'ble.connect': () => { st.car = new SIM.Car(); setTimeout(() => send('ble', { state: 'ready', name: 'IOS-Vlink', id: 'X1' }), 20); }, 'ble.disconnect': () => send('ble', { state: 'off' }),
    'elm.exec': (a) => SIM.reply(st.car, a.cmd), 'plan.start': (a) => { st.plan = JSON.parse(a.plan); }, 'plan.stop': () => { st.plan = null; },
    'journal.info': () => ({ base: J.base, size: J.base + J.text.length }), 'journal.read': (a) => { const s = J.text.slice(a.off - J.base, a.off - J.base + a.max), c = s.lastIndexOf('\n') + 1; return { text: s.slice(0, c), next: a.off + c, size: J.base + J.text.length }; },
    'journal.trim': (a) => { J.text = J.text.slice(a.off - J.base); J.base = a.off; save(); }, 'file.read': (a) => (a.name in F ? F[a.name] : null), 'file.write': (a) => { F[a.name] = a.text; save(); }, 'file.delete': (a) => { delete F[a.name]; save(); },
    'file.list': (a) => Object.keys(F).filter((x) => x.startsWith(a.prefix)),
  };
  if (window.DROID) { window.CumiAndroid = { post: (id, j) => { const m = JSON.parse(j); st.calls.push(m.op); setTimeout(async () => cumiReply(id, true, op[m.op] ? await op[m.op](m) : null), 1); } }; return; }
  window.webkit = { messageHandlers: { cumi: { postMessage: async (m) => { st.calls.push(m.op); return op[m.op] ? op[m.op](m) : undefined; } } } };
};
const go = async (droid) => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1180, height: 820 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript((d) => { window.DROID = d; }, droid); await p.addInitScript(mock);
  const url = 'http://127.0.0.1:8123/index.html', ev = (f, a) => p.evaluate(f, a); await p.goto(url); await p.waitForTimeout(1500);
  A.ok((await ev(() => MOCK.calls)).includes('map.show'), 'peta native diminta tampil');
  await p.click('[data-tab=setelan]'); await p.click('[data-a=live]'); await p.waitForSelector('[data-dev]'); A.equal(await p.locator('.dev b').count(), 0, 'nama perangkat tidak dibaca sebagai HTML');
  A.ok((await ev(() => MOCK.calls)).includes('map.hide')); await p.click('[data-dev=X1]'); await p.waitForFunction(() => CUMI.ble.state === 'live', null, { timeout: 8000 });
  const pl = await ev(() => MOCK.plan); A.ok(pl.init.includes('ATCRA7E8') && pl.polls.some((x) => x.c.includes('71')));
  await ev(() => MOCK.fast(120)); await p.waitForTimeout(300);                       // depan layar
  await ev(() => { MOCK.bg = true; MOCK.fast(300); MOCK.bg = false; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(900);   // pindah ke Google Maps 5 menit
  A.equal(await ev(() => CUMI.off), await ev(() => MOCK.J.base + MOCK.J.text.length), 'antarmuka mengejar jurnal');
  await p.click('[data-tab=kokpit]'); await p.waitForTimeout(1200); const bar = await p.innerText('#tripbar'); A.match(bar, /[67] m/, bar);
  await p.reload(); await p.waitForFunction(() => window.CUMI && CUMI.ble.state === 'live', null, { timeout: 8000 });   // app dimatikan iPadOS, lalu dibuka lagi
  await p.click('[data-tab=kokpit]'); await p.waitForTimeout(1200); A.match(await p.innerText('#tripbar'), /[67] m/, 'perjalanan berlanjut setelah app dibuka ulang');
  await ev(() => { MOCK.car.on = false; MOCK.t = JSON.parse(MOCK.J.text.trim().split('\n').pop()).t + 500; MOCK.fast(130); }); await p.waitForTimeout(600);
  const T = await ev(() => CUMI.trips); A.equal(T.length, 1); A.ok(Math.abs(T[0].sec - 420) < 12, 'durasi ' + T[0].sec); A.ok(T[0].km > 4); console.log('perjalanan', T[0].km, 'km', T[0].sec, 'dtk', T[0].a.verdict, T[0].a.score);
  await p.click('[data-tab=perjalanan]'); await p.waitForSelector('#ch .ch'); await ev(() => { MOCK.car.on = true; }); await p.click('[data-tab=kesehatan]'); await p.click('#hc'); await p.waitForSelector('text=P0401'); await p.click('[data-tab=setelan]'); await p.click('[data-a=blocks]'); await p.waitForSelector('text=2101');
  await p.fill('#cn', 'VGT Toyota'); await p.fill('#cc', '2101'); await p.fill('#cr', 'A/2.55'); await p.selectOption('#ct', 'vgt'); await p.click('#cf button'); await p.waitForTimeout(600); A.ok((await ev(() => MOCK.plan.polls)).some((x) => x.c === '2101' && x.h === '7E0'));
  await p.fill('#cn', 'x'); await p.fill('#cc', '2E01'); await p.fill('#cr', 'A'); await p.click('#cf button'); A.match(await p.innerText('#ce'), /Hanya perintah baca/);
  A.deepEqual(errs, []); await p.click('[data-tab=mesin]'); await ev(() => MOCK.fast(20)); await p.waitForTimeout(1200); A.match(await p.innerText('.cy[data-c="3"]'), /misfire/);
  await ev(() => { CUMI.set.timer = 2; MOCK.car.park = true; MOCK.car.v = 0; MOCK.car.step(8); window.iv = setInterval(() => MOCK.fast(0.25, 0.25), 250); }); await p.waitForTimeout(700); await p.click('[data-tab=kokpit]'); await p.click('#ttb'); await p.waitForSelector('#tt.selesai', { timeout: 6000 }); await p.waitForTimeout(300); const calls = await ev(() => MOCK.calls); A.ok(calls.includes('timer.start') && calls.includes('alarm'));
  await ev(() => { MOCK.car.on = false; }); await p.waitForSelector('#tt.mati', { timeout: 6000 }); await ev(() => clearInterval(iv));
  if (droid) { await p.click('[data-tab=setelan]'); A.match(await p.innerText('#setelan'), /akses notifikasi/); }
  A.deepEqual(errs, []); console.log('JEMBATAN', droid ? 'ANDROID' : 'IPAD', 'LOLOS'); await b.close();
};
go(false).then(() => go(true)).catch((e) => { console.error('GAGAL', e.message); process.exit(1); });
