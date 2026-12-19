import React, { useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './session.jsx';

const allowedReturns = new Set(['/my-recipes', '/favorites', '/profile', '/dashboard']);

export function AuthPage({ mode = 'login' }) {
  const { user, login, signup, status, reason, retry, logout } = useAuth();
  const location = useLocation();
  const creating = mode === 'signup';
  const alternate = creating ? '/login' : '/signup';
  const from = allowedReturns.has(location.state?.from) ? location.state.from : '/my-recipes';
  if (user) return <Navigate to={from} replace />;
  if (status === 'checking') return <p role="status">Checking your session…</p>;
  if (status === 'unavailable') return <section className="account-panel">
    <h1>Could not verify your session</h1>
    <p role="alert">{reason}</p>
    <button type="button" className="action" onClick={retry}>Retry session check</button>
    <button type="button" className="retry" onClick={logout}>Sign in again</button>
  </section>;
  return <AuthForm key={mode} creating={creating} alternate={alternate} from={from}
    expired={reason === 'expired'} authenticate={creating ? signup : login} />;
}

function AuthForm({ creating, alternate, from, expired, authenticate }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (locked.current) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    fields.email = fields.email.trim();
    if (creating) {
      fields.name = fields.name.trim();
      if (fields.name.length < 2) { setError('Enter a name with at least 2 characters.'); return; }
    }
    if (new TextEncoder().encode(fields.password).length > 72) {
      setError('Password must be at most 72 UTF-8 bytes.'); return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try { await authenticate(fields); }
    catch (error) { setError(error.message || 'Could not sign in. Try again.'); }
    finally { locked.current = false; setBusy(false); }
  }
  return <section className="account-panel">
    <h1>{creating ? 'Create account' : 'Log in'}</h1>
    <p>{creating ? 'Create an account to save favorites and manage your recipes.' : 'Sign in to open your own recipes and saved favorites.'}</p>
    {expired && <p role="status">Your session expired. Sign in again to continue.</p>}
    <form className="account-form" aria-busy={busy} onSubmit={submit}>
      {creating && <label>Name<input name="name" autoComplete="name" minLength={2} maxLength={100} disabled={busy} required /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} disabled={busy} required /></label>
      <label>Password<input name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'} minLength={8} maxLength={72} disabled={busy} required /></label>
      <button type="submit" className="action" disabled={busy}>{busy ? 'Please wait…' : creating ? 'Create account' : 'Sign in'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <Link to={alternate} state={{ from }}>{creating ? 'Already have an account? Log in' : 'New here? Create account'}</Link>
  </section>;
}
