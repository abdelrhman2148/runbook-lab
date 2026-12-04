// GET /api/confirm?e=<base64url email>&x=<expiry ms>&t=<hmac>: step 2 of double opt-in.
// A valid, unexpired link adds the address to the Brevo list "Runbook Lab readers" (and lifts an earlier unsubscribe,
// since this is a fresh, confirmed opt-in). Pages secrets: BREVO_API_KEY, UNSUB_SECRET.
import { SITE, LIST_ID, b64urlDecode, confirmToken, safeEq, brevo } from '../_lib/common.js';

const page = (status, title, msg) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>${title}</h1><p>${msg}</p><p><a href="${SITE}/">Back to the site</a></p>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-frame-options': 'DENY' } }
  );

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET' } });
  if (!env.BREVO_API_KEY || !env.UNSUB_SECRET) return page(500, 'Unavailable', 'Confirmation is temporarily unavailable. Please try the link again later.');
  const u = new URL(request.url);
  const e = u.searchParams.get('e') || '', x = u.searchParams.get('x') || '', t = u.searchParams.get('t') || '';
  let email = '';
  try { email = b64urlDecode(e).trim().toLowerCase(); } catch {}
  const expires = Number(x);
  if (!email || email.length > 254 || !Number.isFinite(expires) || !safeEq(t, await confirmToken(env.UNSUB_SECRET, email, x))) {
    return page(400, 'Link not valid', 'This confirmation link is not valid. Please sign up again from the site.');
  }
  if (Date.now() > expires) return page(410, 'Link expired', 'This confirmation link has expired. Please sign up again from the site and use the new email.');
  try {
    await brevo(env, 'POST', '/contacts', { email, listIds: [LIST_ID], updateEnabled: true, emailBlacklisted: false, attributes: { OPT_IN: true } });
  } catch (err) {
    console.log(`confirm: ${String(err.message).replace(/[^\s@]+@[^\s@]+/g, '<email>')}`);
    return page(502, 'Something went wrong', 'I could not finish your signup just now. Please click the link again in a few minutes.');
  }
  return new Response(null, { status: 303, headers: { location: SITE + '/signup-confirmed/', 'cache-control': 'no-store' } });
}
