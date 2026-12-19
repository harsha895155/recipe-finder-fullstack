import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpClient } from './client.mjs';

test('mine encodes only allowed filters, forwards active auth and supports abort', async () => {
  const pending = new AbortController();
  const api = createHttpClient('/api', async (path, options) => {
    const url = new URL(path, 'https://example.invalid');
    assert.equal(url.pathname, '/api/recipes/mine');
    assert.deepEqual(Object.fromEntries(url.searchParams), { q:'potato & lime', status:'planned', sort:'-date', page:'2', limit:'12' });
    assert.equal(options.headers.Authorization, 'Bearer demo-token');
    assert.equal(options.signal, pending.signal);
    return Response.json({ items: [], pagination:{page:2,limit:12,total:0,totalPages:0} });
  }, () => 'demo-token');
  const result = await api.mine({ q:'potato & lime', status:'planned', sort:'-date', page:2, limit:12, priority:'', extra:'skip' }, { signal:pending.signal });
  assert.equal(result.pagination.page, 2);
});

test('planning writes only to dedicated protected endpoint and preserves cleared date', async () => {
  const api = createHttpClient('/api', async (path, options) => {
    assert.equal(path, '/api/recipes/potato%20fry/planning');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers.Authorization, 'Bearer demo-token');
    assert.deepEqual(JSON.parse(options.body), { plannedDate:null, priority:'normal' });
    return Response.json({ item:{plannedDate:null,priority:'normal'} });
  }, () => 'demo-token');
  assert.equal((await api.setPlanning('potato fry', { plannedDate:null, priority:'normal' })).item.plannedDate, null);
});
