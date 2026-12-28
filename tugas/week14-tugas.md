# Tugas Praktikum PPAW Week 14 — Integrasi Telegram Bot dengan Aplikasi Web

**Aplikasi:** RuangPaham AI (Katalog Dokumen & Asisten Belajar Berbasis PDF)  
**Kelompok / Kelas:** Kelompok 5 — Kelas C (Prodi Teknologi Informasi, UMY)  
**Anggota:** Faruq Hirzi Hafizhuddin (`20250140094`), Nabil Rakha Kusuma Wardhana (`20250140211`), Bagas Arif Aditya (`20250140220`), Muhammad Taufiqurrohman (`20250140233`), Khansa Hugo Agustian (`20250140236`)  
**Repository:** `https://github.com/taufiq72/PAW-Project-RuangPaham`  
**Arsitektur Referensi:** `PAW-ANTARA-WEEK13` (DRY Shared Service, Bot Messaging, Long Polling)

---

## 1. Pembuatan Telegram Bot (@BotFather)

Bot Telegram untuk RuangPaham AI dibuat melalui layanan resmi `@BotFather`:
- **Nama Bot:** `RuangPaham`
- **Username Bot:** `@RuangPahambot` (`https://t.me/RuangPahambot`)
- **Penyimpanan Token:** Disimpan secara lokal pada `src/.env` (`TELEGRAM_BOT_TOKEN`) dan tidak pernah diunggah ke GitHub.

### Screenshot Pembuatan Bot (@BotFather — Token Disensor)
![Pembuatan Bot RuangPaham melalui @BotFather](./assets/week14-botfather.png)

---

## 2. Konfigurasi Environment (Tanpa Kredensial Rahasia)

Konfigurasi disimpan pada `src/.env` (diabaikan oleh `.gitignore` pada root dan `src/.gitignore`). Template variabel dicatat pada `src/.env.example`:

```dotenv
PORT=3000
HOST=localhost
DATABASE_PATH=./data/ruangpaham.sqlite

# Telegram Bot Integration (Week 14)
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
TELEGRAM_POLLING_ENABLED=true
```

**Penjelasan konfigurasi:**
- `TELEGRAM_BOT_TOKEN`: Token autentikasi bot dari `@BotFather`. Dikelola dinamis lewat `src/config/telegram.js` dan tidak pernah dicetak ke log.
- `TELEGRAM_CHAT_ID`: ID chat Telegram admin yang berhak menerima notifikasi otomatis dan menjalankan perintah administratif (`/dokumen`, `/status`, `/detail`).
- `TELEGRAM_POLLING_ENABLED`: Sakelar untuk mengaktifkan/menonaktifkan proses Long Polling (`true` secara default).

---

## 3. Arsitektur Integrasi & Prinsip DRY

Mengikuti pola pemisahan tanggung jawab pada referensi `PAW-ANTARA-WEEK13`, seluruh proses bisnis dokumen dipusatkan pada satu service bersama (`src/services/document.service.js`):

```text
Web / REST API (controllers/apiController.js, homeController.js)
        │
        ▼
services/document.service.js   ◄─── DRY Shared Service ───► bot/handlers/dokumen.handler.js
        │                                                            ▲
        ├──► models/documentModel.js (SQLite)                        │
        ├──► services/pdfIndex.service.js (PDF Indexing)       bot/bot.js (Long Polling)
        └──► services/telegram.service.js (Notifikasi Admin)
```

### Notifikasi Otomatis Proses Bisnis
- Saat pengguna menambah (`POST /api/dokumen`), mengubah (`PUT /api/dokumen/:id`), atau menghapus (`DELETE /api/dokumen/:id`) dokumen melalui aplikasi web, `document.service.js` menyimpan perubahan ke SQLite terlebih dahulu.
- **Hanya setelah** operasi database berhasil, `telegram.service.js` mengirimkan notifikasi otomatis ke `TELEGRAM_CHAT_ID`.
- **Fail-Open:** Pengiriman notifikasi bersifat non-blocking dengan `AbortSignal.timeout(5000)` dan penanganan error internal. Jika Telegram API tidak dapat dihubungi atau `TELEGRAM_BOT_TOKEN` kosong, proses bisnis di aplikasi web tetap berhasil (`201 Created` / `200 OK`) dan data tetap tersimpan di SQLite.

**Contoh format notifikasi otomatis (`POST /api/dokumen`):**

```text
DOKUMEN BARU — RUANGPAHAM AI

ID Dokumen : #4
Judul      : Modul Integrasi Telegram.pdf
Halaman    : 18 halaman
Status     : Siap
Lampiran   : Metadata katalog

Status: Berhasil disimpan ke database
```

---

## 4. Implementasi Bot Command & Long Polling

### Daftar Perintah Bot (`src/bot/handlers/`)
| Command | Akses | Fungsi | Sumber Data |
|---|---|---|---|
| `/start` atau `/help` | Semua pengguna | Menampilkan panduan singkat & daftar perintah bot | Statis (`start.handler.js`) |
| `/dokumen` | Khusus Admin (`TELEGRAM_CHAT_ID`) | Menampilkan daftar dokumen aktif di katalog (maks. 20 entri + jumlah total) | Real SQLite via `documentService.listDocuments()` |
| `/status` | Khusus Admin (`TELEGRAM_CHAT_ID`) | Menampilkan status koneksi SQLite, jumlah dokumen (`Siap`, `Diproses`, `Gagal`), jumlah lampiran PDF, dan total halaman | Real SQLite via `documentService.getCatalogSummary()` |
| `/detail <id>` | Khusus Admin (`TELEGRAM_CHAT_ID`) | Menampilkan detail lengkap dokumen berdasarkan ID | Real SQLite via `documentService.getDocumentById(id)` |

