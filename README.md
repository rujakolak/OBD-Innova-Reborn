# Cumi Darat

Dasbor OBD untuk iPad dan Android, dibuat untuk Toyota Innova diesel 2GD-FTV dan scanner Vgate iCar Pro BLE 4.0. Idenya berangkat dari [CAR-OBD-Dashboard-AI](https://github.com/navyansh1/CAR-OBD-Dashboard-AI); kodenya ditulis baru karena proyek itu khusus Mac.

App ini hanya membaca. Perintah hapus kode, tulis, dan kontrol ditolak di dua lapis (`web/js/pid.js` dan `ElmEngine.swift`).

## Memasang di Android

1. Pindahkan `CumiDarat.apk` ke HP atau tablet (Android 8 ke atas), lalu ketuk untuk memasang. Izinkan pemasangan dari sumber ini kalau diminta.
2. Play Protect bisa memberi peringatan karena app ini tidak berasal dari Play Store dan dibuat dengan SDK lama. Pilih tetap pasang kalau kamu setuju.
3. Buka app, izinkan **Lokasi** (dibutuhkan Android untuk mencari scanner Bluetooth dan merekam rute). Nyalakan juga lokasi perangkat.
4. Supaya judul lagu Spotify atau YouTube Music tampil: **Setelan › Buka izin akses notifikasi**, aktifkan Cumi Darat. Tombol putar bekerja tanpa izin ini.

Membuat ulang APK: `./android/build.sh`. Simpan `android/cumidarat.jks`; pembaruan harus ditandatangani dengan kunci yang sama, kalau tidak app lama harus dihapus dulu. Jangan unggah kunci itu ke repo publik.

## Memasang di iPad dari Windows

1. Buat repo baru di GitHub, lalu unggah seluruh isi folder ini. Pastikan folder `.github` ikut terunggah.
2. Buka tab **Actions**, pilih **Buat aplikasi**, tunggu sampai centang hijau. Unduh hasilnya (**CumiDarat**) dan ekstrak. Isinya `CumiDarat.ipa`.
3. Di PC, pasang [Sideloadly](https://sideloadly.io) dan iTunes versi situs Apple (bukan Microsoft Store).
4. Sambungkan iPad lewat kabel, seret `CumiDarat.ipa` ke Sideloadly, isi Apple ID, tekan **Start**.
5. Di iPad: **Pengaturan › Privasi & Keamanan › Mode Pengembang** dinyalakan, lalu **Umum › VPN & Manajemen Perangkat** percayai Apple ID-mu.

Dengan Apple ID gratis, app berlaku 7 hari lalu perlu dipasang ulang dari Sideloadly (data tetap ada selama app tidak dihapus). Akun Apple Developer berbayar memperpanjangnya jadi satu tahun.

## Pertama kali di mobil

1. Colok scanner, kunci kontak ON. **Jangan** pasangkan scanner dari menu Bluetooth iPad.
2. Buka Cumi Darat, **Setelan › Hubungkan scanner**, pilih `IOS-Vlink`.
3. Lihat bagian **Sumber parameter turbo dan solar**. Di situ tertulis PID mana yang benar-benar dijawab ECU-mu.
4. Lakukan itu saat mobil berhenti.

## Dari mana angkanya

| Parameter | Urutan sumber |
|---|---|
| Boost pressure | PID 70 (sensor boost) → PID 87 (MAP presisi) → PID 0B (MAP) dikurangi tekanan udara luar PID 33 |
| Turbo gate position | PID 71 posisi aktual → PID 71 perintah ECU → PID kustom |
| EGR position | PID 69 posisi aktual → PID 69 perintah → PID 2C → PID kustom |
| Laju solar | PID 5E → PID 9D → dihitung dari torsi atau beban mesin × rpm |

Kalau ECU tidak menjawab PID 71 atau 69, pakai **Setelan › Baca blok khusus Toyota**. Baca sekali saat langsam, sekali saat gas ditahan (parkir, rem tangan aktif), lalu daftarkan byte yang bergerak sebagai PID kustom.

## Cara evaluasi menilai

* **Irit/Normal/Boros**: km/L dibanding patokan pada kecepatan lalu lintas yang sama. Irit ≥ 105%, boros < 90%. Titik patokan: 12,2 km/L dalam kota, 15,7 luar kota, 18 tol. Di bawah 15 km/jam dan di atas 100 km/jam memakai asumsi.
* **Rem mendadak**: perlambatan di atas 2,3 m/s². Solar terbuang = separuh energi gerak yang hilang.
* **Akselerasi keras**: di atas 1,9 m/s², dihitung 15% solar ekstra (asumsi).
* **Kecepatan**: tambahan hambatan udara di atas 100 km/jam dibanding 90 km/jam.
* **Diam**: solar setelah berhenti lebih dari 60 detik.
* **Putaran tinggi**: di atas 2.700 rpm, dihitung 8% solar ekstra (asumsi).

Semua rumus ada di `web/js/coach.js`. Kalibrasi dengan struk isi penuh di Setelan supaya liternya sesuai mobilmu.

## Misfire per silinder

Diambil dari mode 06 (MID A2–A5) kalau ECU menyediakannya. Banyak diesel tidak melaporkannya; di mobil seperti itu kartunya tertulis "tidak dilaporkan ECU". Kode P0300–P0304 tetap terbaca di Kesehatan, dan nilai koreksi injektor per silinder bisa didaftarkan lewat PID kustom. Animasi piston diperlambat dan mengikuti rpm, bukan rekaman posisi piston sebenarnya.

## Turbo timer

Menghitung mundur (bawaan 1 menit) saat mesin langsam, berhenti menghitung kalau gas diinjak, batal kalau mobil jalan, lalu membunyikan alarm. **App tidak mematikan mesin**: scanner OBD tidak punya jalur untuk itu dan app ini hanya membaca. Mati otomatis membutuhkan modul turbo timer fisik di kelistrikan kunci kontak, dipasang bengkel.

## Mesin ready

Penanda di samping tombol turbo timer: merah kalau suhu mesin 40 °C atau kurang, hijau kalau di atasnya. Ambangnya `READY_C` di `web/js/app.js`.

## Batasan iPadOS

* **Google Maps** tampil sebagai versi web di dalam app. Panduan suara belok demi belok tidak tersedia di versi web, jadi tombol **Navigasi suara** membuka app Google Maps. Perekaman tetap jalan.
* **Spotify dan YouTube Music** tetap berbunyi di belakang, tapi judul dan tombolnya tidak bisa diakses app lain. Kendali penuh tersedia untuk Apple Music dan file lokal.
* **iPad Wi-Fi** tidak punya GPS dan butuh hotspot untuk peta. Data mesin tetap terekam tanpa keduanya.

## Isi proyek

| Folder | Isi |
|---|---|
| `web/` | Antarmuka, decoder PID, perekam, evaluasi, mode demo |
| `ios/` | Bluetooth, GPS, peta, musik, berkas (Swift, iPadOS 16+) |
| `android/` | Versi Android (Java) dan skrip pembuat APK |
| `test/` | `node --test test/core.test.js`, `test/java`, `test/swift/main.swift`, `test/native-bridge.js` |

Jangan mengoperasikan app sambil menyetir.
