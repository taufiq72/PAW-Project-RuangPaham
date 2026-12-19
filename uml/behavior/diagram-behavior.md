# Diagram Behavior — RuangPaham AI

Dokumen ini berisi pemodelan alur perilaku sistem **RuangPaham AI** yang diselaraskan dengan **Kelompok Behaviour Diagram** pada gambar acuan:
- **2.1 Use Case Diagram**
- **2.2 Activity Diagram** (mencakup alur `POST /api/chat` dan alur manajemen dokumen & ekstraksi PDF)
- **2.3 Sequence Diagram**
- **2.4 State Machine Diagram** (mencakup siklus status dokumen/PDF dan status antarmuka Tanya RuangPaham)

---

## Ringkasan Diagram Behavior

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Utama |
|---|---|---|---|
| **2.1** | Use Case Diagram | Aktor dan fungsionalitas utama aplikasi | Pengguna, Sistem RuangPaham AI, Google Gemini API |
| **2.2** | Activity Diagram | Alur kerja `POST /api/chat` serta manajemen dokumen & ekstraksi PDF asinkron | `chatController.js`, `apiController.js`, `pdfIndex.service.js`, `documentModel.js` |
| **2.3** | Sequence Diagram | Urutan komunikasi kronologis dari browser ke server, SQLite, dan Gemini API | `documents.js`, `chat.js`, `controllers/`, `models/` |
| **2.4** | State Machine Diagram | Perubahan status dokumen/PDF dan transisi status UI panel Tanya RuangPaham | `documentModel.js`, `pdfExtract.worker.js`, `public/chat.js` |

---

## Detail Diagram & Penjelasan

### 2.1 Use Case Diagram

**Tujuan:** Menentukan batasan sistem, aktor, dan fungsi utama yang disediakan oleh aplikasi **RuangPaham AI**.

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

### 2.2 Activity Diagram

**Tujuan:** Merinci alur kerja (*workflow*) dan logika proses sistem pada dua skenario utama: **(a) Tanya RuangPaham (`POST /api/chat`)** dan **(b) Manajemen Dokumen & Ekstraksi PDF**.

#### 2.2a Alur Tanya RuangPaham (`POST /api/chat`)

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

#### 2.2b Manajemen Dokumen & Ekstraksi PDF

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

**Penjelasan:** Pada mode **Katalog**, pertanyaan umum dijawab langsung dari metadata SQLite atau dicocokkan melalui Gemini. Pada unggahan PDF, sistem menyimpan lampiran dengan status `Diproses` dan mengekstraksi teks secara asinkron agar antarmuka tetap responsif.

---

### 2.3 Sequence Diagram

**Tujuan:** Memetakan urutan komunikasi atau pertukaran pesan antar-objek berdasarkan *timeline* dari browser ke server, SQLite, *worker*, dan layanan AI.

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
  S->>M: Ambil metadata / halaman / vektor
  M-->>S: Data konteks
  S-->>C: Jawaban + rujukan sumber
  C-->>B: 200 OK (JSON)
  B-->>U: Tampilkan balasan & tombol rating
```

**Penjelasan:** Pemisahan *controller*, *service*, dan *model* menjaga alur HTTP tetap singkat sementara proses ekstraksi PDF berjalan di latar belakang.

---

### 2.4 State Machine Diagram

**Tujuan:** Mendefinisikan perubahan status (*state*) siklus hidup dokumen/PDF serta transisi status antarmuka percakapan akibat kejadian (*event*) tertentu.

#### 2.4a Siklus Status Dokumen & PDF

```mermaid
stateDiagram-v2
  [*] --> TanpaPDF : Buat dokumen tanpa lampiran
  [*] --> Diproses : Unggah / ganti lampiran PDF
  TanpaPDF --> Diproses : Lampirkan PDF baru
  Diproses --> Siap : Ekstraksi teks & embedding sukses
  Diproses --> Gagal : Ekstraksi gagal / error worker
  Gagal --> Diproses : Unggah ulang PDF
  Siap --> Diproses : Perbarui lampiran PDF
  TanpaPDF --> [*] : Hapus dokumen
  Siap --> [*] : Hapus dokumen
  Gagal --> [*] : Hapus dokumen
```

#### 2.4b Status Antarmuka Tanya RuangPaham

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Mengirim : Klik Kirim / Enter
  Mengirim --> MenungguRespons : Request POST /api/chat aktif
  MenungguRespons --> MenampilkanJawaban : 200 OK diterima
  MenungguRespons --> Error : Gagal jaringan / 4xx / 5xx
  MenampilkanJawaban --> Idle : Kirim pertanyaan baru / ganti mode
  Error --> Idle : Perbaiki input / coba lagi
```

**Penjelasan:** Diagram *state machine* memastikan validasi kesiapan dokumen sebelum mode **Isi PDF** dipanggil serta mencegah pengiriman ganda saat permintaan percakapan masih berlangsung.
