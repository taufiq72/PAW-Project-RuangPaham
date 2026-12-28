# Tugas Praktikum PPAW Week 15 — Pengujian Menyeluruh, Monitoring Performa, dan Refactoring Aplikasi

---

## 1. Identitas Project dan Deskripsi Aplikasi

- **Nama Aplikasi:** RuangPaham AI — Asisten Belajar Dokumen & Katalog Materi Perkuliahan
- **Repository:** `https://github.com/taufiq72/PAW-Project-RuangPaham`
- **Kelompok / Kelas:** Kelompok 5 — Kelas C, Program Studi Teknologi Informasi, Universitas Muhammadiyah Yogyakarta
- **Anggota Kelompok:**
  - Faruq Hirzi Hafizhuddin (`20250140094`)
  - Nabil Rakha Kusuma Wardhana (`20250140211`)
  - Bagas Arif Aditya (`20250140220`)
  - Muhammad Taufiqurrohman (`20250140233`)
  - Khansa Hugo Agustian (`20250140236`)
- **Deskripsi Singkat:** Aplikasi web untuk mengelola katalog dokumen perkuliahan (CRUD + lampiran PDF), melakukan tanya-jawab berbasis metadata maupun isi halaman PDF menggunakan AI generatif (Gemini/DeepSeek), mengirim notifikasi serta menerima perintah admin melalui Telegram Bot (Long Polling), dan menyediakan observability melalui structured JSON logging serta endpoint monitoring performa.
- **Teknologi Utama:** Node.js `v24.18.0`, Express `5.3.0`, EJS `7.0.2`, SQLite bawaan (`node:sqlite`), `pdfjs-dist`, Native `fetch`, `node:test`, dan Playwright.

### Screenshot Tampilan Aplikasi
![Tampilan Aplikasi RuangPaham AI](./assets/week15-ui.png)

---

## 2. Hasil Review Kode Bersama Asisten

Baseline sebelum perubahan diverifikasi terlebih dahulu (`npm ci && npm test` pada folder `src/`: seluruh tes awal berjalan tanpa error pada SQLite lokal). Hasil review kode menyeluruh terhadap folder `src/controllers`, `src/services`, `src/middlewares`, `src/utils`, `src/routes`, `src/app.js`, dan `README.md` menemukan area perbaikan berikut:

| No. | Bagian Kode yang Direview | Temuan Masalah | Rekomendasi Perbaikan |
|---|---|---|---|
| 1 | `src/controllers/apiController.js`, `src/app.js`, `src/utils/documentValidation.js` | Duplikasi konstruksi respons JSON (`{ status: 'Error', message: ... }` dan `{ status: 'Success', ... }`) pada controller API dokumen dan error handler global di `app.js`, serta magic number batas validasi (`200`, `1`, `10000`) tersebar inline. | Ekstrak helper respons standar ke `src/utils/httpResponse.js` untuk API dokumen & error handler global (dengan mempertahankan kontrak `{ success }` pada `chatController`/`validateChatInput` agar kompatibel dengan frontend), dan rapikan konstanta validasi beserta JSDoc di `documentValidation.js`. |
| 2 | `src/services/aiProvider.service.js` | Fungsi `generateJson()` terlalu panjang (~115 baris) karena mencampur logika request, penanganan error jaringan, dan parsing respons untuk dua provider berbeda (DeepSeek & Gemini) dalam satu fungsi monolitik. | Pecah menjadi fungsi kecil bertangggung jawab tunggal: `postWithTimeout()`, `callDeepSeek()`, dan `callGemini()` agar lebih mudah dibaca, dipelihara, dan didokumentasikan dengan JSDoc. |
| 3 | `src/middlewares/loggerMiddleware.js` & `src/app.js` | Logger lama hanya mencetak teks polos `[timestamp] METHOD URL - Status: code` tanpa `X-Request-Id`, tanpa durasi (`response_time_ms`), tanpa format JSON terstruktur, dan mencatat `req.originalUrl` mentah termasuk query string; belum tersedia endpoint `/health`, `/ready`, maupun `/api/metrics`. | Refactor `loggerMiddleware.js` ke format JSON terstruktur dengan `X-Request-Id`, pengukuran presisi `process.hrtime.bigint()`, pembersihan query string dari path log, serta tambahkan `metrics.service.js` dan endpoint `/health`, `/ready`, `/api/metrics`. |
| 4 | `README.md` | Instruksi instalasi menuliskan `cd PAW-Project-RuangPaham && npm ci`, padahal `package.json` berada di dalam `src/`; belum mendokumentasikan fitur Telegram Bot (Week 14), endpoint monitoring (`/health`, `/ready`, `/api/metrics`), dan script load testing. | Perbarui `README.md` agar seluruh path folder, perintah jalankan/uji, variabel `.env`, dan daftar endpoint sinkron 100% dengan kondisi kode aktual. |

