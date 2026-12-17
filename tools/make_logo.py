#!/usr/bin/env python3
"""AllergenLedger 로고 512x512 PNG 2종 생성(불투명·투명).

사이트 헤더의 실제 브랜드 마크(.brand-mark: 둥근 사각형, 그라데이션 #12805d→#0a4f3a, 흰 'AL')와
톤을 맞춘다. 아래 4개 점은 제품의 네 상태(Contains / May contain / Not present / Unknown)를 상징한다.
"""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
OUT_DIR = os.path.join(SITE, "assets")
FONT = "/workspace/work/mvp-2nd-kit/build/fonts/NanumGothic-Bold.ttf"

G1 = (18, 128, 93)    # #12805d
G2 = (10, 79, 58)     # #0a4f3a
C_STATUS = [(255, 255, 255), (246, 199, 106, 255), (185, 198, 193, 255), (143, 198, 255, 255)]


def gradient(size):
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2.0 * (size - 1))
            px[x, y] = tuple(int(G1[i] + (G2[i] - G1[i]) * t) for i in range(3))
    return img


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def build(canvas=512, tile=384, radius=96, background=(255, 255, 255, 0)):
    img = Image.new("RGBA", (canvas, canvas), background)
    off = (canvas - tile) // 2
    grad = gradient(tile).convert("RGBA")
    grad.putalpha(rounded_mask(tile, radius))
    img.alpha_composite(grad, (off, off))

    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, int(tile * 0.44))
    # 'AL'을 살짝 좁게 조판
    a_bbox = d.textbbox((0, 0), "A", font=f)
    l_bbox = d.textbbox((0, 0), "L", font=f)
    space = -int(tile * 0.018)
    w = a_bbox[2] + space + (l_bbox[2] - l_bbox[0])
    asc = max(a_bbox[3], l_bbox[3])
    x = off + (tile - w) / 2
    y = off + (tile * 0.40) - asc / 2
    d.text((x, y), "A", font=f, fill=(255, 255, 255, 255))
    d.text((x + a_bbox[2] + space - l_bbox[0], y), "L", font=f, fill=(255, 255, 255, 255))

    # 네 상태 점
    dot = int(tile * 0.052)
    gap = int(tile * 0.035)
    total = 4 * dot + 3 * gap
    dx = off + (tile - total) / 2
    dy = off + tile * 0.66
    for i, col in enumerate(C_STATUS):
        d.rounded_rectangle([dx + i * (dot + gap), dy, dx + i * (dot + gap) + dot, dy + dot],
                            radius=dot // 3, fill=col)
    return img


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    opaque = build(background=(255, 255, 255, 255))
    p1 = os.path.join(OUT_DIR, "logo-512.png")
    opaque.convert("RGB").save(p1, "PNG", optimize=True)
    transparent = build(background=(255, 255, 255, 0))
    p2 = os.path.join(OUT_DIR, "logo-512-transparent.png")
    transparent.save(p2, "PNG", optimize=True)
    for p in (p1, p2):
        im = Image.open(p)
        print(p, im.size, im.mode)


if __name__ == "__main__":
    main()
