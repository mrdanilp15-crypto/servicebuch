const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { downloadBackup } = require('../controllers/backup.controller');

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'Zu viele Versuche. Bitte später erneut.' } });

router.post('/backup', requireAuth, requireAdmin, limiter, downloadBackup);

module.exports = router;
