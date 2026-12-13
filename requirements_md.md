# REQUIREMENTS.md — Campus Helpdesk System (Tema 4)

## 1. Deskripsi Proyek & Gambaran Umum
**Campus Helpdesk System** adalah aplikasi web 3-Tier untuk pelaporan dan penanganan kerusakan fasilitas kampus (kategori **Gedung** dan **IT**). Sistem ini memfasilitasi pelapor (mahasiswa/staf) untuk mengajukan keluhan fasilitas serta memungkinkan tim teknisi mengelola siklus perbaikan secara terukur menggunakan pemantauan *Service Level Agreement* (SLA).

### Stack Teknologi Wajib
- **Client App (Frontend):** HTML5, Vanilla JavaScript (ES6+ Fetch API), Tailwind CSS (CDN/CLI).
- **Business Logic (Backend):** Laravel Framework (MVC REST API).
- **Database:** Relational Database (MySQL / MariaDB) dengan dukungan transaksi ACID (InnoDB).

---

## 2. Aktor & Hak Akses (Role-Based Access Control)

| Role | Deskripsi | Hak Akses Utama |
| :--- | :--- | :--- |
| **Pelapor** | Mahasiswa, dosen, atau staf kampus yang menemukan kerusakan fasilitas. | - Registrasi dan login ke sistem.<br>- Membuat tiket pengaduan baru.<br>- Melihat daftar dan detail tiket yang dibuat sendiri.<br>- Memantau progres status tiket dan status SLA. |
| **Teknisi** | Staf admin operasional (Divisi Gedung atau Divisi IT) yang menangani perbaikan. | - Login ke dashboard operasional teknisi.<br>- Melihat seluruh antrean tiket pengaduan.<br>- Mengambil tiket (`Open` -> `In Progress`).<br>- Menyelesaikan tiket (`In Progress` -> `Resolved`).<br>- Melihat jejak audit (*Audit Trail*) dan peringatan SLA. |

---

## 3. Spesifikasi Fungsional (Functional Requirements)

### FR-01: Autentikasi & Otorisasi API
- Sistem menggunakan autentikasi berbasis token (**Laravel Sanctum**) untuk memisahkan sesi antara **Pelapor** dan **Teknisi**.
- Setiap endpoint REST API wajib memvalidasi token dan memeriksa *role* pengguna sebelum mengeksekusi logika bisnis.
- Pelapor dilarang keras mengakses endpoint mutasi status tiket (`PATCH /api/tickets/{id}/status`).

### FR-02: Pembuatan Tiket Pengaduan (Pelapor)
Pelapor dapat membuat tiket baru dengan atribut wajib:
- `title`: Judul singkat kerusakan (maksimal 150 karakter).
- `category`: Pilihan kategori fasilitas (`Gedung` atau `IT`).
- `location`: Lokasi spesifik kerusakan (contoh: `Gedung A Lantai 3, Ruang 302`).
- `priority`: Tingkat urgensi (`Low`, `Medium`, `High`, `Critical`).
- `description`: Penjelasan detail kerusakan.
- Sistem otomatis menghasilkan `ticket_code` unik (contoh: `TKT-2026-0001`), mengatur status awal ke `Open`, dan menginisialisasi kolom `version = 1`.

### FR-03: Kalkulasi & Pemantauan SLA (Service Level Agreement)
Saat tiket dibuat, sistem otomatis menghitung `sla_deadline` berdasarkan tingkat prioritas (`priority`):
- **Critical:** Batas waktu penyelesaian maksimal **2 jam** sejak tiket dibuat.
- **High:** Batas waktu penyelesaian maksimal **4 jam** sejak tiket dibuat.
- **Medium:** Batas waktu penyelesaian maksimal **12 jam** sejak tiket dibuat.
- **Low:** Batas waktu penyelesaian maksimal **24 jam** sejak tiket dibuat.

