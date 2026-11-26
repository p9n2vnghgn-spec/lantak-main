"""Draw the home-screen icons (the sidebar's gold-bar mark on ink) into public/pwa/.
Run: pip install pillow && python3 scripts/build-pwa-icons.py
"maskable" keeps the mark inside the 80% safe zone so Android can crop the tile to any shape."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / 'public/pwa'
INK, GOLD = (22, 22, 22), (246, 211, 101)
FILES = {'icon-192.png': (192, .2), 'icon-512.png': (512, .2), 'maskable-512.png': (512, .3), 'apple-180.png': (180, .2)}

def draw(size, pad):
    ss = 4  # supersample for smooth edges
    S = size * ss
    im = Image.new('RGB', (S, S), INK)
    d = ImageDraw.Draw(im)
    box = S * (1 - 2 * pad); o = S * pad
    # The mark spans x 3.5–20.5, y 6–17 of the SVG's 24-unit viewBox: scale that to the safe box and centre it.
    k = box / 17; top = (S - 11 * k) / 2
    p = lambda x, y: (o + (x - 3.5) * k, top + (y - 6) * k)
    d.polygon([p(3.5, 17), p(7, 8.5), p(17, 8.5), p(20.5, 17)], fill=GOLD)
    lid = tuple(int(c * .55 + k * .45) for c, k in zip(GOLD, INK))
    d.line([p(7, 8.5), p(8.6, 6), p(15.4, 6), p(17, 8.5)], fill=lid, width=int(1.6 * k), joint='curve')
    return im.resize((size, size), Image.LANCZOS)

OUT.mkdir(parents=True, exist_ok=True)
for name, (size, pad) in FILES.items():
    draw(size, pad).save(OUT / name, optimize=True)
    print(name, (OUT / name).stat().st_size, 'bytes')
