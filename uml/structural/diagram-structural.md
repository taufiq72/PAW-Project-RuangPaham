# Diagram Structural — RuangPaham AI (Pertemuan 12)

Dokumen ini berisi pemodelan struktur statis sistem **RuangPaham AI** (`http://localhost:3000`) menggunakan notasi UML berbasis Mermaid yang memetakan skema basis data SQLite, arsitektur komponen MVC & keamanan, organisasi paket/folder proyek, serta topologi *deployment* lokal.

---

## Ringkasan Diagram Structural

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Kode Utama |
|---|---|---|---|
| **S1** | Class Diagram | Relasi 5 tabel SQLite serta struktur kelas/modul MVC, middleware, dan service | `database.js`, `documentModel.js`, `controllers/`, `services/` |
| **S2** | Component Diagram | Arsitektur lapisan sistem dari browser, Express, Worker Thread, SQLite, hingga Gemini API | `app.js`, `middlewares/`, `services/`, `tests/` |
| **S3** | Package Diagram | Pembagian direktori proyek dan arah ketergantungan antar-modul (*separation of concerns*) | `views/`, `public/`, `routes/`, `controllers/`, `models/`, `config/` |
| **S4** | Deployment Diagram | Lingkungan eksekusi lokal Node.js, isolasi memori Worker Thread, berkas SQLite, dan HTTPS eksternal | `Node.js >= 22.13`, `ruangpaham.sqlite`, `.env`, `Google Gemini API` |

---

## Detail Diagram & Analisis

### S1. Class Diagram

**Tujuan:** Memetakan struktur 5 tabel basis data **SQLite** beserta relasi *foreign key* (`ON DELETE CASCADE`) dan hubungan antar-kelas/modul pada arsitektur MVC **RuangPaham AI**.

```mermaid
classDiagram
direction LR

class Document {
  +int id
  +string title
  +string status
  +int pages
  +string created_at
  +string updated_at
}
class DocumentPdf {
  +int document_id
  +blob content
  +string revision
  +string state
  +string error
}
class PdfPage {
  +int document_id
  +int page
  +string text
}
class PdfAnswer {
  +string id
  +int document_id
  +string revision
  +int helpful
}
class PdfVector {
  +int document_id
  +string model
  +string vectors
}

class ApiController {
  +getStatus(req, res)
  +validateId(req, res, next)
  +validateBody(req, res, next)
  +getProducts(req, res)
  +getDocument(req, res)
  +createDocument(req, res)
  +updateDocument(req, res)
  +deleteDocument(req, res)
  +downloadPdf(req, res)
}
class ChatController {
  +handleChat(req, res)
  +rate(req, res)
}
class HomeController {
  +getHomePage(req, res)
}
class StudentAccess {
  +studentAccess(req, res, next)
}
class ValidateChatInput {
  +validateChatInput(req, res, next)
}
class DocumentPdfUpload {
  +readMultipart(req, res, next)
  +parseMultipart(req, res, next)
}
class DocumentValidation {
  +parseId(value) int
  +validateDocument(body) Result
}
class GeminiService {
  +askGemini(input, opts) Reply
  +REFUSAL string
}
class PdfChatService {
  +askPdf(input, opts) Reply
}
class PdfIndexService {
  +processPending() Promise
}
class PdfEmbeddingService {
  +indexPages(pages, opts) Promise
  +embedQuestion(name, text, opts) Promise
}
class DocumentModel {
  +getAllDocuments() List
  +getDocumentById(id) Document
  +createDocument(data, pdf) Document
  +updateDocument(id, data, pdf) Document
  +deleteDocument(id) bool
  +finishPdf(id, revision, result)
  +recordAnswer(id, revision) string
  +rateAnswer(id, helpful) bool
}

ApiController --> DocumentValidation : validasi ID & body
ApiController --> DocumentPdfUpload : validasi multipart PDF
ApiController --> DocumentModel : CRUD & PDF
ApiController --> PdfIndexService : antrean ekstraksi
HomeController --> DocumentModel : baca katalog
ChatController --> ValidateChatInput : validasi & normalisasi
ChatController --> GeminiService : mode katalog
ChatController --> PdfChatService : mode isi PDF
ChatController --> DocumentModel : simpan feedback
GeminiService --> DocumentModel : ambil metadata
PdfChatService --> DocumentModel : ambil halaman & vektor
PdfChatService --> PdfEmbeddingService : pencarian semantik
PdfIndexService --> DocumentModel : simpan hasil ekstraksi
PdfIndexService --> PdfEmbeddingService : buat vektor embedding

Document "1" --> "0..1" DocumentPdf : memiliki lampiran
DocumentPdf "1" --> "0..*" PdfPage : diekstrak menjadi
DocumentPdf "1" --> "0..*" PdfAnswer : menghasilkan
DocumentPdf "1" --> "0..*" PdfVector : diindeks menjadi
```

