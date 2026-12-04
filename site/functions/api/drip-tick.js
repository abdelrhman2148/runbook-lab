// GET/POST /api/drip-tick: sends whichever welcome-series emails are due (see _lib/drip.js).
// Called every 3 minutes by the cron Worker in site/drip-worker. It takes no input and returns no data, and the work is
// idempotent (each contact is claimed before a send), so it needs no secret. A short throttle keeps it from being hammered.
import { run } from '../_lib/drip.js';

let lastRun = 0;
const plain = (status, text) => new Response(text, { status, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'POST') return plain(405, 'Method Not Allowed');
  if (!env.BREVO_API_KEY || !env.UNSUB_SECRET) return plain(500, 'not configured');
  const now = Date.now();
  if (now - lastRun < 45000) return plain(200, 'throttled');
  lastRun = now;
  try {
    const sent = await run(env, now);
    if (sent.length) console.log(`drip: sent ${sent.map((x) => x.sent).join(',')}`);
    return plain(200, `ok ${sent.length}`);
  } catch (e) {
    console.log(`drip: run failed: ${String(e.message).replace(/[^\s@]+@[^\s@]+/g, '<email>')}`);
    return plain(500, 'error');
  }
}
