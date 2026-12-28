const Document = require('../models/documentModel');
const { processPending } = require('./pdfIndex.service');
const telegramService = require('./telegram.service');

/**
 * Service bersama (DRY) untuk seluruh operasi katalog dokumen RuangPaham AI.
 * Digunakan oleh Web Controller, REST API Controller, dan Telegram Bot Handler.
 */

/**
 * Mengambil seluruh daftar dokumen terbaru dari database.
 *
 * @returns {Array<Object>} Daftar metadata dokumen.
 */
function listDocuments() {
  return Document.getAllDocuments();
}

/**
 * Mengambil detail satu dokumen berdasarkan ID.
 *
 * @param {number} id - ID dokumen (bilangan bulat positif).
 * @returns {Object|null|undefined} Data dokumen atau null/undefined jika tidak ditemukan.
 */
function getDocumentById(id) {
  return Document.getDocumentById(id);
}

/**
 * Menghitung ringkasan statistik katalog dokumen untuk monitoring dan perintah bot Telegram.
 *
 * @returns {{
 *   total: number,
 *   ready: number,
 *   processing: number,
 *   failed: number,
 *   withPdf: number,
 *   totalPages: number
 * }} Ringkasan statistik dokumen.
 */
function getCatalogSummary() {
  const docs = Document.getAllDocuments();
  return docs.reduce((summary, doc) => {
    summary.total += 1;
    if (doc.status === 'Siap') summary.ready += 1;
    else if (doc.status === 'Diproses') summary.processing += 1;
    else if (doc.status === 'Gagal') summary.failed += 1;
    if (doc.has_pdf) summary.withPdf += 1;
    summary.totalPages += Number(doc.pages) || 0;
    return summary;
  }, { total: 0, ready: 0, processing: 0, failed: 0, withPdf: 0, totalPages: 0 });
}

/**
 * Membuat dokumen baru, memicu ekstraksi PDF bila ada, dan mengirim notifikasi Telegram admin.
 * Notifikasi hanya dijalankan setelah penyimpanan database berhasil dan bersifat non-blocking/fail-open.
 *
 * @param {{ title: string, status: string, pages: number }} documentData - Metadata dokumen tervalidasi.
 * @param {Buffer|undefined} pdfBuffer - Buffer lampiran PDF opsional.
 * @param {{ notify?: Function }} [options={}] - Opsi dependency injection notifikasi.
 * @returns {Object} Data dokumen yang berhasil dibuat.
 */
function createDocument(documentData, pdfBuffer, { notify = telegramService.notifyDocumentCreated } = {}) {
  const created = Document.createDocument(documentData, pdfBuffer);
  if (pdfBuffer) void processPending();
  void Promise.resolve(notify(created)).catch(error => {
    console.warn(`[Telegram] Notifikasi dokumen baru gagal: ${error?.message || 'unknown error'}`);
  });
  return created;
}

/**
 * Memperbarui dokumen yang ada, memicu ekstraksi ulang PDF bila dilampirkan, dan memberi notifikasi admin.
 *
 * @param {number} id - ID dokumen target.
 * @param {{ title: string, status: string, pages: number }} documentData - Metadata dokumen baru.
 * @param {Buffer|undefined} pdfBuffer - Buffer lampiran PDF opsional.
 * @param {{ notify?: Function }} [options={}] - Opsi dependency injection notifikasi.
 * @returns {Object|null} Data dokumen yang diperbarui, atau null jika ID tidak ditemukan.
 */
function updateDocument(id, documentData, pdfBuffer, { notify = telegramService.notifyDocumentUpdated } = {}) {
  const updated = Document.updateDocument(id, documentData, pdfBuffer);
  if (!updated) return null;
  if (pdfBuffer) void processPending();
  void Promise.resolve(notify(updated)).catch(error => {
    console.warn(`[Telegram] Notifikasi pembaruan dokumen gagal: ${error?.message || 'unknown error'}`);
  });
  return updated;
}

/**
 * Menghapus dokumen berdasarkan ID dan mengirim notifikasi ke Telegram admin bila penghapusan berhasil.
 *
 * @param {number} id - ID dokumen yang akan dihapus.
 * @param {{ notify?: Function }} [options={}] - Opsi dependency injection notifikasi.
 * @returns {boolean} True jika dokumen ditemukan dan berhasil dihapus.
 */
function deleteDocument(id, { notify = telegramService.notifyDocumentDeleted } = {}) {
  const existing = Document.getDocumentById(id);
  if (!existing) return false;
  const deleted = Document.deleteDocument(id);
  if (deleted) {
    void Promise.resolve(notify(existing)).catch(error => {
      console.warn(`[Telegram] Notifikasi penghapusan dokumen gagal: ${error?.message || 'unknown error'}`);
    });
  }
  return deleted;
}

/**
 * Mengambil lampiran PDF milik dokumen beserta validasi revisi opsional.
 *
 * @param {number} id - ID dokumen.
 * @param {string|undefined} revision - Revisi PDF yang diminta.
 * @returns {Buffer|null} Buffer PDF atau null jika tidak ditemukan / revisi tidak cocok.
 */
function getDocumentPdf(id, revision) {
  const doc = Document.getDocumentById(id);
  if (!doc?.has_pdf || (revision !== undefined && revision !== doc.pdf_revision)) {
    return null;
  }
  const pdf = Document.getPdf(id);
  return pdf ? Buffer.from(pdf) : null;
}

/**
 * Memeriksa status koneksi database SQLite secara aman.
 *
 * @returns {boolean} True jika database merespons query uji.
 */
function checkDatabaseConnection() {
  try {
    return Document.checkConnection();
  } catch {
    return false;
  }
}

module.exports = {
  listDocuments,
  getDocumentById,
  getCatalogSummary,
  createDocument,
  updateDocument,
  deleteDocument,
  getDocumentPdf,
  checkDatabaseConnection
};
