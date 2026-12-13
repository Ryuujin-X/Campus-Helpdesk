# TASKS.md — Papan Eksekusi Proyek (Campus Helpdesk System)

Dokumen ini berfungsi sebagai panduan kerja bertahap (*step-by-step Kanban*) mengikuti **Vibe Coding Workflow**. Kerjakan setiap fase secara berurutan dan pastikan setiap kriteria selesai (*Definition of Done*) terpenuhi sebelum berpindah ke tugas berikutnya.

---

## Fase 1: Dokumen Konteks & Setup Lingkungan (Foundation)

- [x] **T1.1 — Menyusun 4 Dokumen Konteks Utama**
  - Menyelesaikan `REQUIREMENTS.md`, `ARCHITECTURE.md`, `RULES.md`, dan `TASKS.md` di direktori *root* repositori.
- [x] **T1.2 — Inisialisasi Backend Laravel (`backend/`)**
  - Membuat proyek Laravel baru di folder `backend/`.
  - Menginstal dan mengonfigurasi **Laravel Sanctum** untuk autentikasi API berbasis token.
  - Mengatur `'timezone' => 'UTC'` di `config/app.php` dan mengonfigurasi koneksi database MySQL di `.env`.
  - Mengaktifkan konfigurasi CORS (`config/cors.php`) agar menerima request dari origin frontend lokal.
- [x] **T1.3 — Inisialisasi Struktur Frontend (`frontend/`)**
  - Membuat struktur folder `frontend/` beserta sub-folder `js/`.
  - Menyiapkan kerangka dasar HTML5 dengan integrasi **Tailwind CSS (CDN)** dan modul JavaScript ES6.

---

## Fase 2: Database Layer & Domain Models (Tier 3)

- [x] **T2.1 — Membuat PHP Backed Enums (`app/Enums/`)**
  - Membuat `UserRole` (`pelapor`, `teknisi`), `TicketCategory` (`Gedung`, `IT`), `TicketPriority` (`Low`, `Medium`, `High`, `Critical` beserta method durasi SLA), dan `TicketStatus` (`Open`, `In Progress`, `Resolved` beserta validasi transisi *state machine*).
- [x] **T2.2 — Membuat Database Migrations**
  - Migrasi tabel `users` (menambahkan kolom `role` berindeks).
  - Migrasi tabel `tickets` (lengkap dengan `ticket_code` unik, `reporter_id`, `technician_id` nullable, `status`, `sla_deadline`, `resolved_at`, dan `version` unsigned integer default `1`).
  - Migrasi tabel `ticket_audit_logs` (`ticket_id`, `actor_id`, `action`, `old_status`, `new_status`, `notes`, `created_at`).
- [x] **T2.3 — Membuat Eloquent Models & Proteksi Append-Only**
  - Mengonfigurasi relasi pada model `User`, `Ticket`, dan `TicketAuditLog`, termasuk *casting* kolom ke Enums dan tipe `datetime`.
  - Menambahkan *model event* `updating` dan `deleting` pada `TicketAuditLog` yang melempar `RuntimeException` agar log audit bersifat permanen (*immutable*).
- [x] **T2.4 — Membuat Database Seeder (`DatabaseSeeder.php`)**
  - Membuat 2 akun **Pelapor** (`pelapor@kampus.ac.id`, `pelapor2@kampus.ac.id`) dan 2 akun **Teknisi** (`teknisi1@kampus.ac.id`, `teknisi2@kampus.ac.id`) untuk simulasi tabrakan.
  - Membuat 3 tiket sampel: 1 `Open` prioritas `Critical` (bahan uji *race condition*), 1 `In Progress`, dan 1 `Resolved` lengkap dengan riwayat `ticket_audit_logs`.

---

## Fase 3: Backend REST API & "The 30% Hard Problem" (Tier 2)

- [x] **T3.1 — Membuat Custom Exceptions & JSON Error Handler**
  - Membuat `StaleTicketVersionException` (HTTP `409 Conflict`) dan `InvalidStateTransitionException` (HTTP `422 Unprocessable Entity`).
  - Mendaftarkan renderer exception di `bootstrap/app.php` agar seluruh error API mengembalikan format JSON terstandar.
