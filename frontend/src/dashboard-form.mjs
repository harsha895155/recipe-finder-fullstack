export const blankRecipe = () => ({ id: '', title: '', minutes: '', category: '', ingredients: '', steps: '' });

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
  return { values: { ...(!editId ? { id } : {}), title, category, minutes, ingredients, steps } };
}
