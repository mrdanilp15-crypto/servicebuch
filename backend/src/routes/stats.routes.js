const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const { getStats, exportCsv } = require('../controllers/stats.controller');

router.use(requireAuth);
router.get('/', getStats);
router.get('/export.csv', exportCsv);

module.exports = router;
