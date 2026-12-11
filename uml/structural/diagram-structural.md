# Diagram Structural — RuangPaham AI

Dokumen ini berisi pemodelan struktur statis sistem **RuangPaham AI** secara umum, mencakup struktur basis data SQLite, arsitektur komponen aplikasi, pengelompokan direktori kode sumber, serta topologi *deployment* lokal.

---

## Ringkasan Diagram Structural

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Utama |
|---|---|---|---|
| **S1** | Class Diagram | Struktur 5 tabel SQLite beserta modul MVC dan service | `database.js`, `documentModel.js`, `controllers/`, `services/` |
| **S2** | Component Diagram | Arsitektur lapisan aplikasi dari browser, Express, SQLite, hingga Gemini API | `app.js`, `routes/`, `controllers/`, `services/`, `models/` |
| **S3** | Package Diagram | Organisasi direktori proyek dan ketergantungan antar-paket | `views/`, `public/`, `routes/`, `controllers/`, `services/`, `models/` |
| **S4** | Deployment Diagram | Lingkungan eksekusi aplikasi secara lokal beserta konektivitas eksternal | `Node.js`, `SQLite`, `Worker Thread`, `Google Gemini API` |

---

## Detail Diagram & Penjelasan

### S1. Class Diagram

**Tujuan:** Memetakan entitas basis data **SQLite** beserta struktur kelas/modul pada arsitektur MVC **RuangPaham AI**.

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

class HomeController {
  +getHomePage(req, res)
}
class ApiController {
  +getStatus(req, res)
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
class GeminiService {
  +askGemini(input) Reply
}
class PdfChatService {
  +askPdf(input) Reply
}
class PdfIndexService {
  +processPending() Promise
}
class PdfEmbeddingService {
  +indexPages(pages) Promise
  +embedQuestion(name, text) Promise
}
class DocumentModel {
  +getAllDocuments() List
  +getDocumentById(id) Document
  +getPdf(id) Buffer
  +getPages(id) List
  +createDocument(data, pdf) Document
  +updateDocument(id, data, pdf) Document
  +deleteDocument(id) bool
  +finishPdf(id, revision, result)
  +recordAnswer(id, revision) string
  +rateAnswer(id, helpful) bool
}

HomeController --> DocumentModel : baca katalog
ApiController --> DocumentModel : CRUD & unduh PDF
ApiController --> PdfIndexService : antrean ekstraksi
ChatController --> GeminiService : tanya katalog
ChatController --> PdfChatService : tanya isi PDF
ChatController --> DocumentModel : simpan penilaian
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

**Penjelasan:** Seluruh operasi baca dan tulis basis data dikelola terpusat oleh `DocumentModel` yang menghubungkan tabel utama `documents` dengan tabel lampiran PDF, teks per halaman, vektor indeks, dan penilaian jawaban.

---

### S2. Component Diagram

**Tujuan:** Menggambarkan hubungan antar-komponen sistem dari antarmuka pengguna di browser, server Express, pemrosesan latar belakang, hingga layanan AI eksternal.

```mermaid
flowchart LR
  subgraph BROWSER["Browser (Klien)"]
    EJS["views/index.ejs (Halaman Utama)"]
    JS["public/documents.js & chat.js"]
  end

  subgraph SERVER["Server Node.js + Express 5"]
    APP["app.js"]
    RT["routes/ (webRoutes, apiRoutes, chat.routes)"]
    CTRL["controllers/ (home, api, chat)"]
    SVC["services/ (gemini, pdfChat, pdfIndex, pdfEmbedding)"]
    WKR["services/pdfExtract.worker.js (Worker Thread)"]
    MOD["models/documentModel.js"]
  end

  subgraph DATA["Basis Data Lokal"]
    SQLITE[("SQLite: documents, document_pdfs, pdf_pages, pdf_answers, pdf_vectors")]
  end

  subgraph EXT["Layanan Eksternal"]
    LLM["Google Gemini API"]
  end

  JS -- "HTTP / JSON / Multipart" --> APP
  APP --> RT --> CTRL
  CTRL --> EJS
  CTRL --> MOD
  CTRL --> SVC
  SVC --> WKR
  SVC --> MOD
  MOD --> SQLITE
  SVC -. "HTTPS API" .-> LLM
```

**Penjelasan:** Aplikasi menerapkan arsitektur **MVC (Model-View-Controller)** dengan lapisan **Service** terpisah untuk menangani integrasi Gemini API dan ekstraksi PDF menggunakan *Worker Thread*.

---

### S3. Package Diagram

**Tujuan:** Memvisualisasikan pembagian folder proyek dan arah ketergantungan antar-paket kode sumber.

```mermaid
flowchart TB
  subgraph PVW["views/ & public/"]
    P1["index.ejs, documents.js, chat.js, styles.css"]
  end
  subgraph PRT["routes/"]
    P2["webRoutes.js, apiRoutes.js, chat.routes.js"]
  end
  subgraph PMW["middlewares/ & utils/"]
    P3["loggerMiddleware.js, studentAccess.js, validateChatInput.js, documentPdfUpload.js, documentValidation.js"]
  end
  subgraph PCT["controllers/"]
    P4["homeController.js, apiController.js, chatController.js"]
  end
  subgraph PSV["services/"]
    P5["gemini.service.js, pdfChat.service.js, pdfIndex.service.js, pdfEmbedding.service.js, pdfExtract.worker.js"]
  end
  subgraph PMD["models/ & config/"]
    P6["documentModel.js, database.js, gemini.js"]
  end

  PVW -. "HTTP Request" .-> PRT
  PRT --> PMW
  PRT --> PCT
  PCT --> PSV
  PCT --> PMD
  PSV --> PMD
```

**Penjelasan:** Setiap folder memiliki tanggung jawab spesifik sehingga perubahan pada tampilan (`views/`, `public/`), logika AI (`services/`), maupun skema database (`models/`, `config/`) dapat dilakukan secara modular.

---

### S4. Deployment Diagram

**Tujuan:** Menjelaskan lingkungan *runtime* tempat aplikasi dijalankan secara lokal beserta dependensi eksternalnya.

```mermaid
flowchart LR
  subgraph N1["Perangkat Pengguna"]
    BR["Web Browser (Desktop / Mobile)"]
  end

  subgraph N2["Server Lokal (localhost:3000)"]
    NODE["Node.js + Express 5 (app.js)"]
    WTHREAD["Worker Thread (pdfjs-dist)"]
    DBFILE[("data/ruangpaham.sqlite")]
  end

  subgraph N3["Cloud Service"]
    LLM["Google Gemini API (HTTPS)"]
  end

  BR -- "HTTP :3000" --> NODE
  NODE <--> WTHREAD
  NODE <--> DBFILE
  NODE -- "HTTPS" --> LLM
```

**Penjelasan:** Aplikasi berjalan secara mandiri pada **Node.js** dengan basis data berkas **SQLite** terintegrasi tanpa memerlukan server database terpisah, dan terhubung ke **Google Gemini API** melalui HTTPS untuk fitur asisten belajar.
