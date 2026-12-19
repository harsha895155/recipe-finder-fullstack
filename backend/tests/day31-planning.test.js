const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { randomBytes } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const request = require('supertest');
const db = require('../db');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(48).toString('hex');
const api = request(require('../app'));
const password = 'only-used-by-isolated-test';
const auth = (req, session) => req.set('Authorization','Bearer '+session.token);
const mine = '/api/recipes/mine';
const recipe = '/api/recipes/';
const form = { title:'Millet Upma', minutes:25, category:'Breakfast',
  ingredients:['Millet','Water'], steps:['Simmer until tender.'] };
const ownerEmail = 'planner-owner@example.invalid';
const signup = async (name,email) => (await api.post('/api/auth/signup')
  .send({name,email,password}).expect(201)).body;
const put = (id, patch, session=owner) => auth(api.patch(recipe+id+'/planning'),session).send(patch);
const create = (id, patch, session=owner) => auth(api.post(recipe),session).send({...form,id,...patch});
const query = (search='', session=owner) => auth(api.get(mine+search),session);
const ids = response => response.body.items.map(i=>i.id);
let owner, other;

before(async()=>{
 const sql = async name => readFile(join(__dirname,'../sql',name),'utf8');
 const pg = new PGlite();
 db.configure(pg);
 for(const name of ['001_recipe_finder.sql','002_recipe_cooked.sql'])await pg.exec(await sql(name));
 await require('../seed')();
 await api.get('/health').expect(503);
 await db.migrate();
 await api.get('/health').expect(200,{status:'ok'});
 assert.deepEqual((await db.query('SELECT planned_date,priority FROM recipe_finder.recipes WHERE id=$1',['lemon-rice'])).rows,
  [{planned_date:null,priority:'normal'}]);
 await assert.rejects(db.query("UPDATE recipe_finder.recipes SET priority='urgent' WHERE id='lemon-rice'"),{code:'23514'});
 owner=await signup('Planner Owner',ownerEmail);
 other=await signup('Planner Other','planner-other@example.invalid');
});
after(()=>db.close());

test('real owner-only planning, stable filtered pages, old contract and fresh session persistence',async()=>{
 await api.get(mine+'?page=1').expect(401);
 await create('millet-b',{priority:'high',plannedDate:'2028-02-29'}).expect(201).expect(r=>{
  assert.equal(r.body.item.plannedDate,'2028-02-29');assert.equal(r.body.item.priority,'high');
 });
 await create('millet-a',{priority:'high',plannedDate:'2028-02-29',title:'millet upma'}).expect(201);
 await create('millet-c',{title:'Millet Upma'}).expect(201).expect(r=>assert.equal('priority' in r.body.item,false));
 await create('other-millet',{priority:'high',plannedDate:'2028-02-29'},other).expect(201);
 await query().expect(200).expect(r=>{
  assert.deepEqual(Object.keys(r.body),['items']);
  assert.deepEqual(Object.keys(r.body.items[0]),['id','title','minutes','category','ingredients','steps','contributor','cooked']);
 });
 await query('?page=1&limit=1&q=MILLET&status=planned&priority=high&plannedDate=2028-02-29&sort=title').expect('Cache-Control','no-store')
  .expect(200).expect(r=>{assert.deepEqual(ids(r),['millet-a']);assert.deepEqual(r.body.pagination,{page:1,limit:1,total:2,totalPages:2});});
 await query('?page=2&limit=1&sort=title').expect(200).expect(r=>assert.deepEqual(ids(r),['millet-b']));
 await query('?page=3&limit=1&priority=high').expect(200).expect(r=>{
  assert.deepEqual(ids(r),[]);assert.deepEqual(r.body.pagination,{page:3,limit:1,total:2,totalPages:2});
 });
 await query('?q=none').expect(200).expect(r=>assert.deepEqual(r.body.pagination,{page:1,limit:12,total:0,totalPages:0}));
 await query('?q=%25').expect(200).expect(r=>assert.deepEqual(ids(r),[]));
 await query('?sort=-date').expect(200).expect(r=>assert.deepEqual(ids(r),['millet-a','millet-b','millet-c']));
 await query('?sort=priority').expect(200).expect(r=>assert.deepEqual(ids(r),['millet-c','millet-a','millet-b']));
 await query('?priority=high',other).expect(200).expect(r=>assert.deepEqual(ids(r),['other-millet']));
 await put('millet-a',{priority:'low'},other).expect(404);
 await db.query("UPDATE recipe_finder.users SET role='admin' WHERE id=$1",[other.user.id]);
 await put('millet-a',{priority:'low'},other).expect(404);
 await auth(api.patch(recipe+'millet-a'),owner).send({priority:'low'}).expect(400);
 await put('millet-a',{plannedDate:null}).expect('Cache-Control','no-store').expect(200).expect(r=>{
  assert.equal(r.body.item.plannedDate,null);assert.equal(r.body.item.priority,'high');
 });
 await auth(api.patch(recipe+'millet-a/cooked'),owner).send({cooked:true}).expect(200).expect(r=>{
  assert.equal(r.body.item.priority,'high');assert.equal(r.body.item.cooked,true);
 });
 await query('?status=cooked').expect(200).expect(r=>assert.deepEqual(ids(r),['millet-a']));
 for(const fields of [{plannedDate:'2027-02-29'},{plannedDate:'2028-13-01'},{plannedDate:'0000-01-01'},
  {plannedDate:'2028-01-01T00:00:00Z'},{priority:'urgent'},{priority:null},{owner_id:other.user.id}])
  await put('millet-a',fields).expect(400);
 for(const params of ['page=0','limit=101','q=x&q=y','status=','priority=urgent','plannedDate=2027-02-29',
  'sort=constructor','sort=title%20DESC','extra=value'])await query('?'+params).expect(400);
 await api.get(recipe+'millet-a').expect(200).expect(r=>{
  for(const key of ['plannedDate','priority','cooked'])assert.equal(key in r.body.item,false);
 });
 await api.get('/api/recipes?q=millet').expect(200).expect(r=>{
  for(const key of ['plannedDate','priority','cooked'])assert.equal(key in r.body.items[0],false);
 });
 await db.migrate();
 const fresh=(await api.post('/api/auth/login').send({email:ownerEmail,password}).expect(200)).body;
 await query('?status=cooked&priority=high',fresh).expect(200).expect(r=>{
  assert.deepEqual(ids(r),['millet-a']);assert.equal(r.body.items[0].plannedDate,null);
 });
});
