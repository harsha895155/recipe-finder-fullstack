const { HttpError } = require('./errors');
const bad = message => new HttpError(400,'VALIDATION_ERROR',message);
const clean = (v,k,min,max) => {
  if (typeof v!=='string' || v.trim().length < min || v.trim().length > max) throw bad(`${k} must be text of length ${min}–${max}.`);
  return v.trim();
};
function id(v) {
  if (typeof v!=='string' || v.length>80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)) throw bad('Use a lowercase recipe slug.');
  return v;
}
function objectId(v) {
  if (typeof v!=='string' || !/^[a-f0-9]{24}$/i.test(v)) throw bad('Use a 24-character contributor ID.');
  return v;
}
function whole(v, min,max,k) {
  if (!Number.isSafeInteger(v)||v<min||v>max) throw bad(`${k} must be an integer from ${min} to ${max}.`);
  return v;
}
function strings(v,k) {
  if (!Array.isArray(v)||v.length<1||v.length>40) throw bad(`${k} must include 1–40 strings.`);
  return v.map(x=>clean(x,k,1,400));
}
function body(req, validators, required) {
  if (!req.body || typeof req.body!=='object' || Array.isArray(req.body)) throw bad('Send a JSON object.');
  const ks=Object.keys(req.body);
  if (!ks.length) throw bad('Send at least one field.');
  for (const k of ks) if (!Object.hasOwn(validators,k)) throw bad(`Unknown field: ${k}.`);
  if (req.method==='POST') for(const k of required) if(!Object.hasOwn(req.body,k)) throw bad(`${k} is required.`);
  return Object.fromEntries(ks.map(k=>[k,validators[k](req.body[k],k)]));
}
const esc = v => v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function query(q) {
  for(const key of Object.keys(q)) if(!['q','category','page','limit','sort'].includes(key))throw bad(`Unsupported filter: ${key}.`);
  function num(k,def,max) { if(q[k]===undefined)return def;if(typeof q[k]!=='string' || !/^[1-9][0-9]*$/.test(q[k]))throw bad(`${k} must be a positive integer.`);return whole(Number(q[k]),1,max,k); }
  const sort=q.sort===undefined?'title':q.sort;
  if(!['title','-title','minutes','-minutes','createdAt','-createdAt'].includes(sort))throw bad('Unsupported sort option.');
  const where={};
  if (q.q!==undefined) {
    const search=clean(q.q,'q',0,80);
    if(search) {const re=new RegExp(esc(search),'i');where.$or=[{title:re},{category:re}];}
  }
  if (q.category!==undefined) where.category=new RegExp('^'+esc(clean(q.category,'category',1,45))+'$','i');
  return {where,page:num('page',1,100000),limit:num('limit',20,100),sort};
}
module.exports={bad,clean,id,objectId,whole,strings,body,query};
