# Diagram Behavior — RuangPaham AI

Dokumen ini berisi pemodelan alur perilaku sistem **RuangPaham AI** secara umum, mulai dari interaksi pengguna dengan katalog dokumen, pemrosesan unggahan PDF, alur tanya jawab asisten belajar, hingga perpindahan status antarmuka pengguna.

---

## Ringkasan Diagram Behavior

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Utama |
|---|---|---|---|
| **B1** | Use Case Diagram | Aktor dan fungsionalitas utama aplikasi | Pengguna, Sistem RuangPaham AI, Google Gemini API |
| **B2a** | Activity Diagram (`POST /api/chat`) | Alur pemrosesan pertanyaan mode Katalog dan mode Isi PDF | `chatController.js`, `gemini.service.js`, `pdfChat.service.js` |
| **B2b** | Activity Diagram (Manajemen Dokumen & PDF) | Alur tambah/ubah dokumen, ekstraksi halaman PDF asinkron, dan tampilan katalog | `apiController.js`, `pdfIndex.service.js`, `documentModel.js` |
| **B3** | Sequence Diagram (Alur Aplikasi Utama) | Urutan komunikasi kronologis dari browser ke server, SQLite, dan Gemini API | `documents.js`, `chat.js`, `controllers/`, `models/` |
| **B4** | State Diagram (Siklus Status Dokumen & PDF) | Perpindahan status dokumen dari proses ekstraksi hingga siap digunakan | `documentModel.js`, `pdfExtract.worker.js` |
| **B5** | State Diagram (Antarmuka Tanya RuangPaham) | Transisi status UI panel percakapan saat mengirim dan menerima jawaban | `public/chat.js` |

---

## Detail Diagram & Penjelasan

### B1. Use Case Diagram

**Tujuan:** Memetakan peran pengguna dan fungsi-fungsi utama yang disediakan oleh aplikasi **RuangPaham AI**.

```mermaid
flowchart LR
  U(["Mahasiswa / Pengguna"])
  AI(["Google Gemini API"])

  subgraph SYS["Sistem RuangPaham AI"]
    UC1(["Lihat Daftar & Detail Dokumen"])
    UC2(["Tambah, Edit & Hapus Dokumen"])
    UC3(["Unggah & Buka Lampiran PDF"])
    UC4(["Tanya Informasi Katalog"])
    UC5(["Tanya & Ringkas Isi Materi PDF"])
    UC6(["Nilai Kualitas Jawaban AI"])
  end

  U --> UC1
  U --> UC2
  U --> UC3
  U --> UC4
  U --> UC5
  U --> UC6

  UC4 --> AI
  UC5 --> AI
```

**Penjelasan:** Pengguna dapat mengelola katalog materi perkuliahan (CRUD), melampirkan berkas PDF berbasis teks, serta memanfaatkan asisten belajar untuk menanyakan informasi katalog maupun merangkum dan menggali isi materi PDF.

---

### B2a. Activity Diagram — Alur Tanya RuangPaham (`POST /api/chat`)

**Tujuan:** Menggambarkan alur kerja sistem dalam memproses pertanyaan pengguna berdasarkan mode yang dipilih (**Katalog** atau **Isi PDF**).

```mermaid
flowchart TD
  S((Mulai)) --> V0{"Input pesan terisi?"}
  V0 -- "Tidak" --> Y["Tampilkan petunjuk pengisian"]
  V0 -- "Ya" --> A["Kirim permintaan POST /api/chat"]
  A --> M{"Mode pertanyaan?"}
  M -- "Katalog" --> DBQ{"Cocok pertanyaan langsung katalog?"}
  DBQ -- "Ya" --> DBR["Ambil data jumlah/daftar/status dari SQLite"]
  DBQ -- "Tidak" --> GEM1["Kirim konteks metadata ke Gemini API"]
  M -- "Isi PDF" --> PDFC{"Dokumen berstatus Siap?"}
  PDFC -- "Tidak" --> E409["Kembalikan info dokumen belum siap"]
  PDFC -- "Ya" --> RET["Ambil halaman/potongan teks relevan"]
  RET --> GEM2["Kirim pertanyaan & konteks halaman ke Gemini API"]
  GEM1 --> OUT["Susun balasan & sumber dokumen"]
  GEM2 --> OUT
  DBR --> OUT
  OUT --> Z((Selesai))
  Y --> Z
  E409 --> Z
```

**Penjelasan:** Pada mode **Katalog**, pertanyaan umum dijawab langsung dari metadata SQLite atau dicocokkan melalui Gemini. Pada mode **Isi PDF**, sistem mengambil halaman yang relevan dari dokumen aktif lalu menyusun jawaban beserta rujukan halamannya.

---

### B2b. Activity Diagram — Manajemen Dokumen & Ekstraksi PDF

**Tujuan:** Memvisualisasikan proses penyimpanan dokumen baru/perubahan, ekstraksi teks PDF di latar belakang, serta pembaruan tampilan katalog di browser.

```mermaid
flowchart TD
  S2((Mulai)) --> R1["Pengguna mengisi form Tambah / Edit Dokumen"]
  R1 --> UP{"Ada lampiran file PDF?"}
  UP -- "Tidak" --> INS1["Simpan metadata dokumen ke SQLite"]
  UP -- "Ya" --> INS2["Simpan metadata (status: Diproses) & BLOB PDF"]
  INS2 --> WKR["Jalankan Worker Thread ekstraksi teks per halaman"]
  WKR --> CHK{"Ekstraksi berhasil?"}
  CHK -- "Ya" --> OK["Simpan teks halaman & ubah status menjadi Siap"]
  CHK -- "Tidak" --> FAIL["Ubah status menjadi Gagal & simpan keterangan"]
  INS1 --> VIEW["Perbarui tampilan daftar kartu dokumen di browser"]
  OK --> VIEW
  FAIL --> VIEW
  VIEW --> Z2((Selesai))
```

**Penjelasan:** Jika pengguna melampirkan berkas PDF, sistem menyimpannya terlebih dahulu dengan status `Diproses` dan menjalankan proses ekstraksi teks per halaman secara asinkron agar antarmuka pengguna tetap responsif.

---

### B3. Sequence Diagram (Alur Aplikasi Utama)

**Tujuan:** Menunjukkan urutan interaksi kronologis antar-komponen dari sisi antarmuka pengguna hingga basis data dan layanan AI.

```mermaid
sequenceDiagram
  actor U as Mahasiswa
  participant B as Browser (documents.js / chat.js)
  participant C as Controller (apiController / chatController)
  participant M as documentModel (SQLite)
  participant W as pdfIndex.service & Worker
  participant S as Service AI (gemini / pdfChat)

  U->>B: Simpan dokumen baru beserta PDF
  B->>C: POST /api/dokumen (multipart/form-data)
  C->>M: createDocument(data, pdf)
  M-->>C: Metadata dokumen (status: Diproses)
  C->>W: processPending() (asinkron)
  C-->>B: 201 Created
  W->>M: finishPdf(pages, status: Siap)

  U->>B: Kirim pertanyaan pada Tanya RuangPaham
  B->>C: POST /api/chat
  C->>S: askGemini / askPdf
  S->>M:
