# PLAN: tested DevOps content + free tools site

Status 2026-12-02: site built and previewable. Owner decisions applied (see §10). Hosting: Cloudflare Pages free, live at https://runbook-lab.pages.dev. Public GitHub repo `abdelrhman2148/runbook-lab` planned (see §4). No money spent.
Owner steps are marked **[OWNER]**.

## 1. What exists

| Item | Where |
|---|---|
| Astro 7 static site (sitemap, RSS, robots, canonical, OpenGraph, JSON-LD) | `site/` |
| 3 launch posts, each with a "How this was tested" box and raw outputs | `site/src/content/posts/` + `tested-tools/` |
| 3 browser tools (no server, no tracking), 39 unit tests | `site/src/pages/tools/`, `site/src/lib/`, `site/tests/` |
| About, Affiliate disclosure, Privacy, 404 | `site/src/pages/` |
| Affiliate placeholders (empty, disabled) | `site/src/config/affiliates.ts` |
| Keyword backlog (24 topics, testable-or-blocked flag) | `keywords.csv` |
| Publish gate script | `site/scripts/prepublish_check.py` |

Preview: `cd site && npm install && npm run build && python3 -m http.server 4321 -d dist`.

## 2. Name: **Runbook Lab** (decided)

One string in `site/src/config/site.ts`. Alternatives considered: Proof of Ops, Dry Run Notes. Trademark and social handles were not checked. `*.pages.dev` answers DNS for any name (wildcard), so the exact subdomain is only known when the Pages project is created; use the URL that `wrangler` prints.

## 3. Hosting (free, no domain purchase)

**Default: Cloudflare Pages (free), `https://<project>.pages.dev`.**
- Free plan facts I checked in Cloudflare's docs (Dec 2026): 500 builds/month, 1 concurrent build, 20,000 files/site, 25 MiB/file, static requests and bandwidth free and unlimited, unlimited preview deployments. This site is ~60 files.
- Git push → build → live, plus a preview URL per branch (used for the approval step in §5).
- Deploys are done by **`site/scripts/deploy.sh`** (direct upload with `wrangler pages deploy dist --project-name runbook-lab`), not by Cloudflare's Git integration, so the same script runs from the weekly routine. Credentials are read from two git-ignored files outside the repo; they are never printed or committed. 500 builds/month does not apply to direct uploads the same way, but the routine deploys at most a few times a week anyway.
- `SITE_URL` must match the real `*.pages.dev` URL (canonical, sitemap, RSS). If Cloudflare adds a suffix to the project name, set `SITE_URL` in `deploy.sh`'s environment and redeploy.

Fallbacks:
- **Netlify free**: now credit-based: 300 credits/month hard limit, deploys cost 15 credits each, bandwidth 20 credits/GB, and when credits run out **all sites on the account pause**. OK for a small site, but a traffic spike takes the site down.
- **GitHub Pages**: works technically (1 GB site, 100 GB/month soft bandwidth) but GitHub's Pages terms say it may not be used to run an online business or e-commerce. An affiliate site is a gray area. I would **not** use it as the primary host.

Custom domain: optional, about $10/year **[OWNER, later]**. Reasons to buy one: affiliate programs review "channel quality" and a free subdomain can look weaker (DigitalOcean can reject at its discretion, and its terms ask you to list the domains you own); a domain you own can move hosts without losing rankings. Not needed to start. When bought, set `SITE_URL`, keep a 301 from the old pages.dev URL (Cloudflare redirect rule), and add the domain as a Search Console property.

## 4. Launch checklist

1. Done: decisions in §10; contact email and byline set in `site/src/config/site.ts`.
2. Pending: public GitHub repo `abdelrhman2148/runbook-lab` with the site and test scripts (no secrets; `.privacy-terms` and `.deploy.env` stay local). Needs an empty repo to exist and push credentials.
3. Done: Cloudflare Pages project `runbook-lab` (direct upload, free) and a Pages-Write-only API token saved outside the repo; `site/scripts/deploy.sh` has deployed once.
4. Run `SITE_URL=<real url> python3 site/scripts/prepublish_check.py --prod` (must say OK), then deploy.
5. **[OWNER]** Search Console (§6) and, later, affiliate applications (§7). Both need his Google/CJ logins and tax details.

