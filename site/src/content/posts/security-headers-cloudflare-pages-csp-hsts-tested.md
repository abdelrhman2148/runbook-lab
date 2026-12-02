---
title: "Security headers on Cloudflare Pages: tested CSP and HSTS"
description: "Add HSTS, CSP and clickjacking headers to a static site with a _headers file, then prove in headless Chromium that nothing broke. Real before and after headers included."
pubDate: 2026-12-02
tags: [security-headers, csp, cloudflare-pages]
products: [apify-domain-security-audit, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox; a static Astro site on Cloudflare Pages (free plan, *.pages.dev hostname); headless Chromium through Playwright; headers read with curl"
  versions: ["Wrangler 4.170.0", "Playwright 1.65.2 (Chromium)", "Node 24", "curl", "this site's security-headers checker"]
  evidence: security-headers
  notTested: "A custom domain (only *.pages.dev was tested, so I do not know whether Cloudflare adds the same default headers there). Browsers other than Chromium. HSTS preload. CSP for sites that load third-party scripts, analytics or fonts. The final headers were verified on a preview deployment of the same build; production was checked with curl after release."
---

A static site is the easiest place to get security headers right, because the files and the policy live together. This guide adds five headers to a Cloudflare Pages site with one `_headers` file, shows the real before and after output, and uses a headless browser to check that the policy does not break any page. The site is this one (the site you are reading), so the numbers are real.

## What you get by default

First look at what Cloudflare Pages already sends. This is the live response for this site **before** I added anything (a `*.pages.dev` hostname, `curl -sI`):

```text
HTTP/2 200
content-type: text/html; charset=utf-8
access-control-allow-origin: *
cache-control: public, max-age=0, must-revalidate
referrer-policy: strict-origin-when-cross-origin
x-content-type-options: nosniff
server: cloudflare
```

Two useful headers (`referrer-policy`, `x-content-type-options`) were already there, so I did not add them. Missing: HSTS, CSP, clickjacking protection and Permissions-Policy. I only tested a `pages.dev` hostname, so check your own domain with `curl -sI` before assuming the same defaults.

You can paste any `curl -sI` output into the [HTTP security headers checker](/tools/security-headers-checker/) on this site. It runs in your browser and sends nothing. For the "before" response it reported:

```text
[warn] Strict-Transport-Security: Missing. ...
[warn] Content-Security-Policy: Missing. ...
[warn] X-Frame-Options: No clickjacking protection: neither X-Frame-Options nor CSP frame-ancestors. ...
[info] Permissions-Policy: Missing. ...
[ok] X-Content-Type-Options: nosniff.
[ok] Referrer-Policy: strict-origin-when-cross-origin.
```

## The `_headers` file

Put a file named `_headers` (no extension) in the folder that is deployed, which for Astro is `public/`. This is what I deployed:

```text
/*
  Strict-Transport-Security: max-age=15552000
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
```

What each line does:

- **HSTS** tells browsers to use HTTPS only for this host for 180 days (`15552000` seconds). Browsers ignore it when it arrives over plain HTTP, so it only matters on HTTPS responses. I deliberately left out `includeSubDomains` and `preload`: both are hard to undo, and a preload entry can take months to remove. Start with a short value (for example `max-age=300`), confirm nothing breaks, then raise it.
- **CSP** limits where content may load from. Here everything must come from the same origin, plugins are off (`object-src 'none'`), and the page may not be framed (`frame-ancestors 'none'`). `form-action 'self'` stops a hijacked form from posting elsewhere.
- **X-Frame-Options: DENY** is the older clickjacking header. Modern browsers use CSP `frame-ancestors` instead; I keep both for old browsers.
- **Permissions-Policy** switches off browser features this site never uses.

Limits worth knowing: `_headers` only applies to static assets; responses from Pages Functions set their own headers. Cloudflare documents size limits for the file, which I did not reach.

## The part that usually breaks: inline scripts

A strict `script-src 'self'` blocks inline `<script>` blocks, and a static site generator often emits them. Astro inlines small scripts into the HTML by default, and one of this site's tools used that. Instead of weakening the policy with `'unsafe-inline'`, I told the bundler never to inline scripts (`vite.build.assetsInlineLimit: 0` in `astro.config.mjs`), so every script is a separate file that `'self'` allows.

I could not avoid `style-src 'unsafe-inline'`: the code highlighter writes `style="..."` attributes on code blocks. That is a real trade-off: inline styles are a much smaller risk than inline scripts, but it is not a perfect policy. The checker above does not flag it, and I do not claim this CSP is hardened for every case.

## Prove it with a browser, not a guess

The reliable way to find CSP breakage is to load every page and read the console. `csp_check.mjs` (in the evidence folder) reads the sitemap, opens each page in headless Chromium, records messages that mention the Content Security Policy, and then uses each interactive tool to be sure its script still runs:

```text
ok   200 /
ok   200 /posts/
ok   200 /posts/spf-too-many-dns-lookups-permerror-fix/
...
ok   tool works: /tools/spf-dmarc-checker/
ok   tool works: /tools/security-headers-checker/
ok   tool works: /tools/github-actions-cron/
ok   tool works: /tools/subnet-calculator/

16 pages, 0 violation(s)/failure(s)
```

A test that cannot fail proves nothing, so there is also a **negative control**: a page with an inline script and an inline `onerror` handler, served under the same policy. Chromium refused both:

```text
inline script ran: false
violations seen: 2
 - Executing inline script violates the following Content Security Policy directive 'script-src 'self''. ...
 - Executing inline event handler violates the following Content Security Policy directive 'script-src 'self''. ...
```

I ran the page check twice: against `wrangler pages dev` locally, and against a preview deployment on Cloudflare (a non-production branch of the same project). Both gave 0 violations.

## After

The response from the preview deployment of the same build:

```text
strict-transport-security: max-age=15552000
content-security-policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; ...
permissions-policy: camera=(), microphone=(), geolocation=(), payment=()
referrer-policy: strict-origin-when-cross-origin
x-content-type-options: nosniff
x-frame-options: DENY
```

Because I did not set `referrer-policy` and `x-content-type-options` myself, there are no duplicate headers. If you set a header Cloudflare already adds, check with `curl -sI` how it is combined before shipping.

## A safe rollout for a site that is not this simple

If your site loads analytics, fonts, embeds or third-party scripts, do not start with an enforcing CSP:

1. Send the policy as `Content-Security-Policy-Report-Only` first. Chromium logs what it *would* block in the console, and you can add `report-uri` or `report-to` to collect violations.
2. Add each legitimate source to the right directive (`script-src`, `img-src`, `connect-src`...), not to `default-src`.
3. Switch to enforcing, and keep re-running a browser check after every template change.
4. Raise the HSTS `max-age` in steps (five minutes, a day, a week, six months).

## Check many domains at once

For one site the steps above are enough. If you manage a list of domains, my Apify Actor (linked below) reads the published security headers together with SPF, DMARC, DKIM, MTA-STS and TLS for a whole list in one run. It only reads public responses, and I have not tested it on lists in the thousands.

## Reproduce it

`run.sh before|after` in the evidence folder records the live headers with `curl -sI`, runs this site's checker over them, and optionally runs the Chromium check. The Chromium scripts need Playwright installed and `PW_DIR` pointing at it.

## Related

- Email is the other half of domain security: [DMARC rollout](/posts/dmarc-p-none-to-reject-rollout-aggregate-reports/) and [SPF lookup limit](/posts/spf-too-many-dns-lookups-permerror-fix/).
- HTTPS and DNS: [DNSSEC SERVFAIL test](/posts/dnssec-servfail-broken-chain-of-trust-doh-checks/).
- Another tested guide on this site: [GitHub Actions script injection and actionlint](/posts/github-actions-actionlint-pre-commit-script-injection/).
