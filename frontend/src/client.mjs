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

export function createHttpClient(baseUrl, fetchImpl = fetch, getToken = () => null) {
  const base = baseUrl.replace(/\/$/, '');
  const request = async (path, method = 'GET', body) => {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const options = { method };
    if (Object.keys(headers).length) options.headers = headers;
    if (body !== undefined) options.body = JSON.stringify(body);
    const result = await fetchImpl(base + path, options);
    if (result.status === 204) return null;
    const data = await result.json().catch(() => ({}));
    if (!result.ok) {
      const error = new Error(data.error?.message ?? 'Request failed.');
      error.code = data.error?.code ?? 'HTTP_ERROR'; error.status = result.status;
      throw error;
    }
    return data;
  };
  return {
    signup: values => request('/auth/signup', 'POST', values),
    login: values => request('/auth/login', 'POST', values),
    me: () => request('/auth/me'),
    mine: () => request('/recipes/mine'),
    createRecipe: values => request('/recipes', 'POST', values),
    updateRecipe: (id, values) => request('/recipes/' + encodeURIComponent(id), 'PATCH', values),
    deleteRecipe: id => request('/recipes/' + encodeURIComponent(id), 'DELETE'),
    search: query => request('/recipes?q=' + encodeURIComponent(query ?? '')),
    detail: id => request('/recipes/' + encodeURIComponent(id)),
    listFavorites: () => request('/favorites'),
    addFavorite: id => request('/favorites/' + encodeURIComponent(id), 'PUT'),
    removeFavorite: id => request('/favorites/' + encodeURIComponent(id), 'DELETE'),
  };
}
