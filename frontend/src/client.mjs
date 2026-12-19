import { recipes } from './recipe-data.mjs';

const key = 'cm43-recipe-finder-favorites-v1';
const summary = ({ id, title, minutes, category }) => ({ id, title, minutes, category });
const normalized = s => String(s ?? '').trim().toLowerCase();

export function createFixtureClient(storage, data = recipes) {
  const lookup = id => {
    const item = data.find(row => row.id === id);
    if (!item) {
      const error = new Error('Recipe not found.');
      error.code = 'NOT_FOUND'; error.status = 404;
      throw error;
    }
    return item;
  };
  const read = () => {
    try {
      const value = JSON.parse(storage.getItem(key) ?? '[]');
      return Array.isArray(value) ? [...new Set(value.filter(id => data.some(row => row.id === id)))] : [];
    } catch { return []; }
  };
  const save = ids => {
    storage.setItem(key, JSON.stringify(ids));
    return { ids };
  };
  return {
    async search(query = '') { const q = normalized(query); return { items: data.filter(x => normalized(x.title + ' ' + x.category).includes(q)).map(summary) }; },
    async detail(id) { return { item: structuredClone(lookup(id)) }; },
    async listFavorites() { return { ids: read() }; },
    async addFavorite(id) { lookup(id); return save([...new Set([...read(), id])]); },
    async removeFavorite(id) { return save(read().filter(item => item !== id)); },
  };
}

export class ApiError extends Error {
  constructor(message, code, status = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function createHttpClient(baseUrl, fetchImpl = fetch, getToken = () => null, {
  onUnauthorized = () => {},
  getSessionVersion = () => null,
} = {}) {
  // Only this configured API receives a bearer token; every endpoint is fixed below.
  const base = baseUrl.replace(/\/+$/, '');
  const request = async (path, { method = 'GET', body, form, binary = false, auth = false, signal } = {}) => {
    const headers = {};
    const token = auth ? getToken() : null;
    const version = getSessionVersion();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const options = { method, redirect: 'error' };
    if (signal) options.signal = signal;
    if (Object.keys(headers).length) options.headers = headers;
    if (body !== undefined) options.body = JSON.stringify(body);
    if (form !== undefined) options.body = form; // Browser supplies the multipart boundary.

    let result;
    try {
      result = await fetchImpl(base + path, options);
    } catch (error) {
      if (error?.name === 'AbortError' || signal?.aborted) throw error;
      throw new ApiError('Could not reach Recipe Finder. Check your connection and try again.', 'NETWORK_ERROR');
    }
    if (result.status === 204) return null;
    if (result.status === 401 && !signal?.aborted && token && getToken() === token && getSessionVersion() === version) {
      onUnauthorized();
    }
    if (result.ok && binary) {
      const mime = result.headers.get('content-type')?.split(';')[0];
      if (!['image/png','image/jpeg','image/webp'].includes(mime)) throw new ApiError('Unexpected photo format.', 'INVALID_RESPONSE', result.status);
      return result.blob();
    }
    const data = await result.json().catch(() => null);
    if (!result.ok) {
      throw new ApiError(
        typeof data?.error?.message === 'string' ? data.error.message : 'Request failed. Please try again.',
        typeof data?.error?.code === 'string' ? data.error.code : 'HTTP_ERROR',
        result.status,
      );
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new ApiError('Recipe Finder returned an unexpected response. Please try again.', 'INVALID_RESPONSE', result.status);
    }
    return data;
  };
  return {
    signup: values => request('/auth/signup', { method: 'POST', body: values }),
    login: values => request('/auth/login', { method: 'POST', body: values }),
    me: ({ signal } = {}) => request('/auth/me', { auth: true, signal }),
    getAvatar: ({ signal } = {}) => request('/auth/me/avatar', { auth: true, binary: true, signal }),
    uploadAvatar: file => { const form=new FormData(); form.set('avatar',file); return request('/auth/me/avatar', {auth:true, method:'POST', form}); },
    deleteAvatar: () => request('/auth/me/avatar', {auth:true, method:'DELETE'}),
    mine: (query = {}, { signal } = {}) => {
      const keys = ['q', 'status', 'priority', 'plannedDate', 'sort', 'page', 'limit'];
      const params = new URLSearchParams();
      for (const key of keys) {
        if (query[key] != null && query[key] !== '') params.set(key, query[key]);
      }
      return request('/recipes/mine' + (params.size ? '?' + params.toString() : ''), { auth: true, signal });
    },
    setPlanning: (id, values) => request('/recipes/' + encodeURIComponent(id) + '/planning', { method: 'PATCH', body: values, auth: true }),
    createRecipe: values => request('/recipes', { method: 'POST', body: values, auth: true }),
    updateRecipe: (id, values) => request('/recipes/' + encodeURIComponent(id), { method: 'PATCH', body: values, auth: true }),
    deleteRecipe: id => request('/recipes/' + encodeURIComponent(id), { method: 'DELETE', auth: true }),
    setCooked: (id, cooked) => request('/recipes/' + encodeURIComponent(id) + '/cooked', { method: 'PATCH', body: { cooked }, auth: true }),
    search: query => request('/recipes?q=' + encodeURIComponent(query ?? '')),
    detail: id => request('/recipes/' + encodeURIComponent(id)),
    listFavorites: () => request('/favorites', { auth: true }),
    addFavorite: id => request('/favorites/' + encodeURIComponent(id), { method: 'PUT', auth: true }),
    removeFavorite: id => request('/favorites/' + encodeURIComponent(id), { method: 'DELETE', auth: true }),
  };
}
