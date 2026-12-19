import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, createFixtureClient, createHttpClient } from './client.mjs';

const AuthContext = createContext(null);
const sessionKey = 'recipe-finder-session-v1';
const guest = { user: null, token: null, status: 'guest', reason: '' };

function readToken() {
  try { return window.sessionStorage.getItem(sessionKey) || null; }
  catch { return null; }
}

function saveToken(token) {
  // Memory still works when the browser disallows sessionStorage.
  try {
    if (token) window.sessionStorage.setItem(sessionKey, token);
    else window.sessionStorage.removeItem(sessionKey);
  } catch { /* storage is optional */ }
}

function isIdentity(user) {
  return typeof user?.id === 'string' && Boolean(user.id) && typeof user.name === 'string';
}

export function AuthProvider({ children, preview = false }) {
  const [session, setSession] = useState(() => {
    const token = preview ? null : readToken();
    return token ? { ...guest, token, status: 'checking' } : guest;
  });
  const [attempt, setAttempt] = useState(0);
  // Request callbacks read current state synchronously, not a stale render closure.
  const current = useRef({ token: session.token, version: 0 });
  const changeSession = useCallback((token, user, reason = '') => {
    current.current = { token, version: current.current.version + 1 };
    saveToken(token);
    setSession(token ? { token, user, status: 'ready', reason: '' } : { ...guest, reason });
  }, []);
  const logout = useCallback(() => changeSession(null, null), [changeSession]);
  const api = useMemo(() => preview
    ? createFixtureClient(window.localStorage)
    : createHttpClient(
      import.meta.env.VITE_API_BASE || import.meta.env.VITE_API_URL || '/api',
      fetch,
      () => current.current.token,
      {
        getSessionVersion: () => current.current.version,
        onUnauthorized: () => changeSession(null, null, 'expired'),
      },
    ), [preview, changeSession]);

  useEffect(() => {
    if (preview || !current.current.token) return;
    const controller = new AbortController();
    const expected = current.current;
    setSession({ ...guest, token: expected.token, status: 'checking' });
    api.me({ signal: controller.signal }).then(({ user }) => {
      if (controller.signal.aborted || current.current !== expected) return;
      if (!isIdentity(user)) throw new ApiError('Could not verify your account. Try again.', 'INVALID_RESPONSE');
      setSession({ user, token: expected.token, status: 'ready', reason: '' });
    }).catch(error => {
      if (controller.signal.aborted || current.current !== expected) return;
      // The API helper already handles a 401 for the active token.
      setSession({ ...guest, token: expected.token, status: 'unavailable', reason: error.message });
    });
    return () => controller.abort();
  }, [api, preview, attempt]);

  const authenticate = useCallback(async (mode, values) => {
    const expected = current.current;
    const { token, user } = await api[mode](values);
    if (typeof token !== 'string' || token.length === 0 || !isIdentity(user)) {
      throw new ApiError('Could not verify your account. Try again.', 'INVALID_RESPONSE');
    }
    if (current.current === expected) changeSession(token, user);
  }, [api, changeSession]);
  const login = useCallback(values => authenticate('login', values), [authenticate]);
  const signup = useCallback(values => authenticate('signup', values), [authenticate]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  const value = useMemo(() => ({ ...session, api, login, signup, logout, retry }), [session, api, login, signup, logout, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const session = useContext(AuthContext);
  if (!session) throw new Error('useAuth must be used within AuthProvider');
  return session;
}
