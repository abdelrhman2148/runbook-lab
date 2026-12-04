#!/usr/bin/env python3
"""Gate before any git push to main. Fails (exit 1) on:
 - post without matching evidence folder / recorded outputs
 - placeholder contact email or affiliate URLs not https
 - an enabled affiliate with an empty URL
 - draft: true posts (just reports)
Run: python3 scripts/prepublish_check.py [--prod]   (--prod also fails on a placeholder contact email and a missing SITE_URL). Always scans for private terms/secrets."""
import re, sys, pathlib, os
R = pathlib.Path(__file__).resolve().parent.parent
prod = "--prod" in sys.argv
errs, notes = [], []
for md in sorted((R / "src/content/posts").glob("*.md")):
    t = md.read_text()
    fm = t.split("---")[1] if t.startswith("---") else ""
    if re.search(r"^draft:\s*true", fm, re.M):
        notes.append(f"{md.name}: draft (skipped)"); continue
    m = re.search(r"evidence:\s*(\S+)", fm)
    if not m: errs.append(f"{md.name}: no tested.evidence"); continue
    ev = R.parent / "tested-tools"  # evidence is synced from tested-tools; check synced copy
    pub = R / "public/evidence" / m.group(1)
    if not pub.exists() or not list(pub.glob("recorded/*")): errs.append(f"{md.name}: evidence folder '{m.group(1)}' missing or has no recorded outputs (run scripts/sync_evidence.py)")
    # Media: every /media/ file a post references must exist; markdown images need alt text; videos need a poster.
    for ref in set(re.findall(r"(/media/[A-Za-z0-9_./-]+)", t)):
        if not (R / "public" / ref.lstrip("/")).exists(): errs.append(f"{md.name}: media file {ref} does not exist in public/")
    if re.search(r"!\[\]\(", t): errs.append(f"{md.name}: image with empty alt text")
    for v in re.findall(r"<video\b[^>]*>", t):
        if "poster=" not in v: errs.append(f"{md.name}: <video> without poster=")
    if len(t.split()) < 500: errs.append(f"{md.name}: under 500 words, too thin")
    if not re.search(r"notTested:\s*\S", fm): errs.append(f"{md.name}: notTested empty")
    # Matching CTA: every post lists products from src/data/products.ts, or says why none fits (ctaNone).
    ids = set(re.findall(r"id:\s*'([^']+)'", (R / "src/data/products.ts").read_text()))
    pm = re.search(r"^products:\s*\[([^\]]*)\]", fm, re.M)
    plist = [x.strip() for x in pm.group(1).split(",") if x.strip()] if pm else []
    if not plist and not re.search(r"^ctaNone:\s*\S", fm, re.M): errs.append(f"{md.name}: no matching CTA (products: [...] or ctaNone: reason)")
    for x in plist:
        if x not in ids: errs.append(f"{md.name}: unknown product id {x}")
pdata = (R / "src/data/products.ts").read_text()
for url in re.findall(r"url:\s*'([^']+)'", pdata):
    if not url.startswith("https://"): errs.append(f"products.ts: non-https url {url}")
if re.search(r"(?i)\b(testimonial|rated|\d+ ?(sales|customers|reviews)|only \d+ left|limited time|hurry)\b", pdata): errs.append("products.ts: contains rating/testimonial/sales-number/urgency wording")
aff = (R / "src/config/affiliates.ts").read_text()
for blk in re.finditer(r"(\w+):\s*\{\s*name:[^}]*?url:\s*'([^']*)'[^}]*?enabled:\s*(true|false)", aff, re.S):
    name, url, en = blk.groups()
    if en == "true" and not url.startswith("https://"): errs.append(f"affiliate {name}: enabled but url is not https")
    if en == "false" and url: notes.append(f"affiliate {name}: url present but disabled")
if prod:
    if "example.com" in (R / "src/config/site.ts").read_text(): errs.append("site.ts still has a placeholder contact email")
    if not os.environ.get("SITE_URL"): errs.append("SITE_URL env var not set for the production build")
# Privacy / secret scan over everything that would be committed.
# Terms come from a local, git-ignored file (../.privacy-terms, one per line) so the public repo never lists them.
import subprocess
terms = []
tf = R.parent / ".privacy-terms"
if tf.exists(): terms = [l.strip().lower() for l in tf.read_text().splitlines() if l.strip()]
else: notes.append("no ../.privacy-terms file: privacy term scan skipped")
SECRET_RE = re.compile(r"(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|cfut_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16})")
skip_dirs = {"node_modules", "dist", ".git", ".astro", "bin", "venv", ".terraform"}
for f in R.parent.rglob("*"):
    if not f.is_file() or any(part in skip_dirs or part.startswith("work") for part in f.relative_to(R.parent).parts): continue
    if f.name in (".privacy-terms", ".deploy.env", "package-lock.json") or f.suffix in (".png", ".ico", ".woff2"): continue
    if "public/evidence" in f.as_posix(): continue  # generated copy of tested-tools
    # Files git ignores can never be committed or deployed, so they are out of scope for this scan.
    if subprocess.run(["git", "-C", str(R.parent), "check-ignore", "-q", str(f)]).returncode == 0: continue
    try: txt = f.read_text(errors="ignore")
    except Exception: continue
    low = txt.lower()
    for t in terms:
        if t in low: errs.append(f"{f.relative_to(R.parent)}: contains private term (see .privacy-terms)")
    if SECRET_RE.search(txt): errs.append(f"{f.relative_to(R.parent)}: looks like a secret/token")
for n in notes: print("note:", n)
for e in errs: print("FAIL:", e)
print("OK" if not errs else f"{len(errs)} problem(s)")
sys.exit(1 if errs else 0)
