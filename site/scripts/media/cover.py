#!/usr/bin/env python3
"""Plain 1200x630 social/hero card (Pillow only). A placeholder the owner can swap for a Google-generated hero.
Usage: cover.py out.png "Title (max ~60 chars)" "kicker text" "terminal line 1" "terminal line 2" ...
Terminal lines starting with '!' are drawn red, with '+' green, others grey. Text is real output copied from recorded/."""
import sys
from PIL import Image, ImageDraw, ImageFont
out, title, kicker, *lines = sys.argv[1:]
W, H = 1200, 630
im = Image.new("RGB", (W, H), (11, 18, 32)); d = ImageDraw.Draw(im)
d.rectangle([0, 0, 14, H], fill=(56, 189, 248))
SB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"; MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
d.text((70, 62), kicker.upper(), font=ImageFont.truetype(SB, 26), fill=(56, 189, 248))
# wrap title
f = ImageFont.truetype(SB, 54); words = title.split(); rows, cur = [], ""
for w in words:
    t = (cur + " " + w).strip()
    if d.textlength(t, font=f) > W - 140: rows.append(cur); cur = w
    else: cur = t
rows.append(cur)
y = 112
for r in rows: d.text((70, y), r, font=f, fill=(226, 232, 240)); y += 68
y += 20
d.rounded_rectangle([70, y, W - 70, y + 36 + 42 * len(lines)], radius=14, fill=(5, 9, 20), outline=(30, 41, 59), width=2)
fm = ImageFont.truetype(MONO, 28); yy = y + 22
for l in lines:
    col = (248, 113, 113) if l.startswith("!") else (110, 231, 160) if l.startswith("+") else (148, 163, 184)
    d.text((100, yy), l.lstrip("!+"), font=fm, fill=col); yy += 42
d.text((70, H - 62), "Runbook Lab  ·  every command was actually run", font=ImageFont.truetype(SB, 24), fill=(100, 116, 139))
im.save(out, optimize=True); print(out, im.size)
