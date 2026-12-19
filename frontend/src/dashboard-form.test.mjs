import test from 'node:test';
import assert from 'node:assert/strict';
import { blankRecipe, recipeDraft, validateRecipe } from './dashboard-form.mjs';
const draft = { ...blankRecipe(), id:'lemon-rice', title:'Lemon rice', minutes:'25', category:'Main', ingredients:' Lemon \r\n\nRice ', steps:' Cook rice ' };

test('normalizes lines and strips blank rows without dropping valid content', () => {
  const { values } = validateRecipe(draft);
  assert.deepEqual(values, { id:'lemon-rice', title:'Lemon rice', minutes:25, category:'Main', ingredients:['Lemon','Rice'], steps:['Cook rice'] });
});
test('editing never writes the slug or the cooked status', () => {
  const { values } = validateRecipe({ ...draft, cooked:true }, draft.id);
  assert.equal('id' in values, false);
  assert.equal('cooked' in values, false);
  assert.equal(recipeDraft({ ...values, id:draft.id }).ingredients, 'Lemon\nRice');
});
test('blocks empty, out-of-range and malformed inputs before submitting', () => {
  for (const changes of [{id:'X'}, {title:' '}, {minutes:'0'}, {minutes:'1.2'}, {category:'a'.repeat(46)}, {steps:' \n '}, {ingredients:'a'.repeat(401)}]) {
    assert.ok(validateRecipe({ ...draft, ...changes }).error);
  }
});

test('only new recipes can include optional private planning fields in the content form', () => {
  const planned = { ...draft, plannedDate: '2028-02-29', priority: 'high' };
  const { values } = validateRecipe(planned);
  assert.deepEqual({ plannedDate: values.plannedDate, priority: values.priority }, { plannedDate: '2028-02-29', priority: 'high' });
  assert.equal('plannedDate' in validateRecipe(planned, 'lemon-rice').values, false);
  assert.ok(validateRecipe({ ...planned, plannedDate: '2027-02-29' }).error);
});

test('planned date clearing and URL filters handle invalid or manipulated values', async () => {
  const { validatePlanning, readQuery } = await import('./dashboard-form.mjs');
  assert.deepEqual(validatePlanning({ plannedDate: '', priority: 'low' }).values, { plannedDate: null, priority: 'low' });
  assert.ok(validatePlanning({ plannedDate: '0000-01-01', priority: 'low' }).error);
  assert.deepEqual(readQuery(new URLSearchParams('q=Rice&status=made&priority=high&plannedDate=2027-02-29&sort=-title&page=4')), {
    q:'Rice', status:'', priority:'high', plannedDate:'', sort:'-title', page:4, limit:12
  });
});
