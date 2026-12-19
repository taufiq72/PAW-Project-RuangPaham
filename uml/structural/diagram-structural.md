# Diagram Structural — RuangPaham AI

Dokumen ini berisi pemodelan struktur statis sistem **RuangPaham AI** secara umum, mencakup struktur basis data SQLite, contoh *snapshot* instansiasi objek saat *runtime*, arsitektur komponen aplikasi, serta topologi *deployment* lokal (disesuaikan dengan urutan **1. Structure Diagram**: `1.1 Class Diagram` → `1.2 Object Diagram` → `1.3 Component Diagram` → `1.4 Deployment Diagram`).

---

## Ringkasan Diagram Structural

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Utama |
|---|---|---|---|
| **1.1** | Class Diagram | Struktur 5 tabel SQLite beserta modul MVC dan service | `database.js`, `documentModel.js`, `controllers/`, `services/` |
| **1.2** | Object Diagram | *Snapshot* instance data & relasi runtime pada satu dokumen PDF yang terindeks | `doc101`, `pdf101`, `page1`, `vec101`, `ans501`, `docModel` |
| **1.3** | Component Diagram | Arsitektur lapisan aplikasi dari browser, Express, SQLite, hingga Gemini API | `app.js`, `routes/`, `controllers/`, `services/`, `models/` |
| **1.4** | Deployment Diagram | Lingkungan eksekusi aplikasi secara lokal beserta konektivitas eksternal | `Node.js`, `SQLite`, `Worker Thread`, `Google Gemini API` |

*(Catatan: Pengelompokan direktori/paket kode sumber dapat dirujuk sebagai lampiran pendukung di luar urutan 1.1–1.4 sesuai diagram acuan.)*

---

## Detail Diagram & Penjelasan

### 1.1 Class Diagram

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

### 1.2 Object Diagram

**Tujuan:** Memperlihatkan contoh *instance* objek dan tautan (*links*) aktual pada *runtime*—misalnya satu dokumen modul belajar yang sudah selesai diekstraksi, memiliki vektor *embedding*, serta menerima penilaian jawaban pengguna.

```mermaid
classDiagram
direction LR

class doc101["doc101 : Document"] {
  id = 101
  title = "Modul Aljabar Linear"
  status = "indexed"
  pages = 12
  created_at = "2026-12-19T08:00:00Z"
  updated_at = "2026-12-19T08:05:00Z"
}

class pdf101["pdf101 : DocumentPdf"] {
  document_id = 101
  content = "<Buffer PDF>"
  revision = "rev-1"
  state = "completed"
  error = null
}

class page1["page1 : PdfPage"] {
  document_id = 101
  page = 1
  text = "Definisi matriks dan operasi..."
}

class vec101["vec101 : PdfVector"] {
  document_id = 101
  model = "text-embedding-004"
  vectors = "[0.012, -0.045, ...]"
}

class ans501["ans501 : PdfAnswer"] {
  id = "ans-501"
  document_id = 101
  revision = "rev-1"
  helpful = 1
}

class docModel["docModel : DocumentModel"] {
  adapter = "sqlite://data/ruangpaham.sqlite"
}

doc101 --> pdf101 : lampiran aktif
pdf101 --> page1 : hasil ekstrak
pdf101 --> vec101 : indeks vektor
pdf101 --> ans501 : riwayat jawab
docModel --> doc101 : kelola
docModel --> pdf101 : kelola
docModel --> page1 : kelola
docModel --> vec101 : kelola
docModel --> ans501 : kelola
```

**Penjelasan:** Berbeda dari *Class Diagram* yang bersifat skematis, *Object Diagram* menampilkan nilai atribut konkret pada satu skenario (`document_id = 101`, `revision = "rev-1"`), sehingga mempermudah verifikasi konsistensi relasi antar-tabel saat proses *indexing* dan tanya-jawab PDF berlangsung.

---

### 1.3 Component Diagram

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

### 1.4 Deployment Diagram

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
