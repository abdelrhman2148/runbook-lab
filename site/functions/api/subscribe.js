// POST /api/subscribe: step 1 of double opt-in for the Runbook Lab list on Brevo.
// Sends a confirmation email with a signed, expiring link. The address is only added to the list when the link is
// clicked (api/confirm.js). Pages secrets: BREVO_API_KEY, UNSUB_SECRET (also signs the confirm links). Never in the browser.
import { SITE, SENDER, esc, b64url, confirmToken, brevo, postalAddress } from '../_lib/common.js';

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;
const CONFIRM_TTL_MS = 3 * 86400000;
const redirect = (path) => new Response(null, { status: 303, headers: { location: SITE + path, 'cache-control': 'no-store' } });
const page = (status, title, msg) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>${title}</h1><p>${msg}</p><p><a href="/">Back to the site</a></p>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-frame-options': 'DENY' } }
  );

function confirmEmail(link, address) {
  const html = `<!doctype html><html><body style="font-family:system-ui,Segoe UI,Arial,sans-serif;line-height:1.55;color:#1a1a1a;max-width:560px;margin:0 auto;padding:16px">
<p>Hi,</p>
<p>You (or someone using your address) asked for the free Runbook Lab DevOps secure-defaults pack by email. Please confirm your address:</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#0b5fff;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Yes, send me the free pack</a></p>
<p>Or paste this link into your browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
<p>The link works for 3 days. If you did not ask for this, ignore this email. You will not be added to the list and I will not email you again.</p>
<p style="margin:16px 0 0">Abdelrhman<br>Runbook Lab<br><a href="${SITE}">${SITE}</a></p>
<hr style="border:0;border-top:1px solid #ddd;margin:28px 0 12px"><p style="font-size:12px;color:#666;margin:0">You received this one email because this address was entered on the Runbook Lab signup form. ${esc(address)}</p>
</body></html>`;
  const text = `Hi,\n\nYou (or someone using your address) asked for the free Runbook Lab DevOps secure-defaults pack by email. Please confirm your address:\n\n${link}\n\nThe link works for 3 days. If you did not ask for this, ignore this email. You will not be added to the list and I will not email you again.\n\nAbdelrhman\nRunbook Lab\n${SITE}\n\n--\nYou received this one email because this address was entered on the Runbook Lab signup form.\n${address}\n`;
  return { html, text };
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST' } });
  const origin = request.headers.get('origin');
  if (origin && origin !== SITE && !/^http:\/\/localhost(:\d+)?$/.test(origin)) return page(403, 'Not allowed', 'This form only works from runbook-lab.pages.dev.');
  let email = '', consent = '', hp = '';
  const ct = request.headers.get('content-type') || '';
  try {
    if (ct.includes('application/json')) {
      const j = await request.json();
      email = String(j.email || ''); consent = String(j.consent || ''); hp = String(j.website || '');
    } else {
      const f = await request.formData();
      email = String(f.get('email') || ''); consent = String(f.get('consent') || ''); hp = String(f.get('website') || '');
    }
  } catch { return page(400, 'Something went wrong', 'The form could not be read. Please go back and try again.'); }
  email = email.trim().toLowerCase();
  if (hp) return redirect('/signup-check/'); // honeypot: pretend it worked
  if (email.length > 254 || !EMAIL_RE.test(email)) return page(400, 'Check the email address', 'That does not look like a valid email address. Please go back and try again.');
  if (consent !== 'yes') return page(400, 'Consent needed', 'Please tick the consent box so I know you want the emails. Go back and try again.');
  if (!env.BREVO_API_KEY || !env.UNSUB_SECRET) { console.log('subscribe: secrets missing'); return page(500, 'Signup is unavailable', 'Signup is temporarily unavailable. You can grab the free pack on Polar instead.'); }
  try {
    const address = await postalAddress(env);
    const expires = Date.now() + CONFIRM_TTL_MS;
    const link = `${SITE}/api/confirm?e=${b64url(email)}&x=${expires}&t=${await confirmToken(env.UNSUB_SECRET, email, expires)}`;
    const { html, text } = confirmEmail(link, address);
    await brevo(env, 'POST', '/smtp/email', {
      sender: SENDER,
      replyTo: { email: SENDER.email, name: 'Abdelrhman' },
      to: [{ email }],
      subject: 'Confirm your email for the free DevOps pack',
      htmlContent: html,
      textContent: text,
      tags: ['double-opt-in'],
    });
  } catch (e) {
    console.log(`subscribe: ${String(e.message).replace(/[^\s@]+@[^\s@]+/g, '<email>')}`);
    return page(502, 'Signup failed', 'I could not send the confirmation email just now. Please try again in a few minutes, or grab the free pack on Polar.');
  }
  return redirect('/signup-check/');
}