---

## 3. Minimal Dua Sesi Refactoring

### Sesi Refactoring 1 — Standardisasi HTTP Response & Dekomposisi `aiProvider.service.js`
- **Bagian yang Diperbaiki:** `src/utils/httpResponse.js` (baru), `src/utils/documentValidation.js`, `src/controllers/apiController.js`, dan `src/services/aiProvider.service.js`.
- **Alasan:** Menghilangkan duplikasi pola respons JSON antar-controller/middleware serta memecah fungsi `generateJson()` yang terlalu panjang menjadi helper per provider (`callDeepSeek`, `callGemini`, `postWithTimeout`) sesuai prinsip Single Responsibility.
- **Hasil Perubahan:** Controller lebih ringkas dan konsisten, konstanta validasi eksplisit, dan `aiProvider.service.js` terstruktur modular tanpa mengubah kontrak respons API sedikit pun.

**Bukti Perubahan (Sebelum pada baseline Week 14 `800fe2f` vs Sesudah — `src/controllers/apiController.js`):**

*Sebelum (`800fe2f`):*
```js
const notFound = res => res.status(404).json({ status: 'Error', message: 'Dokumen tidak ditemukan.' });
exports.getProducts = (req, res) => res.json({ status: 'Success', data: documentService.listDocuments() });
exports.createDocument = (req, res) => {
  const data = documentService.createDocument(req.documentData, req.documentPdf);
  res.location(`${req.baseUrl}${req.path.replace(/\/$/, '')}/${data.id}`).status(201).json({ status: 'Success', message: 'Dokumen berhasil ditambahkan.', data });
};
```

*Sesudah:*
```js
const documentService = require('../services/document.service');
const { sendSuccess, sendError, sendNotFound } = require('../utils/httpResponse');

exports.getProducts = (req, res) => sendSuccess(res, { data: documentService.listDocuments() });
exports.createDocument = (req, res) => {
  const data = documentService.createDocument(req.documentData, req.documentPdf);
  res.location(`${req.baseUrl}${req.path.replace(/\/$/, '')}/${data.id}`);
  return sendSuccess(res, { statusCode: 201, message: 'Dokumen berhasil ditambahkan.', data });
};
```

**Bukti Perubahan (`src/services/aiProvider.service.js`):**

*Sebelum:* `generateJson()` menangani percabangan penuh DeepSeek dan Gemini (~115 baris dalam 1 fungsi).

*Sesudah:*
```js
async function generateJson({ system, user, maxTokens, geminiSchema, missingKeyMessage, timeoutErrorMessage, fetchImpl = fetch }) {
  const config = getAiConfig();
  if (!config.apiKey) throw failure(503, missingKeyMessage);

  if (config.provider === 'deepseek') {
    return callDeepSeek(config, { system, user, maxTokens, timeoutErrorMessage, fetchImpl });
  }
  return callGemini(config, { system, user, maxTokens, geminiSchema, timeoutErrorMessage, fetchImpl });
}
```

---

### Sesi Refactoring 2 — Structured JSON Request Logger, `X-Request-Id`, dan Performance Monitoring
- **Bagian yang Diperbaiki:** `src/middlewares/loggerMiddleware.js`, `src/services/metrics.service.js` (baru), `src/controllers/monitoringController.js` (baru), `src/routes/monitoringRoutes.js` (baru), dan `src/app.js`.
- **Alasan:** Memberikan jejak audit request yang dapat di-parse mesin (`timestamp`, `request_id`, `method`, `path`, `status`, `response_time_ms`), mencegah kebocoran parameter sensitif melalui query string pada log, dan menyediakan endpoint standar observabilitas (`GET /health`, `GET /ready`, `GET /api/metrics`).
- **Hasil Perubahan:** Setiap request otomatis memiliki header respons `X-Request-Id`, durasi diukur presisi dengan `process.hrtime.bigint()`, metrik `p50`/`p95`/`p99`/`total_requests`/`error_5xx`/`memory_usage_mb` tercatat dalam ring buffer terbatas (maks. 5.000 sampel) sehingga aman dari memory leak.

