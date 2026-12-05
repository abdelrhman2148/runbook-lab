#!/usr/bin/env python3
"""Mechanical part of a cross-post: turns a Runbook Lab post into dev.to / Hashnode markdown.
 - drops the site front matter, adds platform front matter with the canonical URL (required)
 - <figure><video> -> animated GIF (dev.to and Hashnode do not embed raw mp4 from markdown)
 - /relative links and /media/ paths -> absolute https://runbook-lab.pages.dev URLs (media must be DEPLOYED first)
 - appends the AI-assistance disclosure
It does NOT condense. Cross-posts should be a shorter, differently-introduced version (see promo/04-*.md); trim by hand.
Usage: crosspost.py <post.md> devto|hashnode > out.md"""
import re, sys, pathlib
SITE = "https://runbook-lab.pages.dev"
post, platform = pathlib.Path(sys.argv[1]), sys.argv[2]
raw = post.read_text()
m = re.match(r"^---\n(.*?)\n---\n", raw, re.S); fm, body = m.group(1), raw[m.end():]
def field(k):
    r = re.search(rf'^{k}:\s*"?(.*?)"?\s*$', fm, re.M); return r.group(1) if r else ""
slug = post.stem
tags = re.search(r"^tags:\s*\[(.*?)\]", fm, re.M).group(1).replace(" ", "")
hero = re.search(r"src:\s*(/media/\S+)", fm)
# video figure -> GIF (same basename, .gif)
def vid(mm):
    src = re.search(r'<source src="([^"]+)\.mp4"', mm.group(0)).group(1)
    cap = re.search(r"<figcaption>(.*?)</figcaption>", mm.group(0), re.S)
    alt = re.sub(r"<[^>]+>", "", cap.group(1)).strip() if cap else "Terminal demo"
    return f"![{alt}]({SITE}{src}.gif)\n*{alt}*"
body = re.sub(r"<figure>\s*<video.*?</figure>", vid, body, flags=re.S)
body = re.sub(r"\]\((/[^)]*)\)", lambda x: f"]({SITE}{x.group(1)})", body)
body = body.replace("(/media/", f"({SITE}/media/")
canon = f"{SITE}/posts/{slug}/"
if platform == "devto":
    head = f'---\ntitle: "{field("title")}"\npublished: false\ndescription: "{field("description")}"\ntags: {", ".join(tags.split(",")[:4])}\ncanonical_url: {canon}\n' + (f"cover_image: {SITE}{hero.group(1)}\n" if hero else "") + "---\n\n"
else:
    head = f'---\ntitle: "{field("title")}"\nslug: {slug[:60]}\ntags: {", ".join(tags.split(",")[:5])}\noriginalArticleURL: {canon}\n' + (f"coverImageURL: {SITE}{hero.group(1)}\n" if hero else "") + "---\n\n"
foot = f"\n\nThe original, with the scripts and raw outputs for every command above, is on [Runbook Lab]({canon}).\n\n*Disclosure: I wrote this with an AI assistant. The commands were run for real in a scratch environment and the outputs above are copied from those runs.*\n"
sys.stdout.write(head + body.strip() + foot)
