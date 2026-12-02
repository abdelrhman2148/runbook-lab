# DevOps content + free tools site (working name: Runbook Lab)

Static Astro site. Everything is built, nothing is deployed. Read `PLAN.md` first.

```
site/            Astro project (pages, posts in src/content/posts, tools, config)
tested-tools/    The scripts that PRODUCED every output quoted in the posts (setup.sh installs pinned tools)
keywords.csv     Topic backlog for the weekly routine
PLAN.md          Hosting, routine, indexing, quality rules, metrics, decisions
```

Preview locally:

```bash
cd site && npm install && npm run build && python3 -m http.server 4321 -d dist   # open http://localhost:4321
# or: npm run dev
```

Useful commands (in `site/`): `npm test` (39 unit tests for the three tools), `python3 scripts/sync_evidence.py`
(copies tested scripts+outputs into public/evidence), `python3 scripts/prepublish_check.py [--prod]` (publish gate).

Re-run a post's tests: `cd tested-tools && ./setup.sh && (cd tf-moved && ./run.sh)` (same for `gha-actionlint`, `bicep-optional`).
