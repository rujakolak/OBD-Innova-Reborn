/* Cumi Darat — daftar parameter, decoder PID, dan parser jawaban ELM327.
   Hanya membaca (mode 01, 03, 07, 09, 0A, 21, 22). Tidak ada perintah tulis/hapus. */
(function (root) {
  'use strict';

  const pct = (x) => (x * 100) / 255;
  const u16 = (d, i) => d[i] * 256 + d[i + 1];
  const s16 = (d, i) => { const v = u16(d, i); return v > 32767 ? v - 65536 : v; };
  const bit = (b, n) => (b >> n) & 1;

  /* Panjang data (byte) tiap PID mode 01. Wajib tepat, karena beberapa PID
     dikirim balik ECU dalam satu jawaban panjang tanpa pemisah. */
  const PIDS = {
    '00': { len: 4 }, '20': { len: 4 }, '40': { len: 4 }, '60': { len: 4 }, '80': { len: 4 }, 'A0': { len: 4 },
    '01': { len: 4, dec: (d) => ({ mil: bit(d[0], 7), dtcCount: d[0] & 0x7f }) },
    '04': { len: 1, dec: (d) => ({ load: pct(d[0]) }) },
    '05': { len: 1, dec: (d) => ({ coolant: d[0] - 40 }) },
    '0B': { len: 1, dec: (d) => ({ map0B: d[0] }) },
    '0C': { len: 2, dec: (d) => ({ rpm: u16(d, 0) / 4 }) },
    '0D': { len: 1, dec: (d) => ({ speed: d[0] }) },
    '0F': { len: 1, dec: (d) => ({ iat: d[0] - 40 }) },
    '10': { len: 2, dec: (d) => ({ maf: u16(d, 0) / 100 }) },
    '11': { len: 1, dec: (d) => ({ throttle: pct(d[0]) }) },
    '1C': { len: 1 },
    '1F': { len: 2, dec: (d) => ({ runtime: u16(d, 0) }) },
    '21': { len: 2, dec: (d) => ({ milKm: u16(d, 0) }) },
    '23': { len: 2, dec: (d) => ({ rail: (u16(d, 0) * 10) / 1000 }) },
    '24': { len: 4, dec: (d) => ({ lambda: u16(d, 0) / 32768 }) },
    '2C': { len: 1, dec: (d) => ({ egrCmd2C: pct(d[0]) }) },
    '2D': { len: 1, dec: (d) => ({ egrErr: ((d[0] - 128) * 100) / 128 }) },
    '2F': { len: 1, dec: (d) => ({ fuelLevel: pct(d[0]) }) },
    '30': { len: 1, dec: (d) => ({ warmups: d[0] }) },
    '31': { len: 2, dec: (d) => ({ clrKm: u16(d, 0) }) },
    '33': { len: 1, dec: (d) => ({ baro: d[0] }) },
    '34': { len: 4, dec: (d) => ({ lambda: u16(d, 0) / 32768 }) },
    '42': { len: 2, dec: (d) => ({ volt: u16(d, 0) / 1000 }) },
    '43': { len: 2, dec: (d) => ({ absLoad: (u16(d, 0) * 100) / 255 }) },
    '44': { len: 2, dec: (d) => ({ lambdaCmd: u16(d, 0) / 32768 }) },
    '45': { len: 1, dec: (d) => ({ throttleRel: pct(d[0]) }) },
    '46': { len: 1, dec: (d) => ({ ambient: d[0] - 40 }) },
    '49': { len: 1, dec: (d) => ({ pedal: pct(d[0]) }) },
    '4A': { len: 1, dec: (d) => ({ pedalE: pct(d[0]) }) },
    '4C': { len: 1, dec: (d) => ({ throttleCmd: pct(d[0]) }) },
    /* 4F byte D: skala penuh sensor MAP (×10 kPa). Kalau ≠ 0, PID 0B diskalakan ulang. */
    '4F': { len: 4, dec: (d) => ({ mapFull: d[3] ? d[3] * 10 : 255 }) },
    '51': { len: 1 },
    '59': { len: 2, dec: (d) => ({ rail: (u16(d, 0) * 10) / 1000 }) },
    '5A': { len: 1, dec: (d) => ({ pedalRel: pct(d[0]) }) },
    '5C': { len: 1, dec: (d) => ({ oil: d[0] - 40 }) },
    '5D': { len: 2, dec: (d) => ({ injTiming: u16(d, 0) / 128 - 210 }) },
    '5E': { len: 2, dec: (d) => ({ lphEcu: u16(d, 0) / 20 }) },
    '61': { len: 1, dec: (d) => ({ torqueDem: d[0] - 125 }) },
    '62': { len: 1, dec: (d) => ({ torquePct: d[0] - 125 }) },
    '63': { len: 2, dec: (d) => ({ torqueRef: u16(d, 0) }) },
    '66': { len: 5, dec: (d) => (bit(d[0], 0) ? { maf: u16(d, 1) / 32 } : {}) },
    /* 69: A=bit dukungan, B=perintah EGR A, C=posisi aktual EGR A, D=selisih */
    '69': { len: 7, dec: (d) => {
      const o = {};
      if (bit(d[0], 0)) o.egrCmd = pct(d[1]);
      if (bit(d[0], 1)) o.egr = pct(d[2]);
      if (bit(d[0], 2)) o.egrErr = ((d[3] - 128) * 100) / 128;
      return o;
    } },
    '6A': { len: 5, dec: (d) => (bit(d[0], 1) ? { intakeFlap: pct(d[2]) } : {}) },
    '6B': { len: 5, dec: (d) => (bit(d[0], 0) ? { egrTemp: d[1] - 40 } : {}) },
    '6D': { len: 11, dec: (d) => {
      const o = {};
      if (bit(d[0], 0)) o.railCmd = u16(d, 1) / 100;
      if (bit(d[0], 1)) o.rail = u16(d, 3) / 100;
      return o;
    } },
    /* 70: A=bit dukungan, B:C=target boost A, D:E=boost aktual A (kPa absolut, ÷32) */
    '70': { len: 10, dec: (d) => {
      const o = {};
      if (bit(d[0], 0)) o.boostCmdAbs = u16(d, 1) / 32;
      if (bit(d[0], 1)) o.boostAbs = u16(d, 3) / 32;
      return o;
    } },
    /* 71: A=bit dukungan, B=perintah VGT A, C=posisi aktual VGT A */
    '71': { len: 6, dec: (d) => {
      const o = {};
      if (bit(d[0], 0)) o.vgtCmd = pct(d[1]);
      if (bit(d[0], 1)) o.vgt = pct(d[2]);
      return o;
    } },
    '73': { len: 5, dec: (d) => (bit(d[0], 0) ? { exhPress: u16(d, 1) / 100 } : {}) },
    '74': { len: 5, dec: (d) => (bit(d[0], 0) ? { turboRpm: u16(d, 1) * 10 } : {}) },
    '77': { len: 5, dec: (d) => (bit(d[0], 0) ? { cact: d[1] - 40 } : {}) },
    '78': { len: 9, dec: (d) => {
      for (let i = 0; i < 4; i++) if (bit(d[0], i)) return { egt: u16(d, 1 + i * 2) / 10 - 40 };
      return {};
    } },
    '7A': { len: 7, dec: (d) => (bit(d[0], 0) ? { dpfDp: s16(d, 1) / 100 } : {}) },
    '7C': { len: 9, dec: (d) => (bit(d[0], 0) ? { dpfTemp: u16(d, 1) / 10 - 40 } : {}) },
    '87': { len: 5, dec: (d) => (bit(d[0], 0) ? { map87: u16(d, 1) / 32 } : {}) },
    '9D': { len: 4, dec: (d) => ({ gpsFuel: u16(d, 0) / 50 }) },
    'A4': { len: 4, dec: (d) => (bit(d[0], 0) ? { gear: d[1] >> 4 } : {}) },
    'A6': { len: 4, dec: (d) => ({ odo: (d[0] * 16777216 + d[1] * 65536 + d[2] * 256 + d[3]) / 10 }) },
  };

  /* Kecepatan baca: cepat dibaca tiap putaran, sedang tiap ±2 dtk, lambat tiap ±15 dtk. */
  const FAST = ['0C', '0D', '04', '0B', '70', '71', '69', '49', '5E'];
  const MID = ['10', '66', '23', '6D', '11', '2C', '62', '61', '87', '9D', '34', '24', '44', '5A', '78', '6A', '74', 'A4'];
  const SLOW = ['05', '0F', '33', '42', '46', '2F', '5C', '63', '6B', '73', '77', '7A', '7C', '01', '1F', '21', '30', '31', '4F', 'A6', '2D', '45', '4C', '59', '5D'];

  const hex = (s) => { const o = []; for (let i = 0; i + 1 < s.length; i += 2) o.push(parseInt(s.substr(i, 2), 16)); return o; };
  const toHex = (a) => a.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join('');

  /* Jawaban ELM (spasi mati, header mati) → daftar pesan utuh dalam hex.
     Menangani jawaban sebaris dan jawaban ISO-TP multi-baris ("014 / 0:.. / 1:.."). */
  function messages(raw) {
    const lines = String(raw).toUpperCase().split(/[\r\n>]+/).map((s) => s.replace(/\s+/g, '')).filter(Boolean);
    const out = []; let want = 0, buf = '';
    const flush = () => { if (buf) out.push(want ? buf.slice(0, want * 2) : buf); buf = ''; want = 0; };
    for (const l of lines) {
      let m;
      if (/^[0-9A-F]{3}$/.test(l)) { flush(); want = parseInt(l, 16); }
      else if ((m = /^([0-9A-F]):([0-9A-F]*)$/.exec(l))) { if (m[1] === '0' && buf) flush(); buf += m[2]; }
      else if (/^([0-9A-F]{2})+$/.test(l)) { flush(); out.push(l); }
    }
    flush();
    return out;
  }

  const ERR = /NO ?DATA|UNABLE|ERROR|STOPPED|\?|BUS|CAN ?ER|FB ?ERR|LV ?RESET|ACT ?ALERT/i;
  const isError = (raw) => ERR.test(raw) || !String(raw).replace(/[\s>]/g, '');

  /* Uraikan satu pesan mode 01 yang bisa memuat beberapa PID. */
  function splitMode01(msg) {
    const b = hex(msg); const out = [];
    if (b[0] !== 0x41) return out;
    let i = 1;
    while (i < b.length) {
      const id = toHex([b[i]]); const p = PIDS[id];
      if (!p || i + 1 + p.len > b.length) break;
      out.push({ id, data: b.slice(i + 1, i + 1 + p.len) });
      i += 1 + p.len;
    }
    return out;
  }

  /* Rumus PID kustom gaya Torque: A..Z = byte data, operator + - * / ( ) & | dan angka. */
  function compileFormula(src) {
    const s = String(src).toUpperCase().replace(/,/g, '.').replace(/\s+/g, '');
    if (!s || !/^[A-Z0-9.+\-*/()&|]+$/.test(s)) throw new Error('Rumus hanya boleh berisi huruf A–Z, angka, dan + - * / ( )');
    const tok = s.match(/[A-Z]+|\d+\.?\d*|\.\d+|[+\-*/()&|]/g) || [];
    if (tok.join('') !== s) throw new Error('Rumus tidak terbaca');
    let i = 0;
    const PREC = { '|': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4 };
    const atom = () => {
      const t = tok[i++];
      if (t === undefined) throw new Error('Rumus belum lengkap');
      if (t === '(') { const e = expr(0); if (tok[i++] !== ')') throw new Error('Kurung belum ditutup'); return e; }
      if (t === '-') { const e = atom(); return (d) => -e(d); }
      if (/^[A-Z]$/.test(t)) { const n = t.charCodeAt(0) - 65; return (d) => { if (n >= d.length) throw new Error('Byte ' + t + ' tidak ada'); return d[n]; }; }
      if (/^[\d.]/.test(t)) { const v = parseFloat(t); return () => v; }
      throw new Error('Rumus salah di "' + t + '"');
    };
    const expr = (min) => {
      let l = atom();
      while (i < tok.length && PREC[tok[i]] > min) {
        const op = tok[i++], a = l, b = expr(PREC[op]);
        l = op === '+' ? (d) => a(d) + b(d) : op === '-' ? (d) => a(d) - b(d) : op === '*' ? (d) => a(d) * b(d)
          : op === '/' ? (d) => a(d) / b(d) : op === '&' ? (d) => a(d) & b(d) : (d) => a(d) | b(d);
      }
      return l;
    };
    const f = expr(0);
    if (i !== tok.length) throw new Error('Rumus salah di "' + tok[i] + '"');
    return f;
  }

  /* Perintah yang boleh dikirim: hanya baca. 04 (hapus kode), 2E/2F/31 dst. selalu ditolak. */
  function isReadOnly(cmd) {
    const c = String(cmd).toUpperCase().replace(/\s+/g, '');
    if (/^AT/.test(c)) return /^AT(I|@1|RV|DP|DPN|SH[0-9A-F]{3}|CRA([0-9A-F]{3})?|AR|Z|E0|L0|S0|H0|AT[012]|SP[0-9A-C]|SPA[0-9A-C]|ST[0-9A-F]{2}|CAF1|CFC1)$/.test(c);
    return /^(01|02|06|09|21|22|1A)[0-9A-F]+$/.test(c) || /^(03|07|0A)$/.test(c);
  }

  /* Kode masalah dari mode 03/07/0A (CAN: byte kedua = jumlah kode). */
  function parseDtc(raw, mode) {
    const head = (0x40 + parseInt(mode, 16)).toString(16).toUpperCase(); const out = [];
    for (const m of messages(raw)) {
      if (!m.startsWith(head)) continue;
      const b = hex(m).slice(1); const list = b.length % 2 ? b.slice(1) : b;
      for (let i = 0; i + 1 < list.length; i += 2) {
        if (!list[i] && !list[i + 1]) continue;
        out.push('PCBU'[list[i] >> 6] + ((list[i] >> 4) & 3) + (list[i] & 15).toString(16).toUpperCase() + toHex([list[i + 1]]));
      }
    }
    return [...new Set(out)];
  }

  function parseVin(raw) {
    const m = messages(raw).find((x) => x.startsWith('4902'));
    if (!m) return null;
    const s = hex(m.slice(4)).filter((c) => c > 31 && c < 127).map((c) => String.fromCharCode(c)).join('');
    return s.slice(-17) || null;
  }

  /* Mode 06 di CAN: 46 lalu blok 9 byte (MID, TID, satuan, nilai, min, max).
     MID A2..A5 = silinder 1..4. TID 0B = rata-rata 10 perjalanan, 0C = perjalanan ini. */
  function parseMisfire(raw) {
    const out = {};
    for (const m of messages(raw)) {
      if (!m.startsWith('46')) continue; const b = hex(m.slice(2));
      for (let i = 0; i + 9 <= b.length; i += 9) { const c = b[i] - 0xa1; if (c < 1 || c > 8 || b[i + 2] !== 0x24) continue; const o = (out[c] = out[c] || {}); if (b[i + 1] === 0x0b) o.avg = u16(b, i + 3); if (b[i + 1] === 0x0c) o.now = u16(b, i + 3); }
    }
    return out;
  }

  /* Bit dukungan PID → daftar id. */
  function supported(base, data) {
    const out = []; const b0 = parseInt(base, 16);
    for (let i = 0; i < 32; i++) if ((data[i >> 3] >> (7 - (i % 8))) & 1) out.push(toHex([b0 + i + 1]));
    return out;
  }

  const DTC = {
    P0087: 'Tekanan bahan bakar di rel terlalu rendah', P0088: 'Tekanan bahan bakar di rel terlalu tinggi',
    P0093: 'Kebocoran besar sistem bahan bakar', P0101: 'Sensor aliran udara (MAF) di luar rentang',
    P0102: 'Sinyal sensor MAF rendah', P0103: 'Sinyal sensor MAF tinggi', P0117: 'Sinyal sensor suhu mesin rendah',
    P0118: 'Sinyal sensor suhu mesin tinggi', P0191: 'Sensor tekanan rel bahan bakar di luar rentang',
    P0234: 'Tekanan turbo berlebih (overboost)', P0299: 'Tekanan turbo kurang (underboost)',
    P0300: 'Misfire acak di beberapa silinder', P0301: 'Misfire silinder 1', P0302: 'Misfire silinder 2', P0303: 'Misfire silinder 3', P0304: 'Misfire silinder 4',
    P0335: 'Sensor posisi poros engkol bermasalah', P0400: 'Aliran EGR bermasalah',
    P0401: 'Aliran EGR kurang, sering karena kerak jelaga', P0402: 'Aliran EGR berlebih, katup mungkin macet terbuka',
    P0403: 'Rangkaian kontrol EGR bermasalah', P0405: 'Sinyal sensor posisi EGR rendah', P0406: 'Sinyal sensor posisi EGR tinggi',
    P0488: 'Kontrol posisi katup throttle/EGR di luar rentang', P0500: 'Sensor kecepatan kendaraan bermasalah',
    P0560: 'Tegangan sistem kelistrikan bermasalah', P0607: 'Performa modul kontrol mesin bermasalah',
    P1229: 'Sistem pompa bahan bakar bermasalah', P2002: 'Efisiensi filter partikulat di bawah batas',
    P2562: 'Sensor posisi kontrol turbo (nozzle) bermasalah', P2563: 'Sensor posisi kontrol turbo di luar rentang',
    P2564: 'Sinyal sensor posisi turbo rendah', P2565: 'Sinyal sensor posisi turbo tinggi',
  };

  const api = { PIDS, FAST, MID, SLOW, DTC, hex, toHex, messages, isError, splitMode01, compileFormula, isReadOnly, parseDtc, parseVin, parseMisfire, supported };
  if (typeof module !== 'undefined') module.exports = api; else root.PID = api;
})(typeof self !== 'undefined' ? self : this);
