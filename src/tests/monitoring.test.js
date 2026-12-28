const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_PATH = ':memory:';
process.env.TELEGRAM_DISABLED = 'true';
const app = require('../app');
const db = require('../config/database');
const metricsService = require('../services/metrics.service');

let server;
let base;

before(async () => {
  metricsService.resetMetrics();
  server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  db.close();
});

test('GET /health, GET /ready, and GET /api/metrics report valid operational telemetry', async () => {
  const healthRes = await fetch(`${base}/health`, { headers: { 'X-Request-Id': 'req-custom-001' } });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-request-id'), 'req-custom-001');
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.service, 'ruangpaham-ai');

  const readyRes = await fetch(`${base}/ready`);
  assert.equal(readyRes.status, 200);
  const ready = await readyRes.json();
  assert.equal(ready.status, 'ready');
  assert.equal(ready.checks.database, 'connected');

  const metricsRes = await fetch(`${base}/api/metrics`);
  assert.equal(metricsRes.status, 200);
  const metrics = (await metricsRes.json()).data;
  assert.ok(metrics.total_requests >= 2);
  assert.equal(metrics.error_5xx, 0);
  assert.equal(typeof metrics.latency_ms.p50, 'number');
  assert.equal(typeof metrics.latency_ms.p95, 'number');
  assert.equal(typeof metrics.latency_ms.p99, 'number');
  assert.ok(metrics.memory_usage_mb.rss > 0);
});

test('Structured request logger strips sensitive query parameters from logged path', async () => {
  const originalLog = console.log;
  const captured = [];
  console.log = (...args) => captured.push(args.join(' '));
  try {
    const res = await fetch(`${base}/health?token=SUPER_SECRET_TOKEN`);
    assert.equal(res.status, 200);
    assert.ok(captured.length > 0);
    const entry = JSON.parse(captured[captured.length - 1]);
    assert.equal(entry.path, '/health');
    assert.ok(!JSON.stringify(entry).includes('SUPER_SECRET_TOKEN'));
  } finally {
    console.log = originalLog;
  }
});

test('End-to-End flow: success scenario and rejected validation scenario against real Express + SQLite', async () => {
  // 1. Render homepage
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /RuangPaham AI/);

  // 2. Success flow: create -> list -> update -> catalog chat -> delete
  const createRes = await fetch(`${base}/api/dokumen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'E2E Modul Week 15.pdf', pages: 32, status: 'Siap' })
  });
  assert.equal(createRes.status, 201);
  const doc = (await createRes.json()).data;

  const listRes = await fetch(`${base}/api/dokumen`);
  assert.equal(listRes.status, 200);
  const list = (await listRes.json()).data;
  assert.ok(list.some(item => item.id === doc.id && item.title === 'E2E Modul Week 15.pdf'));

  const updateRes = await fetch(`${base}/api/dokumen/${doc.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'E2E Modul Week 15 Revisi.pdf', pages: 40, status: 'Diproses' })
  });
  assert.equal(updateRes.status, 200);
  assert.equal((await updateRes.json()).data.pages, 40);

  const chatRes = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Ada berapa dokumen?' })
  });
  assert.equal(chatRes.status, 200);
  assert.match((await chatRes.json()).data.reply, /4 dokumen/);

  const deleteRes = await fetch(`${base}/api/dokumen/${doc.id}`, { method: 'DELETE' });
  assert.equal(deleteRes.status, 200);

  // 3. Failure / validation rejected flow
  const badDocRes = await fetch(`${base}/api/dokumen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '', pages: -5, status: 'TidakValid' })
  });
  assert.equal(badDocRes.status, 400);
  const badBody = await badDocRes.json();
  assert.equal(badBody.status, 'Error');
  assert.ok(badBody.errors.title && badBody.errors.pages && badBody.errors.status);

  const missingRes = await fetch(`${base}/api/dokumen/999999`);
  assert.equal(missingRes.status, 404);
});
