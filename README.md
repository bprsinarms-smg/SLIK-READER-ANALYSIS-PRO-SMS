# SLIK Reader & Analysis Pro — v1.1.0

Aplikasi web/PWA local-first untuk membaca PDF SLIK OJK berbasis teks, menyusun ringkasan, analisis Collection, serta mengekspor laporan lengkap ke Excel dan PDF.

## Fitur v1.1.0
- Membaca PDF multi-halaman dengan pemrosesan di browser.
- Membaca identitas dan metadata laporan.
- Membaca ringkasan fasilitas SLIK: plafon efektif, baki debet, kualitas terburuk, dan jumlah kreditur per kategori.
- Parser halaman fasilitas yang mengenali pelapor, cabang, baki debet, tanggal update, kualitas, jumlah hari tunggakan, akad, tanggal-tanggal kredit, plafon, realisasi, tunggakan pokok/bunga, denda, restrukturisasi, kondisi, dan keterangan.
- Membaca riwayat kualitas dan hari tunggakan bulanan jika tersedia pada halaman sumber.
- Dashboard dan daftar fasilitas.
- Analisis Collection untuk Kol 2–5, tunggakan, dan kondisi hapus buku.
- Pratinjau laporan eksekutif.
- Ekspor Excel dengan sheet: Ringkasan Eksekutif, Identitas & Data Pokok, Seluruh Fasilitas, Riwayat Kolektibilitas, Analisis Collection, Rekap per Pelapor, dan Audit Sumber.
- Ekspor PDF lengkap: ringkasan, data pokok, serta satu halaman rincian untuk setiap fasilitas.
- Penyimpanan lokal browser dan PWA.

## Ikon aplikasi
- Ikon PWA 192 × 192: `assets/icon-192.png`
- Ikon PWA 512 × 512: `assets/icon-512.png`
- Ikon iPhone/iPad: `assets/apple-touch-icon.png`
- Favicon browser: `assets/favicon-32.png`
- Gambar ikon dibuat dari artwork yang diberikan, tanpa mengubah desain aplikasi lainnya.

## Deploy ke GitHub Pages
1. Ekstrak ZIP.
2. Unggah seluruh isi folder ke root repository GitHub (index.html harus berada di root).
3. Buka Settings → Pages.
4. Pilih Deploy from a branch, branch `main`, folder `/ (root)`, lalu Save.
5. Tunggu deployment selesai dan buka URL GitHub Pages.

## Penggunaan
1. Buka aplikasi saat online agar PDF.js dan library ekspor termuat.
2. Pilih PDF SLIK berbasis teks (maksimum 30 MB).
3. Periksa ringkasan dan seluruh rincian hasil ekstraksi.
4. Buka Export Laporan untuk melihat pratinjau.
5. Unduh Excel atau PDF laporan lengkap.
6. Cocokkan angka dan status dengan PDF sumber sebelum digunakan.

## Privasi
- PDF diproses di browser; aplikasi tidak mengirim isi dokumen ke backend.
- Hasil tersimpan pada localStorage browser di perangkat yang sama.
- PDF sumber tidak disertakan di repository dan tidak diunggah otomatis.
- Jangan menyimpan PDF SLIK atau data debitur di repository GitHub.
- Gunakan hanya dokumen yang memang berwenang diakses. Batasi akses file ekspor karena berisi informasi rahasia.
- Hapus data lokal setelah selesai bila perangkat dipakai bersama.

## Validasi parser pada contoh layout
- Pengujian pengembangan dilakukan pada dokumen contoh 125 halaman dengan 123 halaman/rincian fasilitas yang terdeteksi.
- Jumlah fasilitas per kolektibilitas pada contoh uji: 121 Kol 1 dan 2 Kol 5.
- Agregat plafon dan baki debet dari 123 fasilitas cocok dengan angka ringkasan sumber pada contoh uji.
- File PDF contoh dan identitas debitur tidak disertakan dalam paket aplikasi.

## Batasan dan kontrol kualitas
- Parser dikalibrasi pada satu variasi layout SLIK OJK yang diuji. Variasi format, tabel yang berubah, PDF scan/gambar, file terenkripsi, atau perubahan template dapat menghasilkan nilai yang belum terbaca.
- OCR untuk PDF scan belum disertakan.
- Riwayat bulanan yang tidak muncul pada sumber akan ditampilkan kosong, bukan diasumsikan Kol 1.
- Angka ringkasan sumber dan hasil agregasi fasilitas ditampilkan terpisah agar dapat direkonsiliasi.
- Label/status pada SLIK mengikuti tanggal pelaporan; bukan posisi real-time.
- SLIK bukan blacklist dan bukan satu-satunya dasar keputusan.
- Hasil otomatis adalah alat bantu pemeriksaan, bukan keputusan kredit atau penagihan.

## Catatan upgrade dari versi 1.0.x
Setelah mengganti file pada GitHub, buka aplikasi lalu tekan Ctrl+F5. Jika hasil dokumen lama masih tampil, hapus dokumen lama dari menu Upload PDF SLIK dan unggah ulang PDF. Data yang tersimpan pada versi lama menggunakan parser lama dan tidak otomatis diperbarui.
