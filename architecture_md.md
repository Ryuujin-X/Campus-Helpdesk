# ARCHITECTURE.md — Campus Helpdesk System (Tema 4)

## 1. Gambaran Umum Arsitektur 3-Tier

Sistem ini dibangun menggunakan **Arsitektur 3-Tier murni** yang memisahkan lapisan antarmuka pengguna, logika bisnis, dan penyimpanan data secara independen. Laravel tidak digunakan untuk me-render halaman web (Blade), melainkan murni beroperasi sebagai **stateless REST API** yang bertukar data dalam format JSON dengan aplikasi klien.

```text
+-----------------------------------------------------------------------+
| TIER 1: PRESENTATION LAYER (Klien App - Browser)                      |
| Teknologi: HTML5, Vanilla JavaScript (ES6+), Tailwind CSS             |
| Tanggung Jawab:                                                       |
| - Rendering UI/UX Dashboard Pelapor & Teknisi                         |
| - Penyimpanan Token Autentikasi & State Versi Tiket (current_version) |
| - Kalkulasi Hitung Mundur Indikator SLA Real-time                     |
| - Penanganan Error Konflik Konkurensi (HTTP 409 Conflict)             |
+-----------------------------------+-----------------------------------+
                                    |
                                    | HTTPS / REST API (JSON + Bearer Token)
                                    v
+-----------------------------------------------------------------------+
| TIER 2: APPLICATION & BUSINESS LOGIC LAYER (Backend REST API)         |
| Teknologi: Laravel (MVC + Service Layer + Laravel Sanctum)            |
| Tanggung Jawab:                                                       |
| - Autentikasi & Otorisasi Berbasis Role (Pelapor vs Teknisi)          |
| - Penegakan Aturan State Machine Tiket (Open -> In Progress -> Done)  |
| - Orkestrasi Transaksi ACID & Optimistic Locking                      |
| - Kalkulasi Batas Waktu SLA (sla_deadline) saat Tiket Dibuat          |
+-----------------------------------+-----------------------------------+
                                    |
                                    | PDO / Eloquent Query Builder (ACID)
                                    v
+-----------------------------------------------------------------------+
| TIER 3: DATA LAYER (Relational Database)                              |
| Teknologi: MySQL 8.0+ / MariaDB (Engine: InnoDB)                      |
| Tanggung Jawab:                                                       |
| - Menjamin Integritas Referensial (Foreign Keys & Check Constraints)  |
| - Eksekusi Transaksi Atomik (UPDATE tiket + INSERT audit log)         |
| - Row-level Locking & Isolasi Transaksi (REPEATABLE READ / READ COMMIT)|
+-----------------------------------------------------------------------+
```

---

## 2. Struktur Direktori Proyek

Repositori diorganisasikan menjadi dua folder terpisah di dalam *root* proyek agar batas antar-tier terlihat jelas saat evaluasi:

```text
campus-helpdesk-system/
├── REQUIREMENTS.md              # Dokumen spesifikasi kebutuhan & aturan bisnis
├── ARCHITECTURE.md              # Dokumen arsitektur 3-Tier, ERD, & kontrak API
├── RULES.md                     # Dokumen standar kode, konvensi API, & aturan ACID
├── TASKS.md                     # Papan Kanban eksekusi pengembangan bertahap
│
├── backend/                     # TIER 2: Laravel REST API
│   ├── app/
│   │   ├── Enums/               # TicketStatus, TicketCategory, TicketPriority, UserRole
│   │   ├── Exceptions/          # StaleTicketVersionException, InvalidTransitionException
│   │   ├── Http/
│   │   │   ├── Controllers/Api/ # AuthController, TicketController
│   │   │   ├── Middleware/      # EnsureUserHasRole
│   │   │   └── Requests/        # StoreTicketRequest, UpdateTicketStatusRequest
│   │   ├── Models/              # User, Ticket, TicketAuditLog
│   │   └── Services/            # TicketService (Inti Transaksi ACID & State Machine)
│   ├── database/
│   │   ├── migrations/          # Skema tabel users, tickets, ticket_audit_logs
│   │   └── seeders/             # Data awal akun Pelapor, Teknisi 1, Teknisi 2, & Tiket uji
│   └── routes/
│       └── api.php              # Definisi seluruh endpoint REST API
│
└── frontend/                    # TIER 1: Klien App (HTML + Vanilla JS + Tailwind)
    ├── index.html               # Halaman Login & Registrasi
    ├── reporter.html            # Dashboard Pelapor (Buat & Pantau Tiket)
    ├── technician.html          # Dashboard Teknisi (Antrean Tiket, Klaim, & Update Status)
    └── js/
        ├── config.js            # Base URL API & konfigurasi konstanta
        ├── api.js               # Wrapper Fetch API dengan injeksi Bearer Token & handler 409
        ├── auth.js              # Manajemen sesi login/logout & proteksi halaman per role
        ├── sla.js               # Utilitas perhitungan status SLA (On Track / Warning / Breached)
        ├── reporter.js          # Logika DOM & event handler halaman Pelapor
        └── technician.js        # Logika DOM, modal detail log, & update status Teknisi
```

