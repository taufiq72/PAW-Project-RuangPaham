const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_PATH = ':memory:';
const app = require('../app');
const db = require('../config/database');
const telegramService = require('../services/telegram.service');
const documentService = require('../services/document.service');
const bot = require('../bot/bot');

let server;
let base;
let savedToken;
let savedChatId;
let savedPolling;

before(async () => {
  savedToken = process.env.TELEGRAM_BOT_TOKEN;
  savedChatId = process.env.TELEGRAM_CHAT_ID;
  savedPolling = process.env.TELEGRAM_POLLING_ENABLED;
  server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token-000';
  process.env.TELEGRAM_CHAT_ID = '987654321';
  process.env.TELEGRAM_POLLING_ENABLED = 'true';
  bot.resetBotState();
});

afterEach(() => {
  bot.resetBotState();
});

after(async () => {
  if (savedToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
  else process.env.TELEGRAM_BOT_TOKEN = savedToken;
  if (savedChatId === undefined) delete process.env.TELEGRAM_CHAT_ID;
  else process.env.TELEGRAM_CHAT_ID = savedChatId;
  if (savedPolling === undefined) delete process.env.TELEGRAM_POLLING_ENABLED;
  else process.env.TELEGRAM_POLLING_ENABLED = savedPolling;
  await new Promise(resolve => server.close(resolve));
  db.close();
});

test('POST /api/dokumen triggers Telegram notification only after business process succeeds', async () => {
  const sentMessages = [];
  const originalNotify = telegramService.notifyDocumentCreated;
  telegramService.notifyDocumentCreated = async doc => {
    sentMessages.push(doc);
    return { sent: true };
  };

  try {
    // 1. Invalid request (400) must NOT trigger Telegram notification
    const invalidRes = await fetch(`${base}/api/dokumen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '', pages: 0, status: 'Invalid' })
    });
    assert.equal(invalidRes.status, 400);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(sentMessages.length, 0);

    // 2. Valid request (201) saves to DB and sends Telegram notification
    const validRes = await fetch(`${base}/api/dokumen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Modul Integrasi Telegram.pdf', pages: 18, status: 'Siap' })
    });
    assert.equal(validRes.status, 201);
    const created = (await validRes.json()).data;
    await new Promise(resolve => setTimeout(resolve, 20));

    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].id, created.id);
    assert.equal(sentMessages[0].title, 'Modul Integrasi Telegram.pdf');

    // Cleanup
    documentService.deleteDocument(created.id, { notify: async () => ({ sent: true }) });
  } finally {
    telegramService.notifyDocumentCreated = originalNotify;
  }
});

test('Web business process stays operational (fail-open) when Telegram notification fails', async () => {
  const failingFetch = async () => {
    throw new Error('ECONNREFUSED Telegram unreachable');
  };

  const doc = documentService.createDocument(
    { title: 'Dokumen Uji Fail-Open.pdf', pages: 14, status: 'Siap' },
    undefined,
    { notify: created => telegramService.notifyDocumentCreated(created, { fetchImpl: failingFetch }) }
  );

  assert.ok(doc.id > 0);
  const fromDb = documentService.getDocumentById(doc.id);
  assert.equal(fromDb.title, 'Dokumen Uji Fail-Open.pdf');

  const directResult = await telegramService.notifyDocumentCreated(doc, { fetchImpl: failingFetch });
  assert.equal(directResult.sent, false);
  assert.match(directResult.reason, /Gagal menghubungi Telegram API/);

  documentService.deleteDocument(doc.id, { notify: async () => ({ sent: false }) });
});

test('Bot commands return real backend data and enforce admin chat ID authorization', async () => {
  const outbound = [];
  const mockFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    outbound.push({ url, body });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: outbound.length } }) };
  };

  // /start is open to any user
  const startRes = await bot.handleUpdate(
    { update_id: 1, message: { chat: { id: 111111 }, from: { first_name: 'Hugo' }, text: '/start' } },
    { fetchImpl: mockFetch }
  );
  assert.equal(startRes.handled, true);
  assert.equal(startRes.sent, true);
  assert.match(startRes.reply, /RuangPaham AI/);

  // Unauthorized user calling admin command /dokumen must be rejected
  const unauthRes = await bot.handleUpdate(
    { update_id: 2, message: { chat: { id: 111111 }, text: '/dokumen' } },
    { fetchImpl: mockFetch }
  );
  assert.equal(unauthRes.reply, bot.UNAUTHORIZED_MSG);

  // Authorized admin calling /dokumen gets real SQLite records
  const docsRes = await bot.handleUpdate(
    { update_id: 3, message: { chat: { id: 987654321 }, text: '/dokumen' } },
    { fetchImpl: mockFetch }
  );
  assert.match(docsRes.reply, /DAFTAR DOKUMEN RUANGPAHAM/);
  assert.match(docsRes.reply, /Modul 1 - Pengenalan Web Dev\.pdf/);

  // Authorized admin calling /status gets live catalog counts
  const statusRes = await bot.handleUpdate(
    { update_id: 4, message: { chat: { id: 987654321 }, text: '/status' } },
    { fetchImpl: mockFetch }
  );
  assert.match(statusRes.reply, /Database\s*: Connected \(SQLite\)/);
  assert.match(statusRes.reply, /Total Dokumen\s*: 3/);

  // Authorized admin calling /detail 1 gets document #1
  const detailRes = await bot.handleUpdate(
    { update_id: 5, message: { chat: { id: 987654321 }, text: '/detail 1' } },
    { fetchImpl: mockFetch }
  );
  assert.match(detailRes.reply, /DETAIL DOKUMEN #1/);
  assert.match(detailRes.reply, /Modul 1 - Pengenalan Web Dev\.pdf/);

  // Invalid /detail ID
  const invalidDetail = await bot.handleUpdate(
    { update_id: 6, message: { chat: { id: 987654321 }, text: '/detail abc' } },
    { fetchImpl: mockFetch }
  );
  assert.match(invalidDetail.reply, /Format tidak valid/);
});

test('Long Polling advances offset and enforces a single active poller', async () => {
  const requests = [];
  const mockFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (url.endsWith('/getUpdates')) {
      const updates = body.offset
        ? []
        : [{ update_id: 100, message: { chat: { id: 987654321 }, text: '/status' } }];
      return { ok: true, status: 200, json: async () => ({ ok: true, result: updates }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  };

  const firstCount = await bot.pollOnce({ fetchImpl: mockFetch });
  assert.equal(firstCount, 1);

  const secondCount = await bot.pollOnce({ fetchImpl: mockFetch });
  assert.equal(secondCount, 0);
  const secondPollCall = requests.filter(r => r.url.endsWith('/getUpdates'))[1];
  assert.equal(secondPollCall.body.offset, 101);

  const firstStart = bot.startBot({ fetchImpl: mockFetch, retryDelayMs: 60000 });
  const duplicateStart = bot.startBot({ fetchImpl: mockFetch, retryDelayMs: 60000 });
  assert.equal(firstStart.started, true);
  assert.equal(duplicateStart.started, false);
  bot.stopBot();
});
