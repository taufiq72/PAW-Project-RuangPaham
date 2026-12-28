const { randomUUID } = require('node:crypto');
const metricsService = require('../services/metrics.service');

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Menghasilkan atau memvalidasi header X-Request-Id agar aman dicatat di log.
 *
 * @param {string|undefined} incoming - Nilai header X-Request-Id dari client.
 * @returns {string} Request ID unik tervalidasi.
 */
function resolveRequestId(incoming) {
  if (typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming.trim())) {
    return incoming.trim();
  }
  return `req-${randomUUID().slice(0, 12)}`;
}

/**
 * Middleware structured JSON request logging dan pencatatan performa HTTP.
 * Menyematkan header X-Request-Id, mengukur durasi dengan hrtime.bigint(),
 * menghapus query string dari path log, dan tidak pernah mencatat kredensial/body sensitif.
 *
 * @param {import('express').Request} req - Objek Express Request.
 * @param {import('express').Response} res - Objek Express Response.
 * @param {import('express').NextFunction} next - Callback middleware selanjutnya.
 * @returns {void}
 */
function logger(req, res, next) {
  const startNs = process.hrtime.bigint();
  const requestId = resolveRequestId(req.get('X-Request-Id'));
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const roundedDuration = Math.round(durationMs * 100) / 100;
    const cleanPath = (req.originalUrl || req.url || '/').split('?')[0];

    metricsService.recordRequest({
      method: req.method,
      path: cleanPath,
      status: res.statusCode,
      durationMs: roundedDuration
    });

    const logEntry = {
      timestamp: new Date().toISOString(),
      request_id: requestId,
      method: req.method,
      path: cleanPath,
      status: res.statusCode,
      response_time_ms: roundedDuration
    };
    console.log(JSON.stringify(logEntry));
  });

  next();
}

module.exports = logger;
