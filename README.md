# Campus Helpdesk System

Sistem pelaporan dan penanganan kerusakan fasilitas kampus dengan arsitektur **3-tier**:

| Tier | Teknologi | Lokasi |
|---|---|---|
| Tier 1 - Client | HTML5, Vanilla JavaScript (ES Modules), Tailwind CSS (CDN) | `frontend/` |
| Tier 2 - API | Laravel 13 REST API + Sanctum (Bearer Token), JSON-only | `backend/` |
| Tier 3 - Database | MySQL / MariaDB | `campus_helpdesk` |

Fitur inti: autentikasi berbasis peran (Pelapor/Teknisi), tiket dengan SLA per prioritas, audit trail permanen, dan **optimistic locking** (`version`) untuk mencegah *lost update* saat dua teknisi mengambil tiket yang sama.

---

## 1. Prasyarat

- PHP **8.2+** dengan ekstensi `pdo_mysql`, `mbstring`, `openssl` (proyek ini diuji pada PHP 8.5)
- Composer 2
- MySQL / MariaDB (XAMPP: jalankan **MySQL** dari XAMPP Control Panel)
- Python **3.10+** (hanya untuk skrip uji race condition, tanpa dependensi eksternal)
- Browser modern (Chrome/Edge/Firefox)

> Catatan: build PHP di mesin pengembangan ini tidak mengaktifkan `pdo_sqlite`, sehingga test suite Laravel memakai database MySQL `campus_helpdesk_test`.

---

## 2. Menjalankan Backend

```bash
cd backend
composer install

# Windows (PowerShell)
copy .env.example .env
# macOS/Linux
cp .env.example .env

php artisan key:generate
```

Sesuaikan koneksi database di `backend/.env`:

```dotenv
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=campus_helpdesk
DB_USERNAME=root
DB_PASSWORD=
```

Buat database (sekali saja) lalu jalankan migrasi + seeder:

```sql
CREATE DATABASE campus_helpdesk CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
php artisan migrate:fresh --seed
php artisan serve --host=127.0.0.1 --port=8000
```

API tersedia di `http://127.0.0.1:8000/api`. Cek cepat:

```bash
curl -H "Accept: application/json" http://127.0.0.1:8000/api/me
# -> 401 {"success":false,"message":"...","error_code":"UNAUTHENTICATED"}
```

### Menjalankan test backend

```bash
# buat database test sekali saja
# CREATE DATABASE campus_helpdesk_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

cd backend
php artisan test
```

---

## 3. Menjalankan Frontend

Frontend adalah file statis; **wajib disajikan lewat HTTP** (bukan `file://`) agar ES Modules dan CORS bekerja.

Opsi A - PHP built-in server (paling sederhana, dari root proyek):

```bash
php -S 127.0.0.1:5500 -t frontend
```

Opsi B - VS Code **Live Server** pada folder `frontend/` (port `5500`).

Buka: **http://127.0.0.1:5500/index.html**

Backend mengizinkan origin `http://127.0.0.1:5500`, `http://localhost:5500`, `http://127.0.0.1:3000`, dan `http://localhost:3000` (lihat `backend/.env` → `CORS_ALLOWED_ORIGINS`).

Jika backend berjalan di host/port lain, set base URL sebelum modul dimuat:

```html
<script>window.HELPDESK_API_BASE = 'http://localhost:8000/api';</script>
```

### Akun demo (password: `password`)

| Peran | Email | Dashboard |
|---|---|---|
| Pelapor | `pelapor@kampus.ac.id` | `pelapor.html` |
| Pelapor 2 | `pelapor2@kampus.ac.id` | `pelapor.html` |
| Teknisi 1 | `teknisi1@kampus.ac.id` | `teknisi.html` |
| Teknisi 2 | `teknisi2@kampus.ac.id` | `teknisi.html` |

Halaman login menyediakan tombol **Quick Login** yang mengisi kredensial otomatis dan mengarahkan sesuai `role` dari `/api/me`.

---

## 4. Uji Race Condition (Lost Update)

Skrip: **`tests/race_condition_test.py`** (Python standard library, tanpa `pip install`).

