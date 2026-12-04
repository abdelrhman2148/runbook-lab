// GET /api/unsubscribe?e=<base64url email>&t=<hmac>: shows a confirm button (so mail scanners cannot unsubscribe anyone).
// POST /api/unsubscribe (same query, also used for the List-Unsubscribe one-click header): blacklists the contact in Brevo.
// Secrets (Pages secrets): BREVO_API_KEY, UNSUB_SECRET.
const SITE = 'https://runbook-lab.pages.dev';
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function sign(secret, email) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('unsub:' + email)));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const b64urlDecode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const html = (status, title, body) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>${title}</h1>${body}`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'", 'x-frame-options': 'DENY' } }
  );

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, POST' } });
  if (!env.UNSUB_SECRET || !env.BREVO_API_KEY) return html(500, 'Unavailable', '<p>Unsubscribe is temporarily unavailable. Please reply to any email and I will remove you by hand.</p>');
  const u = new URL(request.url);
  const e = u.searchParams.get('e') || '', t = u.searchParams.get('t') || '';
  let email = '';
  try { email = b64urlDecode(e).trim().toLowerCase(); } catch {}
  if (!email || email.length > 254 || !safeEq(t, await sign(env.UNSUB_SECRET, email))) return html(400, 'Link not valid', '<p>This unsubscribe link is not valid. Please reply to any email from me and I will remove you by hand.</p>');
  if (request.method === 'GET') {
    return html(200, 'Unsubscribe', `<p>Remove this address from the Runbook Lab list?</p><form method="post" action="${u.pathname}${u.search.replace(/&/g, '&amp;')}"><button type="submit" style="font:inherit;padding:.5rem 1rem">Yes, unsubscribe me</button></form>`);
  }
  const res = await fetch('https://api.brevo.com/v3/contacts/' + encodeURIComponent(email), {
    method: 'PUT',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ emailBlacklisted: true }),
  });
  if (!res.ok && res.status !== 404) {
    console.log(`unsubscribe: brevo status=${res.status}`);
    return html(502, 'Something went wrong', '<p>I could not process that just now. Please try again in a few minutes, or reply to any email and I will remove you by hand.</p>');
  }
  const oneClick = request.headers.get('content-type')?.includes('x-www-form-urlencoded') && !request.headers.get('origin') && !request.headers.get('referer');
  if (oneClick) return new Response('ok', { status: 200 });
  return new Response(null, { status: 303, headers: { location: SITE + '/unsubscribed/', 'cache-control': 'no-store' } });
}
