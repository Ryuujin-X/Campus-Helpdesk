# RULES.md — Standar Kode, Konvensi API, & Aturan ACID (Tema 4)

Dokumen ini menetapkan aturan wajib (*coding standards* dan *architectural guardrails*) untuk pengembangan **Campus Helpdesk System**. Seluruh kode pada Tier 1 (Frontend) dan Tier 2 (Backend) harus mematuhi aturan berikut tanpa pengecualian.

---

## 1. Batasan Arsitektur 3-Tier (Strict Separation of Concerns)

1. **Laravel Murni sebagai REST API**:
   * Dilarang merender tampilan HTML menggunakan Blade (`resources/views`) untuk halaman aplikasi utama.
   * Seluruh komunikasi antara `frontend/` dan `backend/` wajib menggunakan protokol HTTP dengan format payload **JSON** (`Content-Type: application/json` dan `Accept: application/json`).
   * Autentikasi wajib bersifat *stateless* menggunakan **Laravel Sanctum Personal Access Tokens** (`Authorization: Bearer <token>`), bukan berbasis session/cookie web.
2. **Isolasi Akses Data**:
   * Frontend dilarang keras melakukan koneksi langsung ke database atau menyimpan kredensial database.
   * Konfigurasi CORS di Laravel (`config/cors.php`) harus mengizinkan origin frontend lokal (misalnya `http://127.0.0.1:5500` atau `http://localhost:3000`) serta mengizinkan method `GET`, `POST`, `PATCH`, `DELETE`, dan `OPTIONS`.

---

## 2. Aturan Backend Laravel (Tier 2)

### A. Pola Arsitektur: Thin Controller, Fat Service
* **Controller (`app/Http/Controllers/Api/`)**: Hanya bertugas menerima HTTP Request (yang sudah divalidasi oleh `FormRequest`), memanggil method pada `Service`, dan mengembalikan respon JSON terstandar. Dilarang menulis query database (`DB::table` atau Eloquent) maupun logika *state machine* langsung di dalam Controller.
* **Service Layer (`app/Services/TicketService.php`)**: Seluruh logika bisnis, perhitungan `sla_deadline`, validasi transisi status, transaksi ACID, dan *Optimistic Locking* wajib dipusatkan di kelas ini.
* **Form Request (`app/Http/Requests/`)**: Validasi input (tipe data, panjang karakter, nilai enum) wajib dipisahkan ke kelas `FormRequest` khusus (`StoreTicketRequest`, `UpdateTicketStatusRequest`).

### B. Type Safety dengan PHP Enums
Gunakan PHP `BackedEnum` (string) di folder `app/Enums/` untuk mencegah salah ketik (*magic strings*):
* `UserRole`: `PELAPOR = 'pelapor'`, `TEKNISI = 'teknisi'`
* `TicketCategory`: `GEDUNG = 'Gedung'`, `IT = 'IT'`
* `TicketPriority`: `LOW = 'Low'`, `MEDIUM = 'Medium'`, `HIGH = 'High'`, `CRITICAL = 'Critical'`
* `TicketStatus`: `OPEN = 'Open'`, `IN_PROGRESS = 'In Progress'`, `RESOLVED = 'Resolved'`

### C. Custom Exceptions & Penanganan Error Global
* Buat kelas exception khusus di `app/Exceptions/`:
  * `StaleTicketVersionException`: Dilempar ketika `version` tiket tidak cocok (konflik konkurensi). Wajib dirender menjadi **HTTP `409 Conflict`**.
  * `InvalidStateTransitionException`: Dilempar ketika perubahan status melanggar aturan *state machine* atau teknisi bukan pemilik tiket. Wajib dirender menjadi **HTTP `422 Unprocessable Entity`**.
* Daftarkan renderer exception tersebut di `bootstrap/app.php` agar setiap kegagalan selalu mengembalikan struktur JSON yang seragam (`success: false`, `message`, `error_code`), tidak pernah mengembalikan halaman HTML error bawaan Laravel.

---

## 3. Aturan Transaksi ACID & Anti-Race Condition ("The 30%")

Bagian ini adalah inti evaluasi proyek. Aturan berikut bersifat mutlak:

1. **Wajib Membungkus Operasi Mutasi dalam `DB::transaction()`**:
   * Pembuatan tiket (`POST /api/tickets`) dan perubahan status tiket (`PATCH /api/tickets/{id}/status`) wajib berjalan di dalam blok `DB::transaction(function () { ... })`.
