# RuangPaham AI — Katalog Dokumen, Asisten Belajar PDF, Telegram Bot & Monitoring

Aplikasi web asisten belajar berbasis PDF dan katalog materi perkuliahan yang dibangun menggunakan **Node.js 24, Express 5, EJS, SQLite (`node:sqlite`), integrasi LLM (DeepSeek / Gemini), Telegram Bot (Long Polling), serta Structured Logging & Performance Monitoring**.

---

## Fitur Utama

1. **Katalog Dokumen (CRUD + SQLite):** Tambah, lihat daftar/detail, ubah, dan hapus dokumen materi perkuliahan secara persisten di SQLite (`src/data/ruangpaham.sqlite`).
2. **Unggah & Indeksasi PDF:** Mendukung unggah PDF berbasis teks (maks. 10 MB, 500 halaman, 250.000 karakter) melalui worker thread terisolasi (`pdfjs-dist`), termasuk ekstraksi halaman dan opsi indeks semantik (embedding).
3. **AI Assistant (`Tanya RuangPaham`):**
   - **Mode Katalog:** Menjawab pertanyaan daftar, jumlah, dan status dokumen langsung dari SQLite dengan guardrail domain & anti-prompt-injection.
   - **Mode Isi PDF:** Menjawab pertanyaan dan ringkasan (maks. 300 kata) berdasar kutipan halaman PDF beserta tautan rujukan halaman dan rating jawaban (`Membantu` / `Tidak Membantu`).
4. **Integrasi Telegram Bot Admin (Week 14):**
   - Notifikasi otomatis (fail-open, non-blocking) ke admin saat dokumen ditambahkan, diperbarui, atau dihapus melalui aplikasi web.
   - Perintah bot real-time dengan **Long Polling** (`/start`, `/dokumen`, `/status`, `/detail <id>`) menggunakan shared service (`document.service.js`) dan pembatasan akses `TELEGRAM_CHAT_ID`.
5. **Observability, Monitoring & Load Testing (Week 15):**
   - Structured JSON request logger dengan header pelacakan `X-Request-Id` dan durasi milidetik (`response_time_ms`) tanpa mencatat kredensial atau query sensitif.
   - Endpoint monitoring: `GET /health`, `GET /ready`, dan `GET /api/metrics` (`p50`, `p95`, `p99`, total request, distribusi status HTTP, error `5xx`, dan pemakaian memori proses).
   - Script load testing Node.js (`src/scripts/load-test.js`) untuk mengukur latensi dan RPS secara langsung terhadap server aktif.

---

## Teknologi yang Digunakan

- **Runtime:** Node.js `>=22.13.0` (diuji pada Node.js `v24.18.0`)
- **Framework Backend:** Express `5.x`
- **Template Engine & UI:** EJS `7.x`, CSS lokal, Vanilla JS (`Fetch API`)
- **Database:** SQLite bawaan Node.js (`node:sqlite` dengan WAL mode & foreign keys)
- **PDF Processing:** `pdfjs-dist` pada Node `worker_threads`
- **AI Provider:** Gemini API / DeepSeek API via native `fetch`
- **Bot Messaging:** Telegram Bot API via native `fetch` (Long Polling)
- **Testing:** `node:test` (`npm test`), Playwright (`npm run test:frontend`), Load Tester (`npm run load-test`)

---

## Struktur Folder Project

