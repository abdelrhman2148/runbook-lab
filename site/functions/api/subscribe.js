// POST /api/subscribe: double opt-in signup for the Runbook Lab list on Brevo.
// Secrets (Pages secret, never in the repo or the browser): BREVO_API_KEY.
// Non-secret ids are constants below. The browser form posts here; this function calls Brevo.
const SITE = 'https://runbook-lab.pages.dev';
const LIST_ID = 3; // "Runbook Lab readers"
const DOI_TEMPLATE_ID = 1; // "Runbook Lab double opt-in confirmation"

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;
const redirect = (path) => new Response(null, { status: 303, headers: { location: SITE + path, 'cache-control': 'no-store' } });
const page = (status, title, msg) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>${title}</h1><p>${msg}</p><p><a href="/">Back to the site</a></p>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-frame-options': 'DENY' } }
  );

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
  if (!env.BREVO_API_KEY) { console.log('subscribe: BREVO_API_KEY missing'); return page(500, 'Signup is unavailable', 'Signup is temporarily unavailable. You can grab the free pack on Polar instead.'); }
  const res = await fetch('https://api.brevo.com/v3/contacts/doubleOptinConfirmation', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      email,
      includeListIds: [LIST_ID],
      templateId: DOI_TEMPLATE_ID,
      redirectionUrl: SITE + '/signup-confirmed/',
      attributes: { OPT_IN: true },
    }),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).slice(0, 200).replace(/\s+/g, ' '); } catch {}
    console.log(`subscribe: brevo status=${res.status} ${detail}`);
    // A contact who is already on the list is not an error for the visitor.
    if (res.status === 400 && /already exist|duplicate/i.test(detail)) return redirect('/signup-check/');
    return page(502, 'Signup failed', 'I could not start the signup just now. Please try again in a few minutes, or grab the free pack on Polar.');
  }
  return redirect('/signup-check/');
}
