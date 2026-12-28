const documentService = require('../services/document.service');
const { getAiConfig } = require('../config/gemini');

exports.getHomePage = (req, res) => {
  const docs = documentService.listDocuments();
  const aiProvider = getAiConfig().provider === 'deepseek' ? 'DeepSeek AI' : 'Google Gemini';
  res.render('index', {
    title: 'RuangPaham AI — Asisten Belajar Dokumen',
    documents: docs,
    aiProvider
  });
};