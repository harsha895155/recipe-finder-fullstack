const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const db=require('../db');
const {store}=require('../avatar-store');
test('normal app DB role can access only explicit private avatar table operations, no public data grant',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const pg=new PGlite();
 db.configure(pg);
 const id='aaaa2db3-5822-463f-aebb-123d1bac3337';
 const png=Buffer.from([137,80,78,71,13,10,26,10]);
 try{
  await db.migrate();
  await db.query("INSERT INTO recipe_finder.users (id,name,email,password_hash) VALUES ($1,'Synthetic','role-only@example.test','not-used')",[id]);
  await pg.exec('CREATE ROLE test_app NOLOGIN; CREATE ROLE test_nonapp NOLOGIN; GRANT USAGE ON SCHEMA recipe_finder TO test_app,test_nonapp;');
  const ddl=await fs.readFile(path.join(__dirname,'../sql/avatar-postgres-runtime-role.sql.example'),'utf8');
  await pg.exec(ddl.replaceAll('APP_DB_ROLE','test_app'));
  await pg.exec('SET ROLE test_app;');
  process.env.AVATAR_STORAGE_DRIVER='postgres';
  process.env.NODE_ENV='production';
  await store().put(id,{bytes:png,mediaType:'image/png'});
  const avatar=await store().get(id);
  assert.deepEqual(avatar.bytes,png);
  await assert.rejects(pg.exec('ALTER TABLE recipe_finder.avatar_bytes DISABLE ROW LEVEL SECURITY;'),error=>error.code==='42501');
  await pg.exec('RESET ROLE; SET ROLE test_nonapp;');
  await assert.rejects(db.query('SELECT * FROM recipe_finder.avatar_bytes'),error=>error.code==='42501');
  await pg.exec('RESET ROLE; SET ROLE test_app;');
  await store().remove(id);
  assert.equal(await store().get(id),null);
 }finally{
  delete process.env.AVATAR_STORAGE_DRIVER;delete process.env.NODE_ENV;
  await db.close();
 }
});
