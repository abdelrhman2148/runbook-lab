// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// SITE_URL is set at deploy time (Cloudflare Pages / GitHub Pages / Netlify URL or custom domain).
// The fallback is a harmless placeholder so local builds work.
const site = process.env.SITE_URL || 'https://runbook-lab.pages.dev';

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [sitemap()],
});
