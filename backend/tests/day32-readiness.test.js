const test=require('node:test');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');
const request=require('supertest');

process.env.NODE_ENV='test';
process.env.CORS_ORIGIN='https://recipe.example.test';
process.env.AVATAR_STORAGE_DRIVER='postgres';
process.env.JWT_SECRET='isolated-test-value-for-day32-only-not-used-online';
delete process.env.SEED_DEMO;
const app=require('../app');
const db=require('../db');
const {start}=require('../server');

test('/live is no-store and does not read the database; /health fails with sanitized 503',async()=>{
  let calls=0;
  db.configure({query(){calls++;throw new Error('Never expose synthetic diagnostic details');}});
  try {
    await request(app).get('/live').expect(200,{status:'live'}).expect('Cache-Control','no-store');
    assert.equal(calls,0);
    await request(app).get('/health').expect(503,{status:'unavailable'}).expect('Cache-Control','no-store');
    assert.equal(calls,1);
    await request(app).get('/live').set('If-None-Match','*').expect(200,{status:'live'});
    assert.equal(calls,1);
  } finally {await db.close();}
});

test('the configured frontend, not an arbitrary origin, can read the API through browser CORS',async()=>{
  const origin=process.env.CORS_ORIGIN;
  const unexpected='https://unexpected.example.test';
  const cors=await request(app).options('/api/auth/me').set('Origin',origin)
    .set('Access-Control-Request-Method','GET').set('Access-Control-Request-Headers','authorization').expect(204);
  assert.equal(cors.headers['access-control-allow-origin'],origin);
  const foreign=await request(app).get('/live').set('Origin',unexpected).expect(200);
  assert.notEqual(foreign.headers['access-control-allow-origin'],unexpected);
});

test('startup refuses to listen until both recipes and private-avatar schema are present',async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const sql=name=>readFile(join(__dirname,'..','sql',name),'utf8');
  const pg=new PGlite();
  db.configure(pg);
  let listens=0;
  const phases=[];
  const driver={query:(...args)=>pg.query(...args),connect:()=>{}};
  const application={listen:()=>{listens++;return app.listen(0,'127.0.0.1');}};
  try {
    await pg.exec(await sql('001_recipe_finder.sql'));
    await assert.rejects(start({database:driver,application,phase:p=>phases.push(p)}),{code:'42703'});
    assert.equal(phases.at(-1),'database-connect-and-schema');
    assert.equal(listens,0);
    await pg.exec(await sql('002_recipe_cooked.sql'));
    await pg.exec(await sql('003_recipe_planning.sql'));
    await assert.rejects(start({database:driver,application,phase:p=>phases.push(p)}),{code:'42P01'});
    assert.equal(phases.at(-1),'avatar-driver-and-schema');
    assert.equal(listens,0);
    await request(app).get('/health').expect(503,{status:'unavailable'});
    await request(app).get('/live').expect(200,{status:'live'});
    // Idempotent helpers can rerun against this same isolated database.
    await db.migrate();
    await db.migrate();
    const served=await start({database:driver,application,phase:p=>phases.push(p)});
    try {
      assert.equal(listens,1);
      assert.equal(phases.at(-1),'listen');
      await request(served).get('/health').expect(200,{status:'ok'}).expect('Cache-Control','no-store');
      await request(served).get('/live').expect(200,{status:'live'}).expect('Cache-Control','no-store');
    } finally { await new Promise((resolve,reject)=>served.close(err=>err?reject(err):resolve())); }
  } finally {await db.close();}
});

test('CLI rejects unsafe startup and reports no environment values',()=>{
  const result=spawnSync(process.execPath,['server.js'],{
    cwd:join(__dirname,'..'),encoding:'utf8',timeout:10_000,
    env:{...process.env,JWT_SECRET:'unshareable-test-value-that-should-never-be-printed',PORT:'invalid-test-port'},
  });
  assert.equal(result.status,1);
  assert.match(result.stderr,/Startup failed: configuration UNEXPECTED_ERROR/);
  assert.doesNotMatch(result.stderr+result.stdout,/unshareable-test-value|invalid-test-port|DATABASE_URL/);
});