Sistem menyajikan indikator status SLA secara dinamis berdasarkan perbandingan waktu saat ini (`now`) dengan `sla_deadline`:
- **On Track:** Tiket belum melewati batas waktu dan sisa waktu masih $> 25\%$ dari durasi SLA.
- **Warning:** Tiket berstatus `Open` atau `In Progress` dengan sisa waktu $\le 25\%$ dari durasi SLA.
- **Breached:** Waktu saat ini telah melewati `sla_deadline` sementara tiket belum berstatus `Resolved` (atau waktu penyelesaian melampaui `sla_deadline`).

### FR-04: Manajemen Siklus Hidup Tiket (State Machine)
Perubahan status tiket hanya dapat dilakukan melalui endpoint REST API khusus dan tunduk pada aturan transisi status yang ketat.

### FR-05: Pencatatan Jejak Audit (Immutable Audit Trail)
Setiap pembuatan tiket maupun perubahan status wajib mencatat log permanen yang berisi:
- ID Tiket (`ticket_id`).
- ID Aktor yang melakukan aksi (`actor_id`).
- Status lama (`old_status`) dan status baru (`new_status`).
- Catatan tindakan teknisi (`notes`).
- Nilai versi tiket setelah transisi (`version_after`) untuk mengorelasikan audit dengan mekanisme *optimistic locking*.
- Waktu kejadian secara presisi (`changed_at`).
- Data pada tabel audit bersifat *append-only* (tidak boleh diubah atau dihapus melalui aplikasi).

---

## 4. Aturan Bisnis & Ticket State Machine

Sistem menerapkan aturan transisi status berarah (*Directed State Machine*). Transisi di luar daftar yang diizinkan harus ditolak oleh backend dengan kode status **`HTTP 422 Unprocessable Entity`**.

| Status Awal | Status Tujuan | Aktor yang Diizinkan | Syarat Bisnis | Hasil |
| :--- | :--- | :--- | :--- | :--- |
| *(Baru)* | `Open` | Pelapor | Input form valid. | Tiket tersimpan, `version = 1`, `technician_id = NULL`. |
| `Open` | `In Progress` | Teknisi | `technician_id` masih kosong dan `version` sesuai. | `technician_id` diisi ID teknisi pengambil, `version` bertambah $+1$. |
| `In Progress` | `Resolved` | Teknisi | Hanya teknisi yang memegang tiket tersebut (`technician_id == auth()->id()`), `notes` penyelesaian wajib diisi, dan `version` sesuai. | Tiket ditutup, `resolved_at` dicatat, `version` bertambah $+1$. |
| `Open` | `Resolved` | *(Ditolak)* | Tidak boleh melompati tahap pengerjaan (`In Progress`). | Tolak dengan `422 Unprocessable Entity`. |
| `Resolved` | `Open` / `In Progress` | *(Ditolak)* | Tiket yang sudah selesai bersifat final. | Tolak dengan `422 Unprocessable Entity`. |

---

## 5. Spesifikasi "The 30% Hard Problem" (Non-Fungsional Kritis)

Bagian ini merupakan kriteria evaluasi rekayasa perangkat lunak utama untuk menjamin integritas data pada kondisi konkurensi tinggi (*High Concurrency*).

### NFR-01: Perlindungan terhadap Lost Update Anomaly (Optimistic Locking)
- Tabel `tickets` wajib memiliki kolom integer `version` (nilai awal `1`).
- Setiap kali klien (Frontend) mengambil detail atau daftar tiket, backend menyertakan nilai `version` terbaru.
- Saat Teknisi mengirimkan permintaan perubahan status (`PATCH /api/tickets/{id}/status`), payload request **wajib** menyertakan parameter `version` yang sedang dilihat di layar teknisi.
- Backend mengeksekusi pembaruan bersyarat secara atomik pada level database:
  ```sql
  UPDATE tickets
  SET status = :new_status, technician_id = :tech_id, version = version + 1, updated_at = NOW()
  WHERE id = :ticket_id AND version = :expected_version;
  ```
- Jika jumlah baris yang terpengaruh (`affected_rows`) bernilai `0`, artinya versi tiket di database sudah berubah akibat aksi teknisi lain. Backend **wajib** membatalkan operasi dan mengembalikan respon **`HTTP 409 Conflict`** dengan pesan eksplisit.

