import { LOGIN_REDIRECT_KEY } from './loginRedirect';

export const VERIFIER = 'free2free.loginVerifier';
export const LOGOUT = 'free2free.signedOut';
const TAB_SESSION = 'free2free.tabSession';
// In-app browsers and app switches can drop sessionStorage across the provider round trip.
const VERIFIER_COPY = 'free2free.loginVerifierCopy';
const VERIFIER_TTL = 5 * 60 * 1000;

function storage<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch {
    // Private modes and some WebViews refuse DOM storage.
  }
}

export function clearLegacy() {
  for (const key of ['auth_token', 'refresh_token', 'user']) localStorage.removeItem(key);
  sessionStorage.removeItem('refresh_token');
}

export function clearLogin(broadcast = true) {
  const id = sessionStorage.getItem(TAB_SESSION);
  for (const key of ['auth_token', 'user', TAB_SESSION, VERIFIER, LOGIN_REDIRECT_KEY]) sessionStorage.removeItem(key);
  clearLegacy();
  storage(() => localStorage.removeItem(VERIFIER_COPY));
  if (broadcast && id) storage(() => localStorage.setItem(LOGOUT, id));
}

export function signedOutElsewhere() {
  const id = sessionStorage.getItem(TAB_SESSION);
  return !!id && localStorage.getItem(LOGOUT) === id;
}

export function saveLogin(access: string, user: object) {
  clearLegacy();
  sessionStorage.setItem(TAB_SESSION, crypto.randomUUID());
  sessionStorage.setItem('user', JSON.stringify(user));
  sessionStorage.setItem('auth_token', access);
}

export async function loginChallenge() {
  const hex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(VERIFIER, verifier);
  storage(() => localStorage.setItem(VERIFIER_COPY, JSON.stringify({ verifier, at: Date.now() })));
  return hex(new Uint8Array(challenge));
}

export function takeVerifier() {
  const current = sessionStorage.getItem(VERIFIER);
  sessionStorage.removeItem(VERIFIER);
  const copy = storage(() => localStorage.getItem(VERIFIER_COPY));
  storage(() => localStorage.removeItem(VERIFIER_COPY));
  if (current) return current;
  try {
    const saved = JSON.parse(copy || '');
    if (Date.now() - saved.at <= VERIFIER_TTL && typeof saved.verifier === 'string') return saved.verifier;
  } catch {
    // No usable copy.
  }
  return null;
}
