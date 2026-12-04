import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../functions/_lib/drip.js';

type Call = { method: string; path: string; body: any };
function mockBrevo(contacts: any[]) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: any) => {
    const path = String(url).replace('https://api.brevo.com/v3', '');
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ method: init?.method || 'GET', path, body });
    const ok = (j: any) => new Response(JSON.stringify(j), { status: 200 });
    if (path.startsWith('/contacts/lists/3/contacts')) return ok({ contacts });
    if (path === '/account') return ok({ companyName: 'Runbook Lab', address: { street: '1 Test St', city: 'Testville', zipCode: '00000', country: 'Nowhere' } });
    return ok({});
  }) as any;
  return calls;
}
const env = { BREVO_API_KEY: 'k', UNSUB_SECRET: 's' };
const DAY = 86400000;
const now = Date.parse('2026-12-10T12:00:00Z');
const sends = (calls: Call[]) => calls.filter((c) => c.path === '/smtp/email');

test('new contact gets email 1 with footer, unsubscribe link and headers', async () => {
  const calls = mockBrevo([{ email: 'A@Example.com', emailBlacklisted: false, attributes: {} }]);
  const out = await run(env, now);
  assert.deepEqual(out, [{ email: 'a@example.com', sent: 1 }]);
  const s = sends(calls);
  assert.equal(s.length, 1);
  assert.match(s[0].body.subject, /free DevOps secure-defaults pack/);
  assert.match(s[0].body.htmlContent, /api\/unsubscribe\?e=[^&"]+&t=[0-9a-f]{64}/);
  assert.match(s[0].body.htmlContent, /1 Test St, Testville, 00000, Nowhere/);
  assert.match(s[0].body.textContent, /Unsubscribe: https:\/\/runbook-lab\.pages\.dev\/api\/unsubscribe/);
  assert.match(s[0].body.headers['List-Unsubscribe'], /^<https:\/\/runbook-lab\.pages\.dev\/api\/unsubscribe/);
  assert.equal(s[0].body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const claim = calls.find((c) => c.method === 'PUT');
  assert.equal(claim!.body.attributes.DRIP_STAGE, 1);
  assert.ok(claim!.body.attributes.DRIP_START);
});

test('email 2 only after 3 days, email 3 only after 7 days', async () => {
  const t1 = new Date(now - 2 * DAY).toISOString();
  let calls = mockBrevo([{ email: 'b@example.com', attributes: { DRIP_STAGE: 1, DRIP_START: t1 } }]);
  assert.deepEqual(await run(env, now), []);
  assert.equal(sends(calls).length, 0);
  calls = mockBrevo([{ email: 'b@example.com', attributes: { DRIP_STAGE: 1, DRIP_START: new Date(now - 3 * DAY).toISOString() } }]);
  assert.deepEqual(await run(env, now), [{ email: 'b@example.com', sent: 2 }]);
  assert.match(sends(calls)[0].body.subject, /pin a GitHub Action/);
  calls = mockBrevo([{ email: 'b@example.com', attributes: { DRIP_STAGE: 2, DRIP_START: new Date(now - 6 * DAY).toISOString() } }]);
  assert.deepEqual(await run(env, now), []);
  calls = mockBrevo([{ email: 'b@example.com', attributes: { DRIP_STAGE: 2, DRIP_START: new Date(now - 7 * DAY).toISOString() } }]);
  assert.deepEqual(await run(env, now), [{ email: 'b@example.com', sent: 3 }]);
  const html = sends(calls)[0].body.htmlContent;
  assert.match(html, /aks-upgrade-readiness-pack/);
  assert.match(html, /gumroad\.com\/l\/tfikh/);
});

test('unsubscribed contacts and finished contacts get nothing', async () => {
  const calls = mockBrevo([
    { email: 'c@example.com', emailBlacklisted: true, attributes: {} },
    { email: 'd@example.com', attributes: { DRIP_STAGE: 3, DRIP_START: new Date(now - 30 * DAY).toISOString() } },
  ]);
  assert.deepEqual(await run(env, now), []);
  assert.equal(sends(calls).length, 0);
});

test('a failed send undoes the claim and does not advance the contact', async () => {
  const calls = mockBrevo([{ email: 'e@example.com', attributes: {} }]);
  const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => {
    if (String(url).endsWith('/smtp/email')) { calls.push({ method: 'POST', path: '/smtp/email', body: null }); return new Response('{"message":"nope"}', { status: 400 }); }
    return orig(url, init);
  }) as any;
  assert.deepEqual(await run(env, now), []);
  const puts = calls.filter((c) => c.method === 'PUT');
  assert.equal(puts.at(-1)!.body.attributes.DRIP_STAGE, 0);
});

test('the legal footer is required: no postal address means no send', async () => {
  const calls = mockBrevo([{ email: 'f@example.com', attributes: {} }]);
  const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: any) => (String(url).endsWith('/account') ? new Response('{"address":{}}', { status: 200 }) : orig(url, init))) as any;
  assert.deepEqual(await run(env, now), []);
  assert.equal(sends(calls).length, 0);
});