Prasyarat: backend berjalan dan tersedia minimal satu tiket berstatus `Open`. Kondisi paling bersih didapat dengan `php artisan migrate:fresh --seed`.

```bash
# dari root proyek
python tests/race_condition_test.py
```

Alur yang dijalankan skrip:

1. Login terpisah sebagai `teknisi1@kampus.ac.id` dan `teknisi2@kampus.ac.id` → dua Bearer Token.
2. `GET /api/tickets` → pilih tiket `Open` pertama (atau `--ticket-id N`).
3. Dua request `PATCH /api/tickets/{id}/status` (`status=In Progress`, `version` sama persis) ditembakkan **paralel** menggunakan `threading.Barrier` + `ThreadPoolExecutor`.
4. Status HTTP dan body JSON kedua response dicetak ke terminal.
5. Verifikasi otomatis terhadap database (langsung via client `mysql`) dan/atau API:
   - tepat **satu** response `200 OK` dan **satu** `409 Conflict`;
   - response `409` memiliki `error_code = STALE_TICKET_VERSION`;
   - `version` tiket naik **tepat +1** (tidak ada lost update);
   - `technician_id` konsisten dengan teknisi pemenang;
   - hanya **1 baris baru** di `ticket_audit_logs` (`Open → In Progress`, `version_after` benar, `actor_id` pemenang).

Contoh keluaran (ringkas):

```text
teknisi1@kampus.ac.id  ->  HTTP 409  (200.6 ms)
{ "success": false, "error_code": "STALE_TICKET_VERSION", ... }

teknisi2@kampus.ac.id  ->  HTTP 200  (108.7 ms)
{ "success": true, "data": { "status": "In Progress", "version": 2, ... } }

[PASS] Tepat satu request 200 OK dan satu request 409 Conflict
[PASS] Version tiket naik tepat +1 (tidak ada lost update)
[PASS] Hanya 1 baris audit log transisi baru
...
Hasil: 10/10 pemeriksaan lolos
```

### Opsi skrip

| Opsi | Fungsi |
|---|---|
| `--ticket-id N` | Pakai tiket tertentu (harus `Open`). Default: tiket `Open` pertama. |
| `--fresh` | Jalankan `php artisan migrate:fresh --seed` **sebelum** uji. |
| `--reset` | Kembalikan data demo ke kondisi seed **setelah** uji. |
| `--api-base URL` | Ganti base URL API (default `http://127.0.0.1:8000/api`). |
| `--no-db-check` | Lewati query database; verifikasi memakai `GET /api/tickets/{id}`. |

Contoh untuk demo presentasi (data selalu bersih):

```bash
python tests/race_condition_test.py --fresh --reset
```

Exit code: `0` semua lolos, `1` ada pemeriksaan gagal, `2` prasyarat gagal (login/tiket Open/server).

> **Catatan konkurensi:** `php artisan serve` berjalan sebagai server PHP single-thread, sehingga dua request bisa dieksekusi bergantian meski dikirim bersamaan. Jaminan anti-*lost update* tetap berasal dari *atomic conditional UPDATE* (`WHERE version = ?`) di database, dan skrip membuktikan kontraknya: satu pemenang, satu `409`, satu baris audit. Untuk eksekusi benar-benar paralel di sisi server, jalankan API di belakang Apache/Nginx, atau aktifkan `PHP_CLI_SERVER_WORKERS` di Linux/macOS.

---

## 5. Reset Data Demo

```bash
cd backend
php artisan migrate:fresh --seed
```

Data awal: 3 tiket (`TKT-2026-0001` Open/Critical/v1, `0002` In Progress/v2, `0003` Resolved/v3).

---

## 6. Struktur Proyek

```text
Heldesk/
├── backend/                 # Laravel REST API (tanpa Blade UI)
│   ├── app/Http/Controllers/Api/
│   ├── app/Services/TicketStatusService.php   # optimistic locking + audit
│   ├── routes/api.php
│   └── tests/Feature/
├── frontend/                # HTML5 + Vanilla JS (ES Modules) + Tailwind CDN
│   ├── index.html           # login + redirect per role
│   ├── pelapor.html
│   ├── teknisi.html
│   └── js/
│       ├── api.js           # fetch wrapper + ApiError
│       ├── auth.js
│       ├── config.js
│       ├── login.js
│       ├── pelapor.js
│       ├── sla.js
│       ├── storage.js
│       ├── teknisi.js
│       └── ui.js
├── tests/
│   └── race_condition_test.py
└── README.md
```

