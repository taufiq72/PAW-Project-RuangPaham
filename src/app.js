const fs = require('node:fs');
const path = require('node:path');
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && !process.env.NODE_TEST_CONTEXT && process.env.NODE_ENV !== 'test') {
  process.loadEnvFile(envPath);
}
const express = require('express');
const logger = require('./middlewares/loggerMiddleware');
const { sendError } = require('./utils/httpResponse');
const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(logger);
app.use(require('./middlewares/studentAccess'));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/', require('./routes/monitoringRoutes'));
app.use('/api', require('./routes/apiRoutes'));
app.use('/', require('./routes/webRoutes'));
app.use((req, res) => sendError(res, 404, 'Halaman atau endpoint tidak ditemukan.'));
app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') return sendError(res, 400, 'Format JSON tidak valid.');
  if (error.type === 'entity.too.large') return sendError(res, 413, 'Request terlalu besar.');
  console.error(JSON.stringify({ timestamp: new Date().toISOString(), request_id: req.requestId, level: 'error', message: error.message }));
  sendError(res, 500, 'Terjadi kesalahan pada server.');
});
if (require.main === module) {
  const port = process.env.PORT || 3000;
  const host = process.env.HOST || 'localhost';
  const { startBot, stopBot } = require('./bot/bot');
  app.listen(port, host, () => {
    console.log(`Server RuangPaham AI berjalan di http://${host}:${port}`);
    void require('./services/pdfIndex.service').processPending();
    startBot();
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      stopBot();
      process.exit(0);
    });
  }
}
module.exports = app;