- [x] **T3.2 — Implementasi Autentikasi & Middleware Role**
  - Membuat `AuthController` (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`).
  - Membuat middleware `EnsureUserHasRole` untuk membatasi akses endpoint khusus `pelapor` atau `teknisi`.
- [x] **T3.3 — Implementasi `TicketService` (Inti Transaksi ACID & Optimistic Locking)**
  - Method `createTicket()`: Menghitung `sla_deadline` otomatis sesuai `REQUIREMENTS.md` FR-03 (`Critical` +2 jam, `High` +4 jam, `Medium` +12 jam, `Low` +24 jam), menyimpan tiket (`version = 1`), dan menulis log `TICKET_CREATED` dalam satu `DB::transaction()`.
  - Method `transitionStatus()`:
    - Memvalidasi aturan *State Machine* (`Open` $\rightarrow$ `In Progress` $\rightarrow$ `Resolved`) dan kepemilikan `technician_id`.
    - Mengeksekusi `UPDATE tickets SET ..., version = version + 1 WHERE id = ? AND version = ?`.
    - Melempar `StaleTicketVersionException` jika `affected_rows === 0`.
    - Menyisipkan record ke `ticket_audit_logs` dalam transaksi yang sama (atomik).
- [x] **T3.4 — Membuat Form Requests, Controller, & Routes (`routes/api.php`)**
  - Membuat `StoreTicketRequest` dan `UpdateTicketStatusRequest`.
  - Membuat `TicketController` (`index`, `store`, `show`, `updateStatus`) dan mendaftarkan seluruh rute di `routes/api.php`.

---

## Fase 4: Klien App Frontend — HTML, Vanilla JS, & Tailwind (Tier 1)

- [x] **T4.1 — Utilitas Inti Frontend (`js/config.js`, `js/api.js`, `js/storage.js`, `js/auth.js`, `js/sla.js`, `js/ui.js`)**
  - Membangun `apiFetch()` dengan injeksi otomatis `Authorization: Bearer <token>`, penanganan global `401` (hapus sesi + redirect login), normalisasi error `409 Conflict` (`STALE_TICKET_VERSION`) dan `422` (`VALIDATION_ERROR`), serta `ApiError` terstruktur.
  - Membangun modul `sla.js` untuk menghitung sisa waktu dan label status SLA (*On Track*, *Warning*, *Breached*) dengan ticker 30 detik.
  - Menambahkan `ui.js` (escape HTML, badge, toast, dialog, timeline audit), `storage.js` (sesi `localStorage`), dan `auth.js` (login, `/me`, guard peran).
- [x] **T4.2 — Halaman Login (`index.html` & `js/login.js`)**
  - Membuat antarmuka login bersih dengan Tailwind CSS serta tombol *Quick Login* akun demo (Pelapor, Teknisi 1, Teknisi 2) untuk mempercepat sesi pengujian dan presentasi.
  - Pengalihan otomatis berdasarkan `role` dari respons `/api/me`; token aktif langsung diarahkan ke dashboard yang sesuai.
- [x] **T4.3 — Dashboard Pelapor (`pelapor.html` & `js/pelapor.js`)**
  - Form pengajuan tiket kerusakan (Judul, Kategori Gedung/IT, Prioritas, Lokasi, Deskripsi) dengan validasi klien dan penanganan `422`.
  - Daftar tiket milik pelapor beserta indikator SLA dan modal riwayat jejak audit (*Audit Trail*), plus ringkasan statistik status.
- [x] **T4.4 — Dashboard Teknisi (`teknisi.html` & `js/teknisi.js`)**
  - Kartu antrean seluruh tiket dengan filter status (`All`, `Open`, `In Progress`, `Resolved`), kategori, prioritas, dan pencarian kata kunci.
  - Menyimpan state `version` setiap tiket di memori klien dan mengirimkannya saat menekan tombol **"Ambil & Kerjakan"** atau **"Selesaikan Tiket"** (catatan perbaikan wajib diisi).
  - Menampilkan *alert banner* + toast konflik (`409 Conflict`) jika tiket telah lebih dulu diambil teknisi lain, lalu otomatis memuat ulang daftar tiket agar sinkron.

---

## Fase 5: Pengujian Beban Ekstrem & Persiapan Presentasi Final

- [x] **T5.1 — Membuat Skrip Uji Race Condition (`tests/race_condition_test.py`)**
  - Skrip Python (standard library, tanpa dependensi) melakukan login terpisah Teknisi 1 & Teknisi 2, memilih tiket `Open`, lalu menembakkan dua `PATCH /api/tickets/{id}/status` (`status=In Progress`, `version` identik) secara paralel memakai `threading.Barrier` + `ThreadPoolExecutor`.
  - Mencetak status HTTP dan body JSON kedua response, mendukung opsi `--ticket-id`, `--fresh`, `--reset`, `--api-base`, dan `--no-db-check`.
  - Catatan: ekstensi `curl` tidak aktif pada build PHP lokal, sehingga varian Python dipilih (keduanya setara sesuai tasks).
- [x] **T5.2 — Verifikasi Integritas Database Pasca-Uji**
  - Skrip memverifikasi otomatis: tepat **1 response `200 OK`** dan **1 `409 Conflict`** (`STALE_TICKET_VERSION`), `version` tiket naik tepat **+1**, `technician_id` konsisten dengan teknisi pemenang, dan hanya **1 baris baru** di `ticket_audit_logs` (`Open → In Progress`, `version_after` benar, `actor_id` pemenang).
  - Verifikasi database dilakukan langsung via client `mysql` (kredensial dibaca dari `backend/.env`), dengan fallback ke API bila client tidak tersedia. Hasil eksekusi: **10/10 pemeriksaan lolos**.
- [x] **T5.3 — Gladi Resik Skenario Demo Presentasi**
  - Skenario dua jendela browser (Teknisi 1 & Teknisi 2) pada tiket `Open` yang sama didokumentasikan di `README.md` §8, termasuk hasil yang diharapkan: pemenang `200 OK`, pihak kalah mendapat banner + toast `409 Conflict` dan daftar tiket otomatis sinkron.
  - Mekanisme ini sudah diverifikasi end-to-end di browser (banner konflik muncul, daftar dimuat ulang, versi/pemegang tiket terbaru tampil) dan dapat direproduksi otomatis lewat `python tests/race_condition_test.py`.