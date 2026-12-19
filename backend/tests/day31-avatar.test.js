const test = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp,rm,readFile} = require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {randomUUID}=require('node:crypto');
const request=require('supertest');
const jwt=require('jsonwebtoken');
const db=require('../db');
const {createRemoteStore,createBucketAdapter}=require('../avatar-store');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8xkAAAAASUVORK5CYII=','base64');
const alternate=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const PATH='/api/auth/me/avatar';
const token = t => 'Bearer '+t;
const put = (http,t,bytes=png,mime='image/png',field='avatar') => http.post(PATH)
  .set('Authorization',token(t)).attach(field,bytes,{filename:'avatar.png',contentType:mime});

test('Express protects multipart avatar and persists per owner across DB/server restart', async () => {
  process.env.NODE_ENV='test';
  process.env.AVATAR_STORAGE_DRIVER='postgres';
  process.env.JWT_SECRET='test-only-avatar-explicit-not-a-production-secret-value';
  const {PGlite}=await import('@electric-sql/pglite');
  const app=require('../app');
  const work=await mkdtemp(join(tmpdir(),'recipe-avatar-'));
  try {
    db.configure(new PGlite(work));
    await db.migrate();
    let http=request(app);
    const register = (name,email) => http.post('/api/auth/signup').send({name,email,password:'Example only 123!'}).expect(201);
    const a=(await register('Owner A','avatar-a@example.test')).body;
    const b=(await register('Owner B','avatar-b@example.test')).body;
    const expired=jwt.sign({},process.env.JWT_SECRET,{algorithm:'HS256',subject:a.user.id,expiresIn:-10,issuer:'recipe-finder',audience:'recipe-finder-web'});
    await http.get(PATH).expect(401);
    await put(http,expired).expect(401);
    await http.delete(PATH).set('Authorization',token(expired)).expect(401);
    await http.get(PATH).set('Authorization',token(a.token)).expect(404);
    await http.post(PATH).set('Authorization',token(a.token)).send({svg:true}).expect(415);
    await put(http,a.token, Buffer.from('<svg onload="alert(1)"></svg>')).expect(415);
    await put(http,a.token,png,'image/jpeg').expect(415);
    await put(http,a.token,png,'image/png','document').expect(400);
    await put(http,a.token,Buffer.alloc(512*1024+1)).expect(413);
    const huge=Buffer.from(png); huge.writeUInt32BE(2048,16);
    await put(http,a.token,huge).expect(422);
    await put(http,a.token,png.subarray(0,30)).expect(415);
    await put(http,a.token).attach('avatar',png,{filename:'b.png',contentType:'image/png'}).expect(400);
    await put(http,a.token).expect(201,{avatar:true});
    await http.get(PATH).set('Authorization',token(b.token)).expect(404);
    await http.get(PATH+'/'+a.user.id).set('Authorization',token(b.token)).expect(404);
    await http.get(PATH+'?userId='+a.user.id).set('Authorization',token(b.token)).expect(404);
    await http.delete(PATH+'?userId='+a.user.id).set('Authorization',token(b.token)).expect(204);
    const original=await http.get(PATH).set('Authorization',token(a.token)).expect(200)
      .expect('Content-Type','image/png').expect('Cache-Control','private, no-store');
    assert.deepEqual(original.body,png);
    await put(http,a.token,alternate).expect(201);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM recipe_finder.avatar_bytes')).rows[0].count,1);
    await db.close();
    delete require.cache[require.resolve('../app')];
    db.configure(new PGlite(work));
    http=request(require('../app'));
    const persisted=await http.get(PATH).set('Authorization',token(a.token)).expect(200);
    assert.deepEqual(persisted.body,alternate);
    await http.delete(PATH).set('Authorization',token(a.token)).expect(204);
    await http.get(PATH).set('Authorization',token(a.token)).expect(404);
  } finally { await db.close(); await rm(work,{recursive:true,force:true}); }
});

test('remote store retains failed retirements and retries without orphaning replaced assets',async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const pg = new PGlite();
  db.configure(pg);
  try {
    await db.migrate();
    await pg.exec(await readFile(join(__dirname,'../sql/avatar-supabase-tables.sql.example'),'utf8'));
    const owner=randomUUID(); const other=randomUUID();
    await db.query("INSERT INTO recipe_finder.users(id,name,email,password_hash) VALUES($1,'Owner A','a@test.test','a'),($2,'Owner B','b@test.test','b')",[owner,other]);
    const objects=new Map();
    let fail=false;
    const fake={
      async put(key,image){objects.set(key,Buffer.from(image.bytes));},
      async get(key){if(!objects.has(key))throw new Error('absent');return objects.get(key);},
      async delete(keys){if(fail)throw new Error('unavailable');keys.forEach(key=>objects.delete(key));},
    };
    let remote=createRemoteStore(fake);
    await remote.put(owner,{bytes:png,mediaType:'image/png'});
    fail=true;
    await remote.put(owner,{bytes:alternate,mediaType:'image/png'});
    assert.equal(objects.size,2);
    assert.deepEqual((await remote.get(owner)).bytes,alternate);
    assert.equal(await remote.get(other),null);
    fail=false;
    remote=createRemoteStore(fake); // New adapter instance, same DB pointers and durable cleanup.
    assert.deepEqual((await remote.get(owner)).bytes,alternate);
    assert.equal(objects.size,1);
    await remote.remove(owner);
    assert.equal(objects.size,0);
    assert.equal(await remote.get(owner),null);
  } finally {await db.close();}
});

