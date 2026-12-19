export const blankRecipe = () => ({ id: '', title: '', minutes: '', category: '', ingredients: '', steps: '', plannedDate: '', priority: 'normal' });

export function recipeDraft(item) {
  const { id, title, minutes, category, ingredients, steps } = item;
  return { id, title, minutes, category, ingredients: ingredients.join('\n'), steps: steps.join('\n') };
}

export function validateRecipe(draft, editId) {
  const id = draft.id.trim();
  const title = draft.title.trim();
  const category = draft.category.trim();
  const minutes = Number(draft.minutes);
  const lines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const ingredients = lines(draft.ingredients);
  const steps = lines(draft.steps);
  if (!editId && (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80)) return { error: 'Use a lowercase recipe slug, such as lemon-rice.' };
  if (!title || title.length > 150) return { error: 'Enter a title of 1–150 characters.' };
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 2880) return { error: 'Enter a whole number of minutes from 1 to 2880.' };
  if (!category || category.length > 45) return { error: 'Enter a category of 1–45 characters.' };
  const validLines = values => values.length >= 1 && values.length <= 40 && values.every(value => value.length <= 400);
  if (!validLines(ingredients) || !validLines(steps)) return { error: 'Enter 1–40 ingredients and 1–40 steps, each no longer than 400 characters.' };
  const planning = !editId && (draft.plannedDate || (draft.priority && draft.priority !== 'normal'))
    ? validatePlanning(draft) : { values: {} };
  if (planning.error) return planning;
  return { values: { ...(!editId ? { id } : {}), title, category, minutes, ingredients, steps, ...planning.values } };
}

const priorities = ['low', 'normal', 'high'];
const sorts = ['updated', 'title', '-title', 'date', '-date', 'priority', '-priority'];
function isoDate(value) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000-')) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePlanning({ plannedDate, priority }) {
  if (!priorities.includes(priority)) return { error: 'Choose a valid cooking priority.' };
  if (plannedDate && !isoDate(plannedDate)) return { error: 'Enter a valid planned cooking date or leave it empty.' };
  return { values: { plannedDate: plannedDate || null, priority } };
}

export function readQuery(params) {
  const option = (key, options, fallback = '') => options.includes(params.get(key)) ? params.get(key) : fallback;
  const date = params.get('plannedDate') || '';
  const pageText = params.get('page');
  const page = Number(pageText);
  return {
    q: (params.get('q') || '').trim().slice(0, 80),
    status: option('status', ['planned', 'cooked']),
    priority: option('priority', priorities),
    plannedDate: isoDate(date) ? date : '',
    sort: option('sort', sorts, 'updated'),
    page: /^[1-9][0-9]{0,4}$/.test(pageText || '') || page === 100000 ? page : 1,
    limit: 12,
  };
}
