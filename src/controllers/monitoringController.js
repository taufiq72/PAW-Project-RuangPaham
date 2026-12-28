const documentService = require('../services/document.service');
const metricsService = require('../services/metrics.service');

/**
 * Endpoint liveness probe: memeriksa apakah proses Express masih aktif merespons request.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Respons JSON status kesehatan aplikasi.
 */
exports.getHealth = (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'ruangpaham-ai',
    uptime_seconds: Math.round(process.uptime() * 100) / 100,
    timestamp: new Date().toISOString()
  });
};

/**
 * Endpoint readiness probe: memeriksa kesiapan aplikasi beserta koneksi database SQLite.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Respons 200 jika siap atau 503 jika database bermasalah.
 */
exports.getReady = (req, res) => {
  const dbConnected = documentService.checkDatabaseConnection();
  if (!dbConnected) {
    return res.status(503).json({
      status: 'not_ready',
      checks: { database: 'disconnected' },
      timestamp: new Date().toISOString()
    });
  }

  return res.status(200).json({
    status: 'ready',
    checks: { database: 'connected' },
    timestamp: new Date().toISOString()
  });
};

/**
 * Endpoint monitoring performa: mengembalikan ringkasan metrik request, latensi, error, dan memori.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @returns {import('express').Response} Respons JSON metrik aplikasi.
 */
exports.getMetrics = (req, res) => {
  res.status(200).json({
    status: 'Success',
    data: metricsService.getMetricsSnapshot()
  });
};
