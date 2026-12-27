/* Cumi Darat — sesi ELM327: inisialisasi, deteksi PID yang didukung mobil, susunan polling.
   `link.exec(cmd)` mengirim satu perintah dan mengembalikan jawaban mentah. */
(function (root) {
  'use strict';
  const PID = typeof module !== 'undefined' ? require('./pid.js') : root.PID;

  const INIT = ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0'];
  /* 7DF = alamat siaran OBD; hanya jawaban ECU mesin (7E8) yang diterima supaya
     komputer transmisi tidak ikut menjawab dan mengacaukan pembacaan gabungan. */
  const HEAD = ['ATSH7DF', 'ATCRA7E8'];

  async function discover(link, log) {
    const say = log || (() => {});
    say('Menyiapkan scanner');
    await link.exec('ATZ', 4000).catch(() => '');
    for (const c of INIT) await link.exec(c);
    const adapter = (await link.exec('ATI')).replace(/[\r\n>]+/g, ' ').trim();
    say('Memanggil komputer mesin');
    const first = await link.exec('0100', 12000);
    if (PID.isError(first)) throw new Error('Komputer mesin belum menjawab. Pastikan kunci kontak ON lalu coba lagi.');
    const proto = (await link.exec('ATDPN')).replace(/[^0-9A-C]/gi, '').slice(-1);
    const can = '6789'.includes(proto);
    const head = proto === '6' || proto === '8' ? HEAD : [];
    for (const c of head) await link.exec(c);
    const sup = new Set();
    for (const base of ['00', '20', '40', '60', '80', 'A0']) {
      if (base !== '00' && !sup.has(base)) break;
      const r = await link.exec('01' + base, 5000);
      const p = PID.messages(r).flatMap(PID.splitMode01).find((x) => x.id === base);
      if (!p) break;
      PID.supported(base, p.data).forEach((x) => sup.add(x));
    }
    const mis = [];
    if (can) { const m = PID.messages(await link.exec('06A0', 3000)).find((x) => x.startsWith('46A0')); if (m) PID.supported('A0', PID.hex(m.slice(4)).concat([0, 0, 0, 0])).forEach((x) => { if (/^A[2-5]$/.test(x)) mis.push('06' + x); }); }
    say(sup.size + ' parameter ditemukan');
    return { adapter, proto, can, head, pids: [...sup], mis };
  }

  /* Susun perintah polling. Di CAN sampai 6 PID digabung dalam satu permintaan. */
  function plan(info, custom) {
    const has = (x) => info.pids.includes(x) && PID.PIDS[x] && PID.PIDS[x].dec;
    const sel = (l) => l.filter(has);
    let fast = sel(PID.FAST);
    /* 0B tidak perlu cepat kalau sensor boost khusus tersedia */
    let mid = sel(PID.MID), slow = sel(PID.SLOW);
    const pack = (l) => {
      if (!info.can) return l.map((x) => '01' + x);
      const o = []; for (let i = 0; i < l.length; i += 6) o.push('01' + l.slice(i, i + 6).join('')); return o;
    };
    const polls = [
      ...pack(fast).map((c) => ({ c, ms: 0 })), ...pack(mid).map((c) => ({ c, ms: 2000 })),
      ...pack(slow).map((c) => ({ c, ms: 15000 })), ...(info.mis || []).map((c) => ({ c, ms: 5000 })), { c: 'ATRV', ms: 20000 },
    ];
    for (const x of custom || []) if (x.on !== false && PID.isReadOnly(x.cmd)) polls.push({ c: x.cmd, ms: x.ms || 1000, h: /^01/.test(x.cmd) ? undefined : (x.header || '7E0') });
    return { init: [...INIT, ...(info.proto ? ['ATSP' + info.proto] : []), ...info.head], base: info.head.length ? '7DF' : '', polls };
  }

  async function health(link) {
    const out = {};
    const r1 = await link.exec('0101'); const p = PID.messages(r1).flatMap(PID.splitMode01)[0];
    if (p) {
      const [a, b, c, d] = p.data; const diesel = (b >> 3) & 1;
      out.mil = a >> 7; out.count = a & 127;
      const names = diesel ? ['Katalis NMHC', 'NOx/SCR', null, 'Tekanan boost', null, 'Sensor gas buang', 'Filter partikulat', 'EGR/VVT']
        : ['Katalis', 'Katalis panas', 'EVAP', 'Udara sekunder', null, 'Sensor O2', 'Pemanas O2', 'EGR/VVT'];
      out.monitors = [['Pembakaran', b & 1, !((b >> 4) & 1)], ['Sistem bahan bakar', (b >> 1) & 1, !((b >> 5) & 1)], ['Komponen', (b >> 2) & 1, !((b >> 6) & 1)],
        ...names.map((nm, i) => [nm, (c >> i) & 1, !((d >> i) & 1)])].filter((x) => x[0] && x[1]).map((x) => ({ name: x[0], done: x[2] }));
    }
    for (const [k, m] of [['confirmed', '03'], ['pending', '07'], ['permanent', '0A']]) out[k] = PID.parseDtc(await link.exec(m, 6000), m);
    out.vin = PID.parseVin(await link.exec('0902', 6000));
    out.at = Date.now();
    return out;
  }

  /* Blok data khusus Toyota (mode 21): baca saja, dipakai untuk mencari byte VGT/EGR. */
  async function toyotaBlocks(link, log) {
    const out = [];
    await link.exec('ATSH7E0');
    try {
      const ids = new Set();
      const list = PID.messages(await link.exec('2100', 4000)).find((m) => m.startsWith('6100'));
      if (list) PID.supported('00', PID.hex(list.slice(4)).concat([0, 0, 0, 0])).forEach((x) => ids.add(x));
      else for (let i = 1; i <= 0x40; i++) ids.add(PID.toHex([i]));
      for (const id of ids) {
        if (log) log('Membaca blok 21 ' + id);
        const m = PID.messages(await link.exec('21' + id, 3000)).find((x) => x.startsWith('61' + id));
        if (m && m.length > 4) out.push({ cmd: '21' + id, data: m.slice(4) });
      }
    } finally { await link.exec('ATSH7DF'); }
    return out;
  }

  const api = { discover, plan, health, toyotaBlocks, INIT };
  if (typeof module !== 'undefined') module.exports = api; else root.ELM = api;
})(typeof self !== 'undefined' ? self : this);
