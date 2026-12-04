// Cron trigger only: pings the site's /api/drip-tick function every 3 minutes. No secrets live in this Worker.
const TICK_URL = 'https://runbook-lab.pages.dev/api/drip-tick';
export default {
  async scheduled(_event, _env, ctx) {
    ctx.waitUntil(
      fetch(TICK_URL, { method: 'POST' }).then(async (r) => {
        if (!r.ok) console.log(`drip-tick status ${r.status}`);
      })
    );
  },
  async fetch() {
    return new Response('runbook-lab-drip: cron worker', { status: 404 });
  },
};
