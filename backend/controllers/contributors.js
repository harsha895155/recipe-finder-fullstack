const { randomUUID }=require('node:crypto');
const db=require('../db');
const v=require('../middleware/input');
const {HttpError}=require('../middleware/errors');
const missing=()=>new HttpError(404,'CONTRIBUTOR_NOT_FOUND','Contributor not found.');
const input=req=>v.body(req,{name:(x,k)=>v.clean(x,k,2,100),bio:(x,k)=>v.clean(x,k,0,500)},['name']);
const fields='id AS _id,name,bio';
exports.list=async(req,res)=>res.json({items:(await db.query('SELECT '+fields+' FROM recipe_finder.contributors ORDER BY name,id LIMIT 500')).rows});
exports.read=async(req,res)=>{
 const {rows}=await db.query('SELECT '+fields+' FROM recipe_finder.contributors WHERE id=$1',[v.objectId(req.params.id)]);
 if(!rows[0])throw missing();res.json({item:rows[0]});
};
exports.create=async(req,res)=>{
 const {name,bio=''}=input(req);
 const {rows}=await db.query('INSERT INTO recipe_finder.contributors (id,name,bio) VALUES ($1,$2,$3) RETURNING '+fields,[randomUUID(),name,bio]);
 res.location('/api/contributors/'+rows[0]._id).status(201).json({item:rows[0]});
};
exports.update=async(req,res)=>{
 const {name,bio}=input(req);
 const {rows}=await db.query('UPDATE recipe_finder.contributors SET name=coalesce($2,name),bio=coalesce($3,bio) WHERE id=$1 RETURNING '+fields,
 [v.objectId(req.params.id),name??null,bio??null]);
 if(!rows[0])throw missing();res.json({item:rows[0]});
};
exports.remove=async(req,res)=>{
 try {
  const {rows}=await db.query('DELETE FROM recipe_finder.contributors WHERE id=$1 RETURNING id',[v.objectId(req.params.id)]);
  if(!rows[0])throw missing();res.status(204).end();
 }catch(e){
  if(e.code==='23503')throw new HttpError(409,'CONTRIBUTOR_IN_USE','Reassign or delete this contributor’s recipes first.');
  throw e;
 }
};
