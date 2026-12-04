import { EMAILS } from './drip-emails.js';
import { SITE, LIST_ID, SENDER, esc, b64url, unsubToken, brevo, postalAddress } from './common.js';

const DAY = 86400000;
const DELAY_DAYS = { 2: 3, 3: 7 }; // email N goes out this many days after email 1
const MAX_PER_RUN = 8; // keeps one run well under the 50-subrequest limit

const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');

const WHY = 'You are getting this because you signed up for the free pack at runbook-lab.pages.dev and confirmed your address.';
function render(n, unsubUrl, address) {
  const { subject, blocks } = EMAILS[n];
  const body = blocks.slice(0, -3);
  const sig = blocks.slice(-3); // name, site name, url
  const html =
    body.map((b) => (typeof b === 'string' ? `<p style="margin:0 0 14px">${linkify(b)}</p>` : `<ul style="margin:0 0 14px;padding-left:20px">${b.ul.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`)).join('') +
    `<p style="margin:16px 0 0">${esc(sig[0])}<br>${esc(sig[1])}<br><a href="${sig[2]}">${esc(sig[2])}</a></p>`;
  const fullHtml = `<!doctype html><html><body style="font-family:system-ui,Segoe UI,Arial,sans-serif;line-height:1.55;color:#1a1a1a;max-width:560px;margin:0 auto;padding:16px">${html}<hr style="border:0;border-top:1px solid #ddd;margin:28px 0 12px"><p style="font-size:12px;color:#666;margin:0">${WHY}<br><a href="${unsubUrl}">Unsubscribe</a><br>${esc(address)}</p></body></html>`;
  const text =
    body.map((b) => (typeof b === 'string' ? b : b.ul.map((x) => '- ' + x).join('\n'))).join('\n\n') +
    `\n\n${sig.join('\n')}\n\n--\n${WHY}\nUnsubscribe: ${unsubUrl}\n${address}\n`;
  return { subject, html: fullHtml, text };
}

async function sendEmail(env, email, n, address) {
  const unsubUrl = `${SITE}/api/unsubscribe?e=${b64url(email)}&t=${await unsubToken(env.UNSUB_SECRET, email)}`;
  const { subject, html, text } = render(n, unsubUrl, address);
  return brevo(env, 'POST', '/smtp/email', {
    sender: SENDER,
    replyTo: { email: SENDER.email, name: 'Abdelrhman' },
    to: [{ email }],
    subject,
    htmlContent: html,
    textContent: text,
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    tags: ['welcome-series', `welcome-${n}`],
  });
}

export async function run(env, now = Date.now()) {
  const since = new Date(now - 10 * DAY).toISOString();
  const r = await brevo(env, 'GET', `/contacts/lists/${LIST_ID}/contacts?limit=500&sort=desc&modifiedSince=${encodeURIComponent(since)}`);
  const out = [];
  let actions = 0;
  let address = null; // read once per run, only when something is due
  for (const c of r?.contacts || []) {
    if (actions >= MAX_PER_RUN) break;
    if (c.emailBlacklisted) continue;
    const email = String(c.email || '').toLowerCase();
    if (!email) continue;
    const attrs = c.attributes || {};
    const stage = Number(attrs.DRIP_STAGE || 0);
    const start = Date.parse(attrs.DRIP_START || '');
    let next = 0;
    if (stage === 0) next = 1;
    else if (stage === 1 && start && now >= start + DELAY_DAYS[2] * DAY) next = 2;
    else if (stage === 2 && start && now >= start + DELAY_DAYS[3] * DAY) next = 3;
    if (!next) continue;
    actions++;
    // Claim first, so a failed update cannot cause a double send; undo the claim if the send fails.
    const claim = { attributes: { DRIP_STAGE: next, ...(next === 1 ? { DRIP_START: new Date(now).toISOString() } : {}) } };
    try {
      await brevo(env, 'PUT', '/contacts/' + encodeURIComponent(email), claim);
      try {
        address = address || (await postalAddress(env));
        await sendEmail(env, email, next, address);
        out.push({ email, sent: next });
      } catch (e) {
        await brevo(env, 'PUT', '/contacts/' + encodeURIComponent(email), { attributes: { DRIP_STAGE: next - 1 } }).catch(() => {});
        throw e;
      }
    } catch (e) {
      console.log(`drip: failed stage ${next}: ${String(e.message).replace(/[^\s@]+@[^\s@]+/g, '<email>')}`);
    }
  }
  return out;
}
