"""Ořízne celostránkové snímky jen na pruh, který video ukazuje (menší textury = stabilní render).
python scripts/crop_textures.py   (idempotentní: ořez se zapíše do layout.json jako 'crop' a podruhé se neprovede)
Boxy v layout.json se posunou o horní ořez, scroll ve scénách se počítá od nového horního okraje (viz Chapters.tsx)."""
import json, os
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "cap")
L = os.path.join(ROOT, "layout.json")
lay = json.load(open(L, encoding="utf8"))
# klíč: (horní okraj CSS px, dolní okraj CSS px)
CROPS = {"home/s011": (0, 2300), "research/similar": (5400, 6481), "home/phone-home": (900, 2400), "report/editor": (0, 2031)}
for key, (top, bot) in CROPS.items():
    e = lay[key]
    if e.get("crop"):
        continue
    path = os.path.join(ROOT, key + ".png")
    im = Image.open(path)
    k = im.width / e["w"]
    bot = min(bot, e["h"])
    im.crop((0, int(top * k), im.width, int(bot * k))).save(path, optimize=True)
    for b in e["boxes"].values():
        b["y"] -= top
    e["h"] = bot - top
    e["crop"] = [top, bot]
    print(key, "->", im.width, int((bot - top) * k))
json.dump(lay, open(L, "w", encoding="utf8"), indent=1, ensure_ascii=False)
