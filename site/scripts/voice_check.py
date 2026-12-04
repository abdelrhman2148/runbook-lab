#!/usr/bin/env python3
"""Heuristic voice/quality lint for posts. It flags things for a human-style rewrite; it cannot prove a post is good.
Usage: python3 scripts/voice_check.py [--strict] [post.md ...]   (default: every post, including drafts)
Exit 1 with --strict if any FAIL line is printed. WARN lines need a look but do not block."""
import re, sys, statistics, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
POSTS = R / "src/content/posts"
strict = "--strict" in sys.argv
files = [pathlib.Path(a) for a in sys.argv[1:] if not a.startswith("--")] or sorted(POSTS.glob("*.md"))

BANNED = [r"\bdelve\w*", r"in today'?s (fast[- ]paced|digital|ever)", r"\blandscape\b", r"\bleverag\w+", r"\brobust\b", r"\bseamless\w*",
  r"\bcrucial\w*", r"it'?s worth (noting|mentioning)", r"it is worth (noting|mentioning)", r"important to (note|remember)", r"let'?s (dive|explore|unpack)",
  r"\bdive (in|into)\b", r"\bgame[- ]chang\w+", r"\bstreamlin\w+", r"\bcomprehensive\b", r"\bunlock\w*", r"\bpowerful\b", r"\bplethora\b",
  r"\bin conclusion\b", r"\bin summary\b", r"\bat the end of the day\b", r"\bwhether you('re| are)\b", r"\bnavigat(e|ing) the\b", r"\bever-(evolving|changing)\b",
  r"\bsupercharg\w+", r"\bbest practices?\b", r"\btapestry\b", r"\bmoreover\b", r"\bfurthermore\b", r"\bin this (article|guide|post),? (we|you)('ll| will)\b",
  r"\bmaster\w*\b", r"\bultimate guide\b", r"\bhere'?s the thing\b", r"\bthe (good|bad) news\b"]
BANNED_RE = re.compile("|".join(BANNED), re.I)
NOT_BUT = re.compile(r"\b(it'?s|this is|that'?s) not (just |only |merely )?[^.]{3,60}[,;:—-] ?(it'?s|but|it is)\b", re.I)
TRIPLET = re.compile(r"\b[\w'-]+(?: [\w'-]+)?, [\w'-]+(?: [\w'-]+)?,? (and|or) [\w'-]+(?: [\w'-]+)?\b")

def split(md):
    m = re.match(r"^---\n(.*?)\n---\n", md, re.S)
    fm, body = (m.group(1), md[m.end():]) if m else ("", md)
    body = re.sub(r"```.*?```", "", body, flags=re.S)       # drop fenced code
    body = re.sub(r"`[^`]*`", "X", body)                      # inline code -> token
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    body = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", body)
    body = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", body)
    return fm, body

bad = 0
for f in files:
    raw = f.read_text()
    fm, prose = split(raw)
    lines = [l for l in prose.splitlines() if l.strip() and not l.startswith("#") and not l.lstrip().startswith("|")]
    text = " ".join(lines)
    sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.split()) >= 2]
    lens = [len(s.split()) for s in sents]
    words = len(text.split())
    out, fails, warns = [], [], []
    mean = statistics.mean(lens) if lens else 0
    sd = statistics.pstdev(lens) if lens else 0
    short = sum(1 for n in lens if n <= 6); long_ = sum(1 for n in lens if n >= 25)
    emd = text.count("—") + text.count("–")
    semi = len(re.findall(r";", text))
    banned = [m.group(0).lower() for m in BANNED_RE.finditer(text)]
    nb = len(NOT_BUT.findall(text)); trip = len(TRIPLET.findall(text))
    boldlead = len(re.findall(r"^\s*[-*] \*\*[^*]+\*\*[:.]", prose, re.M))
    bullets = len(re.findall(r"^\s*[-*] ", prose, re.M))
    imgs = len(re.findall(r"!\[[^\]]*\]\(", raw)) + len(re.findall(r"<(Figure|Video|figure|video)\b", raw))
    internal = len(set(re.findall(r"\]\((/(?:posts|tools|kits)[^)#]*)", raw)))
    h2 = len(re.findall(r"^## ", raw, re.M))
    words_per_h2 = words / max(h2, 1)
    first = lines[0] if lines else ""
    if banned: fails.append(f"banned phrases: {sorted(set(banned))}")
    if emd > 2: fails.append(f"{emd} em/en dashes in prose (max 2)")
    if sd < 6.5: warns.append(f"sentence length too even (sd {sd:.1f}, want >= 6.5)")
    if short < max(3, len(lens)//15): warns.append(f"few short sentences ({short}); mix in some 3-6 word ones")
    if long_ == 0: warns.append("no sentence of 25+ words")
    if semi > 8: warns.append(f"{semi} semicolons in prose")
    if nb > 1: warns.append(f"{nb} 'it's not X, it's Y' constructions")
    if trip > max(6, words // 150): warns.append(f"{trip} A, B, and C lists in prose (check for tidy triplets)")
    if bullets and boldlead / bullets > 0.5 and boldlead > 4: warns.append(f"{boldlead}/{bullets} bullets use a bold lead-in (listicle look)")
    if imgs == 0: warns.append("no image/figure/video")
    if internal == 0: warns.append("no internal links to other guides/tools/kits")
    if re.match(r"(in this|this (article|guide|post))", first.strip(), re.I): fails.append("opens with 'In this guide...'")
    status = "FAIL" if fails else ("WARN" if warns else "ok")
    print(f"{status:4} {f.name}: {words} words, {h2} h2, {words_per_h2:.0f} w/h2, sent mean {mean:.1f} sd {sd:.1f}, short {short}, long {long_}, dashes {emd}, semis {semi}, media {imgs}, internal links {internal}")
    for x in fails: print("     FAIL:", x)
    for x in warns: print("     warn:", x)
    bad += bool(fails)
sys.exit(1 if (strict and bad) else 0)
