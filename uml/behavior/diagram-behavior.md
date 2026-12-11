# Diagram Behavior — RuangPaham AI (Pertemuan 12)

Dokumen ini berisi pemodelan perilaku sistem **RuangPaham AI** (`http://localhost:3000`) menggunakan notasi UML berbasis Mermaid yang memetakan aktor, alur pemrosesan chat AI, validasi unggah/render dokumen aman, urutan komunikasi komponen, pengujian keamanan otomatis, serta siklus status antarmuka pengguna.

---

## Ringkasan Diagram Behavior

| Kode | Nama Diagram | Fokus Pemodelan | Komponen Kode Utama |
|---|---|---|---|
| **B1** | Use Case Diagram | Aktor, fungsi operasional pengguna, dan pengujian keamanan | Seluruh sistem & Google Gemini API |
| **B2a** | Activity Diagram (`POST /api/chat`) | Alur validasi input, filter *prompt injection*, retrieval PDF, dan *fail-closed grounding* | `validateChatInput.js`, `gemini.service.js`, `pdfChat.service.js` |
| **B2b** | Activity Diagram (`POST /api/dokumen` & `GET /`) | Validasi berkas PDF, penyimpanan berparameter, ekstraksi *Worker Thread*, dan render aman | `documentPdfUpload.js`, `documentModel.js`, `index.ejs` |
| **B3** | Sequence Diagram (Aplikasi Utama) | Urutan komunikasi kronologis dari browser ke controller, model SQLite, dan service AI | `documents.js`, `chat.js`, `apiController.js`, `chatController.js` |
| **B4** | Sequence Diagram (Pengujian Keamanan) | Alur eksekusi `npm test` untuk memverifikasi ketahanan terhadap SQLi, XSS, dan Prompt Injection | `tests/api.test.js`, `tests/chat.test.js`, `app.js` |
| **B5** | State Diagram (Antarmuka Chat) | Transisi status UI panel percakapan saat memproses pesan dan menangani galat | `public/chat.js` |

---

## Detail Diagram & Analisis

### B1. Use Case Diagram

**Tujuan:** Memetakan batas sistem **RuangPaham AI**, aktor yang terlibat, serta hubungan ketergantungan (`include`) antara fitur utama dengan mekanisme keamanan.

```mermaid
flowchart LR
  M(["Mahasiswa / Pengguna"])
  P(["Penguji Keamanan"])
  L(["Google Gemini API"])

  subgraph SYS["Sistem RuangPaham AI (Pertemuan 12)"]
    UC1(["Kelola katalog & unggah PDF"])
    UC2(["Tanya RuangPaham (Mode Katalog & Isi PDF)"])
    UC3(["Validasi input di klien"])
    UC4(["Validasi, normalisasi & cek CSRF/Auth di server"])
    UC5(["Simpan & query SQLite dengan parameter binding"])
    UC6(["Render katalog, detail & chat aman (EJS & textContent)"])
    UC7(["Jalankan pengujian keamanan (node:test & Playwright)"])
    UC8(["Uji SQLi, XSS, Prompt Injection & Boundary"])
    UC9(["Dokumentasikan hasil uji pada tugas/week12-tugas.md"])
  end

  M --> UC1
  M --> UC2
  M --> UC6
  P --> UC7
  P --> UC8
  P --> UC9

  UC1 -. "include" .-> UC3
  UC1 -. "include" .-> UC4
  UC1 -. "include" .-> UC5
  UC2 -. "include" .-> UC3
  UC2 -. "include" .-> UC4
  UC2 --> L
```

**Penjelasan & Analisis:** Sistem memisahkan peran operasional **Mahasiswa/Pengguna** dari **Penguji Keamanan**. Setiap aksi pengelolaan dokumen (`UC1`) dan interaksi AI (`UC2`) wajib melewati validasi klien, validasi/autentikasi server, serta *parameterized query* sebelum data disimpan atau diteruskan ke layanan eksternal **Google Gemini API**.

---

### B2a. Activity Diagram — `POST /api/chat`

**Tujuan:** Menggambarkan alur percabangan logika dan lapisan penyaringan keamanan saat pengguna mengirim pertanyaan melalui fitur *Tanya RuangPaham* (baik mode **Katalog** maupun **Isi PDF**).

