#!/usr/bin/env python3
"""Ping IndexNow (Bing, Yandex and other participating engines; Google does not use it) for pages that are new or changed.

Usage: scripts/indexnow.py [--all] [--dry-run]
Reads the built site in dist/ (sitemap-0.xml for the URL list, dist/<key>.txt for the key), compares a hash of each page with
.indexnow-state.json (git-ignored) and submits only new or changed URLs. --all submits every URL.
The IndexNow key is public by design (it is served as a text file in the site root); it is not a secret.
Exit code is 0 even when the ping fails: a failed ping must never fail a deploy.
"""
import glob, hashlib, json, os, re, sys, urllib.request, urllib.error, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
STATE = ROOT / ".indexnow-state.json"
SITE = os.environ.get("SITE_URL", "https://runbook-lab.pages.dev").rstrip("/")
ENDPOINT = "https://api.indexnow.org/IndexNow"

def main(argv):
    force, dry = "--all" in argv, "--dry-run" in argv
    keys = [pathlib.Path(p) for p in glob.glob(str(DIST / "*.txt")) if re.fullmatch(r"[0-9a-f]{32}", pathlib.Path(p).stem)]
    if not keys:
        print("indexnow: no key file in dist/ (expected <32 hex>.txt); skipping"); return 0
    key = keys[0].stem
    sm = (DIST / "sitemap-0.xml")
    if not sm.exists():
        print("indexnow: dist/sitemap-0.xml missing; skipping"); return 0
    urls = re.findall(r"<loc>([^<]+)</loc>", sm.read_text())
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    new_state, todo = {}, []
    for u in urls:
        rel = u[len(SITE):].lstrip("/") if u.startswith(SITE) else u.split("/", 3)[-1]
        page = DIST / rel / "index.html" if rel else DIST / "index.html"
        if rel and not rel.endswith("/") and (DIST / rel).is_file(): page = DIST / rel
        h = hashlib.sha256(page.read_bytes()).hexdigest() if page.exists() else ""
        new_state[u] = h
        if force or state.get(u) != h: todo.append(u)
    print(f"indexnow: {len(urls)} URLs in sitemap, {len(todo)} new or changed")
    if not todo: return 0
    if dry:
        print("\n".join(todo)); return 0
    body = json.dumps({"host": SITE.split("//", 1)[1], "key": key, "keyLocation": f"{SITE}/{key}.txt", "urlList": todo}).encode()
    req = urllib.request.Request(ENDPOINT, data=body, headers={"Content-Type": "application/json; charset=utf-8"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print(f"indexnow: HTTP {r.status} ({len(todo)} URLs submitted)")
            ok = 200 <= r.status < 300
    except urllib.error.HTTPError as e:
        print(f"indexnow: HTTP {e.code} {e.read()[:200]!r}"); ok = False
    except Exception as e:
        print(f"indexnow: failed ({e.__class__.__name__}); will retry on next deploy"); ok = False
    if ok: STATE.write_text(json.dumps(new_state, indent=1))
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
