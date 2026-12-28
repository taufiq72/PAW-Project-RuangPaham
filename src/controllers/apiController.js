const documentService = require('../services/document.service');
const { parseId, validateDocument } = require('../utils/documentValidation');
const { sendSuccess, sendError, sendNotFound } = require('../utils/httpResponse');

/**
 * Mengembalikan status backend dan koneksi database SQLite.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Respons JSON status server.
 */
exports.getStatus = (req, res) => sendSuccess(res, {
  message: 'Server RuangPaham AI Backend berjalan dengan baik',
  extra: {
    database: documentService.checkDatabaseConnection() ? 'connected' : 'disconnected',
    timestamp: new Date()
  }
});

/**
 * Middleware validasi parameter :id dokumen.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @param {import('express').NextFunction} next - Fungsi lanjut middleware berikutnya.
 * @returns {void}
 */
exports.validateId = (req, res, next) => {
  req.documentId = parseId(req.params.id);
  if (!req.documentId) return sendError(res, 400, 'ID harus bilangan bulat positif.');
  next();
};

/**
 * Middleware validasi body JSON/multipart untuk operasi tulis dokumen.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @param {import('express').NextFunction} next - Fungsi lanjut middleware berikutnya.
 * @returns {void}
 */
exports.validateBody = (req, res, next) => {
  const { errors, data } = validateDocument(req.body);
  if (Object.keys(errors).length) {
    return sendError(res, 400, 'Data dokumen tidak valid.', errors);
  }
  req.documentData = data;
  next();
};

/**
 * Mengembalikan seluruh daftar dokumen pada katalog.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Daftar dokumen dalam format JSON.
 */
exports.getProducts = (req, res) => sendSuccess(res, { data: documentService.listDocuments() });

/**
 * Mengambil detail satu dokumen berdasarkan ID tervalidasi.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Detail dokumen atau 404.
 */
exports.getDocument = (req, res) => {
  const data = documentService.getDocumentById(req.documentId);
  return data ? sendSuccess(res, { data }) : sendNotFound(res);
};

/**
 * Menambahkan dokumen baru beserta lampiran PDF opsional dan header Location.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Respons 201 Created beserta data dokumen baru.
 */
exports.createDocument = (req, res) => {
  const data = documentService.createDocument(req.documentData, req.documentPdf);
  res.location(`${req.baseUrl}${req.path.replace(/\/$/, '')}/${data.id}`);
  return sendSuccess(res, { statusCode: 201, message: 'Dokumen berhasil ditambahkan.', data });
};

/**
 * Memperbarui metadata dan/atau lampiran PDF dokumen yang sudah ada.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Data dokumen terbaru atau 404.
 */
exports.updateDocument = (req, res) => {
  const data = documentService.updateDocument(req.documentId, req.documentData, req.documentPdf);
  return data ? sendSuccess(res, { message: 'Dokumen berhasil diperbarui.', data }) : sendNotFound(res);
};

/**
 * Menghapus dokumen berdasarkan ID.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Pesan sukses penghapusan atau 404.
 */
exports.deleteDocument = (req, res) => (
  documentService.deleteDocument(req.documentId)
    ? sendSuccess(res, { message: 'Dokumen berhasil dihapus.' })
    : sendNotFound(res)
);

/**
 * Menyajikan file PDF terlampir secara inline dengan validasi revisi.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Binary PDF atau 404.
 */
exports.downloadPdf = (req, res) => {
  const pdf = documentService.getDocumentPdf(req.documentId, req.query.revision);
  if (!pdf) return sendNotFound(res, 'Lampiran PDF atau versi rujukan tidak ditemukan.');
  return res
    .type('application/pdf')
    .set({
      'Content-Disposition': `inline; filename="dokumen-${req.documentId}.pdf"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store'
    })
    .send(pdf);
};
