/**
 * Service pencatatan metrik performa aplikasi RuangPaham AI (in-memory).
 * Mengukur total request, distribusi status HTTP, error 5xx, persentil latensi (p50/p95/p99),
 * dan penggunaan memori proses Node.js tanpa kebocoran memori (ring buffer terbatas).
 */

const MAX_LATENCY_SAMPLES = 5000;

const state = {
  startedAt: Date.now(),
  totalRequests: 0,
  error5xx: 0,
  statusCounts: {},
  statusClasses: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
  durationsMs: []
};

/**
 * Membulatkan angka desimal ke 2 tempat di belakang koma.
 *
 * @param {number} value - Nilai numerik mentah.
 * @returns {number} Nilai yang sudah dibulatkan.
 */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Menghitung persentil ke-p dari array angka yang sudah terurut menaik.
 *
 * @param {number[]} sortedValues - Array durasi (ms) terurut menaik.
 * @param {number} percentile - Nilai persentil (mis. 50, 95, 99).
 * @returns {number} Nilai persentil dalam milidetik.
 */
function calculatePercentile(sortedValues, percentile) {
  if (!sortedValues.length) return 0;
  const rank = Math.ceil((percentile / 100) * sortedValues.length) - 1;
  const index = Math.min(Math.max(rank, 0), sortedValues.length - 1);
  return round2(sortedValues[index]);
}

/**
 * Mencatat satu transaksi HTTP yang telah selesai diproses server.
 *
 * @param {{ method: string, path: string, status: number, durationMs: number }} entry - Data request terukur.
 * @returns {void}
 */
function recordRequest({ status, durationMs }) {
  state.totalRequests += 1;

  const codeKey = String(status);
  state.statusCounts[codeKey] = (state.statusCounts[codeKey] || 0) + 1;

  if (status >= 200 && status < 300) state.statusClasses['2xx'] += 1;
  else if (status >= 300 && status < 400) state.statusClasses['3xx'] += 1;
  else if (status >= 400 && status < 500) state.statusClasses['4xx'] += 1;
  else if (status >= 500) {
    state.statusClasses['5xx'] += 1;
    state.error5xx += 1;
  }

  if (Number.isFinite(durationMs) && durationMs >= 0) {
    if (state.durationsMs.length >= MAX_LATENCY_SAMPLES) {
      state.durationsMs.shift();
    }
    state.durationsMs.push(durationMs);
  }
}

/**
 * Mengambil snapshot metrik performa terkini untuk endpoint GET /api/metrics.
 *
 * @returns {Object} Ringkasan metrik performa (total request, latensi p50/p95/p99, status HTTP, error 5xx, memori).
 */
function getMetricsSnapshot() {
  const sorted = [...state.durationsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mem = process.memoryUsage();
  const toMB = bytes => round2(bytes / (1024 * 1024));

  return {
    uptime_seconds: round2((Date.now() - state.startedAt) / 1000),
    total_requests: state.totalRequests,
    error_5xx: state.error5xx,
    http_status: { ...state.statusCounts },
    status_classes: { ...state.statusClasses },
    latency_ms: {
      sample_size: sorted.length,
      p50: calculatePercentile(sorted, 50),
      p95: calculatePercentile(sorted, 95),
      p99: calculatePercentile(sorted, 99),
      avg: sorted.length ? round2(sum / sorted.length) : 0,
      max: sorted.length ? round2(sorted[sorted.length - 1]) : 0
    },
    memory_usage_mb: {
      rss: toMB(mem.rss),
      heap_used: toMB(mem.heapUsed),
      heap_total: toMB(mem.heapTotal),
      external: toMB(mem.external)
    },
    timestamp: new Date().toISOString()
  };
}

/**
 * Mereset seluruh akumulator metrik (khusus keperluan pengujian otomatis).
 *
 * @returns {void}
 */
function resetMetrics() {
  state.startedAt = Date.now();
  state.totalRequests = 0;
  state.error5xx = 0;
  state.statusCounts = {};
  state.statusClasses = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  state.durationsMs = [];
}

module.exports = {
  calculatePercentile,
  recordRequest,
  getMetricsSnapshot,
  resetMetrics
};
