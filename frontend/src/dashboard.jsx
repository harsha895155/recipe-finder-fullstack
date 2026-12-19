import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { blankRecipe, recipeDraft, validateRecipe, validatePlanning, readQuery } from './dashboard-form.mjs';
import { ConfirmDialog, Toast } from './ui-feedback.jsx';
import './dashboard.css';

function fromError(error, fallback) {
  return error?.message || fallback;
}

export function RecipeDashboard({ api, user, onDeleted }) {
  return <DashboardSession key={user.id} api={api} onDeleted={onDeleted}/>;
}

function DashboardSession({ api, onDeleted }) {
  const [params, setParams] = useSearchParams();
  const query = readQuery(params);
  const queryKey = JSON.stringify(query);
  const [titleTerm, setTitleTerm] = useState(query.q);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [load, setLoad] = useState('loading');
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [planning, setPlanning] = useState(null);
  const [planningError, setPlanningError] = useState('');
  const planningDateInput = useRef(null);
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
    const controller = new AbortController();
    setLoad('loading');
    setLoadError('');
    api.mine(JSON.parse(queryKey), { signal: controller.signal }).then(({ items, pagination }) => {
      if (controller.signal.aborted) return;
      setItems(items);
      setPagination(pagination);
      setLoad('ready');
    }).catch(error => {
      if (controller.signal.aborted) return;
      setLoadError(fromError(error, 'Could not load your recipes.'));
      setLoad('error');
    });
    return () => controller.abort();
  }, [api, retry, queryKey]);

  useEffect(() => { setTitleTerm(query.q); }, [query.q]);
  useEffect(() => { if (planning) planningDateInput.current?.focus(); }, [planning?.id]);

  function setQuery(changes) {
    const next = new URLSearchParams(params);
    if (!Object.hasOwn(changes, 'page')) next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (!value || (key === 'page' && value === 1) || (key === 'sort' && value === 'updated')) next.delete(key);
      else next.set(key, String(value));
    }
    setParams(next);
  }

  function resetQuery() {
    setTitleTerm('');
    setParams(new URLSearchParams());
  }

  function refresh() { setRetry(value => value + 1); }

  useEffect(() => {
    if (editor) firstField.current?.focus();
  }, [editor]);

  function showEditor(item) {
    setDraft(item ? recipeDraft(item) : blankRecipe());
    setFormError('');
    setActionError('');
    setRemove(null);
    setPlanning(null);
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
    setPlanningError('');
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
      if (editor.id) await api.updateRecipe(editor.id, result.values);
      else await api.createRecipe(result.values);
      refresh();
      setStatus(editor.id ? 'Recipe updated.' : 'Recipe added.');
      closeEditor();
    }, setFormError);
  }

  function toggleCooked(item) {
    return apply(async () => {
      const response = await api.setCooked(item.id, !item.cooked);
      refresh();
      setStatus(response.item.cooked ? 'Recipe marked as cooked.' : 'Recipe marked as planned.');
    }, setActionError);
  }

  function deleteRecipe(item) {
    return apply(async () => {
      await api.deleteRecipe(item.id);
      if (items.length === 1 && query.page > 1) setQuery({ page: query.page - 1 });
      refresh();
      setStatus('Recipe deleted.');
      setRemove(null);
      if (planning?.id === item.id) setPlanning(null);
      if (editor?.id === item.id) closeEditor();
      else addButton.current?.focus();
      // A stale favorites refresh must not turn a successful delete into a delete error.
      Promise.resolve().then(() => onDeleted?.(item.id)).catch(() => {});
    }, setActionError);
  }

  function showPlanning(item) {
    setEditor(null);
    setRemove(null);
    setPlanningError('');
    setPlanning({ id: item.id, title: item.title, plannedDate: item.plannedDate ?? '', priority: item.priority ?? 'normal' });
  }

  async function savePlanning(event) {
    event.preventDefault();
    const result = validatePlanning(planning);
    if (result.error) { setPlanningError(result.error); return; }
    await apply(async () => {
      await api.setPlanning(planning.id, result.values);
      setPlanning(null);
      setStatus('Cooking plan saved.');
      refresh();
    }, setPlanningError);
  }

  const toDelete = items.find(item => item.id === remove);
  const filtered = Boolean(query.q || query.status || query.priority || query.plannedDate);
  return <section className="account-panel recipe-dashboard" aria-labelledby="recipe-dashboard-title">
    <header className="recipe-dashboard__header">
      <div><p className="recipe-dashboard__eyebrow">YOUR RECIPE WORKSPACE</p>
        <h1 id="recipe-dashboard-title">My Recipes</h1>
        <p>Plan your next dish and mark it as cooked when it is ready. Published recipes appear in public search, but only you can change yours.</p>
      </div>
      <button ref={addButton} className="action" disabled={load !== 'ready' || busy} onClick={() => showEditor(null)}>New recipe</button>
    </header>

    <form className="recipe-dashboard__filters" aria-label="Filter your recipes" onSubmit={event => {
      event.preventDefault();
      setQuery({ q: titleTerm.trim() });
    }}>
      <div className="recipe-dashboard__field"><label htmlFor="recipe-title-search">Search by title</label>
        <input id="recipe-title-search" type="search" value={titleTerm} maxLength={80} onChange={e => setTitleTerm(e.target.value)}/></div>
      <button type="submit" className="action">Search recipes</button>
      <div className="recipe-dashboard__field"><label htmlFor="recipe-status">Cooking status</label>
        <select id="recipe-status" value={query.status} onChange={e => setQuery({ status: e.target.value })}>
          <option value="">All statuses</option><option value="planned">Planned</option><option value="cooked">Cooked</option>
        </select></div>
      <div className="recipe-dashboard__field"><label htmlFor="recipe-priority-filter">Priority filter</label>
        <select id="recipe-priority-filter" value={query.priority} onChange={e => setQuery({ priority: e.target.value })}>
          <option value="">All priorities</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
        </select></div>
      <div className="recipe-dashboard__field"><label htmlFor="recipe-date-filter">Planned date filter</label>
        <input id="recipe-date-filter" type="date" min="0001-01-01" max="9999-12-31" value={query.plannedDate} onChange={e => { if (e.target.validity.valid) setQuery({ plannedDate: e.target.value }); }}/></div>
      <div className="recipe-dashboard__field"><label htmlFor="recipe-sort">Sort recipes</label>
        <select id="recipe-sort" value={query.sort} onChange={e => setQuery({ sort: e.target.value })}>
          <option value="updated">Recently updated</option><option value="title">Title A–Z</option><option value="-title">Title Z–A</option>
          <option value="date">Planned date: earliest</option><option value="-date">Planned date: latest</option>
          <option value="-priority">Priority: highest</option><option value="priority">Priority: lowest</option>
        </select></div>
      <button type="button" className="retry" onClick={resetQuery}>Clear filters</button>
    </form>

    <Toast message={status}/>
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
          {!editor.id && <div className="recipe-dashboard__form-row">
            <label>Planned cooking date<input type="date" min="0001-01-01" max="9999-12-31"
              value={draft.plannedDate} onChange={e => field('plannedDate', e.target.value)}/></label>
            <div className="recipe-dashboard__field"><label htmlFor="recipe-priority-create">Cooking priority</label><select id="recipe-priority-create" value={draft.priority} onChange={e => field('priority', e.target.value)}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select></div>
          </div>}
          {formError && <p role="alert">{formError}</p>}
          <div className="recipe-dashboard__buttons">
            <button type="submit" className="action">{busy ? 'Saving…' : editor.id ? 'Save changes' : 'Add recipe'}</button>
            <button type="button" className="retry" onClick={closeEditor}>Cancel</button>
          </div>
        </fieldset>
      </form>
    </section>}

    {planning && <section className="recipe-dashboard__editor" aria-labelledby="recipe-planning-title">
      <h2 id="recipe-planning-title">Plan {planning.title}</h2>
      <form className="account-form" onSubmit={savePlanning}>
        <fieldset disabled={busy}>
          <label>Planned cooking date<input type="date" ref={planningDateInput} min="0001-01-01" max="9999-12-31"
            value={planning.plannedDate} onChange={e => setPlanning(previous => ({ ...previous, plannedDate: e.target.value }))}/></label>
          <div className="recipe-dashboard__field"><label htmlFor="recipe-priority-edit">Cooking priority</label><select id="recipe-priority-edit" value={planning.priority} onChange={e => setPlanning(previous => ({ ...previous, priority: e.target.value }))}>
            <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
          </select></div>
          <p>Leave the date empty if you have not chosen a day. Your cooking plan is private.</p>
          {planningError && <p role="alert">{planningError}</p>}
          <div className="recipe-dashboard__buttons"><button type="submit" className="action">Save cooking plan</button>
            <button type="button" className="retry" onClick={() => setPlanning(null)}>Cancel planning</button></div>
        </fieldset>
      </form>
    </section>}

    {load === 'ready' && items.length === 0 && <div className="recipe-dashboard__notice">
      {filtered ? <><h2>No matching recipes</h2><p>Try a different title or clear the filters.</p></>
        : query.page > 1 ? <><h2>No recipes on this page</h2><button type="button" className="retry" onClick={() => setQuery({ page: 1 })}>Back to first page</button></>
        : <><h2>No recipes yet</h2><p>Add your first recipe to plan it and track when you cook it.</p></>}
    </div>}
    {load === 'ready' && items.length > 0 && <ul className="recipe-dashboard__list">
      {items.map(item => <li key={item.id} className="recipe-dashboard__card">
        <div className="recipe-dashboard__item">
          <Link to={'/recipe/' + encodeURIComponent(item.id)}>{item.title}</Link>
          <p>{item.category} · {item.minutes} min</p>
          <p>{displayPriority(item.priority)} priority{item.plannedDate ? ' · Planned for ' + item.plannedDate : ''}</p>
        </div>
        <span className={'recipe-dashboard__badge' + (item.cooked ? ' is-cooked' : '')}>{item.cooked ? 'Cooked' : 'Planned'}</span>
        <div className="recipe-dashboard__buttons">
          <button type="button" className="action" disabled={busy} onClick={() => toggleCooked(item)}>{item.cooked ? 'Mark planned' : 'Mark cooked'}</button>
          <button type="button" className="retry" disabled={busy} onClick={() => showEditor(item)}>Edit</button>
          <button type="button" className="retry" disabled={busy} onClick={() => showPlanning(item)}>Plan recipe</button>
          <button type="button" className="retry" disabled={busy} onClick={() => { setRemove(item.id); setActionError(''); }}>Delete</button>
        </div>
      </li>)}
    </ul>}
    {load === 'ready' && pagination?.totalPages > 1 && <nav className="recipe-dashboard__pages" aria-label="Recipe pages">
      <button type="button" className="retry" disabled={query.page <= 1 || busy} onClick={() => setQuery({ page: query.page - 1 })}>Previous page</button>
      <span role="status">Page {query.page} of {pagination.totalPages}</span>
      <button type="button" className="retry" disabled={query.page >= pagination.totalPages || busy} onClick={() => setQuery({ page: query.page + 1 })}>Next page</button>
    </nav>}
    {toDelete && <ConfirmDialog title="Delete recipe?" description={`Remove "${toDelete.title}" from your recipes and public search? This cannot be undone.`}
      confirmLabel="Delete recipe" busy={busy} onCancel={() => setRemove(null)} onConfirm={() => deleteRecipe(toDelete)}/>}
  </section>;
}

function displayPriority(priority = 'normal') {
  return priority[0].toUpperCase() + priority.slice(1);
}
