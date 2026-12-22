# DESIGN.md — Attendance System QR

Dokumen ini berisi arsitektur, konfigurasi utama, aturan bisnis, serta panduan UI/UX untuk aplikasi absensi karyawan berbasis **Progressive Web App (PWA)** milik **MMBC Tour & Travel** dan **KEDAI SKJ**.

---

## 1. Arsitektur & Teknologi
- **Hosting:** GitHub Pages (`attendancesystemqr.github.io/app/`)
- **Frontend:** Vanilla JavaScript (`index.html`, `app.js`, `admin-panel.js`), PWA (`manifest.json`, `sw.js`)
- **Backend & Database:** Supabase (PostgreSQL)
  - Project URL: `https://oghwpbdwszzmzahubzdb.supabase.co`
  - Storage Bucket: `selfie-absensi`
  - Tabel Utama: `attendance_logs`, `staff`, `app_users`

---

## 2. Daftar Cabang & Prefix ID
| Kode Cabang | Nama Tampilan (`CAPSUP_CABANG`) | Prefix (`PREFIX_CABANG`) |
| :--- | :--- | :--- |
| `MMBC-BGR` | MMBC BOGOR | `MMBC` |
| `MMBC-PDG` | MMBC PADANG | `PDG` |
| `SKJ` | KEDAI SKJ | `SKJ` |

---

## 3. Konfigurasi Global (`app.js`)
- **Kuota Cuti Awal:** `12` hari/tahun (`KUOTA_CUTI_AWAL`)
- **Uang Makan Harian:** `Rp35.000` (`UANG_MAKAN_HARIAN`)
- **Batas Ukuran Selfie:** Maksimal `2.5 MB` (`MAX_SELFIE_BYTES`)
- **Rentang Dropdown Bulan:** `2026-12` s/d `2027-12`
- **Admin Full Access:** `rifai`, `andri`, `esa` (`FULL_ACCESS_ADMINS`)
- **Storage Keys (Local Storage):**
  - Koreksi Admin: `abs_koreksi_admin_v1`
  - Hapus Admin: `abs_hapus_admin_v1`
  - Sesi Admin: `adm_sess_v1`
- **CS WhatsApp:** `6287870967674`

---

## 4. Aturan Bisnis & Validasi Absensi
1. **Peringatan Tidak Ada Scan (`tidakAdaScan`):**
   - Menandai karyawan yang wajib masuk tetapi belum melakukan scan dengan **border merah dan ikon tanda seru (`!`)**.
   - **Berlaku mulai:** `2027-01-01` (agar data Desember 2026 tidak ikut ter-flag merah).
   - **Pengecualian:** Cabang `SKJ` (`!isSkj`) dikecualikan dari peringatan ini.
2. **Aturan Cuti:**
   - Tidak diperbolehkan mengambil cuti pada hari **Rabu, Sabtu, dan Minggu**.
   - Maksimal cuti **2 kali per bulan**.
   - Pemberitahuan cuti wajib disampaikan ke **Kak Yernita** minimal H-1.
   - Kuota cuti cabang `SKJ` diset ke `0`.
3. **Verifikasi Check-in / Check-out:**
   - Check-in menggunakan selfie (maks 2.5 MB) yang disimpan di bucket `selfie-absensi` dan verifikasi jaringan Wi-Fi (MMBC Digital / Megavision).
   - Check-out menggunakan scan QR Code tanpa perlu mengambil selfie.
4. **Perhitungan Saldo Cuti & Telat (Desember 2026):**
   - Perhitungan otomatis dari `app.js` dimulai dari `2026-12-18` untuk menghindari pemotongan ganda dengan saldo awal.

---

## 5. Panduan UI & Komponen
- **Grid Cabang:** Menggunakan layout `grid-3` pada halaman utama dengan kartu berkelas `.klik-cabang`.
- **Format Hari & Bulan:** Menggunakan array Bahasa Indonesia (`HARI_ID` dan `BULAN_ID`).
- **PWA Assets:** Ikon aplikasi menggunakan `icon-192.png` dan `icon-512.png`.

---

## 6. Struktur File Repository
- `index.html` — Tampilan utama & layout kartu cabang
- `app.js` — Logika utama absensi, konfigurasi global, dan koneksi Supabase
- `admin-panel.js` — Logika dashboard admin, koreksi absen, dan audit log
- `manifest.json` — Konfigurasi instalasi PWA
- `sw.js` — Service Worker untuk caching & performa offline
- `DESIGN.md` — Dokumentasi desain dan aturan sistem (file ini)