---

## 3. Desain Skema Database & ERD (Tier 3)

Database menggunakan engine **InnoDB** untuk mendukung transaksi penuh (**ACID**) dan penguncian tingkat baris (*row-level locking*).

### Entity Relationship Diagram (ERD)

```text
+-----------------------+       1:N       +-----------------------------------+
|         users         |---------------->|              tickets              |
+-----------------------+ (reporter_id)   +-----------------------------------+
| PK id                 |                 | PK id                             |
|    name               |       1:N       | UK ticket_code                    |
| UK email              |---------------->| FK reporter_id                    |
|    password           | (technician_id) | FK technician_id (Nullable)       |
|    role               |                 |    title                          |
|    created_at         |                 |    description                    |
|    updated_at         |                 |    category                       |
+-----------------------+                 |    priority                       |
            |                             |    location                       |
            | 1:N (actor_id)              |    status                         |
            |                             |    sla_deadline                   |
            |                             |    version (Optimistic Lock)      |
            |                             |    created_at                     |
            |                             |    updated_at                     |
            |                             +-----------------------------------+
            |                                               |
            |                                               | 1:N (ticket_id)
            |                                               v
            |                             +-----------------------------------+
            +---------------------------->|         ticket_audit_logs         |
                                          +-----------------------------------+
                                          | PK id                             |
                                          | FK ticket_id                      |
                                          | FK actor_id                       |
                                          |    action                         |
                                          |    old_status (Nullable)          |
                                          |    new_status                     |
                                          |    notes (Nullable)               |
                                          |    created_at                     |
                                          +-----------------------------------+
```

### Spesifikasi Tabel

#### A. Tabel `users`
Menyimpan identitas pengguna dan peran (*role*) untuk kontrol akses berbasis peran (RBAC).

| Kolom | Tipe Data | Konstrain / Indeks | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | `PRIMARY KEY`, `AUTO_INCREMENT` | ID unik pengguna |
| `name` | `VARCHAR(100)` | `NOT NULL` | Nama lengkap pelapor atau teknisi |
| `email` | `VARCHAR(150)` | `NOT NULL`, `UNIQUE` | Email kampus untuk autentikasi |
| `password` | `VARCHAR(255)` | `NOT NULL` | Hash password (`bcrypt`) |
| `role` | `ENUM('pelapor', 'teknisi')` | `NOT NULL`, `INDEX` | Menentukan hak akses endpoint |
| `created_at` | `TIMESTAMP` | `NULL` | Waktu pembuatan akun |
| `updated_at` | `TIMESTAMP` | `NULL` | Waktu pembaruan akun |

#### B. Tabel `tickets`
Menyimpan entitas utama pengaduan kerusakan fasilitas beserta kolom pengendali konkurensi (`version`) dan batas waktu layanan (`sla_deadline`).

| Kolom | Tipe Data | Konstrain / Indeks | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | `PRIMARY KEY`, `AUTO_INCREMENT` | ID unik tiket |
| `ticket_code` | `VARCHAR(20)` | `NOT NULL`, `UNIQUE` | Kode tiket manusiawi (contoh: `TKT-2026-0001`) |
| `reporter_id` | `BIGINT UNSIGNED` | `NOT NULL`, `FOREIGN KEY -> users(id)` | ID pengguna pembuat laporan |
| `technician_id` | `BIGINT UNSIGNED` | `NULL`, `FOREIGN KEY -> users(id)` | ID teknisi yang menangani (diisi saat diklaim) |
| `title` | `VARCHAR(150)` | `NOT NULL` | Judul singkat kerusakan |
| `description` | `TEXT` | `NOT NULL` | Detail kronologi dan kondisi kerusakan |
| `category` | `ENUM('Gedung', 'IT')` | `NOT NULL`, `INDEX` | Kategori fasilitas |
| `priority` | `ENUM('Low', 'Medium', 'High', 'Critical')` | `NOT NULL`, `INDEX` | Tingkat urgensi penentu durasi SLA |
| `location` | `VARCHAR(150)` | `NOT NULL` | Lokasi spesifik (contoh: `Gedung C - Ruang 302`) |
| `status` | `ENUM('Open', 'In Progress', 'Resolved')` | `NOT NULL`, `DEFAULT 'Open'`, `INDEX` | Status siklus hidup tiket (*State Machine*) |
| `sla_deadline` | `TIMESTAMP` | `NOT NULL`, `INDEX` | Tenggat waktu penyelesaian berdasarkan prioritas |
| `version` | `INT UNSIGNED` | `NOT NULL`, `DEFAULT 1` | Kunci **Optimistic Locking** (bertambah $+1$ tiap update) |
| `created_at` | `TIMESTAMP` | `NULL` | Waktu tiket dilaporkan |
| `updated_at` | `TIMESTAMP` | `NULL` | Waktu perubahan terakhir |