2. **Penerapan Optimistic Locking Ketat**:
   * Dilarang memperbarui status tiket hanya menggunakan `$ticket->update([...])` tanpa memeriksa kolom `version`.
   * Pembaruan status wajib menggunakan query atomik bersyarat:
     ```php
     $affectedRows = Ticket::where('id', $ticketId)
         ->where('version', $expectedVersion)
         ->where('status', $expectedCurrentStatus)
         ->update([
             'status'        => $newStatus->value,
             'technician_id' => $technicianId,
             'version'       => DB::raw('version + 1'),
             'updated_at'    => now(),
         ]);

     if ($affectedRows === 0) {
         throw new StaleTicketVersionException(
             'Tiket telah diperbarui oleh pengguna lain. Silakan muat ulang data terbaru.'
         );
     }
     ```
3. **Audit Trail Atomik & Append-Only**:
   * Tepat setelah `$affectedRows === 1`, `TicketService` wajib segera menyisipkan baris baru ke tabel `ticket_audit_logs` di dalam transaksi yang sama. Jika pencatatan log gagal, seluruh transaksi otomatis di-`ROLLBACK`.
   * Pada model `TicketAuditLog`, daftarkan *model events* `updating` dan `deleting` yang melempar `RuntimeException` untuk menjamin catatan audit tidak pernah bisa diubah atau dihapus lewat aplikasi.

---

## 4. Konvensi Database & Format Waktu (Tier 3)

1. **Penamaan Tabel & Kolom**:
   * Nama tabel: *plural* `snake_case` (`users`, `tickets`, `ticket_audit_logs`).
   * Nama kolom: *singular* `snake_case` (`ticket_code`, `reporter_id`, `technician_id`, `sla_deadline`).
   * *Foreign Key*: Wajib didefinisikan eksplisit menggunakan `constrained()->restrictOnDelete()` agar riwayat tiket dan log tidak hilang akibat penghapusan data induk secara tidak sengaja.
2. **Standar Zona Waktu**:
   * Backend dan database wajib menyimpan waktu dalam format **UTC** (`'timezone' => 'UTC'` di `config/app.php`).
   * Seluruh kolom tanggal pada JSON API (`sla_deadline`, `created_at`, `updated_at`) wajib diformat ke **ISO-8601 UTC** (contoh: `2026-11-23T14:30:00Z`) agar perhitungan hitung mundur SLA di browser klien akurat di zona waktu mana pun.

---

## 5. Aturan Frontend Vanilla JS & Tailwind CSS (Tier 1)

1. **Pemisahan Struktur & Perilaku (No Inline JS)**:
   * Dilarang menulis atribut event inline di HTML seperti `onclick="claimTicket(1)"`.
   * Gunakan ES6 Modules (`<script type="module" src="./js/technician.js"></script>`) dan pasang event listener menggunakan `addEventListener` atau *event delegation*.
2. **Sentralisasi HTTP Client (`js/api.js`)**:
   * Seluruh pemanggilan REST API wajib melewati satu fungsi pembungkus `apiFetch(endpoint, options)`.
   * `apiFetch` otomatis menyisipkan header `Authorization: Bearer <token>` dari `localStorage` dan header `Accept: application/json`.
   * Jika server merespon **`401 Unauthorized`**, `apiFetch` otomatis menghapus token lokal dan mengarahkan pengguna ke `index.html`.
   * Jika server merespon **`409 Conflict`**, `apiFetch` melempar error terstruktur agar UI dapat menampilkan alert konflik dan memicu sinkronisasi ulang daftar tiket.
3. **Keamanan Terhadap XSS (Cross-Site Scripting)**:
   * Dilarang merender input teks pengguna (`title`, `description`, `location`, `notes`) menggunakan properti `.innerHTML` secara mentah.
   * Gunakan `.textContent` saat mengisi elemen DOM atau gunakan fungsi sanitasi `escapeHtml()` sebelum menyusun template string.
4. **Sinkronisasi State Versi Tiket**:
   * Setiap objek tiket yang dirender di UI harus mempertahankan properti `version` aslinya.
   * Tombol aksi pada UI teknisi harus dinonaktifkan (*disabled* + indikator *loading*) segera setelah diklik hingga respon dari server diterima guna mencegah *double-submit* tidak disengaja dari pengguna yang sama.

---

## 6. Standar Dokumentasi & Repositori

1. Keempat dokumen konteks (`REQUIREMENTS.md`, `ARCHITECTURE.md`, `RULES.md`, `TASKS.md`) wajib berada di direktori *root* repositori dan selalu diperbarui jika ada penyesuaian kontrak API.
2. File `.env` pada folder `backend/` wajib dimasukkan ke `.gitignore`, dan sediakan `.env.example` yang lengkap agar mudah dijalankan saat sesi evaluasi dosen.