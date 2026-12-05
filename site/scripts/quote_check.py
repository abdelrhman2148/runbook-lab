#!/usr/bin/env python3
"""Fact-check helper: every line in a ```text block of a post must appear verbatim in the post's recorded/ outputs
(or the post must say 'trimmed' / 'shortened' near it). Also checks that each ```yaml/hcl/bicep block that is a whole file
appears verbatim in the evidence folder's source files.
Usage: python3 scripts/quote_check.py src/content/posts/<slug>.md ../tested-tools/<folder>"""
import re, sys, pathlib
post, ev = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
txt = post.read_text()
rec = "\n".join(p.read_text(errors="ignore") for p in sorted((ev / "recorded").glob("*")))
src = "\n".join(p.read_text(errors="ignore") for p in ev.rglob("*") if p.is_file() and "recorded" not in p.parts and "work" not in p.parts)
bad = 0; checked = 0
for m in re.finditer(r"```(\w*)\n(.*?)```", txt, re.S):
    lang, body = m.group(1), m.group(2)
    if lang == "text":
        for line in body.splitlines():
            if not line.strip(): continue
            checked += 1
            if line not in rec: bad += 1; print("NOT IN recorded/:", line[:140])
    elif lang in ("yaml", "hcl", "bicep", "bash"):
        if body.strip() not in src and body.strip() not in rec:
            # allow per-line match for fragments; report lines that exist nowhere
            miss = [l for l in body.splitlines() if l.strip() and l not in src and l not in rec]
            for l in miss: bad += 1; print(f"NOT IN sources ({lang}):", l[:140])
        checked += 1
print(f"checked {checked} blocks/lines, {bad} problem(s)"); sys.exit(1 if bad else 0)