## 5. Weekly publishing routine (design; not yet scheduled)

Cadence: **1 post/week** (max 2). Quality rules in §8 beat volume. The owner does **not** approve each post; the gate below is the approval. A routine slot is created once the first deploy has succeeded.

| Step | What the bot does | Output |
|---|---|---|
| 1. Pick | Read `keywords.csv`; take the highest-priority `queued` row with `testable_on_box_today = yes`. After launch, prefer queries that already show impressions in Search Console (owner exports or grants access) and "page 2" queries. Blocked rows stay blocked until the dependency exists. | topic + one-sentence reader question |
| 2. Research | Read the official docs and release notes for the exact version used; note anything that changed recently. No copying; no SERP-rewriting. Check top results: if an official doc fully answers it in one screen, change the angle (failure modes, gotchas, CI wiring) or drop it. | notes with source URLs |
| 3. TEST | Create `tested-tools/<slug>/run.sh` that (a) records versions, (b) runs a **failing case and a passing case**, (c) saves every output in `recorded/`. The script must re-run from scratch (`setup.sh` pins tools). If something cannot run on the box (real cloud, Docker), the post says so in `notTested`, or the topic is skipped. | `recorded/*.txt` |
| 4. Write | Draft from the recorded files only. Every quoted output is copy-pasted from `recorded/` (trimming marked with "trimmed"). Fill `tested:` front matter (date, environment, versions, evidence folder, notTested). Add the specific gotcha found while testing. | `src/content/posts/<slug>.md` (`draft: true`) |
| 5. Self-check | `python3 scripts/prepublish_check.py`, `npm test`, `npm run build`, then the §8 checklist (written into the PR description). | green build |
| 6. Publish | If **every** item of the auto-publish gate (§5.1) passes: commit to `main`, push, run `site/scripts/deploy.sh`, verify the live URL returns 200 and appears in the sitemap. If any item fails: leave the post `draft: true`, push to branch `draft/<slug>`, and tell the owner what failed. | production deploy |
| 7. Notify search | Sitemap is automatic. Owner (or the bot via his signed-in browser, if he allows) uses Search Console URL Inspection → Request Indexing for the new URL (limited per day; Google's Indexing API is only for job/livestream pages, so don't use it). | indexed in days to weeks |
| 8. Monthly refresh | Re-run each post's `run.sh` with the latest tool versions. If output changed, update the post, add an "Updated" date and a short changelog line. | `updatedDate` bumps |

No auto-posting to Reddit, Dev.to, HN or social: their rules often ban AI-written posts. The owner may share a post himself.

### 5.1 Auto-publish gate checklist (all must be true, otherwise do not publish)

The routine writes this checklist with a result per line into the commit message. One failure means no publish.

