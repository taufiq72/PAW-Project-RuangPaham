/**
 * Handler untuk perintah /start dan /help pada Bot Telegram RuangPaham AI.
 *
 * @param {{ chatId: string|number, firstName?: string }} context - Konteks pesan Telegram.
 * @returns {string} Pesan panduan penggunaan bot.
 */
function handleStartCommand({ firstName } = {}) {
  const greeting = firstName ? `Halo, ${firstName}!` : 'Halo!';
  return [
    `${greeting} Selamat datang di Bot Admin RuangPaham AI.`,
    '',
    'Perintah yang tersedia:',
    '/start — Menampilkan panduan singkat bot',
    '/dokumen — Melihat daftar seluruh dokumen di katalog (khusus admin)',
    '/status — Melihat ringkasan statistik katalog & status database (khusus admin)',
    '/detail <id> — Melihat detail dokumen berdasarkan ID (khusus admin)',
    '',
    'Notifikasi otomatis akan dikirim ke admin setiap kali dokumen ditambahkan, diperbarui, atau dihapus melalui aplikasi web.'
  ].join('\n');
}

module.exports = { handleStartCommand };
