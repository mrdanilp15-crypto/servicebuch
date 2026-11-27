const router = require('express').Router({ mergeParams: true });
const tc = require('../controllers/task.controller');

router.get('/', tc.listTasks);
router.post('/', tc.createTask);
router.put('/:id', tc.updateTask);
router.post('/:id/complete', tc.completeTask);
router.delete('/:id', tc.deleteTask);

module.exports = router;
