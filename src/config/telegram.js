/**
 * Konfigurasi Telegram Bot dari environment variable.
 * Token dan Chat ID dibaca dinamis dari process.env agar aman dan mudah diuji.
 */

const TELEGRAM_API_BASE = 'https://api.telegram.org';

/**
 * Mengambil konfigurasi Telegram Bot saat ini dari environment variable.
 *
 * @returns {{
 *   token: string,
 *   adminChatId: string,
 *   pollingEnabled: boolean,
 *   apiBase: string,
 *   timeoutMs: number,
 *   pollTimeoutSec: number
 * }} Objek konfigurasi Telegram Bot.
 */
function getTelegramConfig() {
  if (process.env.TELEGRAM_DISABLED === 'true') {
    return {
      token: '',
      adminChatId: '',
      pollingEnabled: false,
      apiBase: TELEGRAM_API_BASE,
      timeoutMs: 5000,
      pollTimeoutSec: 25
    };
  }
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const adminChatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  const pollingFlag = (process.env.TELEGRAM_POLLING_ENABLED || 'true').trim().toLowerCase();
  const pollingEnabled = !['false', '0', 'no', 'off'].includes(pollingFlag);

  return {
    token,
    adminChatId,
    pollingEnabled,
    apiBase: (process.env.TELEGRAM_API_BASE || TELEGRAM_API_BASE).replace(/\/$/, ''),
    timeoutMs: Number(process.env.TELEGRAM_TIMEOUT_MS) || 5000,
    pollTimeoutSec: Number(process.env.TELEGRAM_POLL_TIMEOUT_SEC) || 25
  };
}

/**
 * Memeriksa apakah token bot sudah dikonfigurasi.
 *
 * @returns {boolean} True jika TELEGRAM_BOT_TOKEN terisi.
 */
function isBotConfigured() {
  return Boolean(getTelegramConfig().token);
}

/**
 * Memeriksa apakah notifikasi admin siap dikirim (token dan chat ID tersedia).
 *
 * @returns {boolean} True jika token dan adminChatId sama-sama terisi.
 */
function isAdminNotificationReady() {
  const config = getTelegramConfig();
  return Boolean(config.token && config.adminChatId);
}

/**
 * Memeriksa apakah chatId berasal dari admin yang diizinkan.
 *
 * @param {string|number} chatId - ID chat pengirim pesan Telegram.
 * @returns {boolean} True jika cocok dengan TELEGRAM_CHAT_ID.
 */
function isAuthorizedAdmin(chatId) {
  const { adminChatId } = getTelegramConfig();
  if (!adminChatId) return false;
  return String(chatId) === adminChatId;
}

module.exports = {
  getTelegramConfig,
  isBotConfigured,
  isAdminNotificationReady,
  isAuthorizedAdmin
};