#### C. Tabel `ticket_audit_logs`
Menyimpan jejak audit (*Audit Trail*) yang bersifat *append-only* (hanya boleh ditambah, tidak pernah diubah atau dihapus).

| Kolom | Tipe Data | Konstrain / Indeks | Keterangan |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT UNSIGNED` | `PRIMARY KEY`, `AUTO_INCREMENT` | ID unik log audit |
| `ticket_id` | `BIGINT UNSIGNED` | `NOT NULL`, `FOREIGN KEY -> tickets(id)` | Referensi tiket terkait (`INDEX`) |
| `actor_id` | `BIGINT UNSIGNED` | `NOT NULL`, `FOREIGN KEY -> users(id)` | ID pengguna yang mengeksekusi aksi |
| `action` | `VARCHAR(50)` | `NOT NULL` | Jenis aksi (`TICKET_CREATED`, `TICKET_CLAIMED`, `TICKET_RESOLVED`) |
| `old_status` | `VARCHAR(20)` | `NULL` | Status sebelum perubahan (`NULL` saat pembuatan awal) |
| `new_status` | `VARCHAR(20)` | `NOT NULL` | Status sesudah perubahan |
| `version_after` | `INT UNSIGNED` | `NULL` | Nilai `version` tiket setelah transisi (korelasi audit dengan optimistic lock) |
| `notes` | `TEXT` | `NULL` | Catatan penanganan atau alasan perubahan dari teknisi |
| `created_at` | `TIMESTAMP` | `NOT NULL` | Stempel waktu presisi eksekusi aksi |

---

## 4. Arsitektur Backend Laravel & Solusi "The 30% Hard Problem"

### A. Aturan State Machine Tiket
Perubahan status pada tiket tidak boleh melompat atau mundur secara sembarangan. Backend memvalidasi matriks transisi berikut di dalam `TicketService`:

```text
[ TICKET DIBUAT ]
       │
       ▼
   ( Open ) ───────[ Teknisi Klaim Tiket ]───────> ( In Progress )
       │                                                  │
       │ [DITOLAK: 422 Invalid Transition]                │ [Teknisi Selesaikan]
       └──────────────────────X───────────────────────────▼
                                                    ( Resolved )
                                                          │
                                                          └──X [FINAL: Tidak bisa diubah lagi]
```

* **Validasi Kepemilikan Penanganan**: Saat tiket berstatus `In Progress`, hanya teknisi yang tercatat pada `technician_id` yang diizinkan mengubah status tiket tersebut menjadi `Resolved`.

### B. Aliran Transaksi ACID & Pencegahan Lost Update Anomaly
Untuk mencegah dua teknisi mengambil atau mengubah tiket yang sama pada milidetik yang bersamaan, `TicketService::transitionStatus()` menerapkan **Optimistic Locking** di dalam blok transaksi database (`DB::transaction`):

```text
Teknisi A (mengirim version=1)                 Teknisi B (mengirim version=1)
             │                                              │
             ▼                                              ▼
   [BEGIN TRANSACTION]                            [BEGIN TRANSACTION]
             │                                              │
             ▼                                              │
   UPDATE tickets                                           │
   SET status = 'In Progress',                              │
       technician_id = A,                                   │
       version = version + 1                                │
   WHERE id = 10 AND version = 1                            │
   (Row lock didapat oleh A)                                │
             │                                              ▼
             │                                    UPDATE tickets ...
             │                                    WHERE id = 10 AND version = 1
             │                                    (Menunggu lock row id=10 dilepas)
             ▼                                              │
   affected_rows = 1 (Sukses)                               │
             │                                              │
             ▼                                              │
   INSERT INTO ticket_audit_logs                            │
   (ticket_id=10, actor_id=A, ...)                          │
             │                                              │
             ▼                                              │
         [COMMIT] ----------------------------------------->│
   (version di DB sekarang = 2)                  (Lock dilepas, eksekusi lanjut)
             │                                              │
             ▼                                              ▼
   Return HTTP 200 OK                             affected_rows = 0 (Karena version != 1)
                                                            │
                                                            ▼
                                                       [ROLLBACK]
                                                            │
                                                            ▼
                                                  Return HTTP 409 Conflict
                                                  ("Tiket telah diperbarui oleh pengguna lain")
