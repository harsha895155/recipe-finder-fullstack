import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recipes } from './recipe-data.mjs';
import { createFixtureClient, createHttpClient } from './client.mjs';
const data = new Map();
const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
const fixture = createFixtureClient(storage);
test('fixture search trims input, is case independent and implements empty matches', async () => {
  assert.equal((await fixture.search('  LEMON ')).items[0].id, 'lemon-rice');
  assert.equal((await fixture.search('Potato Fry')).items[0].id, 'potato-fry');
  assert.equal((await fixture.search('')).items.length, recipes.length);
  assert.deepEqual(await fixture.search('not a dish'), { items: [] });
  assert.equal((await fixture.search('Rice')).items[0].ingredients, undefined);
});
test('details are complete and invalid ids return a predictable failure', async () => {
  assert.ok((await fixture.detail('lemon-rice')).item.ingredients.length);
  await assert.rejects(fixture.detail('unknown'), { status: 404, code: 'NOT_FOUND' });
});
test('favorites are idempotent, keep data after client recreation and can be removed', async () => {
  assert.deepEqual(await fixture.addFavorite('tomato-dal'), {ids:['tomato-dal']});
  assert.deepEqual(await fixture.addFavorite('tomato-dal'), {ids:['tomato-dal']});
  assert.deepEqual(await createFixtureClient(storage).listFavorites(), {ids:['tomato-dal']});
  assert.deepEqual(await fixture.removeFavorite('tomato-dal'), {ids:[]});
  assert.deepEqual(await fixture.removeFavorite('tomato-dal'), {ids:[]});
});
test('an API client preserves method and encoding and handles server errors', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push([url, init.method]);
    return url.endsWith('/unknown')
      ? new Response(JSON.stringify({error:{code:'NOT_FOUND',message:'Recipe not found.'}}), {status:404})
      : Response.json({ items: [], ids: [] });
  };
  const live = createHttpClient('http://localhost:4000/api/', mockFetch);
  await live.search('rice & dal');
  await live.addFavorite('lemon-rice');
  await live.removeFavorite('lemon-rice');
  await assert.rejects(live.detail('unknown'), {status:404,code:'NOT_FOUND'});
  assert.deepEqual(calls, [
    ['http://localhost:4000/api/recipes?q=rice%20%26%20dal','GET'],
    ['http://localhost:4000/api/favorites/lemon-rice','PUT'],
    ['http://localhost:4000/api/favorites/lemon-rice','DELETE'],
    ['http://localhost:4000/api/recipes/unknown','GET'],
  ]);
});

test('authenticated client sends the token, JSON and handles a bodyless delete',async()=>{
 let token;
 const calls=[];
 const client=createHttpClient('https://api.example.invalid/api',async(url,options)=>{
  calls.push({url,options});
  return options.method==='DELETE'
    ? {status:204,ok:true}
    : {status:200,ok:true,json:async()=>({token:'short-test-token'})};
 },()=>token);
 const result=await client.login({email:'guest@example.invalid',password:'only-a-test'});
 assert.equal(calls[0].options.headers.Authorization,undefined);
 assert.equal(calls[0].options.headers['Content-Type'],'application/json');
 assert.equal(JSON.parse(calls[0].options.body).email,'guest@example.invalid');
 token=result.token;
 assert.equal(await client.deleteRecipe('local-soup'),null);
 assert.equal(calls[1].options.headers.Authorization,'Bearer short-test-token');
 assert.equal(calls[1].url,'https://api.example.invalid/api/recipes/local-soup');
});

test('public and credential requests never send bearer auth or expire the active session', async () => {
  let invalidations = 0;
  const calls = [];
  const api = createHttpClient('/api', async (url, options) => {
    calls.push([url, options.headers?.Authorization, options.redirect]);
    return new Response(JSON.stringify({ error: { message: 'No access', code: 'UNAUTHORIZED' } }), { status: 401 });
  }, () => 'demo-token', { onUnauthorized: () => invalidations++ });
  await assert.rejects(api.search('lemon & rice'), { status: 401 });
  await assert.rejects(api.login({ email: 'demo@example.invalid', password: 'example-only' }), { status: 401 });
  assert.equal(invalidations, 0);
  await assert.rejects(api.me(), { status: 401, code: 'UNAUTHORIZED' });
  assert.equal(invalidations, 1);
  assert.deepEqual(calls, [
    ['/api/recipes?q=lemon%20%26%20rice', undefined, 'error'],
    ['/api/auth/login', undefined, 'error'],
    ['/api/auth/me', 'Bearer demo-token', 'error'],
  ]);
});

test('an old protected 401 cannot invalidate a replaced session, even with the same token string', async () => {
  let version = 1;
  let resolveFetch;
  let invalidations = 0;
  const api = createHttpClient('/api', () => new Promise(resolve => { resolveFetch = resolve; }),
    () => 'demo-token', { getSessionVersion: () => version, onUnauthorized: () => invalidations++ });
  const stale = api.mine();
  version++;
  resolveFetch(new Response(null, { status: 401 }));
  await assert.rejects(stale, { status: 401 });
  assert.equal(invalidations, 0);
});

test('transport failures and non-JSON HTTP errors are distinguishable and never log out', async () => {
  let invalidations = 0;
  let failed = false;
  const api = createHttpClient('/api', async () => {
    if (!failed) { failed = true; throw new TypeError('Failed to fetch'); }
    return new Response('<html>Unavailable</html>', { status: 503 });
  }, () => 'test-token', { onUnauthorized: () => invalidations++ });
  await assert.rejects(api.me(), { code: 'NETWORK_ERROR', status: null });
  await assert.rejects(api.me(), { code: 'HTTP_ERROR', status: 503 });
  assert.equal(invalidations, 0);
});

test('cooked patch sends JSON and token to only the owner endpoint', async () => {
  const api = createHttpClient('/api', async (url, options) => {
    assert.equal(url, '/api/recipes/lemon%20rice/cooked');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers.Authorization, 'Bearer demo-token');
    assert.deepEqual(JSON.parse(options.body), { cooked: true });
    return Response.json({ item: { id: 'lemon-rice', cooked: true } });
  }, () => 'demo-token');
  assert.equal((await api.setCooked('lemon rice', true)).item.cooked, true);
});

test('an aborted restore cannot clear the current session on a late response', async () => {
  let invalidations = 0;
  const controller = new AbortController();
  const api = createHttpClient('/api', async () => {
    controller.abort();
    return new Response(null, { status: 401 });
  }, () => 'test-token', { onUnauthorized: () => invalidations++ });
  await assert.rejects(api.me({ signal: controller.signal }), { status: 401 });
  assert.equal(invalidations, 0);
});
