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
