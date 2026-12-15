const Recipe=require('../models/Recipe');
const Favorite=require('../models/Favorite');
const v=require('../middleware/input');
const {HttpError}=require('../middleware/errors');
async function all(){
 const rows=await Favorite.find().sort({createdAt:1,_id:1}).lean();
 return {ids:rows.map(r=>r._id)};
}
exports.list=async(req,res)=>res.json(await all());
exports.add=async(req,res)=>{
 const id=v.id(req.params.id);
 if(!await Recipe.exists({_id:id}))throw new HttpError(404,'NOT_FOUND','Recipe not found.');
 await Favorite.updateOne({_id:id},{$setOnInsert:{_id:id}},{upsert:true});
 res.json(await all());
};
exports.remove=async(req,res)=>{
 await Favorite.deleteOne({_id:v.id(req.params.id)});
 res.json(await all());
};
