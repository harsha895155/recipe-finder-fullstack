const router=require('express').Router();
const c=require('../controllers/contributors');
router.route('/').get(c.list).post(c.create);
router.route('/:id').get(c.read).patch(c.update).delete(c.remove);
module.exports=router;
