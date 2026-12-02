// Polar.sh webhook receiver (Cloudflare Pages Function, free plan).
// Route: /api/polar-webhook
// - GET  -> 200 "ok"
// - POST -> 200 JSON ack. Logs only event type and id. Stores nothing.
// - Signature (Standard Webhooks) is verified only if env.POLAR_WEBHOOK_SECRET is set.
//   If set and the signature is bad -> 401. If not set -> still 200.
// - Other methods -> 405.
const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hmacB64(keyBytes, msg) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg))));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function verify(secret, headers, body) {
  const id = headers.get('webhook-id'), ts = headers.get('webhook-timestamp'), sigs = headers.get('webhook-signature');
  if (!id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // 5 min tolerance
  // Polar uses the secret string's UTF-8 bytes as the HMAC key; also accept the whsec_<base64> form.
  const keys = [enc.encode(secret)];
  if (secret.startsWith('whsec_')) { try { keys.push(unb64(secret.slice(6))); } catch {} }
  const msg = `${id}.${ts}.${body}`;
  const given = sigs.split(' ').map((s) => s.split(',')[1]).filter(Boolean);
  for (const k of keys) {
    const expected = await hmacB64(k, msg);
    if (given.some((g) => safeEq(g, expected))) return true;
  }
  return false;
}
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequest({ request, env }) {
  if (request.method === 'GET') return new Response('ok', { status: 200, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, POST' } });
  const body = await request.text();
  let verified = null;
  if (env && env.POLAR_WEBHOOK_SECRET) {
    verified = await verify(env.POLAR_WEBHOOK_SECRET, request.headers, body);
    if (!verified) { console.log('polar-webhook: signature rejected'); return json({ ok: false, error: 'invalid signature' }, 401); }
  }
  let type = 'unknown', id = request.headers.get('webhook-id') || 'unknown';
  try { const e = JSON.parse(body); if (typeof e.type === 'string') type = e.type.slice(0, 80); } catch {}
  console.log(`polar-webhook: type=${type} id=${id.slice(0, 80)} verified=${verified}`);
  return json({ ok: true });
}
