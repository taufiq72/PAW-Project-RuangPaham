const documentService = require('../../services/document.service');
const { parseId } = require('../../utils/documentValidation');

/**
 * Handler perintah /dokumen untuk menampilkan daftar dokumen dari database SQLite.
 * Menggunakan documentService (DRY) agar data selalu sinkron dengan aplikasi web.
 *
 * @returns {string} Daftar dokumen terformat untuk dikirim ke Telegram.
 */
function handleDokumenCommand() {
  const docs = documentService.listDocuments();
  if (!docs.length) {
    return 'Katalog RuangPaham saat ini kosong (0 dokumen).';
  }

  const lines = docs.slice(0, 20).map((doc, idx) => {
    const pdfBadge = doc.has_pdf ? ' [PDF]' : '';
    return `${idx + 1}. #${doc.id} — ${doc.title}\n   ${doc.pages} hlm | Status: ${doc.status}${pdfBadge}`;
  });

  const footer = docs.length > 20 ? `\n...dan ${docs.length - 20} dokumen lainnya.` : '';
  return `DAFTAR DOKUMEN RUANGPAHAM (${docs.length})\n\n${lines.join('\n')}${footer}`;
}

/**
 * Handler perintah /status untuk menampilkan statistik real-time katalog dan database.
 *
 * @returns {string} Ringkasan status aplikasi dan katalog dokumen.
 */
function handleStatusCommand() {
  const dbReady = documentService.checkDatabaseConnection();
  const summary = documentService.getCatalogSummary();

  return [
    'STATUS KATALOG RUANGPAHAM AI',
    '',
    `Database       : ${dbReady ? 'Connected (SQLite)' : 'Disconnected'}`,
    `Total Dokumen  : ${summary.total}`,
    `Siap           : ${summary.ready}`,
    `Diproses       : ${summary.processing}`,
    `Gagal          : ${summary.failed}`,
    `Lampiran PDF   : ${summary.withPdf}`,
    `Total Halaman  : ${summary.totalPages} halaman`
  ].join('\n');
}

/**
 * Handler perintah /detail <id> untuk mengambil detail 1 dokumen dari database.
 *
 * @param {string} rawArg - Argumen ID setelah perintah /detail.
 * @returns {string} Detail dokumen atau pesan validasi jika ID tidak valid/tidak ditemukan.
 */
function handleDetailCommand(rawArg) {
  const id = parseId((rawArg || '').trim());
  if (!id) {
    return 'Format tidak valid. Gunakan: /detail <id> (contoh: /detail 1)';
  }

  const doc = documentService.getDocumentById(id);
  if (!doc) {
    return `Dokumen dengan ID #${id} tidak ditemukan di katalog.`;
  }

  return [
    `DETAIL DOKUMEN #${doc.id}`,
    '',
    `Judul      : ${doc.title}`,
    `Status     : ${doc.status}`,
    `Halaman    : ${doc.pages} halaman`,
    `Lampiran   : ${doc.has_pdf ? `PDF (${doc.pdf_status || doc.status})` : 'Tidak ada PDF'}`,
    `Diperbarui : ${doc.updated_at}`
  ].join('\n');
}

module.exports = {
  handleDokumenCommand,
  handleStatusCommand,
  handleDetailCommand
};
