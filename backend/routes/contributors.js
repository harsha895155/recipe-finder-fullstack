const router=require('express').Router();
const c=require('../controllers/contributors');
const {requireAuth,requireAdmin}=require('../middleware/auth');
router.route('/').get(c.list).post(requireAuth,requireAdmin,c.create);
router.route('/:id').get(c.read).patch(requireAuth,requireAdmin,c.update).delete(requireAuth,requireAdmin,c.remove);
module.exports=router;
