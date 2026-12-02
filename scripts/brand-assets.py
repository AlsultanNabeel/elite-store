"""Build the site's brand images from the logo file.

    python3 scripts/brand-assets.py assets/brand/logo-source.jpg

Writes:
  assets/logo.png      512x512 round-cropped logo (nav, hero, footer)
  assets/favicon.png   192x192 browser / home-screen icon
  assets/og-cover.jpg  1200x630 preview image for WhatsApp / Facebook links
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CREAM = (246, 241, 230)

src = Image.open(sys.argv[1]).convert("RGB")
side = min(src.size)
left, top = (src.width - side) // 2, (src.height - side) // 2
square = src.crop((left, top, left + side, top + side)).resize((1024, 1024), Image.LANCZOS)

def rounded(img, size):
    img = img.resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img

rounded(square, 512).save(ROOT / "assets/logo.png", optimize=True)
rounded(square, 192).save(ROOT / "assets/favicon.png", optimize=True)

og = Image.new("RGB", (1200, 630), CREAM)
logo = rounded(square, 540)
og.paste(logo, ((1200 - 540) // 2, 45), logo)
og.save(ROOT / "assets/og-cover.jpg", quality=88, optimize=True)
print("✓ logo.png, favicon.png, og-cover.jpg")
