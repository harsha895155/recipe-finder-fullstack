const Contributor=require('../models/Contributor');
const Recipe=require('../models/Recipe');
const v=require('../middleware/input');
const {HttpError}=require('../middleware/errors');
const missing=()=>new HttpError(404,'CONTRIBUTOR_NOT_FOUND','Contributor not found.');
const input=req=>v.body(req,{name:(x,k)=>v.clean(x,k,2,100),bio:(x,k)=>v.clean(x,k,0,500)},['name']);
exports.list=async(req,res)=>res.json({items:await Contributor.find().sort({name:1,_id:1}).limit(500).lean()});
exports.read=async(req,res)=>{
 const row=await Contributor.findById(v.objectId(req.params.id)).lean();if(!row)throw missing();res.json({item:row});
};
exports.create=async(req,res)=>{
 const row=await Contributor.create(input(req));res.location('/api/contributors/'+row.id).status(201).json({item:row});
};
exports.update=async(req,res)=>{
 const row=await Contributor.findByIdAndUpdate(v.objectId(req.params.id),{$set:input(req)},{new:true,runValidators:true});
 if(!row)throw missing();res.json({item:row});
};
exports.remove=async(req,res)=>{
 const id=v.objectId(req.params.id);
 if(!await Contributor.exists({_id:id}))throw missing();
 if(await Recipe.exists({contributor:id}))throw new HttpError(409,'CONTRIBUTOR_IN_USE','Reassign or delete this contributor’s recipes first.');
 if(!await Contributor.findByIdAndDelete(id))throw missing();
 res.status(204).end();
};