### NFR-02: Transaksi ACID & Atomisitas Audit Trail
- Operasi pembaruan status pada tabel `tickets` dan penyisipan riwayat ke tabel `ticket_audit_logs` **wajib** dibungkus dalam satu blok transaksi database (`DB::transaction()`).
- Prinsip *All-or-Nothing*: Jika pembaruan status berhasil tetapi pencatatan ke `ticket_audit_logs` gagal karena error database, seluruh transaksi harus di-`ROLLBACK` sehingga status tiket kembali ke kondisi semula.

### NFR-03: Responsivitas Klien App terhadap Konflik
- Ketika menerima status `HTTP 409 Conflict` dari REST API, aplikasi frontend (Vanilla JS) tidak boleh gagal secara diam-diam (*silent failure*).
- Frontend harus menampilkan notifikasi peringatan yang jelas kepada teknisi (misalnya: *"Gagal mengambil tiket: Tiket ini baru saja diambil atau diperbarui oleh teknisi lain."*) dan otomatis memuat ulang data tiket terbaru dari server.

---

## 6. Skenario Pengujian & Kriteria Penerimaan (Acceptance Criteria)

Sistem dinyatakan lulus uji apabila memenuhi seluruh skenario berikut:

1. **Skenario Happy Path (Alur Normal):**
   - Pelapor membuat tiket kerusakan AC ruang kelas (`High` priority) -> Tiket berstatus `Open`, `version = 1`, `sla_deadline` terisi $+4$ jam dari waktu pembuatan.
   - Teknisi A mengambil tiket -> Status berubah menjadi `In Progress`, `version = 2`, tercatat 1 baris log di `ticket_audit_logs`.
   - Teknisi A menyelesaikan tiket dengan catatan perbaikan -> Status berubah menjadi `Resolved`, `version = 3`, tercatat baris log kedua di `ticket_audit_logs`.

2. **Skenario Race Condition Konkurensi Tinggi (Simulasi 2 Request Bersamaan):**
   - Tiket #10 berada pada status `Open` dengan `version = 1`.
   - Teknisi A dan Teknisi B menekan tombol *"Ambil Tiket"* secara bersamaan pada milidetik yang sama (mengirim `version: 1`).
   - **Hasil yang Diharapkan:** Request yang tiba lebih dulu di database sukses (`HTTP 200 OK`, status menjadi `In Progress`, `version` menjadi `2`, `technician_id` milik pemenang). Request kedua ditolak (`HTTP 409 Conflict`), `version` tetap `2`, dan hanya ada **1 catatan log** transisi `Open -> In Progress` di `ticket_audit_logs`.

3. **Skenario Stale Data (Versi Kadaluarsa):**
   - Teknisi B membuka halaman detail Tiket #10 saat `version = 1` dan membiarkannya terbuka.
   - Sementara itu, Teknisi A mengambil dan menyelesaikan Tiket #10 hingga `version = 3`.
   - Teknisi B kemudian menekan tombol *"Ambil Tiket"* dari layarnya yang masih menyimpan `version = 1`.
   - **Hasil yang Diharapkan:** Backend menolak permintaan Teknisi B dengan `HTTP 409 Conflict`.

4. **Skenario Pelanggaran State Machine:**
   - Pengguna mengirim request API langsung untuk mengubah tiket berstatus `Open` menjadi `Resolved`, atau mencoba mengubah tiket `Resolved` kembali menjadi `In Progress`.
   - **Hasil yang Diharapkan:** Backend menolak permintaan dengan `HTTP 422 Unprocessable Entity` dan tidak menulis log apa pun ke `ticket_audit_logs`.

5. **Skenario Integritas Rollback ACID:**
   - Simulasikan kegagalan pada proses insert `ticket_audit_logs` saat transisi status dijalankan.
   - **Hasil yang Diharapkan:** Perubahan pada tabel `tickets` ikut dibatalkan (`ROLLBACK`), nilai `status` dan `version` tidak berubah.