test('bucket adapter coalesces auth, refreshes once, sends bearer only to fixed host and bucket',async()=>{
  const id=randomUUID();
  const key='managed/day31/'+randomUUID()+'/'+randomUUID();
  let authCount=0;
  let refreshCount=0;
  let requiresRefresh=false;
  const result=createBucketAdapter({
    AVATAR_SUPABASE_URL:'https://demo-only.supabase.co',
    AVATAR_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test_example',
    AVATAR_SUPABASE_MACHINE_EMAIL:'machine@example.test',
    AVATAR_SUPABASE_MACHINE_PASSWORD:'synthetic-for-test',
    AVATAR_SUPABASE_MACHINE_ID:id,
  },async(url,options)=>{
    assert.ok(url.startsWith('https://demo-only.supabase.co/'));
    assert.equal(options.redirect,'error');
    if(url.includes('grant_type=password')){
      authCount++;
      await new Promise(resolve=>setTimeout(resolve,15));
      return Response.json({user:{id},access_token:'test-access', refresh_token:'test-refresh',expires_in:60});
    }
    if(url.includes('grant_type=refresh_token')){
      refreshCount++;
      return Response.json({user:{id},access_token:'new-access', refresh_token:'new-refresh',expires_in:60});
    }
    assert.match(url,/\/storage\/v1\/object\/(authenticated\/)?recipe-avatar-private\//);
    assert.equal(options.headers.Authorization,requiresRefresh?'Bearer new-access':'Bearer test-access');
    return new Response(png);
  });
  await Promise.all([result.get(key),result.get(key),result.get(key)]);
  assert.equal(authCount,1);
  assert.equal(refreshCount,0);
  await assert.rejects(result.get('https://not-an-allowed-location.test'),{status:503});
  // Runtime 401 and shared refresh are checked independently of the successful path.
  const refreshed=createBucketAdapter({
    AVATAR_SUPABASE_URL:'https://demo-only.supabase.co',AVATAR_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_demo',
    AVATAR_SUPABASE_MACHINE_EMAIL:'demo@example.test',AVATAR_SUPABASE_MACHINE_PASSWORD:'fake-only',AVATAR_SUPABASE_MACHINE_ID:id,
  },async(url,options)=>{
    if(url.includes('grant_type=password'))return Response.json({user:{id},access_token:'old-token',refresh_token:'r',expires_in:60});
    if(url.includes('grant_type=refresh_token')){
      refreshCount++; await new Promise(resolve=>setTimeout(resolve,10));
      return Response.json({user:{id},access_token:'new-token',refresh_token:'r2',expires_in:60});
    }
    return options.headers.Authorization==='Bearer old-token' ? new Response(null,{status:401}):new Response(png);
  });
  await Promise.all([refreshed.get(key),refreshed.get(key)]);
  assert.equal(refreshCount,1);
});

test('admits genuine tiny JPEG and WebP only with bounded dimensions', () => {
  const {validatedImage}=require('../avatar-content');
  const jpeg=Buffer.from('ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffdb0043010909090c0b0c180d0d1832211c213232323232323232323232323232323232323232323232323232323232323232323232323232323232323232323232323232ffc00011080001000103012200021101031101ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffc4001f0100030101010101010101010000000000000102030405060708090a0bffc400b51100020102040403040705040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9faffda000c03010002110311003f00b94514507cc9ffd9','hex');
  const webp=Buffer.from('524946461e000000574542505650384c110000002f000000000750d54295b1ff8188e87f0000','hex');
  assert.equal(validatedImage({buffer:jpeg,mimetype:'image/jpeg'}).mediaType,'image/jpeg');
  const big=Buffer.from(jpeg); big.writeUInt16BE(1200,jpeg.indexOf(Buffer.from([0xff,0xc0]))+7);
  assert.throws(()=>validatedImage({buffer:big,mimetype:'image/jpeg'}),{status:422});
  assert.equal(validatedImage({buffer:webp,mimetype:'image/webp'}).mediaType,'image/webp');
  const bad=Buffer.from(webp); bad.write('ANIM',12);
  assert.throws(()=>validatedImage({buffer:bad,mimetype:'image/webp'}),{status:415});
});
