const router=require('express').Router();
const c=require('../controllers/favorites');
router.get('/',c.list);
router.route('/:id').put(c.add).delete(c.remove);
module.exports=router;