```text
PAW-Project-RuangPaham/
├── .gitignore
├── README.md
├── docs/
│   ├── catatan-script.txt            # Ringkasan arsitektur & catatan alur script
│   └── postman/
│       ├── RuangPaham.postman_collection.json
│       └── RuangPaham-AI.postman_collection.json
├── tugas/
│   ├── tugas-week12.md               # Pengujian keamanan (SQLi, XSS, validasi)
│   ├── week13-tugas.md               # Evaluasi integrasi AI generatif
│   ├── week14-tugas.md               # Dokumentasi integrasi Telegram Bot
│   ├── week15-tugas.md               # Dokumentasi review, refactor, E2E & load test
│   └── assets/                       # Screenshot hasil pengujian aktual
├── uml/                              # Diagram structural & behavior
└── src/
    ├── app.js                        # Entry point Express, routing, error handler & bot startup
    ├── package.json                  # Dependensi dan script npm
    ├── .env.example                  # Template variabel environment (tanpa secret)
    ├── bot/
    │   ├── bot.js                    # Engine Long Polling & dispatcher perintah Telegram
    │   └── handlers/
    │       ├── start.handler.js      # Handler /start & /help
    │       └── dokumen.handler.js    # Handler admin /dokumen, /status, /detail
    ├── config/
    │   ├── database.js               # Koneksi SQLite, skema tabel, seed awal
    │   ├── gemini.js                 # Konfigurasi provider AI (DeepSeek / Gemini)
    │   └── telegram.js               # Konfigurasi token, chat ID admin & guard
    ├── controllers/
    │   ├── apiController.js          # Handler REST API dokumen
    │   ├── chatController.js         # Handler AI chat & rating jawaban
    │   ├── homeController.js         # Render halaman utama EJS
    │   └── monitoringController.js   # Handler /health, /ready, /api/metrics
    ├── middlewares/
    │   ├── documentPdfUpload.js      # Parser & validasi multipart unggahan PDF
    │   ├── loggerMiddleware.js       # Structured JSON logger + X-Request-Id + metrik
    │   ├── studentAccess.js          # Pembatasan akses lokal / Basic Auth opsional
    │   └── validateChatInput.js      # Validasi payload chat & sanitasi input
    ├── models/
    │   └── documentModel.js          # Query SQLite parameterized
    ├── public/                       # Aset client-side (styles.css, documents.js, chat.js)
    ├── routes/
    │   ├── apiRoutes.js              # Routing /api/status, /api/chat, /api/dokumen, /api/produk
    │   ├── chatRoutes.js             # Routing /api/chat & feedback
    │   ├── monitoringRoutes.js       # Routing /health, /ready, /api/metrics
    │   └── webRoutes.js              # Routing halaman utama /
    ├── scripts/
    │   └── load-test.js              # Script load testing HTTP (p50, p95, p99, RPS)
    ├── services/
    │   ├── aiProvider.service.js     # Integrasi terpisah callDeepSeek & callGemini
    │   ├── document.service.js       # Shared DRY business logic (Web, API, Telegram)
    │   ├── gemini.service.js         # Logika chat mode katalog & guardrail
    │   ├── metrics.service.js        # Akumulator metrik performa & persentil latensi
    │   ├── pdfChat.service.js        # Retrieval & jawaban berbasis isi PDF
    │   ├── pdfEmbedding.service.js   # Opsional indeks vektor semantik PDF
    │   ├── pdfExtract.worker.js      # Worker thread ekstraksi teks PDF
    │   ├── pdfIndex.service.js       # Antrean pemrosesan PDF asinkron
    │   └── telegram.service.js       # Pengiriman pesan & notifikasi Telegram (fail-open)
    ├── tests/
    │   ├── api.test.js               # Pengujian CRUD, validasi, escaping & structured log
    │   ├── chat.test.js              # Pengujian chat katalog, guardrail & error provider
    │   ├── monitoring.test.js        # Pengujian /health, /ready, /api/metrics & alur E2E
    │   ├── pdf.test.js               # Pengujian upload PDF, ekstraksi, kutipan & auth
    │   ├── telegram.test.js          # Pengujian notifikasi, fail-open, command & polling
    │   └── browser.cjs               # Pengujian antarmuka Playwright
    ├── utils/
    │   ├── documentValidation.js     # Validasi ID & payload dokumen
    │   └── httpResponse.js           # Helper respons JSON standar (sendSuccess/sendError)
    └── views/
        └── index.ejs                 # Halaman utama RuangPaham AI
```

---

## Prasyarat & Konfigurasi Environment

1. Pastikan **Node.js >= 22.13** (disarankan Node.js 24 LTS) dan **npm** terpasang. Tidak memerlukan MySQL/XAMPP eksternal karena menggunakan SQLite bawaan Node.js.
2. Masuk ke folder `src/` dan salin `.env.example` menjadi `.env`:
   - PowerShell: `Copy-Item .env.example .env`
   - Bash/macOS/Linux: `cp .env.example .env`
3. Sesuaikan variabel pada `src/.env` sesuai kebutuhan (file `.env` diabaikan Git dan **tidak boleh** diunggah ke repository):

```dotenv
PORT=3000
HOST=localhost
DATABASE_PATH=./data/ruangpaham.sqlite

AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=GANTI_DENGAN_KEY_BARU_ANDA
DEEPSEEK_MODEL=deepseek-flash

GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite

# Telegram Bot Integration (Week 14)
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
TELEGRAM_POLLING_ENABLED=true
```

