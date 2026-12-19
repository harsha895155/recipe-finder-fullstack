import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { blankRecipe, recipeDraft, validateRecipe } from './dashboard-form.mjs';
import './dashboard.css';

function fromError(error, fallback) {
  return error?.message || fallback;
}

export function RecipeDashboard({ api, user, onDeleted }) {
  return <DashboardSession key={user.id} api={api} onDeleted={onDeleted}/>;
}

function DashboardSession({ api, onDeleted }) {
  const [items, setItems] = useState([]);
  const [load, setLoad] = useState('loading');
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState(blankRecipe);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const firstField = useRef(null);
  const addButton = useRef(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    setLoad('loading');
    setLoadError('');
    api.mine().then(({ items }) => {
      if (!active) return;
      setItems(items);
      setLoad('ready');
    }).catch(error => {
      if (!active) return;
      setLoadError(fromError(error, 'Could not load your recipes.'));
      setLoad('error');
    });
    return () => { active = false; };
  }, [api, retry]);

  useEffect(() => {
    if (editor) firstField.current?.focus();
  }, [editor]);

  function showEditor(item) {
    setDraft(item ? recipeDraft(item) : blankRecipe());
    setFormError('');
    setActionError('');
    setRemove(null);
    setEditor({ id: item?.id ?? null });
  }

  function closeEditor() {
    setEditor(null);
    setFormError('');
    addButton.current?.focus();
  }

  const field = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));

  async function apply(action, setError) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setStatus('');
    setActionError('');
    setFormError('');
    try { await action(); }
    catch (error) { setError(fromError(error, 'Could not update the recipe. Try again.')); }
    finally { inFlight.current = false; setBusy(false); }
  }

  async function submit(event) {
    event.preventDefault();
    const result = validateRecipe(draft, editor?.id);
    if (result.error) {
      setFormError(result.error);
      return;
    }
    await apply(async () => {
      const { item } = editor.id
        ? await api.updateRecipe(editor.id, result.values)
        : await api.createRecipe(result.values);
      setItems(rows => editor.id
        ? rows.map(row => row.id === item.id ? { ...item, cooked: row.cooked } : row)
        : [{ ...item, cooked: false }, ...rows]);
      setStatus(editor.id ? 'Recipe updated.' : 'Recipe added.');
      closeEditor();
    }, setFormError);
  }

  function toggleCooked(item) {
    return apply(async () => {
      const response = await api.setCooked(item.id, !item.cooked);
      setItems(rows => rows.map(row => row.id === item.id ? response.item : row));
      setStatus(response.item.cooked ? 'Recipe marked as cooked.' : 'Recipe marked as planned.');
    }, setActionError);
  }

  function deleteRecipe(item) {
    return apply(async () => {
      await api.deleteRecipe(item.id);
      setItems(rows => rows.filter(row => row.id !== item.id));
      setStatus('Recipe deleted.');
      setRemove(null);
      if (editor?.id === item.id) closeEditor();
      else addButton.current?.focus();
      // A stale favorites refresh must not turn a successful delete into a delete error.
      Promise.resolve().then(() => onDeleted?.(item.id)).catch(() => {});
    }, setActionError);
  }

  return <section className="account-panel recipe-dashboard" aria-labelledby="recipe-dashboard-title">
    <header className="recipe-dashboard__header">
      <div><p className="recipe-dashboard__eyebrow">YOUR RECIPE WORKSPACE</p>
        <h1 id="recipe-dashboard-title">My Recipes</h1>
        <p>Plan your next dish and mark it as cooked when it is ready. Published recipes appear in public search, but only you can change yours.</p>
      </div>
      <button ref={addButton} className="action" disabled={load !== 'ready' || busy} onClick={() => showEditor(null)}>New recipe</button>
    </header>

    {status && <p className="recipe-dashboard__notice" role="status">{status}</p>}
    {actionError && <p className="recipe-dashboard__notice" role="alert">{actionError}</p>}
    {load === 'loading' && <p role="status">Loading your recipes…</p>}
    {load === 'error' && <div className="recipe-dashboard__notice"><p role="alert">{loadError}</p>
      <button type="button" className="retry" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}

    {editor && <section className="recipe-dashboard__editor" aria-labelledby="recipe-editor-title">
      <h2 id="recipe-editor-title">{editor.id ? 'Edit recipe' : 'Add a recipe'}</h2>
      <form className="account-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          {!editor.id && <label>Recipe slug<input ref={firstField} value={draft.id} onChange={e => field('id', e.target.value)} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" title="Use lowercase letters, numbers and single hyphens." placeholder="lemon-rice" maxLength={80} required/></label>}
          <label>Recipe title<input ref={editor.id ? firstField : null} value={draft.title} onChange={e => field('title', e.target.value)} maxLength={150} required/></label>
          <div className="recipe-dashboard__form-row">
            <label>Minutes<input type="number" min={1} max={2880} step={1} value={draft.minutes} onChange={e => field('minutes', e.target.value)} required/></label>
            <label>Category<input value={draft.category} onChange={e => field('category', e.target.value)} maxLength={45} required/></label>
          </div>
          <div className="recipe-dashboard__field"><label htmlFor="recipe-ingredients">Ingredients (one per line)</label><textarea id="recipe-ingredients" value={draft.ingredients} onChange={e => field('ingredients', e.target.value)} rows={4} required/></div>
          <div className="recipe-dashboard__field"><label htmlFor="recipe-steps">Steps (one per line)</label><textarea id="recipe-steps" value={draft.steps} onChange={e => field('steps', e.target.value)} rows={4} required/></div>
          {formError && <p role="alert">{formError}</p>}
          <div className="recipe-dashboard__buttons">
            <button type="submit" className="action">{busy ? 'Saving…' : editor.id ? 'Save changes' : 'Add recipe'}</button>
            <button type="button" className="retry" onClick={closeEditor}>Cancel</button>
          </div>
        </fieldset>
      </form>
    </section>}

    {load === 'ready' && items.length === 0 && <div className="recipe-dashboard__notice">
      <h2>No recipes yet</h2><p>Add your first recipe to plan it and track when you cook it.</p>
    </div>}
    {load === 'ready' && items.length > 0 && <ul className="recipe-dashboard__list">
      {items.map(item => <li key={item.id} className="recipe-dashboard__card">
        <div className="recipe-dashboard__item">
          <Link to={'/recipe/' + encodeURIComponent(item.id)}>{item.title}</Link>
          <p>{item.category} · {item.minutes} min</p>
        </div>
        <span className={'recipe-dashboard__badge' + (item.cooked ? ' is-cooked' : '')}>{item.cooked ? 'Cooked' : 'Planned'}</span>
        {remove === item.id ? <div className="recipe-dashboard__buttons">
          <button type="button" className="action" disabled={busy} onClick={() => deleteRecipe(item)}>Confirm delete</button>
          <button type="button" className="retry" disabled={busy} onClick={() => setRemove(null)}>Cancel</button>
        </div> : <div className="recipe-dashboard__buttons">
          <button type="button" className="action" disabled={busy} onClick={() => toggleCooked(item)}>{item.cooked ? 'Mark planned' : 'Mark cooked'}</button>
          <button type="button" className="retry" disabled={busy} onClick={() => showEditor(item)}>Edit</button>
          <button type="button" className="retry" disabled={busy} onClick={() => { setRemove(item.id); setActionError(''); }}>Delete</button>
        </div>}
      </li>)}
    </ul>}
  </section>;
}
