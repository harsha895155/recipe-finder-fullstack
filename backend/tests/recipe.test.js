const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const db = require('../db');
const request = require('supertest');
const jwt = require('jsonwebtoken');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
const app = require('../app');
const seed = require('../seed');
const password = 'only-used-in-local-test';
let ana, vik, admin;
const body = { id: 'day29-local-soup', title: 'Local Soup', minutes:15, category:'Soup', ingredients:['Tomato'], steps:['Simmer.'] };
const api = request(app);
function auth(req, who){ return req.set('Authorization', 'Bearer ' + who.token); }
before(async()=>{
 db.configure(new PGlite());
 await db.migrate();
 await seed();
 ana=(await api.post('/api/auth/signup').send({name:'Anaya Test',email:'ana@example.invalid',password}).expect(201)).body;
 vik=(await api.post('/api/auth/signup').send({name:'Vikram Test',email:'vik@example.invalid',password}).expect(201)).body;
 await db.query("UPDATE recipe_finder.users SET role='admin' WHERE email=$1",['vik@example.invalid']);
 admin=(await api.post('/api/auth/login').send({email:'vik@example.invalid',password}).expect(200)).body;
 await db.query("UPDATE recipe_finder.users SET role='member' WHERE email=$1",['vik@example.invalid']);
 // Same token must see updated database role, not stale privilege.
});
after(()=>db.close());

test('public search, exact data shape, pagination and validation',async()=>{
 await api.get('/health').expect(200,{status:'ok'});
 const found=await api.get('/api/recipes?q=LEMON').expect(200);
 assert.equal(found.body.items[0].id,'lemon-rice');
 assert.deepEqual(Object.keys(found.body.items[0]),['id','title','minutes','category']);
 await api.get('/api/recipes/lemon-rice').expect(200);
 await api.get('/api/recipes?q=.%2A').expect(200).expect(r=>assert.equal(r.body.items.length,0));
 await api.get('/api/recipes?page=0').expect(400);
 await api.get('/api/recipes?q=one&q=two').expect(400);
 await api.get('/api/recipes/no-such-recipe').expect(404);
});
test('credentials are private, duplicate accounts rejected and roles not client-controlled',async()=>{
 const u=await require('../users').byEmail(ana.user.email);
 assert.notEqual(u.passwordHash,password); assert.match(u.passwordHash,/^\$2/);
 assert.deepEqual(Object.keys(ana.user),['id','name','email','role']);
 await api.post('/api/auth/signup').send({name:'Other',email:'ANA@example.invalid',password}).expect(409);
 await api.post('/api/auth/signup').send({name:'Other',email:'x@example.invalid',password,role:'admin'}).expect(400);
 await api.post('/api/auth/login').send({email:'ana@example.invalid',password:'wrong-password'}).expect(401);
 await api.post('/api/auth/login').send({email:'ana@example.invalid',password}).expect(200);
 await auth(api.get('/api/auth/me'),ana).expect(200).expect(r=>assert.equal(r.body.user.email,'ana@example.invalid'));
 await api.get('/api/auth/me').set('Authorization','Bearer not.valid.token').expect(401);
 const badAudience=jwt.sign({},process.env.JWT_SECRET,{algorithm:'HS256',subject:ana.user.id,expiresIn:900,issuer:'recipe-finder',audience:'untrusted-client'});
 await auth(api.get('/api/auth/me'),{token:badAudience}).expect(401);
});
test('guests cannot write; only the owner can change a recipe',async()=>{
 await api.post('/api/recipes').send(body).expect(401);
 await auth(api.post('/api/recipes'),ana).send({...body,owner:vik.user.id}).expect(400);
 await auth(api.post('/api/recipes'),ana).send({...body,contributor:'660000000000000000000001'}).expect(400);
 await auth(api.post('/api/recipes'),ana).send(body).expect(201);
 assert.equal((await db.query('SELECT owner_id FROM recipe_finder.recipes WHERE id=$1',[body.id])).rows[0].owner_id,ana.user.id);
 await api.get('/api/recipes/'+body.id).expect(200);
 await auth(api.get('/api/recipes/mine'),ana).expect(200).expect(r=>assert.equal(r.body.items[0].id,body.id));
 await auth(api.get('/api/recipes/mine'),vik).expect(200).expect(r=>assert.deepEqual(r.body.items,[]));
 await auth(api.patch('/api/recipes/'+body.id),vik).send({minutes:60}).expect(404);
 await auth(api.delete('/api/recipes/'+body.id),vik).expect(404);
 await auth(api.patch('/api/recipes/'+body.id),ana).send({minutes:16}).expect(200).expect(r=>assert.equal(r.body.item.minutes,16));
});
test('favorites are private, idempotent and cleared when the recipe is removed',async()=>{
 await api.get('/api/favorites').expect(401);
 for(let i=0;i<2;i++)await auth(api.put('/api/favorites/'+body.id),ana).expect(200,{ids:[body.id]});
 await auth(api.get('/api/favorites'),vik).expect(200,{ids:[]});
 assert.equal((await db.query('SELECT recipe_id FROM recipe_finder.favorites WHERE recipe_id=$1',[body.id])).rows.length,1);
 await auth(api.delete('/api/recipes/'+body.id),ana).expect(204);
 assert.equal((await db.query('SELECT recipe_id FROM recipe_finder.favorites WHERE recipe_id=$1',[body.id])).rows.length,0);
 await auth(api.get('/api/favorites'),ana).expect(200,{ids:[]});
});
test('contributor writes require the account’s current admin role',async()=>{
 await auth(api.post('/api/contributors'),ana).send({name:'No'}).expect(403);
 await auth(api.post('/api/contributors'),admin).send({name:'Revoked'}).expect(403);
 await db.query("UPDATE recipe_finder.users SET role='admin' WHERE email=$1",['vik@example.invalid']);
 const row=await auth(api.post('/api/contributors'),admin).send({name:'Authorized test'}).expect(201);
 await auth(api.delete('/api/contributors/'+row.body.item._id),admin).expect(204);
});
