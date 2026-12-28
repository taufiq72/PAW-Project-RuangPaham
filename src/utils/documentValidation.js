/**
 * Utilitas validasi parameter ID dan payload dokumen RuangPaham AI.
 */

const VALID_STATUSES = ['Siap', 'Diproses'];
const MAX_TITLE_LENGTH = 200;
const MIN_PAGES = 1;
const MAX_PAGES = 10000;

/**
 * Mem-parse dan memvalidasi parameter ID agar berupa bilangan bulat positif aman.
 *
 * @param {string|number} value - Nilai mentah parameter ID dari URL atau argumen command.
 * @returns {number|null} Angka ID valid, atau null jika tidak valid.
 */
function parseId(value) {
  const raw = String(value ?? '');
  return /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
}

/**
 * Memvalidasi payload pembuatan atau pembaruan dokumen katalog.
 *
 * @param {Object} body - Payload request dari client.
 * @returns {{
 *   errors: Record<string, string>,
 *   data: { title: string, status: string, pages: number }
 * }} Hasil validasi beserta data yang sudah dinormalisasi (trim).
 */
function validateDocument(body) {
  const errors = {};
  const { title, status, pages } = body || {};

  if (typeof title !== 'string' || !title.trim() || title.trim().length > MAX_TITLE_LENGTH) {
    errors.title = `Judul wajib diisi, maksimal ${MAX_TITLE_LENGTH} karakter.`;
  }
  if (!VALID_STATUSES.includes(status)) {
    errors.status = 'Status harus Siap atau Diproses.';
  }
  if (!Number.isInteger(pages) || pages < MIN_PAGES || pages > MAX_PAGES) {
    errors.pages = `Jumlah halaman harus bilangan bulat ${MIN_PAGES}–${MAX_PAGES}.`;
  }

  return {
    errors,
    data: { title: typeof title === 'string' ? title.trim() : '', status, pages }
  };
}

module.exports = { parseId, validateDocument };
