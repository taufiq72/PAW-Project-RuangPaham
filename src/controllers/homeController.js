const documentService = require('../services/document.service');

exports.getHomePage = (req, res) => {
  const docs = documentService.listDocuments();
  res.render('index', {
    title: 'RuangPaham AI — Asisten Belajar Dokumen',
    documents: docs
  });
};