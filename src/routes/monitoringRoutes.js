const router = require('express').Router();
const monitoringController = require('../controllers/monitoringController');

router.get('/health', monitoringController.getHealth);
router.get('/ready', monitoringController.getReady);
router.get('/api/metrics', monitoringController.getMetrics);

module.exports = router;
