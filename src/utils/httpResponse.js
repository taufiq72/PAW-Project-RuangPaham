/**
 * Helper standar untuk mengirim respons HTTP JSON pada API RuangPaham AI.
 * Menghilangkan duplikasi konstruksi objek response error/sukses di seluruh controller & middleware.
 */

/**
 * Mengirim respons sukses standar JSON.
 *
 * @param {import('express').Response} res - Objek Express Response.
 * @param {Object} [options={}] - Payload respons.
 * @param {number} [options.statusCode=200] - Kode status HTTP.
 * @param {string} [options.message] - Pesan sukses opsional.
 * @param {any} [options.data] - Data utama respons opsional.
 * @param {Object} [options.extra] - Field tambahan opsional.
 * @returns {import('express').Response} Response Express yang telah dikirim.
 */
function sendSuccess(res, { statusCode = 200, message, data, extra } = {}) {
  const payload = { status: 'Success', ...extra };
  if (message !== undefined) payload.message = message;
  if (data !== undefined) payload.data = data;
  return res.status(statusCode).json(payload);
}

/**
 * Mengirim respons error standar JSON tanpa membocorkan detail internal server.
 *
 * @param {import('express').Response} res - Objek Express Response.
 * @param {number} statusCode - Kode status HTTP error (4xx atau 5xx).
 * @param {string} message - Pesan error yang aman dibaca pengguna.
 * @param {Object} [errors] - Rincian error validasi per field (opsional).
 * @returns {import('express').Response} Response Express yang telah dikirim.
 */
function sendError(res, statusCode, message, errors) {
  const payload = { status: 'Error', message };
  if (errors && Object.keys(errors).length) payload.errors = errors;
  return res.status(statusCode).json(payload);
}

/**
 * Mengirim respons 404 Not Found standar untuk resource dokumen.
 *
 * @param {import('express').Response} res - Objek Express Response.
 * @param {string} [message='Dokumen tidak ditemukan.'] - Pesan 404 kustom.
 * @returns {import('express').Response} Response Express 404.
 */
function sendNotFound(res, message = 'Dokumen tidak ditemukan.') {
  return sendError(res, 404, message);
}

module.exports = {
  sendSuccess,
  sendError,
  sendNotFound
};