**Bukti Perubahan (Sebelum vs Sesudah — `src/middlewares/loggerMiddleware.js`):**

*Sebelum:*
```js
const logger = (req, res, next) => {
  const timestamp = new Date().toISOString();
  res.on('finish', () => {
    console.log(`[${timestamp}] ${req.method} ${req.originalUrl} - Status: ${res.statusCode}`);
  });
  next();
};
```

*Sesudah:*
```js
function logger(req, res, next) {
  const startNs = process.hrtime.bigint();
  const requestId = resolveRequestId(req.get('X-Request-Id'));
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const roundedDuration = Math.round(durationMs * 100) / 100;
    const cleanPath = (req.originalUrl || req.url || '/').split('?')[0];

    metricsService.recordRequest({ method: req.method, path: cleanPath, status: res.statusCode, durationMs: roundedDuration });
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      request_id: requestId,
      method: req.method,
      path: cleanPath,
      status: res.statusCode,
      response_time_ms: roundedDuration
    }));
  });

  next();
}
```

---

## 4. Hasil Pengujian Ulang Setelah Refactoring

Pengujian ulang dilakukan setiap selesai sesi refactoring menggunakan `npm test` (`node --test tests/*.test.js`) pada Express + SQLite nyata:

| Suite Pengujian | Cakupan Fitur yang Diuji | Hasil |
|---|---|---|
| `tests/api.test.js` | CRUD dokumen SQLite, alias `/api/produk`, persistensi antar-proses, validasi error `400`/`404`, escaping XSS di EJS, structured JSON log & header `X-Request-Id`, pencegahan reseed | **4/4 PASS** |
| `tests/chat.test.js` | Validasi input chat, penolakan off-topic & prompt injection, jawaban katalog langsung dari SQLite, kontrak provider AI & fail-closed error (`429`/`502`/`503`) | **5/5 PASS** |
| `tests/monitoring.test.js` | Endpoint `GET /health`, `GET /ready`, `GET /api/metrics`, sanitasi query string pada log, serta alur E2E skenario sukses (CRUD + chat) & skenario gagal/validasi ditolak (`400`/`404`) | **3/3 PASS** |
| `tests/pdf.test.js` | Unggah & ekstraksi PDF, kutipan halaman, rating jawaban sekali pakai, invalidasi revisi, penolakan file invalid/oversized/tanpa teks, proteksi Basic Auth & CSRF header | **4/4 PASS** |
| `tests/telegram.test.js` | Notifikasi otomatis pasca-CRUD sukses, fail-open saat Telegram gagal, otorisasi admin chat ID, command `/start`, `/dokumen`, `/status`, `/detail`, dan single-poller Long Polling | **4/4 PASS** |

**Total Hasil:** **20/20 test PASS, 0 FAIL.** Tidak ditemukan regresi fungsional setelah kedua sesi refactoring.

### Bukti Pengujian Manual E2E (Browser & Notifikasi Live)
- **Skenario Berhasil (Upload PDF, Edit, dan Tanya Isi PDF dengan Rujukan Halaman):**
  ![Pengujian E2E Mode Isi PDF](./assets/week15-e2e-pdf-chat.png)
- **Skenario Gagal / Validasi Ditolak (Validasi Browser Menolak Judul Kosong pada Form dengan Halaman `0` + Notifikasi Hapus Telegram; validasi server `400` dengan objek `errors` diverifikasi pada `tests/monitoring.test.js` dan `tugas/tugas-week12.md`):**
  ![Pengujian E2E Validasi Ditolak](./assets/week15-e2e-validation.png)

---

## 5. Link Video End-to-End Testing

Skenario E2E yang dijalankan terhadap server lokal (`http://localhost:3000`) dan database SQLite nyata:
1. Membuka halaman utama `/` (menampilkan 3 dokumen awal katalog RuangPaham AI).
2. **Skenario Berhasil:** Menambahkan dokumen baru via form / `POST /api/dokumen` (`201 Created`) -> memverifikasi dokumen muncul di daftar katalog & `GET /api/dokumen` -> mengubah dokumen via `PUT /api/dokumen/:id` (`200 OK`) -> menguji AI Assistant katalog (`POST /api/chat` -> `"Ada berapa dokumen?"`) -> menghapus dokumen uji (`DELETE /api/dokumen/:id`).
3. **Skenario Gagal / Validasi Ditolak:** Mengirim dokumen dengan judul kosong & halaman negatif (`400 Bad Request` dengan rincian field error), mengakses ID yang tidak ada (`GET /api/dokumen/999999` -> `404 Not Found`), dan mengirim prompt injection ke AI Chat (ditolak guardrail).
4. Memeriksa endpoint monitoring `GET /health`, `GET /ready`, dan `GET /api/metrics` serta memeriksa log JSON pada terminal server.