Jika `chat_id` pengirim tidak cocok dengan `TELEGRAM_CHAT_ID`, bot menolak perintah administratif dengan balasan:
`Akses ditolak. Perintah administratif ini hanya dapat digunakan oleh admin RuangPaham.`

### Mekanisme Long Polling (`src/bot/bot.js`)
- Bot memanggil endpoint `getUpdates` secara berkala dengan `offset = lastUpdateId + 1` dan `timeout = 25` detik sehingga tidak memerlukan domain HTTPS/webhook publik saat dijalankan secara lokal.
- Guard `pollingActive` memastikan hanya ada **satu proses polling aktif** dalam satu instance aplikasi (mencegah error `409 Conflict`).
- Saat `SIGINT`/`SIGTERM` diterima, `stopBot()` menghentikan timer polling secara bersih.

### Screenshot Pengujian Live (Aplikasi Web & Bot Telegram `@RuangPahambot`)

**1. Proses Bisnis pada Aplikasi Web (`http://localhost:3000` — Dokumen `#4` Tersimpan ke SQLite):**
![Katalog Web RuangPaham AI dengan Dokumen Baru](./assets/week14-web-dokumen.png)

**2. Notifikasi Otomatis & Respons Perintah Bot (`/start`, `/dokumen`, `/status`, `/detail4`, `/detail 4`):**
![Notifikasi Otomatis dan Bot Command RuangPaham di Telegram](./assets/week14-telegram-live.png)

Pengujian live terhadap `@RuangPahambot` menunjukkan:
- Penambahan dokumen `#4` (`Modul 4 - Integrasi Telegram Bot.pdf`, `18 halaman`, status `Siap`) langsung memicu notifikasi `DOKUMEN BARU — RUANGPAHAM AI` ke admin.
- Perintah `/dokumen` mengembalikan daftar 4 dokumen aktual dari SQLite.
- Perintah `/status` mengembalikan statistik nyata (`Database: Connected (SQLite)`, `Total Dokumen: 4`, `Siap: 3`, `Diproses: 1`, `Total Halaman: 165 halaman`).
- Perintah tidak valid `/detail4` ditolak dengan pesan bantuan, sedangkan `/detail 4` menampilkan detail lengkap dokumen `#4` beserta timestamp `updated_at`.

---

## 5. Hasil Pengujian Integrasi

Pengujian dijalankan menggunakan `npm test` (`node --test tests/*.test.js`) termasuk suite integrasi khusus `src/tests/telegram.test.js`:

| No. | Skenario Pengujian | Hasil | Keterangan |
|---|---|---|---|
| 1 | Tambah dokumen invalid (`POST /api/dokumen` -> `400`) | **PASS** | Request ditolak validasi; notifikasi Telegram tidak dikirim (`0` pesan). |
| 2 | Tambah dokumen valid (`POST /api/dokumen` -> `201`) | **PASS** | Dokumen tersimpan ke SQLite dan notifikasi otomatis terkirim ke admin dengan ID & judul yang sesuai. |
| 3 | Simulasi Telegram API gagal / network error (Fail-Open) | **PASS** | `createDocument` tetap berhasil menyimpan dokumen ke SQLite tanpa crash; warning dicatat tanpa membocorkan token. |
| 4 | Perintah `/start` dari pengguna umum | **PASS** | Bot membalas panduan penggunaan RuangPaham AI. |
| 5 | Perintah `/dokumen` dari chat ID non-admin | **PASS** | Bot menolak akses dengan pesan `UNAUTHORIZED_MSG`. |
| 6 | Perintah `/dokumen`, `/status`, `/detail 1` dari admin sah | **PASS** | Bot mengambil data aktual dari SQLite melalui `document.service.js` dan mengembalikan daftar/statistik/detail yang akurat. |
| 7 | Perintah `/detail abc` (ID tidak valid) | **PASS** | Bot mengembalikan pesan validasi format perintah. |
| 8 | Mekanisme Long Polling (`offset` & single poller) | **PASS** | `offset` bertambah ke `update_id + 1` pada siklus berikutnya; pemanggilan `startBot()` kedua ditolak agar tidak terjadi konflik poller ganda. |

**Ringkasan Eksekusi `npm test`:** `17/17 tests passed, 0 failed` (`api.test.js`, `chat.test.js`, `pdf.test.js`, `telegram.test.js`).

### Analisis Singkat
- Menggunakan `fetch` bawaan Node.js 24 untuk Telegram Bot API menghilangkan kebutuhan library eksternal usang yang berpotensi memunculkan kerentanan dependensi sekaligus mempermudah injeksi mock dalam pengujian otomatis.
- Penempatan logika CRUD pada `document.service.js` memastikan baik aplikasi web maupun bot Telegram selalu membaca dan memproses data dari sumber tunggal (DRY).
- Pembatasan `TELEGRAM_CHAT_ID` mencegah pihak luar mengakses statistik atau daftar katalog melalui bot publik.