**Penjelasan & Analisis:** Seluruh akses data terpusat pada `DocumentModel` yang mengelola 5 tabel SQLite dengan constraint integritas referensial (`ON DELETE CASCADE`), sehingga penghapusan atau pembaruan dokumen otomatis membersihkan berkas PDF, teks halaman, indeks vektor, dan riwayat penilaian jawaban lama.

---

### S2. Component Diagram

**Tujuan:** Menggambarkan arsitektur komponen tingkat tinggi dan jalur aliran data dari antarmuka browser menuju lapisan keamanan server, pemrosesan PDF latar belakang, basis data lokal, hingga layanan AI eksternal.

```mermaid
flowchart LR
  subgraph BROWSER["Browser (Klien)"]
    EJS["views/index.ejs (output ter-escape <%= %>)"]
    JS["public/documents.js & chat.js (DOM textContent)"]
  end

  subgraph SERVER["Server Node.js 22+ + Express 5"]
    AUTH["middlewares/studentAccess.js (Auth & Anti-CSRF)"]
    CTRL["controllers/ (home, api, chat)"]
    VAL["middlewares & utils/ (Validasi JSON, Chat & PDF)"]
    SVC["services/ (gemini, pdfChat, pdfIndex, pdfEmbedding)"]
    WKR["services/pdfExtract.worker.js (Worker Thread)"]
    MOD["models/documentModel.js (Parameterized SQL)"]
  end

  subgraph DATA["Basis Data Lokal"]
    SQLITE[("SQLite (WAL): documents, document_pdfs, pdf_pages, pdf_answers, pdf_vectors")]
  end

  subgraph EXT["Layanan AI Eksternal"]
    LLM["Google Gemini API (HTTPS)"]
  end

  subgraph TESTS["Pengujian Otomatis"]
    TST["node:test & Playwright Chromium"]
  end

  JS -- "HTTP + JSON / Multipart" --> AUTH
  AUTH --> CTRL
  CTRL --> VAL
  CTRL --> SVC
  CTRL --> MOD
  CTRL --> EJS
  SVC --> WKR
  SVC --> MOD
  MOD --> SQLITE
  SVC -. "HTTPS (x-goog-api-key)" .-> LLM
  TST -- "Uji terisolasi ke port acak" --> AUTH
```

**Penjelasan & Analisis:** Setiap permintaan dari klien wajib melewati gerbang `studentAccess` dan lapisan validasi sebelum masuk ke logika bisnis di `services/`. Ekstraksi teks PDF dipisahkan ke dalam `pdfExtract.worker.js` (*Worker Thread*) agar proses parsing dokumen berukuran hingga `10 MB` (maksimal `500` halaman) tidak memblokir *event loop* utama server Express.

---

### S3. Package Diagram

**Tujuan:** Memvisualisasikan pengelompokan direktori kode sumber dalam proyek `taufiq72-paw-project-ruangpaham` beserta arah ketergantungan antar-paket.