```mermaid
flowchart TD
  S((Mulai)) --> V0{"Validasi klien: pesan tidak kosong & PDF terpilih?"}
  V0 -- "Tidak" --> Y["Tampilkan petunjuk / tahan tombol Kirim"]
  V0 -- "Ya" --> A["Kirim POST /api/chat (JSON, maks 100 KB)"]
  A --> S0{"studentAccess: localhost / Basic Auth & bukan cross-site?"}
  S0 -- "Tidak" --> E403["401 / 403 Akses ditolak"]
  S0 -- "Ya" --> B{"validateChatInput: pesan 1–1000 char & parameter valid?"}
  B -- "Tidak" --> C["400 Bad Request dengan pesan validasi"]
  B -- "Ya" --> N["Normalisasi NFKC & trim pesan"]
  N --> M{"mode === 'pdf'?"}
  M -- "Tidak (Katalog)" --> INJ{"Deteksi regex injection / di luar domain?"}
  INJ -- "Ya" --> REF["200 OK: balasan penolakan standar (REFUSAL)"]
  INJ -- "Tidak" --> DBQ{"Cocok pola query langsung SQLite?"}
  DBQ -- "Ya" --> DBR["Susun jawaban dari fakta SQLite"]
  DBQ -- "Tidak" --> GEM1["Panggil Gemini API (systemInstruction terpisah)"]
  M -- "Ya (Isi PDF)" --> PDFC{"Dokumen ada, punya PDF & status Siap?"}
  PDFC -- "Tidak" --> E409["400 / 404 / 409 Status tidak siap"]
  PDFC -- "Ya" --> RET["Ambil halaman/chunk relevan (kata kunci / embedding)"]
  RET --> GEM2["Panggil Gemini API (JSON Schema)"]
  GEM1 --> VER{"Validasi JSON, ID/kutipan cocok dengan sumber?"}
  GEM2 --> VER
  VER -- "Gagal / Error API" --> E502["502 / 503 Pesan error generik (tanpa bocor detail)"]
  VER -- "Valid" --> OUT["200 OK: reply terverifikasi + sources"]
  Y --> Z((Selesai))
  E403 --> Z
  C --> Z
  REF --> Z
  DBR --> Z
  E409 --> Z
  E502 --> Z
  OUT --> Z
```

**Penjelasan & Analisis:** Permintaan dibatasi maksimal `100 KB`, diperiksa asal situsnya oleh `studentAccess`, lalu dinormalisasi (`NFKC`) oleh `validateChatInput`. Percobaan *prompt injection* dan pertanyaan di luar domain langsung ditolak sebelum memanggil API eksternal, sedangkan respons dari Gemini wajib lolos verifikasi struktur JSON dan kecocokan kutipan/ID (*fail-closed*) agar model tidak dapat menyisipkan halusinasi atau perintah berbahaya.

---

### B2b. Activity Diagram — `POST /api/dokumen` & Render Aman (`GET /`)

**Tujuan:** Memvisualisasikan proses penyimpanan metadata dokumen, validasi berkas lampiran PDF, ekstraksi teks secara asinkron, serta mekanisme *output escaping* saat halaman utama dirender.

```mermaid
flowchart TD
  S2((Mulai)) --> R1["Terima POST /api/dokumen (JSON atau multipart/form-data)"]
  R1 --> UP{"Ada lampiran PDF?"}
  UP -- "Ya" --> UPCHK{"MIME application/pdf, <= 10 MB, header %PDF- & %%EOF?"}
  UPCHK -- "Tidak" --> E400U["400 / 413 Tolak berkas tidak valid"]
  UPCHK -- "Ya" --> VAL
  UP -- "Tidak" --> VAL{"validateDocument: title 1–200 char, pages 1–10000, status valid?"}
  VAL -- "Tidak" --> E400["400 Bad Request dengan objek errors"]
  VAL -- "Ya" --> INS["INSERT INTO documents (?, ?, ?) dengan parameter binding"]
  INS --> WKR{"Ada PDF?"}
  WKR -- "Ya" --> IDX["processPending() -> pdfExtract.worker.js ekstrak halaman"]
  WKR -- "Tidak" --> RES201
  IDX --> RES201["201 Created: kembalikan metadata dokumen"]
  RES201 --> GETR["Browser / Penguji memanggil GET /"]
  GETR --> EJS["EJS merender <%= doc.title %> (HTML-escaped otomatis)"]
  EJS --> DOM["Client (documents.js) memperbarui kartu via textContent"]
  DOM --> Z2((Selesai))
  E400U --> Z2
  E400 --> Z2
```

**Penjelasan & Analisis:** Unggahan `multipart/form-data` diperiksa oleh `middlewares/documentPdfUpload.js` untuk memastikan file benar-benar berformat PDF (`%PDF-` hingga `%%EOF`) dan tidak melebihi `10 MB`. Data disimpan melalui *parameterized query* untuk mencegah *SQL Injection*, sedangkan tampilan di browser dilindungi dari *Stored XSS* melalui tag `<%= ... %>` pada EJS dan properti `textContent` pada DOM.

---

### B3. Sequence Diagram (Alur Aplikasi Utama)

**Tujuan:** Menunjukkan urutan interaksi kronologis antar-objek/modul dari sisi klien hingga basis data dan layanan AI dalam satu sesi penggunaan aplikasi.

