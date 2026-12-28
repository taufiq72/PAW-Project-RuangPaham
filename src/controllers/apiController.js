const documentService = require('../services/document.service');
const { parseId, validateDocument } = require('../utils/documentValidation');
exports.getStatus = (req, res) => res.json({ status: 'Success', message: 'Server RuangPaham AI Backend berjalan dengan baik', database: documentService.checkDatabaseConnection() ? 'connected' : 'disconnected', timestamp: new Date() });
exports.validateId = (req, res, next) => {
  req.documentId = parseId(req.params.id);
  if (!req.documentId) return res.status(400).json({ status: 'Error', message: 'ID harus bilangan bulat positif.' });
  next();
};
exports.validateBody = (req, res, next) => {
  const { errors, data } = validateDocument(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ status: 'Error', message: 'Data dokumen tidak valid.', errors });
  req.documentData = data;
  next();
};
const notFound = res => res.status(404).json({ status: 'Error', message: 'Dokumen tidak ditemukan.' });
exports.getProducts = (req, res) => res.json({ status: 'Success', data: documentService.listDocuments() });
exports.getDocument = (req, res) => {
  const data = documentService.getDocumentById(req.documentId);
  return data ? res.json({ status: 'Success', data }) : notFound(res);
};
exports.createDocument = (req, res) => {
  const data = documentService.createDocument(req.documentData, req.documentPdf);
  res.location(`${req.baseUrl}${req.path.replace(/\/$/, '')}/${data.id}`).status(201).json({ status: 'Success', message: 'Dokumen berhasil ditambahkan.', data });
};
exports.updateDocument = (req, res) => {
  const data = documentService.updateDocument(req.documentId, req.documentData, req.documentPdf);
  return data ? res.json({ status: 'Success', message: 'Dokumen berhasil diperbarui.', data }) : notFound(res);
};
exports.deleteDocument = (req, res) => documentService.deleteDocument(req.documentId)
  ? res.json({ status: 'Success', message: 'Dokumen berhasil dihapus.' }) : notFound(res);
exports.downloadPdf = (req, res) => {
  const pdf = documentService.getDocumentPdf(req.documentId, req.query.revision);
  if (!pdf) return res.status(404).json({ status: 'Error', message: 'Lampiran PDF atau versi rujukan tidak ditemukan.' });
  res.type('application/pdf').set({ 'Content-Disposition': `inline; filename="dokumen-${req.documentId}.pdf"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).send(pdf);
};