```

**Jaminan Atomisitas Audit Trail**: Jika `UPDATE tickets` berhasil (`affected_rows === 1`), namun proses `INSERT INTO ticket_audit_logs` mengalami kegagalan, `DB::transaction()` secara otomatis membatalkan (`ROLLBACK`) perubahan pada tabel `tickets` sehingga tidak pernah ada perubahan status tanpa catatan audit.

---

## 5. Kontrak REST API (Backend $\leftrightarrow$ Frontend)

Seluruh endpoint berada di bawah prefix `/api` dan mengembalikan format JSON terstandar.

### Format Standar Respon JSON

**Sukses (`200 OK` / `201 Created`):**
```json
{
  "success": true,
  "message": "Status tiket berhasil diperbarui menjadi In Progress.",
  "data": {
    "id": 10,
    "ticket_code": "TKT-2026-0010",
    "status": "In Progress",
    "version": 2,
    "sla_deadline": "2026-11-23T13:00:00Z"
  }
}
```

**Gagal Konflik Konkurensi (`409 Conflict`):**
```json
{
  "success": false,
  "message": "Konflik pembaruan: Tiket ini baru saja diambil atau diubah oleh teknisi lain. Data terbaru telah dimuat ulang.",
  "error_code": "STALE_TICKET_VERSION"
}
```

### Daftar Endpoint Utama

| Method | Endpoint | Role | Deskripsi & Kode Status |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Publik | Autentikasi email & password, mengembalikan token Sanctum & data user (`200`, `401`). |
| `POST` | `/api/auth/logout` | Semua | Menghapus token akses aktif (`200`). |
| `GET` | `/api/tickets` | Semua | Mengambil daftar tiket. Pelapor hanya melihat miliknya; Teknisi melihat semua tiket dengan filter status/prioritas (`200`). |
| `POST` | `/api/tickets` | Pelapor | Membuat tiket baru (`status = Open`, `version = 1`), menghitung `sla_deadline`, & mencatat log awal dalam satu transaksi (`201`, `422`). |
| `GET` | `/api/tickets/{id}` | Semua | Mengambil detail tiket beserta riwayat lengkap `ticket_audit_logs` (`200`, `403`, `404`). |
| `PATCH` | `/api/tickets/{id}/status` | Teknisi | **Endpoint Kritis (30%)**: Menerima `status`, `version`, dan `notes`. Mengeksekusi transisi status + pencatatan audit log secara atomik (`200`, `403`, `409`, `422`). |
| `GET` | `/api/auth/me` | Semua | Mengambil profil pengguna yang sedang login beserta `role`-nya (`200`, `401`). |

> **Alias kompatibilitas frontend:** `/api/login`, `/api/logout`, dan `/api/me` tersedia sebagai alias dari `/api/auth/login`, `/api/auth/logout`, dan `/api/auth/me`. Keduanya memakai kontrak payload yang sama.

### Payload Kritis `PATCH /api/tickets/{id}/status`

**Request Body:**
```json
{
  "status": "In Progress",
  "version": 1,
  "notes": "Teknisi menuju lokasi Gedung C untuk pengecekan panel listrik."
}
```

---

## 6. Arsitektur Frontend Klien App (Tier 1)

Aplikasi klien dibangun menggunakan **HTML5, Vanilla JavaScript (ES6 Modules), dan Tailwind CSS (CDN)** tanpa ketergantungan framework frontend berat, sehingga ringan dan mudah diinspeksi.

1. **Manajemen State & Versi (`js/technician.js`)**:
   * Setiap kali daftar tiket atau modal detail tiket dimuat dari `GET /api/tickets`, objek tiket beserta nilai `version` terbarunya disimpan di dalam *state* memori JavaScript (`let ticketsState = []`).
   * Saat teknisi menekan tombol **"Ambil Tiket"** atau **"Tandai Selesai"**, fungsi `updateTicketStatus(ticketId, nextStatus)` otomatis menyertakan `version` yang tersimpan pada objek tiket tersebut ke dalam payload `PATCH`.
2. **Penanganan Error `409 Conflict` (`js/api.js`)**:
   * Wrapper `apiFetch()` memeriksa `response.status === 409`.
   * Jika terdeteksi `409`, frontend menampilkan banner peringatan kontras tinggi (merah/amber) kepada teknisi yang kalah cepat, lalu otomatis memanggil `fetchTickets()` untuk menyinkronkan ulang tampilan UI dengan kondisi database terbaru.
3. **Pemantauan SLA Real-Time (`js/sla.js`)**:
   * Menggunakan `setInterval` setiap 30 detik di sisi klien untuk membandingkan `new Date()` dengan `ticket.sla_deadline` pada tiket yang belum `Resolved`:
     * **On Track** (Hijau): Sisa waktu $> 25\%$ dari durasi SLA.
     * **Warning** (Kuning): Sisa waktu $\le 25\%$ dari durasi SLA.
     * **Breached** (Merah): Waktu saat ini sudah melewati `sla_deadline`.