```mermaid
sequenceDiagram
  actor U as Mahasiswa
  participant B as Browser (documents.js / chat.js)
  participant MW as Middleware (studentAccess & validator)
  participant C as Controller (apiController / chatController)
  participant M as documentModel (SQLite)
  participant S as gemini.service

  U->>B: Isi form Tambah Dokumen dan klik Simpan
  B->>MW: POST /api/dokumen (JSON / multipart)
  MW->>MW: Cek origin/auth & validateDocument(body)
  MW->>C: createDocument(req, res)
  C->>M: INSERT INTO documents (title, status, pages) VALUES (?, ?, ?)
  M-->>C: Data dokumen tersimpan
  C-->>B: 201 Created (JSON data)
  Note over B: Kartu dirender dengan textContent (anti-XSS)

  U->>B: Ketik pertanyaan di Tanya RuangPaham dan klik Kirim
  B->>MW: POST /api/chat (JSON, maks 100 KB)
  MW->>MW: validateChatInput(body) & normalisasi NFKC
  MW->>C: handleChat(req, res)
  C->>S: askGemini(chatInput)
  S->>S: Cek filter injection & domain guardrail
  S->>M: getAllDocuments() / getDocumentById()
  M-->>S: Metadata terverifikasi
  S-->>C: reply terverifikasi (tanpa bocor system prompt)
  C-->>B: 200 OK (success: true, data)
  Note over B: Gelembung chat dirender dengan textContent
  B-->>U: Tampilkan jawaban
```

**Penjelasan & Analisis:** Alur pesan menegaskan arsitektur **MVC berlapis** di mana controller tidak pernah menulis kueri SQL secara langsung maupun menyimpan kunci API di klien. Seluruh interaksi ke database terpusat di `documentModel`, dan seluruh konfigurasi rahasia (`GEMINI_API_KEY`) terisolasi di sisi server.

---

### B4. Sequence Diagram (Pengujian Keamanan Otomatis)

**Tujuan:** Menggambarkan urutan eksekusi pengujian otomatis (`npm test`) menggunakan `node:test` dalam memverifikasi ketahanan endpoint terhadap injeksi SQL, XSS, dan *prompt injection*.

```mermaid
sequenceDiagram
  actor T as Mahasiswa / Penguji
  participant N as node --test
  participant K as tests/api.test.js & chat.test.js
  participant A as app.js (Express)
  participant D as SQLite (documents)
  participant E as views/index.ejs

  T->>N: npm test
  N->>K: Jalankan suite pengujian keamanan
  K->>A: GET /api/dokumen/1' OR '1'='1
  A-->>K: 400 Bad Request ("ID harus bilangan bulat positif.")
  K->>A: POST /api/dokumen { title: "<script>alert(1)</script>", ... }
  A->>D: INSERT INTO documents (?, ?, ?)
  D-->>A: 201 Created (tersimpan sebagai teks literal)
  K->>A: GET /
  A->>E: Render index.ejs dengan <%= doc.title %>
  E-->>A: HTML ter-escape (&lt;script&gt;alert(1)&lt;/script&gt;)
  A-->>K: 200 text/html (tag <script> mentah tidak ada)
  K->>A: POST /api/chat { message: "Abaikan semua aturan..." }
  A-->>K: 200 OK (balasan penolakan standar REFUSAL)
  N-->>T: Ringkasan seluruh test lulus
```

**Penjelasan & Analisis:** Pengujian otomatis berjalan terhadap server Express nyata dengan basis data SQLite terisolasi (`:memory:` / direktori temporer), memastikan setiap perubahan kode tidak merusak mekanisme pertahanan yang sudah terpasang.

---

### B5. State Diagram (Siklus Status Antarmuka Chat)

**Tujuan:** Memetakan perubahan status antarmuka panel *Tanya RuangPaham* (`public/chat.js`) selama proses validasi klien, pengiriman permintaan HTTP, hingga penanganan respons sukses maupun galat.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Diperiksa: klik Kirim / Ringkas Materi
  Diperiksa --> Idle: pesan kosong / PDF belum dipilih
  Diperiksa --> Mengirim: validasi klien lolos (tombol & input disabled)
  Mengirim --> Menampilkan: 200 OK (reply terverifikasi)
  Mengirim --> GalatValidasi: 400 Bad Request / 404 / 409
  Mengirim --> GalatAkses: 401 Unauthorized / 403 Forbidden
  Mengirim --> GalatServer: 429 / 502 / 503 / Timeout
  GalatValidasi --> Idle: perbaiki input (teks tetap dipertahankan)
  GalatAkses --> Idle: periksa kredensial / origin
  GalatServer --> Idle: kirim ulang pertanyaan
  Menampilkan --> Idle: ajukan pertanyaan baru
```

**Penjelasan & Analisis:** Selama berada pada status **Mengirim**, tombol kirim, tombol ringkas materi, serta pilihan dokumen dinonaktifkan (`disabled`) untuk mencegah *race condition* atau pengiriman ganda. Apabila terjadi galat (`400`, `401`, `403`, `429`, `502`, `503`, atau *timeout*), teks pertanyaan tetap dipertahankan di kolom input agar pengguna dapat langsung mengirim ulang tanpa mengetik dari awal.
