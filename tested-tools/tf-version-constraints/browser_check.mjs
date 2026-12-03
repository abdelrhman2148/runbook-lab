// Headless Chromium smoke test of the built page (site/dist served locally).
// Usage: BASE=http://127.0.0.1:4399 PW_DIR=/path/to/node_modules node browser_check.mjs
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:4399';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const r = await page.goto(BASE + '/tools/terraform-version-constraint-checker/', { waitUntil: 'networkidle' });
console.log('HTTP', r.status());
const show = async (label) => {
  const out = (await page.locator('#out').innerText()).replace(/\n+/g, ' | ');
  const err = await page.locator('#err').innerText();
  console.log(`--- ${label}\nout: ${out}\nerr: ${err}`);
};
await show('default (provider, ~> 1)');
for (const b of await page.locator('button.ex').all()) { const t = await b.innerText(); await b.click(); await show('example: ' + t); }
await page.fill('#c', '>= 1.0,'); await show('typed: >= 1.0, (provider)');
console.log('console errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
