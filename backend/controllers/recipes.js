const Recipe = require('../models/Recipe');
const Contributor = require('../models/Contributor');
const Favorite = require('../models/Favorite');
const v=require('../middleware/input');
const {HttpError}=require('../middleware/errors');
const absent=()=>new HttpError(404,'NOT_FOUND','Recipe not found.');
const summary = row=>({id:row._id,title:row.title,minutes:row.minutes,category:row.category});
const detail = row=>({...summary(row),ingredients:row.ingredients,steps:row.steps,contributor: row.contributor});
const rules={
 title:(x,k)=>v.clean(x,k,1,150),minutes:(x,k)=>v.whole(x,1,2880,k),category:(x,k)=>v.clean(x,k,1,45),
 ingredients:v.strings,steps:v.strings,contributor:v.objectId
};
const required=['id',...Object.keys(rules)];
const exists=async id=>{
 if(id&&!await Contributor.exists({_id:id}))throw new HttpError(404,'CONTRIBUTOR_NOT_FOUND','Contributor not found.');
};
exports.list=async(req,res)=>{
 const {where,page,limit,sort}=v.query(req.query);
 const [rows,total]=await Promise.all([
  Recipe.find(where).sort(sort+' _id').skip((page-1)*limit).limit(limit).lean(),
  Recipe.countDocuments(where)
 ]);
 res.json({items:rows.map(summary),pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}});
};
exports.read=async(req,res)=>{
 const row=await Recipe.findById(v.id(req.params.id)).populate('contributor','name').lean();
 if(!row)throw absent();
 res.json({item:detail(row)});
};
exports.create=async(req,res)=>{
 const {id,...data}=v.body(req,{id:v.id,...rules},required);
 await exists(data.contributor);
 const row=await Recipe.create({_id:id,...data});await row.populate('contributor','name');
 res.location('/api/recipes/'+id).status(201).json({item:detail(row)});
};
exports.update=async(req,res)=>{
 const id=v.id(req.params.id);
 const data=v.body(req,rules,[]);
 if(!await Recipe.exists({_id:id}))throw absent();
 await exists(data.contributor);
 const row=await Recipe.findByIdAndUpdate(id,{$set:data},{new:true,runValidators:true}).populate('contributor','name');
 if(!row)throw absent();
 res.json({item:detail(row)});
};
exports.remove=async(req,res)=>{
 const id=v.id(req.params.id);
 if(!await Recipe.findByIdAndDelete(id))throw absent();
 await Favorite.deleteOne({_id:id});
 res.status(204).end();
};
