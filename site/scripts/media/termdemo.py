#!/usr/bin/env python3
"""Make a terminal demo (MP4 + GIF + PNG poster + asciicast) from a list of REAL commands. Free tools only: pyte, Pillow, ffmpeg.
What is real: every command is executed on this machine and its output is captured as printed.
What is not: the typing animation (characters appear at a steady pace), and the "[exit N]" tag the harness prints after each command.
Say so in the post caption.

Usage: termdemo.py spec.json
spec.json: {"out": "/abs/path/basename", "title": "bash", "cwd": "/abs", "path_prepend": ["/abs/bin"], "cols": 100, "rows": 24,
            "env": {"NAME": "value"}, "commands": ["cmd 1", "cmd 2"], "hold": 3.0}
Run it with the tested-tools venv: tested-tools/venv/bin/python site/scripts/media/termdemo.py spec.json"""
import json, os, subprocess, sys, shutil, pathlib, tempfile
import pyte
from PIL import Image, ImageDraw, ImageFont

spec = json.load(open(sys.argv[1]))
OUT = pathlib.Path(spec["out"]); OUT.parent.mkdir(parents=True, exist_ok=True)
COLS, ROWS = spec.get("cols", 100), spec.get("rows", 24)
FPS, TYPE_CPS, OUT_DELAY, HOLD = 15, 28.0, 0.45, spec.get("hold", 3.0)
env = dict(os.environ); env["TERM"] = "dumb"; env["NO_COLOR"] = "1"
env["PATH"] = ":".join(spec.get("path_prepend", []) + [env["PATH"]]); env.update(spec.get("env", {}))

# ---- 1. run the real commands, build a timed event list [(t, text)] -------------------------------------------------
GREEN, RED, DIM, RST = "\x1b[32m", "\x1b[31m", "\x1b[90m", "\x1b[0m"
events, t = [], 0.0
def emit(s, dt=0.0):
    global t; t += dt; events.append((t, s))
for cmd in spec["commands"]:
    emit(f"{GREEN}${RST} ", 0.4)
    for ch in cmd:
        emit(ch, 1.0 / TYPE_CPS)
    emit("\r\n", 0.35)
    p = subprocess.run(cmd, shell=True, cwd=spec["cwd"], env=env, capture_output=True, text=True)
    out = (p.stdout + p.stderr).replace("\r\n", "\n")
    for line in out.splitlines(keepends=True):
        emit(line.replace("\n", "\r\n"), OUT_DELAY if line is not None else 0)
        if len(out) > 4000: break
    tag = f"{GREEN}[exit {p.returncode}]{RST}" if p.returncode == 0 else f"{RED}[exit {p.returncode}]{RST}"
    emit(tag + "\r\n", 0.15)
emit(f"{GREEN}${RST} ", 0.5)
end = t + HOLD

# asciicast v2 (for anyone who wants asciinema-player later)
with open(f"{OUT}.cast", "w") as f:
    f.write(json.dumps({"version": 2, "width": COLS, "height": ROWS, "title": spec.get("title", "demo")}) + "\n")
    for ts, s in events: f.write(json.dumps([round(ts, 3), "o", s]) + "\n")

# ---- 2. render frames -----------------------------------------------------------------------------------------------
FS = 22
F = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", FS)
FB = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", FS)
CW = int(round(F.getlength("M"))); CH = int(FS * 1.35)
PADX, PADY, BAR = 28, 22, 44
W, H = COLS * CW + 2 * PADX, ROWS * CH + 2 * PADY + BAR
PAL = {"default": (213, 219, 227), "green": (126, 211, 130), "red": (255, 123, 114), "brightblack": (125, 133, 144), "brown": (229, 192, 123),
       "cyan": (86, 182, 194), "blue": (97, 175, 239), "magenta": (198, 120, 221), "white": (230, 237, 243)}
BG = (18, 22, 28)
def render(screen, cursor=True):
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, BAR], fill=(30, 36, 44))
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]): d.ellipse([22 + i * 26, 14, 36 + i * 26, 28], fill=c)
    d.text((W // 2, BAR // 2), spec.get("title", "bash"), font=F, fill=(140, 148, 160), anchor="mm")
    for y in range(ROWS):
        row = screen.buffer[y]
        for x in range(COLS):
            ch = row[x]
            if ch.data.strip() == "": continue
            col = PAL.get(ch.fg, PAL["default"])
            d.text((PADX + x * CW, BAR + PADY + y * CH), ch.data, font=FB if ch.bold else F, fill=col)
    if cursor:
        cx, cy = screen.cursor.x, screen.cursor.y
        d.rectangle([PADX + cx * CW, BAR + PADY + cy * CH + 3, PADX + (cx + 1) * CW - 2, BAR + PADY + (cy + 1) * CH - 3], fill=(213, 219, 227))
    return im

screen = pyte.Screen(COLS, ROWS); stream = pyte.Stream(screen)
frames = pathlib.Path(tempfile.mkdtemp(prefix="termdemo-"))
n, i, tt = 0, 0, 0.0
last_img = None
while tt <= end:
    changed = False
    while i < len(events) and events[i][0] <= tt:
        stream.feed(events[i][1]); i += 1; changed = True
    blink = int(tt * 2) % 2 == 0
    if changed or last_img is None or True:
        last_img = render(screen, cursor=blink or changed)
    last_img.save(frames / f"f{n:05d}.png"); n += 1; tt += 1.0 / FPS
final = render(screen, cursor=False); final.save(f"{OUT}-poster.png", optimize=True)

# ---- 3. encode ------------------------------------------------------------------------------------------------------
def ff(*a): subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)
src = ["-framerate", str(FPS), "-i", str(frames / "f%05d.png")]
ff(*src, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", f"{OUT}.mp4")
ff(*src, "-vf", "fps=10,scale=860:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=48[p];[b][p]paletteuse=dither=none", "-loop", "0", f"{OUT}.gif")
shutil.rmtree(frames)
for ext in ("mp4", "gif", "cast"): print(f"{OUT}.{ext}", os.path.getsize(f"{OUT}.{ext}") // 1024, "KiB")
print(f"{OUT}-poster.png", os.path.getsize(f"{OUT}-poster.png") // 1024, "KiB", f"{W}x{H}")
