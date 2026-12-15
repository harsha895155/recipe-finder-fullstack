const {before,after,test} = require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const request=require('supertest');
const app=require('../app');
const Recipe=require('../models/Recipe'),Contributor=require('../models/Contributor'),Favorite=require('../models/Favorite');
const seed=require('../seed');
const origin='660000000000000000000001';
const miss='669999999999999999999999';
let postId;
const proof=[];
before(async()=>{
 const uri=process.env.TEST_MONGODB_URI;
 if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/day28_recipe_finder_test(?:\?.*)?$/.test(uri||'')) throw new Error('Use the dedicated localhost test DB day28_recipe_finder_test.');
 await mongoose.connect(uri,{serverSelectionTimeoutMS:5000});
 for(const m of [Favorite,Recipe,Contributor])await m.deleteMany({});
 await seed();
});
after(async()=>{
 if(mongoose.connection.readyState===1){
  try{for(const m of [Favorite,Recipe,Contributor])await m.deleteMany({});}
  finally{await mongoose.disconnect();}
 }
 if(process.env.DEMO_PROOF_FILE)require('node:fs').writeFileSync(process.env.DEMO_PROOF_FILE,JSON.stringify(proof,null,2)+'\n');
});
async function run(method,path,expected,body){
 let r=request(app)[method](path);
 if(typeof body==='string')r=r.set('Content-Type','application/json').send(body);
 else if(body!==undefined)r=r.send(body);
 const out=await r.expect(expected);
 if(expected>=400){assert.equal(typeof out.body.error.code,'string');assert.equal(typeof out.body.error.message,'string');}
 proof.push({method:method.toUpperCase(),path,status:out.status,request:body,response:expected===204?null:out.body});
 return out.body;
}
test('existing frontend contract, verified MongoDB output and query counts',async()=>{
 const a=await run('get','/api/recipes?q=%20LEMON%20',200);
 assert.equal(a.items[0].id,'lemon-rice');assert.deepEqual(Object.keys(a.items[0]),['id','title','minutes','category']);
 const d=await run('get','/api/recipes/lemon-rice',200);
 assert.ok(d.item.ingredients.length);assert.ok(d.item.contributor.name);
 await run('get','/api/recipes/no-such-recipe',404);
 await run('get','/api/recipes/INVALID!',400);
 const q=await run('get','/api/recipes?q=rice&category=Rice&sort=minutes&page=1&limit=1',200);
 assert.equal(q.pagination.total,1);assert.equal(q.pagination.totalPages,1);assert.equal(q.items.length,1);
 const p=await run('get','/api/recipes?page=2&limit=2&sort=-minutes',200);
 assert.equal((await run('get','/api/recipes?q=potato',200)).items[0].id,'potato-fry');
 assert.equal(p.pagination.total,5);assert.equal(p.pagination.totalPages,3);assert.equal(p.items.length,2);
 const z=await run('get','/api/recipes?q=.%2A',200);
 assert.equal(z.items.length,0);assert.equal(z.pagination.total,0);
 await run('get','/api/recipes?page=0',400);
 await run('get','/api/recipes?limit=101',400);
 await run('get','/api/recipes?sort=secret',400);
 await run('get','/api/recipes?q=one&q=two',400);
});
test('contributors: all CRUD and bad requests',async()=>{
 await run('post','/api/contributors',400,{bio:'No name'});
 const a=await run('post','/api/contributors',201,{name:'Course Test Contributor',bio:'Demo'});
 postId=a.item._id;
 assert.equal((await run('get','/api/contributors',200)).items.length,2);
 await run('get','/api/contributors/'+postId,200);
 await run('get','/api/contributors/bad-id',400);
 await run('get','/api/contributors/'+miss,404);
 await run('patch','/api/contributors/'+postId,400,{bio:24});
 assert.equal((await run('patch','/api/contributors/'+postId,200,{bio:'Updated'})).item.bio,'Updated');
 await run('patch','/api/contributors/'+miss,404,{bio:'Unknown'});
 await run('delete','/api/contributors/'+origin,409);
 await run('delete','/api/contributors/'+miss,404);
});
test('recipes: CRUD, changes and errors',async()=>{
 const item={id:'demo-soup',title:'Demo Soup',minutes:15,category:'Soup',ingredients:['Tomato'],steps:['Simmer until tender.'],contributor:postId};
 await run('post','/api/recipes',400,{...item,minutes:'15'});
 await run('post','/api/recipes',404,{...item,contributor:miss});
 assert.equal((await run('post','/api/recipes',201,item)).item.id,'demo-soup');
 await run('post','/api/recipes',409,item);
 await run('get','/api/recipes/demo-soup',200);
 assert.equal((await run('patch','/api/recipes/demo-soup',200,{minutes:18})).item.minutes,18);
 await run('patch','/api/recipes/demo-soup',400,{title:{invalid:'object'}});
 await run('patch','/api/recipes/no-such-recipe',404,{minutes:20});
 await run('delete','/api/contributors/'+postId,409);
 await run('delete','/api/recipes/demo-soup',204);
 await run('delete','/api/recipes/demo-soup',404);
 await run('delete','/api/recipes/INVALID!',400);
 await run('delete','/api/contributors/'+postId,204);
 await run('get','/api/contributors/'+postId,404);
 await run('post','/api/recipes',400,'{');
});
test('favorites: idempotent save and remove, plus restart-style re-read',async()=>{
 assert.deepEqual((await run('get','/api/favorites',200)).ids,[]);
 assert.deepEqual((await run('put','/api/favorites/lemon-rice',200)).ids,['lemon-rice']);
 assert.deepEqual((await run('put','/api/favorites/lemon-rice',200)).ids,['lemon-rice']);
 const stored=await Favorite.findById('lemon-rice').lean();
 assert.equal(stored._id,'lemon-rice');
 assert.deepEqual((await run('get','/api/favorites',200)).ids,['lemon-rice']);
 await run('put','/api/favorites/unknown-recipe',404);
 await run('put','/api/favorites/INVALID!',400);
 assert.deepEqual((await run('delete','/api/favorites/lemon-rice',200)).ids,[]);
 assert.deepEqual((await run('delete','/api/favorites/lemon-rice',200)).ids,[]);
 await run('get','/api/unknown',404);
});