- [ ] **Evidence on the box:** `tested-tools/<slug>/run.sh` exists, was run in this routine run (not copied from an earlier run), exited cleanly, and `recorded/` holds the outputs for both a failing and a passing case, plus a versions file.
- [ ] **Every output in the post is copied from `recorded/`**, nothing typed from memory. Spot-check: pick 3 output blocks and grep them in `recorded/`.
- [ ] **Front matter complete:** `tested.date/environment/versions/evidence/notTested` filled; `notTested` is specific (not "none").
- [ ] `python3 site/scripts/prepublish_check.py --prod` prints OK (this also scans the repo for secrets and private terms), `npm test` passes, `npm run build` succeeds.
- [ ] **Original finding:** the post states at least one gotcha or failure mode found while testing that is not plainly in the official docs. If not, drop the post.
- [ ] **No duplicate topic:** no existing post targets the same query (grep titles, tags, `keywords.csv`).
- [ ] **No invented experience:** no anecdotes, benchmarks, production claims or personal opinions the owner has not supplied.
- [ ] **No affiliate claims unless he actually uses the product:** `affiliates:` stays empty for a post unless (a) the program is approved and enabled in `affiliates.ts`, **and** (b) the post's tests really ran on that product with the owner's own account (a `used_by_owner: true` note in the post's test folder, written only after the owner confirms). Never write "I use/recommend X" for anything untested. No coupon/discount/"free" framing.
- [ ] **Matching CTA from `site/src/data/products.ts`:** the post's front matter has `products: [...]` (first id = the best topical match, plus the free pack when it fits; max 3), or `ctaNone: "<reason>"` when nothing honestly fits. Match table below. The CTA is rendered automatically after the post body. Never paste product text into the post body, never link a product that does not match the topic, and keep the "my own products" label.
- [ ] **CTA honesty:** no ratings, testimonials, sales numbers, "limited time" or countdowns; the `tested`/`notTested` lines in `products.ts` stay true; prices in `products.ts` match the live listing; no claim that anything was applied to a real cloud or run on a real runner unless it was.
- [ ] **Within caps:** ≤ 2 posts this week, ≤ 8 this month, no post sharing 80%+ of its text with another post.
- [ ] **Safety:** no personal data about the owner beyond name/role/contact email set in `site.ts`; no country, employer, home paths, tokens or internal URLs (the check enforces this).
- [ ] **Post-deploy:** live URL returns 200, canonical points to itself, URL is in `sitemap-0.xml`, RSS contains it.

If three consecutive runs fail the gate, or a Search Console manual action appears, the routine pauses and reports.


### 5.2 Own-product CTAs (traffic to the owner's live products)

Products live in `site/src/data/products.ts` (one entry per product: url, price, summary, tested, notTested, topics). Every post and tool page renders `<ProductCta ids=[...]>` from front matter `products:`. The page `/tools-and-kits/` lists everything. All CTAs are labelled "my own products, not affiliate links"; `affiliates.ts` stays disabled.

| Post / tool topic | `products:` (first = main) |
|---|---|
| Terraform (state, modules, refactoring, testing) | `terraform-baseline-pack`, `secure-defaults-free`, `devops-template-kits-bundle` when two or more kit areas apply |
| GitHub Actions (workflows, CI, cron, OIDC, linting) | `gha-cicd-pack`, `secure-defaults-free` |
| Bicep / Azure (landing zone, networking, policy) | `bicep-landing-zone-starter`, `secure-defaults-free` |
| AWS or Azure network / subnet planning | `bicep-landing-zone-starter`, `terraform-baseline-pack` |
| DNS, SPF, DKIM, DMARC, MTA-STS, TLS, security headers, domain security | `apify-domain-security-audit` (Apify Actor, pay per use) |
| Anything else DevOps-general | `secure-defaults-free` if it genuinely fits, otherwise `ctaNone` with a reason |

`keywords.csv` has a `cta_products` column pre-filled for every queued topic. `prepublish_check.py` fails a post with no `products` and no `ctaNone`, or with an unknown product id, or if `products.ts` contains rating/testimonial/sales-number/urgency wording.
When a product changes (new version, new price, new test log), update `products.ts` first, rebuild and deploy; every CTA updates at once. When a new product goes live, add an entry and extend the table above.

Current tools with CTAs: subnet calculator (landing-zone + Terraform kits), cron checker (CI/CD pack + free pack), SPF/DMARC checker (Apify Actor), security headers checker (Apify Actor). The three launch posts each carry their matching kit plus the free pack. The four DNS/email-security guides (below) carry the Apify Actor plus the free pack.

### 5.3 DNS and email-security guides (published 2026-12-02 at the owner's request)

| Post | Evidence | Notes |
|---|---|---|
| `spf-too-many-dns-lookups-permerror-fix` | `tested-tools/spf-limit/` | Fixture zone + pyspf; live snapshot is point-in-time |
| `dmarc-p-none-to-reject-rollout-aggregate-reports` | `tested-tools/dmarc-rollout/` | Synthetic aggregate reports (labelled); covers RFC 9989 (`t=y`, `np`, `pct` removed) and legacy `pct` |
| `security-headers-cloudflare-pages-csp-hsts-tested` | `tested-tools/security-headers/` | This site now ships `public/_headers` (HSTS, CSP, XFO, Permissions-Policy); `vite.build.assetsInlineLimit: 0` keeps scripts external so CSP `script-src 'self'` works. **Re-run `tested-tools/security-headers/csp_check.mjs` after any template change that adds inline scripts or third-party resources.** |
| `dnssec-servfail-broken-chain-of-trust-doh-checks` | `tested-tools/dnssec-probe/` | DoH AD/CD test against a third-party broken test domain (may disappear); `dig` commands shown but not run |

Skipped: MTA-STS (`keywords.csv` id 27, `blocked-domain`): needs a custom domain the owner controls to publish and verify a real policy.

**Cap exception:** these four were published in one day because the owner asked for them explicitly. That exceeds the "max 2 posts per week" rule in 5.1, so the weekly routine should publish nothing new until at least 2026-12-09 and then return to the normal caps.

**DMARC standard changed:** RFC 9989 (May 2026) obsoletes RFC 7489 and removes `pct`, `rf`, `ri`. The SPF/DMARC checker and any DMARC wording follow RFC 9989 and note legacy behaviour.

## 6. Search Console and indexing steps

1. **[OWNER]** Open Google Search Console → Add property → **URL prefix** → the production URL (for `pages.dev` a Domain property is not possible; for a custom domain use a Domain property via DNS TXT).
2. Verify: easiest is the **HTML tag** method. Paste the token into `googleSiteVerification` in `site/src/config/site.ts`, push, then click Verify. (The HTML file method also works: drop the file in `site/public/`.)
3. Sitemaps → submit `sitemap-index.xml`. Check status "Success".
4. URL Inspection → the home page and each launch post → Request Indexing.
5. Bing Webmaster Tools → **Import from Google Search Console** (one click, no extra verification). Optionally IndexNow later.
6. Day 7/14/28: Pages report (Indexed vs "Discovered, currently not indexed"). New small sites often take weeks; "Discovered, not indexed" in week 1 is normal. Do not resubmit daily.
7. Internal links: each new post links to 2 older posts and the relevant tool; the home page lists the latest 3. Orphans are not indexed.

### 6.1 Indexing status (checked 2026-12-02)

- `robots.txt` allows everything and points to `sitemap-index.xml`; the index lists `sitemap-0.xml` with all 18 pages (home, about, posts index, 7 guides, 4 tools, tools index, Tools & kits, privacy, affiliate disclosure). `/sitemap.xml` now 301-redirects to the index (`public/_redirects`).
- Google Search Console: the HTML verification tag is live on the home page (token in `site/src/config/site.ts`). I could not see inside Search Console, so whether the property is verified and `sitemap-index.xml` was submitted is **unconfirmed**. **[OWNER, browser]** open Search Console, check Settings > Ownership verification, then Sitemaps: submit `sitemap-index.xml` if missing, then URL Inspection > Request Indexing for the 7 guides and the 4 tool pages.
- Bing: **[OWNER, browser]** Bing Webmaster Tools > Import from Google Search Console, which needs no extra verification.
- IndexNow (Bing, Yandex and others; Google does not use it): key file `site/public/<key>.txt` (32 hex characters, public by design), `site/scripts/indexnow.py`, called at the end of `scripts/deploy.sh`. It posts only new or changed pages (page hash kept in git-ignored `site/.indexnow-state.json`; `--all` forces everything) and never fails a deploy. First ping on 2026-12-02: 18 URLs, HTTP 202 (accepted; key validation is asynchronous).

## 7. Affiliates (placeholders now; real links later)

Everything lives in `site/src/config/affiliates.ts`: `url: ''`, `enabled: false`. While disabled nothing renders, the disclosure page says "none yet", and the prepublish check fails if something is enabled without an `https://` URL. To enable: paste the URL, set `enabled: true`, add the id to a post's `affiliates:` front matter (renders a labelled "Where to run this" box with `rel="sponsored nofollow noopener"`). I deliberately did **not** add inline links in body text.

| Program | Terms I verified (Dec 2026) | What to do **[OWNER]** | Rules that affect content |
|---|---|---|---|
| **DigitalOcean** | Public page says apply via CJ. DigitalOcean's current terms (Dec 2025) are hosted on Awin, so confirm which network is live when you apply. 10% of referred spend for 12 months (from my earlier research). Applications reviewed on "channel quality" at DO's discretion; unanswered after 30 days = rejected; you must list the sites/domains you own. | Apply after launch and **after ≥6 posts are live**; use the production URL; consider a custom domain first. Tax forms + Payoneer or direct deposit are yours. | Not allowed: coupon/deal content, targeting "DigitalOcean coupon" queries, "AI-generated output designed to capture DigitalOcean's branded traffic", presenting DO as "cheap" or "free". If a post says you used DO you must be able to show actual use. Comparisons/branded traffic may earn reduced commission. |
| **Cloudways** | Joined from inside a Cloudways account (profile review ~24 h per its help center). Commission slab or hybrid ($30 + 7%); referral counts only after two paid invoices; $250 payout minimum (per a third-party review). Cloudways links its affiliate policy to DigitalOcean's agreement, so the same rules apply. | Create a Cloudways account first, then the affiliate profile. | Same as above, plus don't bid on brand keywords. |

Content that fits honestly: posts where the reader needs a VM or managed host (deploy with Terraform + Caddy on a DO Droplet; self-host a runner). Those topics are `blocked-account` in `keywords.csv` until you have a DO account to test on a real droplet. **No affiliate post is published unless it was actually run on that service.** The hours to test it are yours or covered by free credits.

Realism: with ~0 traffic at launch, earning needs search rankings, which take months. Expect nothing in months 1-2.

## 8. Quality rules (avoid Google's scaled-content / AI-spam penalties)

Google allows AI-assisted content but treats **many pages with little added value** as spam (spam policies, scaled content abuse; the Aug 2026 spam update hit programmatic and AI-page sites hard in the research file). Rules the bot must follow; the PR checklist repeats them:

1. **Only tested content.** Every command and output in a post comes from `recorded/`. No invented outputs, versions, errors, benchmarks, or personal anecdotes ("in production I saw..." is never allowed unless the owner supplies it).
2. **Say what was not tested** (front matter `notTested`, rendered in the box). Honest scope beats breadth.
3. **Original angle:** a post must contain at least one finding that official docs don't say plainly (a failure mode, a gotcha, a verified comparison). If research finds only a docs rewrite, don't publish.
4. **No mass pages.** No programmatic city/provider/error-code pages, no templated "X vs Y" grids, no doorway pages, no thin tag pages. Hard cap: **8 posts/month**; no more than 2 per week. Prefer updating an old post to adding a near-duplicate.
5. **One topic, one URL** (no cannibalization). Before writing, grep existing posts; extend instead of duplicating.
6. **Real author, real date, real updates.** Byline = the owner after he approved; `updatedDate` only when content actually changed.
7. **Disclose** affiliate links and AI assistance (the About page does). No hidden links, no cloaking, no fake reviews, no "best X" lists of tools never used.
8. **No claims the evidence can't support** ("fastest", "production-ready", "secure"). Security posts say what was checked.
9. **Tools stay useful and original:** no thin copies of generic calculators; each tool needs a differentiator (current ones: cloud-reserved IPs; GitHub-specific cron warnings).
10. **Readable pages:** answer in the first screen, no keyword stuffing, no AI filler intros, no fake FAQ schema. JSON-LD is only `TechArticle`/`BreadcrumbList`/`WebSite`/`Person`/`WebApplication`, all true to the page.
11. **Don't buy links, do comment spam, or sock-puppet.** Backlinks come from sharing by the owner and people finding the tools.
12. **Sensitive claims:** a licence/pricing/legal statement needs a source link and a date.

## 9. Metrics and cut rules

Measure in Search Console (clicks, impressions, indexed pages, top queries) and the affiliate dashboards. No analytics script is installed (privacy page says so); Cloudflare's built-in Web Analytics can be added later if you want visit counts (update the privacy page then).

| Checkpoint | Pass | If it fails |
|---|---|---|
| Day 21 after launch | ≥ 4 of 5 content/tool URLs indexed | Stop new posts. Check robots/sitemap/canonical, add internal links, request indexing again, fix any "crawled, not indexed" quality signals. |
| Month 3 | ≥ 10 posts, ≥ 1,500 impressions/month, ≥ 40 clicks/month | Pause new posts for 4 weeks; rewrite titles/meta of the best-impression pages; double down on queries that show impressions. |
| Month 6 | ≥ 500 clicks/month and one affiliate program approved (Cloudways is the easier one) | If < 150 clicks/month: switch to maintenance (monthly refresh only), move effort to the Apify actors / services lane. |
| Month 12 | ≥ 3,000 clicks/month; first affiliate commissions | If still < 500 clicks/month: archive the content lane; keep the free tools. |

Other rules:
- **Hard stop** on any Search Console manual action or sudden indexed-page collapse: no new posts until the cause is understood.
- **Time budget:** owner ≈ 0 hours/week by default; he can skim the weekly commit. If a post ever needs correcting, cut cadence and tighten the gate.
- **Cost budget:** $0 until Month 6; a domain (~$10/yr) only after the first checkpoint passes or if an affiliate program demands it.
- Research expectation (from the earlier research file): $0-10 at month 3, $0-100 at month 6, $100-600 at month 12 at best. Plan on this being a slow side lane, not a path to $1,000/month alone.

## 10. Owner decisions (recorded 2026-12-02)

1. Brand: **Runbook Lab**.
2. Byline: **Abdelrhman Fikri, DevOps Engineer**. No country, employer or other personal details anywhere on the site or in the repo.
3. About page keeps the line that drafting and test runs are AI-assisted and every command and result comes from a real run.
4. Public contact email: **abdelrhmanfikri182017@gmail.com** (shown on About, Privacy and Disclosure pages and in the public repo).
5. Hosting: Cloudflare Pages free, deployed by `site/scripts/deploy.sh`.
6. **No per-post approval.** Posts publish automatically after the §5.1 gate. The owner can still read the repo and revert any commit.
7. Still open: custom domain (about $10/yr, later); creating DigitalOcean/Cloudways accounts so affiliate topics can be genuinely tested; whether to allow a rootless container runtime on the box (Docker topics stay blocked until then).

## 11. Limits of what was tested for the launch kit

- Terraform: real `init/plan/apply` with the `local` provider only. Mechanics are provider-independent, but no cloud was touched.
- Actionlint: static checks only; the workflows were never run on GitHub.
- Bicep: compile and lint only; no deployment, no `what-if`.
- Tools: 25 unit tests plus a headless-browser smoke test (Chromium via Playwright, outside the repo) that loaded both pages, ran sample inputs and error cases, and saw no console errors. No cross-browser or mobile testing.
- "Low competition" for the three keywords is **my judgment** from the shape of the queries (specific error/behaviour + tool + version feature), not measured volume or difficulty. Search Console data after launch is the only real check; the plan's checkpoints exist for that reason.
