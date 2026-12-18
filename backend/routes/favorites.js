const router = require('express').Router();
const c = require('../controllers/favorites');
const { requireAuth } = require('../middleware/auth');
router.use(requireAuth, (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', c.list);
router.route('/:id').put(c.add).delete(c.remove);
module.exports = router;
