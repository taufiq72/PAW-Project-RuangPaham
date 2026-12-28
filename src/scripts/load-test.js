#!/usr/bin/env node
/**
 * Script Load Testing (PPAW Week 15) untuk RuangPaham AI.
 * Mengirim beban HTTP nyata secara konkuren ke server lokal dan menghitung p50, p95, p99, RPS,
 * serta distribusi kode HTTP status (200, 4xx, 5xx, timeout/error).
 *
 * Penggunaan:
 *   node scripts/load-test.js --target http://localhost:3000 --requests 200 --concurrency 20 --endpoints /health,/,/ready,/api/dokumen
 */

const { performance } = require('node:perf_hooks');

/**
 * Mem-parse argumen CLI menjadi objek konfigurasi load testing.
 *
 * @param {string[]} argv - Daftar argumen baris perintah.
 * @returns {{ target: string, requests: number, concurrency: number, timeoutMs: number, endpoints: string[] }} Konfigurasi pengujian.
 */
function parseArgs(argv) {
  const opts = {
    target: process.env.LOAD_TEST_TARGET || 'http://localhost:3000',
    requests: Number(process.env.LOAD_TEST_REQUESTS) || 200,
    concurrency: Number(process.env.LOAD_TEST_CONCURRENCY) || 20,
    timeoutMs: Number(process.env.LOAD_TEST_TIMEOUT_MS) || 5000,
    endpoints: (process.env.LOAD_TEST_ENDPOINTS || '/health,/,/ready,/api/dokumen')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--target' && next) { opts.target = next; i += 1; }
    else if (arg === '--requests' && next) { opts.requests = Math.max(1, Number(next) || 200); i += 1; }
    else if (arg === '--concurrency' && next) { opts.concurrency = Math.max(1, Number(next) || 20); i += 1; }
    else if (arg === '--timeout' && next) { opts.timeoutMs = Math.max(500, Number(next) || 5000); i += 1; }
    else if (arg === '--endpoints' && next) {
      opts.endpoints = next.split(',').map(s => s.trim()).filter(Boolean);
      i += 1;
    }
  }

  opts.target = opts.target.replace(/\/$/, '');
  return opts;
}

/**
 * Menghitung persentil ke-p dari array latensi yang sudah diurutkan.
 *
 * @param {number[]} sorted - Array durasi (ms) terurut menaik.
 * @param {number} p - Persentil target (50, 95, atau 99).
 * @returns {number} Nilai persentil dalam ms (2 desimal).
 */
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(Math.max(Math.ceil((p / 100) * sorted.length) - 1, 0), sorted.length - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

/**
 * Menjalankan uji beban terhadap satu endpoint dengan jumlah request dan concurrency tertentu.
 *
 * @param {string} baseUrl - Base URL server target (mis. http://localhost:3000).
 * @param {string} endpoint - Path endpoint yang diuji (mis. /health).
 * @param {number} totalRequests - Jumlah total request yang dikirim.
 * @param {number} concurrency - Jumlah worker paralel.
 * @param {number} timeoutMs - Batas waktu per request dalam ms.
 * @returns {Promise<Object>} Ringkasan hasil uji beban untuk endpoint tersebut.
 */
async function runEndpointLoad(baseUrl, endpoint, totalRequests, concurrency, timeoutMs) {
  const url = `${baseUrl}${endpoint}`;
  const latencies = [];
  const statusCounts = {};
  let timeouts = 0;
  let networkErrors = 0;
  let nextIndex = 0;

  const startedAt = performance.now();

  async function worker() {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= totalRequests) break;

      const reqStart = performance.now();
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        await res.arrayBuffer();
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        const key = String(res.status);
        statusCounts[key] = (statusCounts[key] || 0) + 1;
      } catch (error) {
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        if (error?.name === 'TimeoutError') timeouts += 1;
        else networkErrors += 1;
      }
    }
  }

  const workerCount = Math.min(concurrency, totalRequests);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const totalDurationSec = (performance.now() - startedAt) / 1000;
  const sorted = [...latencies].sort((a, b) => a - b);

  return {
    endpoint,
    totalRequests,
    concurrency: workerCount,
    durationSec: Math.round(totalDurationSec * 100) / 100,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    rps: Math.round((totalRequests / totalDurationSec) * 100) / 100,
    statusCounts,
    timeouts,
    networkErrors
  };
}

/**
 * Memformat distribusi HTTP status menjadi string ringkas untuk tampilan tabel.
 *
 * @param {Object} result - Objek hasil dari runEndpointLoad().
 * @returns {string} Ringkasan distribusi HTTP status.
 */
function formatStatusSummary(result) {
  const parts = Object.entries(result.statusCounts)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([code, count]) => `${code}: ${count}`);
  if (result.timeouts > 0) parts.push(`TIMEOUT: ${result.timeouts}`);
  if (result.networkErrors > 0) parts.push(`ERR: ${result.networkErrors}`);
  return parts.join(', ') || '-';
}

async function main() {
  const config = parseArgs(process.argv.slice(2));
  console.log('=== Konfigurasi Load Testing RuangPaham AI ===');
  console.log(`Target      : ${config.target}`);
  console.log(`Requests    : ${config.requests} per endpoint`);
  console.log(`Concurrency : ${config.concurrency}`);
  console.log(`Timeout     : ${config.timeoutMs} ms`);
  console.log(`Endpoints   : ${config.endpoints.join(', ')}\n`);

  const results = [];
  for (const endpoint of config.endpoints) {
    const res = await runEndpointLoad(config.target, endpoint, config.requests, config.concurrency, config.timeoutMs);
    results.push(res);
  }

  console.log('| Endpoint | p50 | p95 | p99 | RPS | HTTP Status |');
  console.log('| --- | --- | --- | --- | --- | --- |');
  for (const r of results) {
    console.log(`| ${r.endpoint} | ${r.p50} ms | ${r.p95} ms | ${r.p99} ms | ${r.rps} | ${formatStatusSummary(r)} |`);
  }

  const totalSent = results.reduce((acc, r) => acc + r.totalRequests, 0);
  const total2xx = results.reduce((acc, r) => acc + Object.entries(r.statusCounts).filter(([c]) => Number(c) >= 200 && Number(c) < 300).reduce((s, [, n]) => s + n, 0), 0);
  const total4xx = results.reduce((acc, r) => acc + Object.entries(r.statusCounts).filter(([c]) => Number(c) >= 400 && Number(c) < 500).reduce((s, [, n]) => s + n, 0), 0);
  const total5xx = results.reduce((acc, r) => acc + Object.entries(r.statusCounts).filter(([c]) => Number(c) >= 500).reduce((s, [, n]) => s + n, 0), 0);
  const totalTimeouts = results.reduce((acc, r) => acc + r.timeouts + r.networkErrors, 0);

  console.log('\n=== Rekapitulasi Total ===');
  console.log(JSON.stringify({ totalSent, total2xx, total4xx, total5xx, totalTimeouts, results }, null, 2));
}

if (require.main === module) {
  main().catch(error => {
    console.error('Load test gagal:', error.message);
    process.exit(1);
  });
}

module.exports = { parseArgs, percentile, runEndpointLoad, formatStatusSummary };
