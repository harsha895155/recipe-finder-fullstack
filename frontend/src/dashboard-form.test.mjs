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
