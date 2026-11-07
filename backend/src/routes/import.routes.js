const router = require('express').Router({ mergeParams: true });
const ic = require('../controllers/import.controller');

router.post('/preview', ic.uploadSheet, ic.preview);
router.post('/commit', ic.commit);

module.exports = router;
