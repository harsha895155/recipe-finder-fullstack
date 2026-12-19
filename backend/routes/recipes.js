const router = require('express').Router();
const c = require('../controllers/recipes');
const { requireAuth } = require('../middleware/auth');
router.get('/mine', requireAuth, c.mine);
router.patch('/:id/cooked', requireAuth, c.setCooked);
router.patch('/:id/planning', requireAuth, c.setPlanning);
router.route('/').get(c.list).post(requireAuth, c.create);
router.route('/:id').get(c.read).patch(requireAuth, c.update).delete(requireAuth, c.remove);
module.exports = router;
