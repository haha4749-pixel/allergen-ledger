#!/usr/bin/env python3
"""Build the 1200x630 social card (og:image) from the site brand mark.

Run: python3 tools/make_og.py  ->  assets/img/og-card.png
The card is a plain brand panel with the one-line promise: no screenshots, so it
never shows sample data that could be mistaken for a customer's.
"""
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, ".."))
OUT = os.path.join(SITE, "assets", "img", "og-card.png")

W, H = 1200, 630
GREEN = (13, 107, 79)
DEEP = (8, 71, 53)
CREAM = (240, 248, 244)
MUTED = (169, 205, 190)
ACCENT = (143, 211, 180)

BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    img = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(img)

    # Left band in the deeper green, like the site's band sections.
    d.rectangle([0, 0, 18, H], fill=DEEP)

    f_mark = ImageFont.truetype(BOLD, 44)
    f_title = ImageFont.truetype(BOLD, 66)
    f_sub = ImageFont.truetype(REG, 32)
    f_meta = ImageFont.truetype(REG, 25)

    # Brand mark: rounded square with "AL", as in the header.
    d.rounded_rectangle([70, 62, 148, 140], radius=18, fill=CREAM)
    mark = "AL"
    mw = d.textlength(mark, font=f_mark)
    d.text((70 + (78 - mw) / 2, 62 + 22), mark, font=f_mark, fill=GREEN)

    d.text((170, 78), "AllergenLedger", font=ImageFont.truetype(BOLD, 46), fill=CREAM)

    d.text((70, 190), "Supplier specs in.", font=f_title, fill=CREAM)
    d.text((70, 266), "An allergen matrix", font=f_title, fill=CREAM)
    d.text((70, 342), "you can defend.", font=f_title, fill=CREAM)

    d.text((70, 452), "Evidence sentence kept · EU 14 / US 9 · label audit", font=f_sub, fill=ACCENT)
    d.text((70, 500), "No account, no upload — the workspace stays in your browser.", font=f_meta, fill=MUTED)

    d.line([70, 552, 1130, 552], fill=(46, 138, 110), width=2)
    d.text((70, 572), "Decision support, not legal advice.", font=f_meta, fill=MUTED)
    url = "haha4749-pixel.github.io/allergen-ledger"
    d.text((1130 - d.textlength(url, font=f_meta), 572), url, font=f_meta, fill=MUTED)

    img.save(OUT, "PNG", optimize=True)
    print("wrote", os.path.relpath(OUT, SITE))


if __name__ == "__main__":
    main()
