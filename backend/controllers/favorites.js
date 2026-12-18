const db = require('../db');
const v = require('../middleware/input');
const { HttpError } = require('../middleware/errors');
async function all(owner){
 const {rows}=await db.query('SELECT recipe_id FROM recipe_finder.favorites WHERE owner_id=$1 ORDER BY created_at,recipe_id',[owner]);
 return {ids:rows.map(row=>row.recipe_id)};
}
exports.list=async(req,res)=>res.json(await all(req.user._id));
exports.add=async(req,res)=>{
 try {
  await db.query('INSERT INTO recipe_finder.favorites (owner_id,recipe_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[req.user._id,v.id(req.params.id)]);
 } catch(e){
  if(e.code==='23503')throw new HttpError(404,'NOT_FOUND','Recipe not found.');
  throw e;
 }
 res.json(await all(req.user._id));
};
exports.remove=async(req,res)=>{
 await db.query('DELETE FROM recipe_finder.favorites WHERE owner_id=$1 AND recipe_id=$2',[req.user._id,v.id(req.params.id)]);
 res.json(await all(req.user._id));
};
