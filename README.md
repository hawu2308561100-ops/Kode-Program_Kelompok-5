# Demo Peramalan Permintaan Galon Isi Ulang

Demo interaktif peramalan penjualan air minum galon isi ulang menggunakan **Exponential Smoothing**. Aplikasi ini berjalan sepenuhnya di browser, tanpa server dan tanpa instalasi library.

Demo ini merupakan bagian dari Ujian Akhir Semester mata kuliah **Pemodelan dan Simulasi**, Program Studi Informatika, FMIPA Universitas Udayana (2026).

## Fitur

- **Empat model**: Holt-Winters aditif (tren + musiman), Holt linear (tren), Single Exponential Smoothing (level), dan naive musiman.
- **Parameter** alpha, beta, dan gamma dapat diatur dengan slider. Slider yang tidak dipakai model terpilih otomatis dinonaktifkan.
- **Grid search** untuk mencari parameter terbaik pada data latih (19 nilai per parameter).
- **Data sendiri**: tempel nilai satu per baris atau unggah CSV/TXT, lengkap dengan pengaturan bulan dan tahun awal.
- **Horizon ramalan** 1 hingga 12 bulan dan **skenario penyesuaian** ±30%.
- **Empat tab hasil**: grafik ramalan, komponen level/tren/musiman, residual, dan perbandingan semua model.
- **Evaluasi akurasi** dengan MAE, RMSE, dan MAPE pada enam bulan data uji terakhir.
- **Preferensi tersimpan** di `localStorage` browser. Jika penyimpanan diblokir, aplikasi tetap berjalan.

## Struktur Proyek

```
galon-forecast-demo/
├── index.html              # halaman utama (markup)
├── css/
│   └── style.css           # gaya tampilan, mendukung mode terang dan gelap
├── js/
│   ├── model.js            # inti model: Holt-Winters, Holt, SES, naive, metrik, grid search
│   └── app.js              # antarmuka: kontrol, grafik SVG, tabel, data sendiri
├── tests/
│   └── model.test.js       # pengujian unit (node:test)
├── data/
│   └── penjualan_galon_denpasar.csv   # data simulasi 36 bulan (referensi)
├── package.json
├── LICENSE
└── README.md
```

## Cara Menjalankan

### Opsi 1: Langsung di browser
Buka file `index.html` di browser modern (Chrome, Edge, Firefox, Safari).

### Opsi 2: Server lokal
Diperlukan jika ingin menguji dari alamat lokal yang sama dengan produksi:

```bash
npm start
# lalu buka http://localhost:8000
```

`npm start` menjalankan `python3 -m http.server`, jadi Python 3 harus terpasang.

## Pengujian

Pengujian menggunakan modul `node:test` bawaan Node.js (versi 18 ke atas), tanpa dependensi tambahan.

```bash
npm test
```

Tes memverifikasi nilai acuan dari laporan, di antaranya:

| Besaran | Nilai |
|---|---|
| Ramalan Januari 2026 (Holt-Winters, α 0,05; β 0,05; γ 0,55) | 4.078,48 galon |
| MAPE data uji Holt-Winters | 2,21% |
| Parameter terbaik grid search (data latih) | α 0,05; β 0,05; γ 0,55 |
| MAPE Holt linear / SES / naive musiman | 2,44% / 3,64% / 9,04% |

## Publikasi ke GitHub Pages

Karena `index.html` berada di folder utama, proyek ini dapat langsung dipublikasikan sebagai situs statis:

1. Buka repository di GitHub, lalu pilih **Settings → Pages**.
2. Pada bagian *Source*, pilih **Deploy from a branch**.
3. Pilih branch `main` dan folder `/ (root)`, lalu simpan.
4. Situs akan tersedia di `https://<username>.github.io/<nama-repo>/` setelah beberapa menit.

## Catatan Data

Data bawaan adalah **data simulasi** yang dibangkitkan dengan tren linear, musiman tetap, dan derau acak (seed 2026). Data ini bukan catatan penjualan nyata. Jika data nyata tersedia, gunakan fitur **Data sendiri**.

## Lisensi

Proyek ini dirilis di bawah lisensi MIT. Lihat berkas [LICENSE](LICENSE).

## Penulis

Jeremy Stevano Hawu (NIM 2308561100), Program Studi Informatika, Universitas Udayana.