```mermaid
flowchart TB
  subgraph PVW["views/ & public/"]
    P1["index.ejs, documents.js, chat.js, styles.css"]
  end
  subgraph PRT["routes/"]
    P2["webRoutes.js, apiRoutes.js, chat.routes.js"]
  end
  subgraph PMW["middlewares/"]
    P3["loggerMiddleware.js, studentAccess.js, validateChatInput.js, documentPdfUpload.js"]
  end
  subgraph PCT["controllers/"]
    P4["homeController.js, apiController.js, chatController.js"]
  end
  subgraph PUT["utils/"]
    P5["documentValidation.js"]
  end
  subgraph PSV["services/"]
    P6["gemini.service.js, pdfChat.service.js, pdfIndex.service.js, pdfEmbedding.service.js, pdfExtract.worker.js"]
  end
  subgraph PMD["models/ & config/"]
    P7["documentModel.js, database.js, gemini.js"]
  end
  subgraph PTS["tests/ & docs/"]
    P8["api.test.js, chat.test.js, pdf.test.js, browser.cjs, Postman collections"]
  end

  PVW -. "HTTP / & /api" .-> PMW
  PMW --> PRT
  PRT --> PMW
  PRT --> PCT
  PCT --> PUT
  PCT --> PSV
  PCT --> PMD
  PSV --> PMD
  PTS --> PCT
  PTS --> PSV
  PTS --> PMD
```

**Penjelasan & Analisis:** Struktur direktori menerapkan prinsip *separation of concerns* secara ketat: lapisan presentasi (`views/`, `public/`) terpisah dari perutean (`routes/`), lapisan keamanan & validasi (`middlewares/`, `utils/`), logika integrasi AI & PDF (`services/`), serta akses data & konfigurasi rahasia (`models/`, `config/`).

---

### S4. Deployment Diagram

**Tujuan:** Menjelaskan lingkungan *runtime* tempat setiap bagian aplikasi dijalankan, mencakup spesifikasi Node.js, isolasi sumber daya lokal, berkas konfigurasi rahasia, serta lingkungan pengujian terisolasi.

```mermaid
flowchart LR
  subgraph N1["Perangkat Klien (Browser)"]
    BR["Browser menjalankan HTML EJS & JS lokal (textContent)"]
  end

  subgraph N2["Server Pengembang (localhost:3000)"]
    NODE["Node.js >= 22.13 + Express 5 (app.js)"]
    WTHREAD["Worker Thread (pdfjs-dist, batas memori 128 MB)"]
    ENV[".env (GEMINI_API_KEY & kredensial lokal, diabaikan Git)"]
    DBFILE[("data/ruangpaham.sqlite (SQLite WAL bawaan node:sqlite)")]
  end

  subgraph N3["Layanan AI Eksternal"]
    LLM["Google Gemini API (generativelanguage.googleapis.com, HTTPS)"]
  end

  subgraph N4["Lingkungan Pengujian Otomatis"]
    TEST["npm test (node:test dengan SQLite :memory: / temp)"]
    TESTUI["npm run test:frontend (Playwright Chromium headless)"]
  end

  BR -- "HTTP :3000 (JSON & multipart/form-data)" --> NODE
  NODE <--> WTHREAD
  NODE <--> DBFILE
  NODE -. "membaca" .-> ENV
  NODE -- "HTTPS (x-goog-api-key)" --> LLM
  TEST -. "uji backend terisolasi" .-> NODE
  TESTUI -. "uji E2E browser & SQLite" .-> NODE
```

**Penjelasan & Analisis:** Aplikasi dirancang ringkas dengan modul bawaan `node:sqlite` (mode *WAL*) sehingga tidak membutuhkan server DBMS eksternal. Seluruh kredensial (`GEMINI_API_KEY`, `STUDENT_USERNAME`, `STUDENT_PASSWORD`) disimpan pada berkas `.env` lokal yang dikecualikan dari Git, sementara *Worker Thread* dibatasi alokasi memorinya (`maxOldGenerationSizeMb: 128`) dan batas waktu `30` detik untuk mencegah kehabisan memori saat memproses PDF.
