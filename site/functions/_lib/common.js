// Shared helpers for the Pages Functions (not a route: it exports no onRequest handler).
export const SITE = 'https://runbook-lab.pages.dev';
export const LIST_ID = 3; // Brevo list "Runbook Lab readers"
export const SENDER = { email: 'abdelrhmanfikri182017@gmail.com', name: 'Abdelrhman at Runbook Lab' };

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const b64url = (s) => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const b64urlDecode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export async function hmac(secret, message) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
export function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export const unsubToken = (secret, email) => hmac(secret, 'unsub:' + email);
export const confirmToken = (secret, email, expires) => hmac(secret, `confirm:${email}:${expires}`);

export async function brevo(env, method, path, body) {
  const res = await fetch('https://api.brevo.com/v3' + path, {
    method,
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const err = new Error(`brevo ${method} ${path.split('?')[0]} -> ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

// The legal footer address comes from the Brevo account settings, never from the repo.
export async function postalAddress(env) {
  const acct = await brevo(env, 'GET', '/account');
  const a = acct.address || {};
  const parts = [a.street, a.city, a.zipCode, a.country].filter(Boolean);
  if (!parts.length) throw new Error('no postal address on the Brevo account; refusing to send without a legal footer');
  return `${acct.companyName || 'Runbook Lab'}, ${parts.join(', ')}`;
}
