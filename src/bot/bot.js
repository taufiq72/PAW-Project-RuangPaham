const { getTelegramConfig, isAuthorizedAdmin } = require('../config/telegram');
const { callTelegramApi, sendMessage } = require('../services/telegram.service');
const { handleStartCommand } = require('./handlers/start.handler');
const { handleDokumenCommand, handleStatusCommand, handleDetailCommand } = require('./handlers/dokumen.handler');

const UNAUTHORIZED_MSG = 'Akses ditolak. Perintah administratif ini hanya dapat digunakan oleh admin RuangPaham.';

let pollingActive = false;
let pollTimer = null;
let lastUpdateId = 0;

/**
 * Mem-parse command Telegram dari teks pesan (mendukung format /cmd@NamaBot arg).
 *
 * @param {string} text - Teks pesan masuk dari pengguna.
 * @returns {{ command: string, args: string }|null} Nama command huruf kecil dan argumennya, atau null bila bukan command.
 */
function parseCommand(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const match = /^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!match) return null;
  return { command: `/${match[1].toLowerCase()}`, args: (match[2] || '').trim() };
}

/**
 * Memproses satu update Telegram yang masuk dari Long Polling dan mengirim balasan ke pengguna.
 *
 * @param {Object} update - Objek update dari Telegram getUpdates API.
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi dependency injection untuk pengujian.
 * @returns {Promise<{ handled: boolean, reply?: string, sent?: boolean }>} Hasil pemrosesan update.
 */
async function handleUpdate(update, { fetchImpl = fetch } = {}) {
  const message = update?.message;
  const chatId = message?.chat?.id;
  const text = message?.text;
  if (!chatId || typeof text !== 'string') {
    return { handled: false };
  }

  const parsed = parseCommand(text);
  if (!parsed) {
    return { handled: false };
  }

  let reply;
  if (parsed.command === '/start' || parsed.command === '/help') {
    reply = handleStartCommand({ chatId, firstName: message.from?.first_name });
  } else if (['/dokumen', '/status', '/detail'].includes(parsed.command)) {
    if (!isAuthorizedAdmin(chatId)) {
      reply = UNAUTHORIZED_MSG;
    } else if (parsed.command === '/dokumen') {
      reply = handleDokumenCommand();
    } else if (parsed.command === '/status') {
      reply = handleStatusCommand();
    } else {
      reply = handleDetailCommand(parsed.args);
    }
  } else {
    reply = 'Perintah tidak dikenali. Ketik /start untuk melihat daftar perintah yang tersedia.';
  }

  const sentResult = await sendMessage(chatId, reply, { fetchImpl });
  return { handled: true, reply, sent: sentResult.sent };
}

/**
 * Menjalankan satu siklus Long Polling ke Telegram Bot API (`getUpdates`).
 *
 * @param {{ fetchImpl?: Function }} [options={}] - Opsi eksekusi.
 * @returns {Promise<number>} Jumlah update yang diproses pada siklus ini.
 */
async function pollOnce({ fetchImpl = fetch } = {}) {
  const config = getTelegramConfig();
  const res = await callTelegramApi(
    'getUpdates',
    {
      offset: lastUpdateId ? lastUpdateId + 1 : undefined,
      timeout: config.pollTimeoutSec,
      allowed_updates: ['message']
    },
    {
      fetchImpl,
      timeoutMs: (config.pollTimeoutSec + 10) * 1000
    }
  );

  if (!res.ok) {
    if (res.status === 409) {
      console.warn('[Telegram] Polling conflict (409): pastikan hanya ada satu proses polling aktif untuk token ini.');
    } else {
      console.warn(`[Telegram] Polling error: ${res.description}`);
    }
    return 0;
  }

  const updates = Array.isArray(res.result) ? res.result : [];
  for (const update of updates) {
    if (typeof update.update_id === 'number' && update.update_id >= lastUpdateId) {
      lastUpdateId = update.update_id;
    }
    await handleUpdate(update, { fetchImpl });
  }
  return updates.length;
}

/**
 * Memulai proses Long Polling Telegram Bot.
 * Menjamin hanya ada satu proses polling aktif pada satu waktu.
 *
 * @param {{ fetchImpl?: Function, retryDelayMs?: number }} [options={}] - Opsi eksekusi polling.
 * @returns {{ started: boolean, reason?: string }} Status aktivasi bot.
 */
function startBot({ fetchImpl = fetch, retryDelayMs = 1500 } = {}) {
  if (pollingActive) {
    return { started: false, reason: 'Polling sudah aktif.' };
  }

  const config = getTelegramConfig();
  if (!config.token) {
    console.log('[Telegram] TELEGRAM_BOT_TOKEN kosong — Telegram Bot tidak diaktifkan.');
    return { started: false, reason: 'TELEGRAM_BOT_TOKEN kosong.' };
  }
  if (!config.pollingEnabled) {
    console.log('[Telegram] TELEGRAM_POLLING_ENABLED=false — Long Polling dinonaktifkan.');
    return { started: false, reason: 'Polling dinonaktifkan melalui environment.' };
  }

  pollingActive = true;
  console.log('[Telegram] Bot aktif menggunakan mode Long Polling.');

  const loop = async () => {
    if (!pollingActive) return;
    try {
      await pollOnce({ fetchImpl });
    } catch (error) {
      console.warn(`[Telegram] Kesalahan tak terduga saat polling: ${error?.message || 'unknown'}`);
    }
    if (pollingActive) {
      pollTimer = setTimeout(loop, retryDelayMs);
      pollTimer.unref?.();
    }
  };

  void loop();
  return { started: true };
}

/**
 * Menghentikan proses Long Polling Telegram Bot dengan bersih.
 *
 * @returns {void}
 */
function stopBot() {
  pollingActive = false;
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

/**
 * Mengatur ulang state internal poller (khusus keperluan pengujian otomatis).
 *
 * @returns {void}
 */
function resetBotState() {
  stopBot();
  lastUpdateId = 0;
}

module.exports = {
  parseCommand,
  handleUpdate,
  pollOnce,
  startBot,
  stopBot,
  resetBotState,
  UNAUTHORIZED_MSG
};
