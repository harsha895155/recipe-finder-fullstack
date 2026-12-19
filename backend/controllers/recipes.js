const { randomUUID } = require('node:crypto');
const db = require('../db');
const v = require('../middleware/input');
const {HttpError} = require('../middleware/errors');
const absent = () => new HttpError(404,'NOT_FOUND','Recipe not found.');
const summary = ({id,title,minutes,category}) => ({id,title,minutes,category});
const detail = (row) => ({...summary(row),ingredients:row.ingredients,steps:row.steps,
  contributor:{_id:row.contributor_id,name:row.contributor_name}});
const privateDetail = row => ({...detail(row),cooked:row.cooked});
const rules={
 title:(x,k)=>v.clean(x,k,1,150),minutes:(x,k)=>v.whole(x,1,2880,k),category:(x,k)=>v.clean(x,k,1,45),
 ingredients:v.strings,steps:v.strings
};
const order = {title:'title ASC','-title':'title DESC',minutes:'minutes ASC','-minutes':'minutes DESC',
 createdAt:'created_at ASC','-createdAt':'created_at DESC'};
const join = 'FROM recipe_finder.recipes r JOIN recipe_finder.contributors c ON c.id=r.contributor_id';
const where = "WHERE ($1='' OR strpos(lower(title),lower($1))>0 OR strpos(lower(category),lower($1))>0) AND ($2='' OR lower(category)=lower($2))";

exports.list=async(req,res)=>{
 const {search,category,page,limit,sort}=v.query(req.query);
 const [items,count]=await Promise.all([
  db.query(`SELECT id,title,minutes,category FROM recipe_finder.recipes ${where} ORDER BY ${order[sort]},id LIMIT $3 OFFSET $4`,[search,category,limit,(page-1)*limit]),
  db.query('SELECT count(*) AS total FROM recipe_finder.recipes '+where,[search,category])
 ]);
 const total=Number(count.rows[0].total);
 res.json({items:items.rows.map(summary),pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}});
};
async function get(id){
 const {rows}=await db.query('SELECT r.*,c.name AS contributor_name '+join+' WHERE r.id=$1',[id]);
 if(!rows[0])throw absent();
 return detail(rows[0]);
}
exports.read=async(req,res)=>res.json({item:await get(v.id(req.params.id))});
exports.mine=async(req,res)=>{
 res.set('Cache-Control','no-store');
 const {rows}=await db.query('SELECT r.*,c.name AS contributor_name '+join+' WHERE r.owner_id=$1 ORDER BY r.updated_at DESC,r.id LIMIT 100',[req.user._id]);
 res.json({items:rows.map(privateDetail)});
};
exports.setCooked=async(req,res)=>{
 res.set('Cache-Control','no-store');
 const id=v.id(req.params.id);
 const {cooked}=v.body(req,{cooked:value=>{
  if(typeof value!=='boolean')throw v.bad('cooked must be true or false.');
  return value;
 }},[]);
 const {rows}=await db.query(`UPDATE recipe_finder.recipes r
 SET cooked=$3,updated_at=CASE WHEN r.cooked IS DISTINCT FROM $3 THEN now() ELSE r.updated_at END
 FROM recipe_finder.contributors c
 WHERE r.id=$1 AND r.owner_id=$2 AND c.id=r.contributor_id
 RETURNING r.*,c.name AS contributor_name`,[id,req.user._id,cooked]);
 if(!rows[0])throw absent();
 res.json({item:privateDetail(rows[0])});
};
exports.create=async(req,res)=>{
 const {id,title,minutes,category,ingredients,steps}=v.body(req,{id:v.id,...rules},['id',...Object.keys(rules)]);
 await db.query(`WITH author AS (
 INSERT INTO recipe_finder.contributors (id,user_id,name) VALUES ($1,$2,$3)
 ON CONFLICT (user_id) DO UPDATE SET user_id=EXCLUDED.user_id RETURNING id
 ) INSERT INTO recipe_finder.recipes (id,title,minutes,category,ingredients,steps,owner_id,contributor_id)
 SELECT $4,$5,$6,$7,$8,$9,$2,author.id FROM author`,
 [randomUUID(),req.user._id,req.user.name,id,title,minutes,category,ingredients,steps]);
 res.location('/api/recipes/'+id).status(201).json({item:await get(id)});
};
exports.update=async(req,res)=>{
 const id=v.id(req.params.id), data=v.body(req,rules,[]);
 const pairs=Object.entries(data);
 const result=await db.query(`UPDATE recipe_finder.recipes SET ${pairs.map(([key],i)=>key+'=$'+(i+4)).join(',')},updated_at=now()
 WHERE id=$1 AND (owner_id=$2 OR $3::boolean) RETURNING id`,
 [id,req.user._id,req.user.role==='admin',...pairs.map(([,value])=>value)]);
 if(!result.rows[0])throw absent();
 res.json({item:await get(id)});
};
exports.remove=async(req,res)=>{
 const result=await db.query('DELETE FROM recipe_finder.recipes WHERE id=$1 AND (owner_id=$2 OR $3::boolean) RETURNING id',
 [v.id(req.params.id),req.user._id,req.user.role==='admin']);
 if(!result.rows[0])throw absent();
 res.status(204).end();
};