**Tautan Video Screen Recording E2E (Google Drive):**  
https://drive.google.com/file/d/1utFBfKI6I4PPsi-GjCRD89SJgWTAYeZ2/view?usp=sharing

---

## 6. Konfigurasi dan Hasil Load Testing

Pengujian beban dijalankan menggunakan script Node.js kustom **`src/scripts/load-test.js`** terhadap server RuangPaham AI aktif (`node app.js`) pada `http://localhost:3000`.

### Konfigurasi Pengujian
- **Target URL:** `http://localhost:3000`
- **Jumlah Request:** `200` request per endpoint (total `800` request)
- **Concurrency:** `20` worker paralel
- **Timeout per Request:** `5000 ms`
- **Endpoint yang Diuji:** `/health`, `/`, `/ready`, `/api/dokumen`
- **Perintah Eksekusi:**
  ```sh
  node scripts/load-test.js --target http://localhost:3000 --requests 200 --concurrency 20 --endpoints /health,/,/ready,/api/dokumen
  ```

### Tabel Hasil Load Testing (Data Aktual)

| Endpoint | p50 | p95 | p99 | RPS | HTTP Status |
| --- | --- | --- | --- | --- | --- |
| `/health` | 10.54 ms | 28.99 ms | 33.08 ms | 1105.69 | 200: 200 |
| `/` | 34.96 ms | 41.49 ms | 46.7 ms | 552.91 | 200: 200 |
| `/ready` | 9.27 ms | 19.17 ms | 20.07 ms | 1801.63 | 200: 200 |
| `/api/dokumen` | 12.85 ms | 21.57 ms | 26.46 ms | 1399.66 | 200: 200 |

### Snapshot `GET /api/metrics` Pasca-Load Testing
```json
{
  "status": "Success",
  "data": {
    "uptime_seconds": 2.79,
    "total_requests": 802,
    "error_5xx": 0,
    "http_status": { "200": 802 },
    "status_classes": { "2xx": 802, "3xx": 0, "4xx": 0, "5xx": 0 },
    "latency_ms": { "sample_size": 802, "p50": 5.6, "p95": 27.48, "p99": 33.29, "avg": 8.16, "max": 39.89 },
    "memory_usage_mb": { "rss": 63.06, "heap_used": 11.09, "heap_total": 19.88, "external": 2.6 },
    "timestamp": "2026-12-28T15:06:47.307Z"
  }
}
```

---

## 7. Analisis Log, Error, dan Kendala

### Contoh Log Request Aktual (Structured JSON)
```json
{"timestamp":"2026-12-28T15:06:46.361Z","request_id":"req-4e323c92-f15","method":"GET","path":"/health","status":200,"response_time_ms":4.85}
{"timestamp":"2026-12-28T15:06:46.424Z","request_id":"req-3aa4ae2c-b85","method":"GET","path":"/ready","status":200,"response_time_ms":1.26}
{"timestamp":"2026-12-28T15:06:46.533Z","request_id":"req-1bab6a7e-ae0","method":"GET","path":"/health","status":200,"response_time_ms":0.78}
```

### Rekapitulasi Status Request Selama Load Testing
| Status | Jumlah | Keterangan |
| --- | --- | --- |
| `200 OK` | 800 | Seluruh request pada `/health`, `/`, `/ready`, dan `/api/dokumen` berhasil diproses. |
| `4xx` | 0 | Tidak ada client error selama load testing. |
| `5xx` | 0 | Tidak ada server error (`error_5xx = 0`). |
| `Timeout` / Gagal Terhubung | 0 | Tidak ada request yang melebihi batas waktu `5000 ms`. |

