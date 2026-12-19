import React, { useEffect, useRef, useState } from 'react';
import { ConfirmDialog, Toast } from './ui-feedback.jsx';
import './profile.css';

const supported = ['image/png','image/jpeg','image/webp'];
const maxBytes = 512 * 1024;

export function ProfilePage({ user, api }) {
  const [photo,setPhoto]=useState(null);
  const [file,setFile]=useState(null);
  const [preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
  const [confirm,setConfirm]=useState(false);
  const input=useRef(null);
  const lock=useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let url;
    setLoading(true);setLoadError('');setPhoto(null);
    api.getAvatar({signal:controller.signal})
      .then(blob=>{if(!controller.signal.aborted){url=URL.createObjectURL(blob);setPhoto(url);}})
      .catch(e=>{if(!controller.signal.aborted && e.status!==404 && e.status!==401)setLoadError(e.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[api,reload]);

  useEffect(() => {
    setPreview(null);
    if(!file)return undefined;
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);

  function choose(f) {
    setError('');setMessage('');
    if(!f){setFile(null);return;}
    if(!supported.includes(f.type)||f.size<1||f.size>maxBytes){
      setFile(null);setError('Choose a PNG, JPEG, or WebP image no larger than 512 KB.');
      if(input.current)input.current.value='';
      return;
    }
    setFile(f);
  }

  async function save(event) {
    event.preventDefault();
    if(!file||lock.current)return;
    lock.current=true;setBusy(true);setError('');setMessage('');
    try {
      await api.uploadAvatar(file);setFile(null);
      if(input.current)input.current.value='';
      setMessage('Profile photo saved.');setReload(v=>v+1);
    } catch(e){if(e.status!==401)setError(e.message);}
    finally{lock.current=false;setBusy(false);}
  }

  async function remove() {
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setMessage('');
    try{await api.deleteAvatar();setConfirm(false);setMessage('Profile photo removed.');setReload(v=>v+1);}
    catch(e){setConfirm(false);if(e.status!==401)setError(e.message);}
    finally{lock.current=false;setBusy(false);}
  }

  const initials=(user.name || 'Recipe Finder').trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('');
  return <section className="account-panel rf-profile" aria-labelledby="profile-heading">
    <header><h1 id="profile-heading">Profile</h1><p>Only your signed-in account can view or change this photo.</p></header>
    <figure className="rf-profile__identity">
      {photo ? <img src={photo} alt="Your saved profile photo" /> : <span className="rf-profile__initials" aria-hidden="true">{initials}</span>}
      <figcaption>{user.name}</figcaption>
    </figure>
    {loading&&<p role="status">Loading saved photo…</p>}
    {loadError&&<p role="alert">{loadError} <button className="retry" onClick={()=>setReload(v=>v+1)}>Retry photo</button></p>}
    <form className="account-form" onSubmit={save}>
      <label htmlFor="rf-avatar-file">Profile image</label>
      <input id="rf-avatar-file" ref={input} type="file" accept="image/png,image/jpeg,image/webp"
        aria-describedby="rf-avatar-help" disabled={busy} onChange={e=>choose(e.target.files?.[0])}/>
      <p id="rf-avatar-help">PNG, JPEG, or WebP • up to 512 KiB and 1024 × 1024 pixels</p>
      {preview&&<img className="rf-profile__preview" src={preview} alt="Preview of the selected profile image" />}
      {error&&<p role="alert">{error}</p>}
      <div className="rf-dialog__actions">
        <button className="action" type="submit" disabled={busy||!file}>{busy?'Working…':'Save profile photo'}</button>
        {photo&&<button className="retry" type="button" disabled={busy} onClick={()=>setConfirm(true)}>Remove profile photo</button>}
      </div>
    </form>
    {confirm&&<ConfirmDialog title="Remove profile photo?" description="Your profile will show your initials instead." confirmLabel="Remove photo" busy={busy} onCancel={()=>setConfirm(false)} onConfirm={remove}/>}
    <Toast message={message}/>
  </section>;
}
