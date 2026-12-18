import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

export function AuthPage({ api, user, onSession }) {
 const [signup, setSignup] = useState(false);
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState('');
 async function submit(e){
   e.preventDefault();
   if (busy) return;
   const fields = Object.fromEntries(new FormData(e.currentTarget));
   setBusy(true);
   setError('');
   try { onSession(await (signup ? api.signup(fields) : api.login(fields))); }
   catch(err) { setError(err.message || 'Could not sign in.'); }
   finally { setBusy(false); }
 }
 if (user) return <section className="account-panel"><h1>Welcome, {user.name}</h1><Link to="/my-recipes">Open My Recipes</Link></section>;
 return <section className="account-panel">
  <h1>{signup ? 'Create account' : 'Log in'}</h1>
  <form key={signup} className="account-form" onSubmit={submit}>
   {signup && <label>Name<input name="name" autoComplete="name" minLength={2} maxLength={100} required/></label>}
   <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
   <label>Password<input name="password" type="password" autoComplete={signup?'new-password':'current-password'} minLength={8} maxLength={72} required/></label>
   <button type="submit" className="action" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
  </form>
  {error && <p role="alert">{error}</p>}
  <button className="retry" disabled={busy} onClick={()=>{setSignup(!signup);setError('');}}>{signup ? 'Already have an account? Log in' : 'New here? Create account'}</button>
 </section>;
}

const blank = { id:'', title:'', minutes:'', category:'', ingredients:'', steps:'' };
const lines = value => value.split('\n').map(x=>x.trim()).filter(Boolean);
export function MyRecipes({ api,user,onExpire }) {
 const [items,setItems]=useState([]);
 const [draft,setDraft]=useState(blank);
 const [edit,setEdit]=useState(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [remove,setRemove]=useState(null);
 const [status,setStatus]=useState('');
 function failure(e){
  if(e.status===401)onExpire();else setError(e.message||'Could not update recipes.');
 }
 useEffect(()=>{
  let active=true;
  setItems([]);setDraft(blank);setEdit(null);setRemove(null);setStatus('');setError('');
  if(user)api.mine().then(r=>{if(active)setItems(r.items);}).catch(e=>{if(active)failure(e);});
  return()=>{active=false;};
 },[user?.id]);
 if(!user)return <p><Link to="/login">Log in</Link> to manage your recipes.</p>;
 const set=(k,val)=>setDraft(d=>({...d,[k]:val}));
 async function submit(e){
  e.preventDefault();if(busy)return;setBusy(true);setError('');setStatus('');
  try{
   const fields={title:draft.title,minutes:Number(draft.minutes),category:draft.category,
    ingredients:lines(draft.ingredients),steps:lines(draft.steps)};
   const {item}=edit ? await api.updateRecipe(edit,fields) : await api.createRecipe({id:draft.id,...fields});
   setItems(rows=>[item,...rows.filter(row=>row.id!==item.id)]);
   setStatus(edit?'Recipe updated.':'Recipe added.');setEdit(null);setDraft(blank);
  }catch(err){failure(err);}finally{setBusy(false);}
 }
 async function deleteRecipe(id){
  if(busy)return;setBusy(true);setError('');
  try{await api.deleteRecipe(id);setItems(rows=>rows.filter(row=>row.id!==id));setStatus('Recipe deleted.');if(edit===id){setEdit(null);setDraft(blank);}}
  catch(err){failure(err);}finally{setBusy(false);setRemove(null);}
 }
 return <section className="account-panel">
   <h1>My Recipes</h1><p>Only you can edit your recipes. Published recipes appear in public search.</p>
   <h2>{edit?'Edit recipe':'Add a recipe'}</h2>
   <form className="account-form" onSubmit={submit}>
    {!edit&&<label>Recipe slug<input value={draft.id} onChange={e=>set('id',e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="lemon-rice" maxLength={80} required/></label>}
    <label>Recipe title<input value={draft.title} onChange={e=>set('title',e.target.value)} maxLength={150} required/></label>
    <label>Minutes<input type="number" min={1} max={2880} value={draft.minutes} onChange={e=>set('minutes',e.target.value)} required/></label>
    <label>Category<input value={draft.category} onChange={e=>set('category',e.target.value)} maxLength={45} required/></label>
    <label>Ingredients (one per line)<textarea value={draft.ingredients} onChange={e=>set('ingredients',e.target.value)} rows={4} required/></label>
    <label>Steps (one per line)<textarea value={draft.steps} onChange={e=>set('steps',e.target.value)} rows={4} required/></label>
    <div><button type="submit" className="action" disabled={busy}>{edit?'Save changes':'Add recipe'}</button>{edit&&<button type="button" className="retry" onClick={()=>{setEdit(null);setDraft(blank);}}>Cancel</button>}</div>
   </form>
   {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
   <ul className="manage-list">{items.map(item=><li key={item.id}><Link to={'/recipe/'+encodeURIComponent(item.id)}>{item.title}</Link>
    {remove===item.id ? <><button className="action" disabled={busy} onClick={()=>deleteRecipe(item.id)}>Confirm delete</button><button className="retry" onClick={()=>setRemove(null)}>Cancel</button></>:<>
    <button className="action" disabled={busy} onClick={()=>{setEdit(item.id);setDraft({...item,ingredients:item.ingredients.join('\n'),steps:item.steps.join('\n')});}}>Edit</button>
    <button className="retry" disabled={busy} onClick={()=>setRemove(item.id)}>Delete</button></>}
   </li>)}</ul>
 </section>;
}
