"""Náhledový arch snímků: python sheet.py <adresář> <výstup.png> [šířka náhledu]"""
import sys, glob, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; tw = int(sys.argv[3]) if len(sys.argv) > 3 else 640
files = sorted(glob.glob(os.path.join(d, "*.png")))
thumbs = []
for f in files:
    im = Image.open(f).convert("RGB"); h = int(im.height * tw / im.width)
    im = im.resize((tw, min(h, int(tw * 1.2))) if h <= tw * 1.2 else (tw, h)).crop((0, 0, tw, min(h, int(tw * 1.2))))
    thumbs.append((os.path.basename(f), im))
cols = 3; rows = (len(thumbs) + cols - 1) // cols; th = max(t.height for _, t in thumbs) + 24
sheet = Image.new("RGB", (cols * (tw + 10), rows * th), "white"); dr = ImageDraw.Draw(sheet)
for i, (n, t) in enumerate(thumbs):
    x, y = (i % cols) * (tw + 10), (i // cols) * th
    sheet.paste(t, (x, y + 22)); dr.text((x + 4, y + 4), n, fill="black")
sheet.save(out); print(out, len(thumbs))
