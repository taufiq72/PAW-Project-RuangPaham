const { getTelegramConfig } = require('../config/telegram');

/**
 * Memanggil endpoint Telegram Bot API secara aman tanpa membocorkan token pada error log.
 *
 * @param {string} method - Nama method Telegram Bot API (mis. sendMessage, getUpdates).
 * @param {Object} [payload={}] - Payload JSON untuk method Telegram.
 * @param {{ fetchImpl?: Function, timeoutMs?: number }} [options={}] - Opsi eksekusi dan dependency injection fetch.
 * @returns {Promise<{ ok: boolean, result?: any, description?: string, status?: number }>} Hasil respons Telegram API.
 */
async function callTelegramApi(method, payload = {}, { fetchImpl = fetch, timeoutMs } = {}) {
  const config = getTelegramConfig();
  if (!config.token) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN belum dikonfigurasi.' };
  }

  const url = `${config.apiBase}/bot${config.token}/${method}`;
  const effectiveTimeout = timeoutMs ?? config.timeoutMs;

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(effectiveTimeout),
      body: JSON.stringify(payload)
    });

    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok || !body?.ok) {
      return {
        ok: false,
        status: response.status,
        description: body?.description || `HTTP ${response.status}`
      };
    }

    return { ok: true, result: body.result, status: response.status };
  } catch (error) {
    return {
      ok: false,
      description: error?.name === 'TimeoutError' ? 'Telegram API timeout.' : 'Gagal menghubungi Telegram API.'
    };
  }
}

/**
 * Mengirim pesan teks ke chat Telegram tertentu.
 * Bersifat fail-open: tidak melempar exception agar tidak mengganggu proses bisnis utama.
 *
 * @param {string|number} chatId - ID chat tujuan Telegram.
 * @param {string} text - Isi pesan teks yang akan dikirim.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi tambahan untuk pengujian.
 * @returns {Promise<{ sent: boolean, reason?: string }>} Status pengiriman pesan.
 */
async function sendMessage(chatId, text, { fetchImpl = fetch } = {}) {
  if (!chatId || !text) {
    return { sent: false, reason: 'chatId atau teks pesan kosong.' };
  }

  const res = await callTelegramApi('sendMessage', { chat_id: String(chatId), text }, { fetchImpl });
  if (!res.ok) {
    console.warn(`[Telegram] Gagal mengirim pesan: ${res.description}`);
    return { sent: false, reason: res.description };
  }

  return { sent: true };
}

/**
 * Mengirim notifikasi ke chat admin sesuai TELEGRAM_CHAT_ID.
 *
 * @param {string} text - Isi notifikasi admin.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi tambahan untuk pengujian.
 * @returns {Promise<{ sent: boolean, reason?: string }>} Status pengiriman notifikasi.
 */
async function notifyAdmin(text, options = {}) {
  const { token, adminChatId } = getTelegramConfig();
  if (!token || !adminChatId) {
    return { sent: false, reason: 'Konfigurasi TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum lengkap.' };
  }
  return sendMessage(adminChatId, text, options);
}

/**
 * Menyusun pesan notifikasi saat dokumen baru berhasil ditambahkan di RuangPaham AI.
 *
 * @param {{ id: number, title: string, pages: number, status: string, has_pdf?: boolean }} doc - Data dokumen tersimpan.
 * @returns {string} Teks notifikasi terformat untuk admin.
 */
function formatDocumentCreatedMessage(doc) {
  return [
    'DOKUMEN BARU — RUANGPAHAM AI',
    '',
    `ID Dokumen : #${doc.id}`,
    `Judul      : ${doc.title}`,
    `Halaman    : ${doc.pages} halaman`,
    `Status     : ${doc.status}`,
    `Lampiran   : ${doc.has_pdf ? 'PDF terlampir' : 'Metadata katalog'}`,
    '',
    'Status: Berhasil disimpan ke database'
  ].join('\n');
}

/**
 * Menyusun pesan notifikasi saat dokumen diperbarui di RuangPaham AI.
 *
 * @param {{ id: number, title: string, pages: number, status: string, has_pdf?: boolean }} doc - Data dokumen setelah diperbarui.
 * @returns {string} Teks notifikasi terformat.
 */
function formatDocumentUpdatedMessage(doc) {
  return [
    'DOKUMEN DIPERBARUI — RUANGPAHAM AI',
    '',
    `ID Dokumen : #${doc.id}`,
    `Judul      : ${doc.title}`,
    `Halaman    : ${doc.pages} halaman`,
    `Status     : ${doc.status}`,
    `Lampiran   : ${doc.has_pdf ? 'PDF terlampir' : 'Metadata katalog'}`
  ].join('\n');
}

/**
 * Menyusun pesan notifikasi saat dokumen dihapus dari RuangPaham AI.
 *
 * @param {{ id: number, title: string }} doc - Data dokumen yang dihapus.
 * @returns {string} Teks notifikasi terformat.
 */
function formatDocumentDeletedMessage(doc) {
  return [
    'DOKUMEN DIHAPUS — RUANGPAHAM AI',
    '',
    `ID Dokumen : #${doc.id}`,
    `Judul      : ${doc.title}`,
    '',
    'Status: Berhasil dihapus dari database'
  ].join('\n');
}

/**
 * Mengirim notifikasi dokumen baru ke Telegram admin secara aman (fail-open).
 *
 * @param {Object} doc - Data dokumen yang baru dibuat.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi tambahan untuk pengujian.
 * @returns {Promise<{ sent: boolean, reason?: string }>} Status pengiriman notifikasi.
 */
async function notifyDocumentCreated(doc, options = {}) {
  return notifyAdmin(formatDocumentCreatedMessage(doc), options);
}

/**
 * Mengirim notifikasi pembaruan dokumen ke Telegram admin secara aman (fail-open).
 *
 * @param {Object} doc - Data dokumen yang diperbarui.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi tambahan untuk pengujian.
 * @returns {Promise<{ sent: boolean, reason?: string }>} Status pengiriman notifikasi.
 */
async function notifyDocumentUpdated(doc, options = {}) {
  return notifyAdmin(formatDocumentUpdatedMessage(doc), options);
}

/**
 * Mengirim notifikasi penghapusan dokumen ke Telegram admin secara aman (fail-open).
 *
 * @param {Object} doc - Data dokumen yang dihapus.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi tambahan untuk pengujian.
 * @returns {Promise<{ sent: boolean, reason?: string }>} Status pengiriman notifikasi.
 */
async function notifyDocumentDeleted(doc, options = {}) {
  return notifyAdmin(formatDocumentDeletedMessage(doc), options);
}

module.exports = {
  callTelegramApi,
  sendMessage,
  notifyAdmin,
  formatDocumentCreatedMessage,
  formatDocumentUpdatedMessage,
  formatDocumentDeletedMessage,
  notifyDocumentCreated,
  notifyDocumentUpdated,
  notifyDocumentDeleted
};