---

## 7. Ringkasan Endpoint API

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| POST | `/api/auth/login` (alias `/api/login`) | publik | Mengembalikan Bearer token + user |
| POST | `/api/auth/logout` (alias `/api/logout`) | terautentikasi | Mencabut token aktif |
| GET | `/api/auth/me` (alias `/api/me`) | terautentikasi | Profil + role |
| GET | `/api/tickets` | terautentikasi | Pelapor: tiket miliknya; Teknisi: semua tiket |
| POST | `/api/tickets` | pelapor | Membuat tiket (SLA otomatis) |
| GET | `/api/tickets/{id}` | pemilik / teknisi | Detail + `audit_logs` |
| PATCH | `/api/tickets/{id}/status` | teknisi | `version` wajib; `notes` wajib saat `Resolved` |

Envelope sukses: `{ "success": true, "message": "...", "data": ... }`.
Envelope error: `{ "success": false, "message": "...", "error_code": "..." }`.

Kode error penting: `STALE_TICKET_VERSION` (409), `VALIDATION_ERROR` (422), `INVALID_STATE_TRANSITION` (422), `NOT_TICKET_OWNER` (422), `TICKET_ALREADY_ASSIGNED` (422), `UNAUTHENTICATED` (401), `FORBIDDEN` (403).

---

## 8. Skenario Demo Presentasi

1. `cd backend && php artisan migrate:fresh --seed` lalu jalankan backend + frontend.
2. Buka dua jendela browser berdampingan:
   - Jendela A: login **Teknisi 1** (`teknisi1@kampus.ac.id`).
   - Jendela B: login **Teknisi 2** (`teknisi2@kampus.ac.id`).
3. Keduanya membuka tiket `TKT-2026-0001` (status `Open`, `versi 1`).
4. Tekan **Ambil & Kerjakan** hampir bersamaan.
5. Hasil yang diharapkan:
   - Satu jendela sukses (`200 OK`), tiket menjadi `In Progress`, versi naik ke `2`.
   - Jendela lain menerima `409 Conflict`: banner amber + toast peringatan muncul, lalu daftar tiket **otomatis dimuat ulang** dan menampilkan versi/pemegang terbaru.
6. Buka **Detail & Audit** untuk menunjukkan satu baris `TICKET_CLAIMED` saja (tidak ada duplikasi).
7. (Cadangan bila waktu terbatas) jalankan `python tests/race_condition_test.py` untuk membuktikan hal yang sama secara otomatis.

---

## 9. Troubleshooting

| Gejala | Penyebab & solusi |
|---|---|
| `SQLSTATE[HY000] [2002] Connection refused` | MySQL belum berjalan. Start MySQL di XAMPP Control Panel. |
| Frontend menampilkan toast "Tidak dapat terhubung ke server" | Backend belum jalan di port `8000`, atau `HELPDESK_API_BASE` salah. |
| Error CORS di console | Origin tidak terdaftar di `CORS_ALLOWED_ORIGINS` (`backend/.env`). Gunakan port `5500`/`3000` atau tambahkan origin Anda. |
| Halaman kosong / modul gagal dimuat | Frontend dibuka via `file://`. Sajikan lewat HTTP (`php -S 127.0.0.1:5500 -t frontend`). |
| `php artisan test` gagal `could not find driver sqlite` | Buat database `campus_helpdesk_test` (test suite dikonfigurasi memakai MySQL). |
| Skrip race condition berhenti: "Tidak ada tiket berstatus Open" | Data demo sudah berubah. Jalankan `php artisan migrate:fresh --seed` atau pakai `--fresh`. |
| Skrip race condition: "client mysql tidak ditemukan" | Tambahkan `mysql` ke `PATH`, set `MYSQL_CLIENT`, atau pakai `--no-db-check`. |
| Port 8000/5500 sudah dipakai | Hentikan proses lama atau ganti port (sesuaikan `HELPDESK_API_BASE`/origin CORS). |
