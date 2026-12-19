const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { randomBytes } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const request = require('supertest');
const db = require('../db');

process.env.NODE_ENV = 'test';
process.env.CORS_ORIGIN = 'https://recipe-test.example.invalid';
process.env.JWT_SECRET = randomBytes(48).toString('hex');
const api = request(require('../app'));
const password = 'only-used-by-isolated-test';
const ownerEmail = 'day30-owner@example.invalid';
const otherEmail = 'day30-other@example.invalid';
const body = { id:'day30-millet-upma', title:'Millet Upma', minutes:25, category:'Breakfast',
  ingredients:['Millet', 'Water'], steps:['Simmer until tender.'] };
const resource = '/api/recipes/' + body.id;
const mine = '/api/recipes/mine';
const toggle = resource + '/cooked';
let owner, other;
const auth = (req, user) => req.set('Authorization', 'Bearer ' + user.token);

before(async () => {
  const pg = new PGlite();
  db.configure(pg);
  await pg.exec(await readFile(join(__dirname, '../sql/001_recipe_finder.sql'), 'utf8'));
  await require('../seed')();
  await api.get('/health').expect(503);
  await db.migrate();
  await api.get('/health').expect(200, { status:'ok' });
  const legacy = await db.query('SELECT cooked FROM recipe_finder.recipes WHERE id=$1', ['lemon-rice']);
  assert.deepEqual(legacy.rows, [{ cooked:false }]);
  owner = (await api.post('/api/auth/signup')
    .send({ name:'Owner Test', email:ownerEmail, password }).expect(201)).body;
  other = (await api.post('/api/auth/signup')
    .send({ name:'Other Test', email:otherEmail, password }).expect(201)).body;
});
after(() => db.close());

test('owner-only cooked status, refresh and fresh login persistence, public contract unchanged', async () => {
  await api.get(mine).expect(401);
  await api.options(toggle).set('Origin', process.env.CORS_ORIGIN)
    .set('Access-Control-Request-Method', 'PATCH').set('Access-Control-Request-Headers', 'authorization,content-type')
    .expect(204).expect('Access-Control-Allow-Origin', process.env.CORS_ORIGIN);
  await api.post('/api/auth/login').send({ email:ownerEmail, password:'incorrect-password' }).expect(401);
  await auth(api.get('/api/auth/me'), owner).expect('Cache-Control','no-store').expect(200)
    .expect(r => assert.equal(r.body.user.id, owner.user.id));
  await auth(api.get(mine), owner).expect(200, { items:[] });
  await auth(api.post('/api/recipes'), owner).send(body).expect(201);
  await auth(api.get(mine), owner).expect('Cache-Control','no-store').expect(200)
    .expect(r => assert.equal(r.body.items[0].cooked,false));
  await api.patch(toggle).send({ cooked:true }).expect(401);
  await auth(api.patch(toggle), other).send({ cooked:true }).expect(404);
  await auth(api.get(mine), other).expect(200,{ items:[] });
  await auth(api.patch(resource), owner).send({ cooked:true }).expect(400);
  for (const invalid of [{}, { cooked:'false' }, { cooked:0 }, { cooked:null }, { cooked:true, owner_id:other.user.id }])
    await auth(api.patch(toggle), owner).send(invalid).expect(400);
  await db.query("UPDATE recipe_finder.users SET role='admin' WHERE id=$1", [other.user.id]);
  await auth(api.patch(toggle), other).send({ cooked:true }).expect(404);
  for (let i=0; i<2; i++)
    await auth(api.patch(toggle), owner).send({ cooked:true }).expect('Cache-Control','no-store').expect(200)
      .expect(r => assert.equal(r.body.item.cooked,true));
  await db.migrate(); // Can be rerun without resetting existing records.
  const fresh = (await api.post('/api/auth/login').send({ email:ownerEmail, password }).expect(200)).body;
  await auth(api.get(mine), fresh).expect(200).expect(r => assert.equal(r.body.items[0].cooked,true));
  await api.get(resource).expect(200).expect(r => assert.equal('cooked' in r.body.item,false));
  await api.get('/api/recipes?q=millet').expect(200).expect(r => {
    assert.equal(r.body.items[0].id,body.id);
    assert.equal('cooked' in r.body.items[0],false);
  });
  await auth(api.patch(toggle), fresh).send({ cooked:false }).expect(200)
    .expect(r => assert.equal(r.body.item.cooked,false));
  await auth(api.patch(resource), fresh).send({ minutes:24 }).expect(200)
    .expect(r => assert.equal(r.body.item.minutes,24));
  await auth(api.delete(resource), fresh).expect(204);
  await auth(api.get(mine), fresh).expect(200,{ items:[] });
  await api.get(resource).expect(404);
});
