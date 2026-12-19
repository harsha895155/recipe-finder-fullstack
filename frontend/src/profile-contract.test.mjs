import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpClient } from './client.mjs';

test('profile photo GET accepts safe image bytes and sends auth only to the configured route', async () => {
  const bytes = new Uint8Array([137,80,78,71,13,10,26,10]);
  const api=createHttpClient('https://recipes.example/api',async (url,options)=>{
    assert.equal(url,'https://recipes.example/api/auth/me/avatar');
    assert.equal(options.headers.Authorization,'Bearer synthetic');
    assert.equal(options.redirect,'error');
    return new Response(bytes,{headers:{'Content-Type':'image/png'}});
  },()=> 'synthetic');
  assert.deepEqual(new Uint8Array(await (await api.getAvatar()).arrayBuffer()),bytes);
});
test('profile photo upload leaves multipart content type to fetch',async()=>{
  const img=new File([new Uint8Array([137,80,78,71])],'demo.png',{type:'image/png'});
  const api=createHttpClient('/api',async (url,options)=>{
    assert.equal(url,'/api/auth/me/avatar');
    assert.equal(options.method,'POST');
    assert.equal(options.headers['Content-Type'],undefined);
    assert.equal(options.body.get('avatar').name,'demo.png');
    return Response.json({avatar:true},{status:201});
  },()=> 'synthetic');
  assert.deepEqual(await api.uploadAvatar(img),{avatar:true});
});
test('unsupported response format is not rendered and image 404 remains missing',async()=>{
  const api=createHttpClient('/api',async()=>new Response('<svg />',{headers:{'Content-Type':'image/svg+xml'}}),()=> 'synthetic');
  await assert.rejects(api.getAvatar(),e=>e.code==='INVALID_RESPONSE');
  const missing=createHttpClient('/api',async()=>Response.json({error:{message:'No photo.'}},{status:404}),()=> 'synthetic');
  await assert.rejects(missing.getAvatar(),e=>e.status===404);
});
