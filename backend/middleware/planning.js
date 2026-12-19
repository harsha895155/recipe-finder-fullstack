const v = require('./input');

function plannedDate(value) {
 if(value===null)return null;
 if(typeof value!=='string'||value.length!==10||!/^\d{4}-\d{2}-\d{2}$/.test(value))
  throw v.bad('plannedDate must be YYYY-MM-DD or null.');
 const [year,month,day]=value.split('-').map(Number);
 const leap=year%4===0&&(year%100!==0||year%400===0);
 const lengths=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(year<1||month<1||month>12||day<1||day>lengths[month-1])
  throw v.bad('plannedDate must be a valid calendar date.');
 return value;
}
function priority(value) {
 if(!['low','normal','high'].includes(value))throw v.bad('priority must be low, normal or high.');
 return value;
}
const rules={plannedDate,priority};

function mineQuery(q) {
 for(const k of Object.keys(q))if(!['q','status','priority','plannedDate','sort','page','limit'].includes(k))
  throw v.bad(`Unsupported filter: ${k}.`);
 function number(k,fallback,max) {
  if(q[k]===undefined)return fallback;
  if(typeof q[k]!=='string'||!/^[1-9][0-9]*(?![\s\S])/.test(q[k]))throw v.bad(`${k} must be a positive integer.`);
  return v.whole(Number(q[k]),1,max,k);
 }
 const sort=q.sort===undefined?'updated':q.sort;
 if(!['updated','title','-title','date','-date','priority','-priority'].includes(sort))
  throw v.bad('Unsupported sort option.');
 if(q.status!==undefined&&!['planned','cooked'].includes(q.status))throw v.bad('status must be planned or cooked.');
 return {
  search:q.q===undefined?'':v.clean(q.q,'q',0,80),
  status:q.status===undefined?null:q.status==='cooked',
  priority:q.priority===undefined?null:priority(q.priority),
  plannedDate:q.plannedDate===undefined?null:plannedDate(q.plannedDate),
  sort,page:number('page',1,100000),limit:number('limit',12,100)
 };
}
module.exports={rules,mineQuery};
