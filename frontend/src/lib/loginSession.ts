import { LOGIN_REDIRECT_KEY } from './loginRedirect';

export const VERIFIER = 'free2free.loginVerifier';
export const LOGOUT = 'free2free.signedOut';
const TAB_SESSION = 'free2free.tabSession';

export function clearLegacy() {
  for (const key of ['auth_token', 'refresh_token', 'user']) localStorage.removeItem(key);
  sessionStorage.removeItem('refresh_token');
}

export function clearLogin(broadcast = true) {
  const id = sessionStorage.getItem(TAB_SESSION);
  for (const key of ['auth_token', 'user', TAB_SESSION, VERIFIER, LOGIN_REDIRECT_KEY]) sessionStorage.removeItem(key);
  clearLegacy();
  if (broadcast && id) localStorage.setItem(LOGOUT, id);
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
  return hex(new Uint8Array(challenge));
}
