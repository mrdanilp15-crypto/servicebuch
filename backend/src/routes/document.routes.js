const router = require('express').Router({ mergeParams: true });
const upload = require('../middleware/upload');
const dc = require('../controllers/document.controller');

router.get('/', dc.listDocuments);
router.post('/', upload.single('file'), dc.createDocument);
router.delete('/:id', dc.deleteDocument);

module.exports = router;