### Analisis dan Kendala yang Ditemukan
- **Status Pengujian:** Pengujian berjalan **tanpa error** (`800/800` sukses, `0` error `4xx`/`5xx`, `0` timeout).
- **Performa Endpoint:** Endpoint HTML `/` memiliki latensi sedikit lebih tinggi (`p50 = 34.96 ms`, `RPS = 552.91`) dibandingkan endpoint JSON (`/ready` `p50 = 9.27 ms`, `/api/dokumen` `p50 = 12.85 ms`) karena proses rendering template EJS pada setiap request.
- **Konsumsi Memori (Snapshot Awal):** Pada snapshot awal (`uptime 2.79 detik`, client load-test dan server berjalan pada mesin lokal yang sama), penggunaan memori tercatat `rss = 63.06 MB` dan `heap_used = 11.09 MB` setelah `802` request. Catatan akses: endpoint `/health`, `/ready`, dan `/api/metrics` berada di belakang middleware `studentAccess.js` (terbuka di `localhost`, atau memerlukan HTTP Basic Auth bila `STUDENT_USERNAME`/`STUDENT_PASSWORD` diaktifkan).
- **Kendala Selama Pengujian:** Pada saat `TELEGRAM_BOT_TOKEN` belum diisi di `.env` lokal, server tetap berjalan normal dan mencatat pesan informatif `[Telegram] TELEGRAM_BOT_TOKEN kosong — Telegram Bot tidak diaktifkan.` tanpa mengganggu jalannya aplikasi web maupun pengujian beban.

---

## 8. Implementasi JSDoc

Dokumentasi JSDoc (`@param`, `@returns`, dan deskripsi fungsi) telah diterapkan pada seluruh modul inti yang dibuat dan direfactor:
- `src/services/document.service.js`
- `src/services/telegram.service.js`
- `src/services/metrics.service.js`
- `src/services/aiProvider.service.js`
- `src/controllers/apiController.js`
- `src/controllers/monitoringController.js`
- `src/middlewares/loggerMiddleware.js`
- `src/utils/documentValidation.js`
- `src/utils/httpResponse.js`
- `src/scripts/load-test.js`

**Contoh Implementasi JSDoc dari `src/services/metrics.service.js`:**
```js
/**
 * Menghitung persentil ke-p dari array angka yang sudah terurut menaik.
 *
 * @param {number[]} sortedValues - Array durasi (ms) terurut menaik.
 * @param {number} percentile - Nilai persentil (mis. 50, 95, 99).
 * @returns {number} Nilai persentil dalam milidetik.
 */
function calculatePercentile(sortedValues, percentile) {
  if (!sortedValues.length) return 0;
  const rank = Math.ceil((percentile / 100) * sortedValues.length) - 1;
  const index = Math.min(Math.max(rank, 0), sortedValues.length - 1);
  return round2(sortedValues[index]);
}
```

**Contoh Implementasi JSDoc dari `src/services/document.service.js`:**
```js
/**
 * Mengambil detail satu dokumen berdasarkan ID.
 *
 * @param {number} id - ID dokumen (bilangan bulat positif).
 * @returns {Object|null|undefined} Data dokumen atau null/undefined jika tidak ditemukan.
 */
function getDocumentById(id) {
  return Document.getDocumentById(id);
}
```

---

## 9. Ringkasan Perubahan `README.md` dan Dokumentasi Aplikasi

Pembaruan yang dilakukan pada `README.md` agar sesuai 100% dengan kondisi aplikasi terkini:
1. **Perbaikan Jalur Instalasi & Eksekusi:** Memperbaiki perintah dari `cd PAW-Project-RuangPaham` menjadi `cd PAW-Project-RuangPaham/src` sesuai lokasi aktual `package.json`.
2. **Pembaruan Struktur Folder Lengkap:** Menambahkan dokumentasi folder `bot/`, `scripts/`, `services/` (`document.service.js`, `telegram.service.js`, `metrics.service.js`), `utils/httpResponse.js`, `controllers/monitoringController.js`, dan folder `tugas/`.
3. **Konfigurasi Environment Terbaru:** Menambahkan variabel Telegram Bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_POLLING_ENABLED`) dengan peringatan keamanan agar `.env` tidak diunggah ke Git.
4. **Daftar Endpoint & Perintah Lengkap:** Menambahkan dokumentasi `GET /health`, `GET /ready`, `GET /api/metrics`, serta daftar perintah Telegram Bot (`/start`, `/dokumen`, `/status`, `/detail <id>`).
5. **Panduan Pengujian & Load Testing:** Menambahkan penjelasan `npm test`, `npm run test:frontend`, dan `npm run load-test` beserta parameter CLI yang tersedia.