---

## Cara Instalasi dan Menjalankan Aplikasi

```sh
git clone https://github.com/taufiq72/PAW-Project-RuangPaham.git
cd PAW-Project-RuangPaham/src
npm ci
npm start
```

Untuk mode development dengan auto-reload:
```sh
npm run dev
```

Akses aplikasi melalui browser pada **`http://localhost:3000`**. Database SQLite dibuat otomatis di `src/data/ruangpaham.sqlite` beserta 3 dokumen contoh awal saat tabel pertama kali dibentuk.

---

## Daftar Endpoint

### Web & Monitoring
| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/` | Halaman utama katalog dokumen & panel AI Assistant |
| `GET` | `/health` | Liveness probe status proses server dan uptime |
| `GET` | `/ready` | Readiness probe aplikasi & status koneksi database SQLite |
| `GET` | `/api/metrics` | Snapshot metrik performa (`p50`, `p95`, `p99`, total request, status HTTP, error `5xx`, memori) |

### REST API Dokumen & AI Chat
| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/api/status` | Status backend dan koneksi database |
| `GET` | `/api/dokumen` | Daftar seluruh dokumen katalog (alias: `/api/produk`) |
| `GET` | `/api/dokumen/:id` | Detail dokumen berdasarkan ID (alias: `/api/produk/:id`) |
| `GET` | `/api/dokumen/:id/pdf` | Unduh/buka inline lampiran PDF berdasarkan revisi |
| `POST` | `/api/dokumen` | Tambah dokumen (JSON / `multipart/form-data` PDF) + notifikasi Telegram admin |
| `PUT` | `/api/dokumen/:id` | Perbarui dokumen + notifikasi Telegram admin |
| `DELETE` | `/api/dokumen/:id` | Hapus dokumen + notifikasi Telegram admin |
| `POST` | `/api/chat` | Pertanyaan AI mode `catalog` atau `pdf` (`action: "summary"` opsional) |
| `POST` | `/api/chat/answers/:id/feedback` | Penilaian jawaban PDF (`{ "helpful": true \| false }`) |

### Perintah Telegram Bot (Long Polling)
- `/start` atau `/help` — Panduan perintah bot
- `/dokumen` *(khusus admin `TELEGRAM_CHAT_ID`)* — Daftar dokumen terkini dari SQLite
- `/status` *(khusus admin `TELEGRAM_CHAT_ID`)* — Statistik katalog & status database
- `/detail <id>` *(khusus admin `TELEGRAM_CHAT_ID`)* — Detail satu dokumen berdasarkan ID

---

## Pengujian Aplikasi & Load Testing

Jalankan seluruh perintah berikut dari dalam direktori `src/`:

### 1. Unit, Integrasi, Monitoring & E2E Backend Test
```sh
npm test
```
Menjalankan seluruh suite `tests/*.test.js` (`api.test.js`, `chat.test.js`, `monitoring.test.js`, `pdf.test.js`, `telegram.test.js`) pada database SQLite terisolasi.

### 2. Pengujian Frontend (Playwright)
```sh
npx playwright install chromium --only-shell
npm run test:frontend
```

### 3. Uji Beban (Load Testing)
Pastikan server berjalan (`npm start`), lalu jalankan pada terminal terpisah:
```sh
npm run load-test
```
Atau dengan konfigurasi kustom:
```sh
node scripts/load-test.js --target http://localhost:3000 --requests 200 --concurrency 20 --endpoints /health,/,/ready,/api/dokumen
```
Script menghasilkan tabel Markdown lengkap berisi `p50`, `p95`, `p99`, `RPS`, dan distribusi `HTTP Status`.

---

## Catatan Keamanan

- Seluruh query SQLite menggunakan parameter binding (tahan SQL Injection) dan tampilan EJS/JS melakukan escaping/menggunakan `textContent` (tahan XSS).
- Structured logger menghapus query string dari `path` dan tidak pernah mencatat body request, password, token Telegram, maupun API key AI.
- Secara default akses dibatasi ke `localhost`; atur `STUDENT_USERNAME` dan `STUDENT_PASSWORD` pada `.env` bila ingin mengaktifkan autentikasi HTTP Basic.
