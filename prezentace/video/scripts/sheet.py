"""Arch kontrolních snímků: python scripts/sheet.py <prefix> <snímky,…>  → out/qa/sheet-<prefix>.png"""
import sys
from PIL import Image, ImageDraw
pre, fr = sys.argv[1], [int(x) for x in sys.argv[2].split(",")]
ims = [Image.open(f"out/qa/{pre}-{f}.png") for f in fr]
w, h = ims[0].size
rows = (len(ims) + 1) // 2
s = Image.new("RGB", (w * 2 + 10, (h + 10) * rows), "white"); d = ImageDraw.Draw(s)
for i, (f, im) in enumerate(zip(fr, ims)):
    x, y = (i % 2) * (w + 10), (i // 2) * (h + 10); s.paste(im, (x, y)); d.text((x + 6, y + 6), str(f), fill="red")
s.save(f"out/qa/sheet-{pre}.png")
