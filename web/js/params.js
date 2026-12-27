/* Cumi Darat — nama, satuan, dan penjelasan tiap parameter.
   [kunci, nama, satuan, desimal, kelompok, kisaran wajar, penjelasan] */
(function (root) {
  const P = [
    ['rpm', 'Putaran mesin', 'rpm', 0, 'Putaran dan beban', 'Langsam hangat sekitar 750–850 rpm', 'Berapa kali poros engkol berputar tiap menit. Torsi puncak 2GD ada di 1.200–2.600 rpm.'],
    ['speed', 'Kecepatan', 'km/jam', 0, 'Putaran dan beban', '', 'Kecepatan dari komputer mesin. Biasanya sedikit lebih rendah daripada jarum spidometer.'],
    ['load', 'Beban mesin', '%', 0, 'Putaran dan beban', '15–30% saat langsam', 'Seberapa besar torsi yang dipakai dibanding torsi maksimum di putaran itu.'],
    ['accel', 'Pedal gas', '%', 0, 'Putaran dan beban', '', 'Seberapa dalam kaki kananmu menekan pedal.'],
    ['coolant', 'Suhu mesin', '°C', 0, 'Suhu', '80–95 °C saat sudah panas', 'Suhu cairan pendingin. Di atas 105 °C, menepi dan matikan mesin.'],
    ['oil', 'Suhu oli', '°C', 0, 'Suhu', '80–110 °C', 'Oli yang terlalu dingin atau terlalu panas kurang melindungi mesin dan turbo.'],
    ['egt', 'Suhu gas buang', '°C', 0, 'Suhu', '150–500 °C, naik saat menanjak', 'Panas gas buang. Nilai tinggi yang bertahan lama membebani turbo.'],
    ['iat', 'Suhu udara masuk', '°C', 0, 'Suhu', '10–30 °C di atas suhu luar', 'Udara yang lebih dingin lebih padat, tenaga jadi lebih baik.'],
    ['ambient', 'Suhu luar', '°C', 0, 'Suhu', '', 'Suhu udara di luar mobil menurut sensor.'],
    ['egrTemp', 'Suhu EGR', '°C', 0, 'Suhu', '', 'Suhu gas buang yang disirkulasikan kembali.'],
    ['cact', 'Suhu setelah intercooler', '°C', 0, 'Suhu', '', 'Suhu udara bertekanan setelah didinginkan intercooler.'],
    ['boost', 'Boost pressure', 'bar', 2, 'Turbo dan EGR', '0 saat langsam, bisa di atas 1 bar saat beban penuh', 'Tekanan udara dari turbo di atas tekanan luar. Kalau jauh di bawah target saat digas, curigai kebocoran selang atau nozzle turbo macet.'],
    ['boostTarget', 'Target boost', 'bar', 2, 'Turbo dan EGR', '', 'Tekanan yang diminta komputer mesin. Selisih besar dengan boost aktual adalah gejala masalah turbo.'],
    ['vgtPos', 'Turbo gate position', '%', 0, 'Turbo dan EGR', 'Berubah halus mengikuti gas', 'Posisi sudu nozzle turbo (VNT). 2GD memakai nozzle variabel, bukan wastegate. Arah 0–100% mengikuti definisi ECU. Posisi yang diam terus menandakan sudu macet.'],
    ['egrPos', 'EGR position', '%', 0, 'Turbo dan EGR', 'Terbuka saat santai, menutup saat gas penuh', 'Bukaan katup EGR yang memasukkan sebagian gas buang kembali ke mesin. Kalau tidak pernah menutup, tenaga hilang dan asap hitam bertambah.'],
    ['egrErr', 'Selisih EGR', '%', 0, 'Turbo dan EGR', 'Mendekati 0', 'Beda antara posisi EGR yang diminta dan yang terjadi. Selisih besar yang menetap biasanya karena kerak jelaga.'],
    ['turboRpm', 'Putaran turbo', 'rpm', 0, 'Turbo dan EGR', '', 'Kecepatan putar turbin.'],
    ['baro', 'Tekanan udara luar', 'kPa', 0, 'Turbo dan EGR', '±101 kPa di pesisir', 'Dipakai untuk menghitung boost. Turun saat naik gunung.'],
    ['maf', 'Aliran udara', 'g/dtk', 1, 'Udara dan bahan bakar', '', 'Massa udara yang masuk mesin.'],
    ['rail', 'Tekanan rel solar', 'MPa', 0, 'Udara dan bahan bakar', '30–40 saat langsam, naik saat digas', 'Tekanan solar di common rail sebelum disemprotkan injektor.'],
    ['throttle', 'Katup udara masuk', '%', 0, 'Udara dan bahan bakar', '', 'Bukaan throttle. Di diesel katup ini membantu EGR, bukan mengatur tenaga.'],
    ['lph', 'Laju solar', 'L/jam', 1, 'Udara dan bahan bakar', '0,5–1 saat langsam', 'Solar yang dipakai tiap jam. Sumbernya tertulis di kartu ini.'],
    ['kml', 'Konsumsi sesaat', 'km/L', 1, 'Udara dan bahan bakar', '', 'Jarak per liter pada detik ini. Dibatasi 60 saat meluncur tanpa solar.'],
    ['fuelLevel', 'Isi tangki', '%', 0, 'Udara dan bahan bakar', '', 'Perkiraan isi tangki dari pelampung.'],
    ['injTiming', 'Waktu injeksi', '°', 1, 'Udara dan bahan bakar', '', 'Kapan solar disemprotkan terhadap posisi piston.'],
    ['dpfDp', 'Beda tekanan DPF', 'kPa', 2, 'Udara dan bahan bakar', '', 'Hanya untuk mobil yang memakai filter partikulat.'],
    ['volt', 'Tegangan aki', 'V', 1, 'Lainnya', '13,5–14,7 V saat mesin hidup', 'Di bawah 13 V saat mesin menyala berarti pengisian lemah.'],
    ['runtime', 'Lama mesin menyala', 'dtk', 0, 'Lainnya', '', 'Sejak mesin terakhir dihidupkan.'],
    ['odo', 'Odometer', 'km', 0, 'Lainnya', '', 'Jarak total menurut ECU.'],
  ];
  root.PARAMS = P.map(([k, name, unit, dig, group, normal, info]) => ({ k, name, unit, dig, group, normal, info }));
  root.PARAM = Object.fromEntries(root.PARAMS.map((p) => [p.k, p]));
})(self);
