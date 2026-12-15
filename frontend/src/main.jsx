import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, NavLink, Route, Routes, useParams } from 'react-router-dom';
import { createFixtureClient, createHttpClient } from './client.mjs';
import './styles.css';

const preview=import.meta.env.VITE_PUBLIC_PREVIEW==='1';
const api=preview ? createFixtureClient(window.localStorage) : createHttpClient(import.meta.env.VITE_API_BASE || '/api');
function useDebounced(value, gap=300) {
  const [debounced,setDebounced]=useState(value);
  useEffect(()=>{ const t=setTimeout(()=>setDebounced(value),gap);return()=>clearTimeout(t); },[value,gap]);
  return debounced;
}
function useQuery(key,run){
  const [state,set]=useState({kind:'loading'});
  useEffect(()=>{
    let current=true;set({kind:'loading'});
    run().then(value=>{if(current)set({kind:'success',value});}).catch(error=>{if(current)set({kind:'error',error});});
    return()=>{current=false};
  },[key]); // run is derived from the request identity supplied as key
  return state;
}
const empty={kind:'success',value:{items:[]}};
function Tile({r,ready,selected,toggle}){
  const category=r.category.toLowerCase();
  const symbol=category==='pasta'?'🍝':category==='rice'?'🍚':category==='dal'?'🥣':'🍽️';
  return <article className="recipe"><Link to={'/recipe/'+encodeURIComponent(r.id)} className="recipe-main"><span className="food" aria-hidden="true">{symbol}</span><h2>{r.title}</h2><p>{r.category} · {r.minutes} minutes</p></Link>
    <button type="button" className="heart" aria-pressed={selected} disabled={!ready} onClick={()=>toggle(r.id)} aria-label={(selected?'Remove favorite: ':'Save favorite: ')+r.title}>{selected?'★':'☆'}</button>
  </article>;
}
function Grid({items,favorite}) {
  return <div className="recipe-grid">{items.map(r=><Tile key={r.id} r={r} ready={favorite.ready && !favorite.busy} selected={favorite.ids.includes(r.id)} toggle={favorite.toggle}/>)}</div>;
}
function Home({favorite}){
 const [search,setSearch]=useState('');
 const [retry,setRetry]=useState(0);
 const input=useRef(null);
 const query=useDebounced(search.trim());
 const status=useQuery(JSON.stringify([query,retry]),()=>query?api.search(query):Promise.resolve({items:[]}));
 const view=query?status:empty;
 return <section aria-labelledby="page-title">
   <header className="yellow"><h1 id="page-title">Find a meal by name</h1><p>{preview?'Local sample recipes · favorites stay in this browser':'Express + MongoDB · local learning project'}</p></header>
   <form className="searchline" onSubmit={e=>{e.preventDefault();input.current?.focus()}}>
     <label className="sr-only" htmlFor="meal">Recipe name</label>
     <input id="meal" ref={input} placeholder="Try Arrabiata or Potato Fry" value={search} onChange={e=>setSearch(e.target.value)} maxLength={80}/>
     <button type="button" onClick={()=>{setSearch('');input.current?.focus()}}>Clear</button>
   </form>
   {search.trim()!==query?<p role="status">Waiting for typing to stop…</p>:!query?<p>Enter a recipe name to begin.</p>:
    view.kind==='loading'?<p role="status">Loading recipes…</p>:
    view.kind==='error'?<p role="alert">Could not load recipes. <button className="retry" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>:
    view.value.items.length===0?<p role="status">No recipes found for “{query}”.</p>:<Grid items={view.value.items} favorite={favorite}/>}
 </section>;
}
function Recipe({favorite}){
 const {id}=useParams();
 const [retry,setRetry]=useState(0);
 const x=useQuery(JSON.stringify([id,retry]),()=>api.detail(id));
 if(x.kind==='loading')return <p role="status">Loading recipe…</p>;
 if(x.kind==='error')return <p role="alert">{x.error.message} <button className="retry" onClick={()=>setRetry(v=>v+1)}>Retry</button> · <Link to="/">Back to search</Link></p>;
 const {item}=x.value;
 return <article className="details"><Link to="/">← Back to search</Link><h1>{item.title}</h1><p>{item.category} · {item.minutes} minutes</p>
 <button className="action" aria-pressed={favorite.ids.includes(id)} disabled={!favorite.ready||favorite.busy} onClick={()=>favorite.toggle(id)}>{favorite.ids.includes(id)?'Remove favorite':'Save favorite'}</button>
 <h2>Ingredients</h2><ul>{item.ingredients.map((x,i)=><li key={i}>{x}</li>)}</ul>
 <h2>Steps</h2><ol>{item.steps.map((x,i)=><li key={i}>{x}</li>)}</ol>
 </article>;
}
function Favorites({favorite}){
 const [retry,setRetry]=useState(0);
 const x=useQuery(JSON.stringify([favorite.ids,retry]),async()=>{
   const a=await Promise.all(favorite.ids.map(id=>api.detail(id)));return a.map(r=>r.item);
 });
 return <section><header className="yellow"><h1>Favorites</h1><p>{preview?'Saved on this device.':'Saved in the local demo database.'}</p></header>
 {favorite.error?<p role="alert">{favorite.error} <button className="retry" onClick={favorite.load}>Retry saved favorites</button></p>:!favorite.ready?<p role="status">Loading favorites…</p>:favorite.ids.length===0?<p>No favorites yet. Save a recipe from search.</p>:x.kind==='loading'?<p role="status">Loading saved recipes…</p>:x.kind==='error'?<p role="alert">Could not load saved recipes. <button className="retry" onClick={()=>setRetry(v=>v+1)}>Retry</button></p>:<Grid items={x.value} favorite={favorite}/>}
 </section>;
}
function Shell(){
 const [ids,setIds]=useState([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const locked=useRef(false);
 async function load(){
  try{setError('');const x=await api.listFavorites();setIds(x.ids);setReady(true);}
  catch(e){setError('Favorites are unavailable.');setReady(false);}
 }
 useEffect(()=>{load();},[]);
 async function toggle(id){
  if(locked.current || !ready)return;
  locked.current=true;setBusy(true);setError('');
  try{const r=await (ids.includes(id)?api.removeFavorite(id):api.addFavorite(id));setIds(r.ids);}
  catch(e){setError(e.message||'Could not update favorites.');}
  finally{locked.current=false;setBusy(false);}
 }
 const favorite={ids,ready,busy,error,toggle,load};
 return <>
  <a href="#main" className="skip">Skip to content</a>
  <header className="navigation"><nav className="wrap" aria-label="Main"><Link className="brand" to="/">Recipe Finder</Link><NavLink to="/" end>Search</NavLink><NavLink to="/favorites">Favorites ({ids.length})</NavLink></nav></header>
  <main id="main" className="wrap"><Routes><Route index element={<Home favorite={favorite}/>}/><Route path="/recipe/:id" element={<Recipe favorite={favorite}/>}/><Route path="/favorites" element={<Favorites favorite={favorite}/>}/><Route path="*" element={<p>Page not found. <Link to="/">Back to search</Link></p>}/></Routes>
  {!ready && error && <p className="notice">Favorite controls disabled until the data source is available. <button className="retry" onClick={load}>Retry</button></p>}
  {ready && error && <p className="notice" role="alert">{error}</p>}
  </main><footer className="wrap">Code with Harsha · Day 21 → Day 28</footer>
 </>;
}
createRoot(document.getElementById('root')).render(<HashRouter><Shell/></HashRouter>);
