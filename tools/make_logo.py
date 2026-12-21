#!/usr/bin/env python3
"""AllergenLedger V3 로고 512x512 PNG 2종 생성(불투명·투명).

마스터: assets/img/al-logo-v3-tag-1024.png (라벨 태그 + 잎 + 체크, V3 공식 로고)
출력  : assets/logo-512.png             (RGB, 흰 배경)
        assets/logo-512-transparent.png (RGBA, 바깥 흰 배경 제거)

태그의 체크 홈은 태그 오른쪽 가장자리에서 바깥과 연결돼 있어서, 그냥 흰색 flood fill을
하면 체크까지 지워진다. 그래서 홈이 열린 입구를 짧은 막힘선으로 막은 뒤 바깥만 채워
체크와 구멍은 불투명 흰색으로 남긴다.

Run: python3 tools/make_logo.py [SOURCE_PNG]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.dirname(HERE)
SRC = os.path.join(SITE, "assets", "img", "al-logo-v3-tag-1024.png")
OUT_DIR = os.path.join(SITE, "assets")
CANVAS = 512
TARGET_H = 400          # 512 캔버스 안 콘텐츠 높이(위·아래 여백 56px씩)
SEAL_A = (610, 488)     # 체크 홈 입구의 태그 몸통 쪽(1024 좌표)
SEAL_B = (675, 493)     # 체크 홈 입구의 연두 체크 팔 쪽(1024 좌표)


def build_alpha(rgb):
    a = rgb.astype(np.float32)
    d = 255.0 - a.min(axis=2)                          # 흰색과의 거리(0 = 순백)
    rough = d >= 50.0                                  # 전경 + 안티에일리어스 가장자리
    core = ndimage.binary_erosion(rough, iterations=2)  # 속이 꽉 찬 부분만

    # 가장 가까운 고체 픽셀의 색(가장자리의 실제 고체색)
    _, (iy, ix) = ndimage.distance_transform_edt(~core, return_indices=True)
    C = a[iy, ix]
    v = 255.0 - C
    p = 255.0 - a
    denom = (v * v).sum(axis=2)
    denom[denom == 0] = 1.0
    proj = np.clip((p * v).sum(axis=2) / denom, 0.0, 1.0)   # 0 = 흰색, 1 = 고체색

    # ---- 체크 홈 입구를 막고, 진짜 바깥만 flood fill ----
    barrier = (proj >= 0.5).copy()
    H, W = barrier.shape
    line = Image.new("L", (W, H), 0)
    ImageDraw.Draw(line).line([SEAL_A, SEAL_B], fill=255, width=6)
    barrier |= np.asarray(line) > 0

    passable = ~barrier
    lbl, _ = ndimage.label(passable)
    border_labels = set(lbl[0, :]) | set(lbl[-1, :]) | set(lbl[:, 0]) | set(lbl[:, -1])
    border_labels.discard(0)
    outside = np.zeros((H, W), dtype=bool)
    for bl in border_labels:
        outside |= (lbl == bl)
    inside_white = passable & ~outside                   # 체크 + 구멍

    # 바깥 안티에일리어스 띠: 바깥에서 3px 이내, 체크/구멍 가장자리는 제외
    outer_band = ndimage.binary_dilation(outside, iterations=3) & ~outside & ~inside_white
    outer_band &= ~ndimage.binary_dilation(inside_white, iterations=3)

    soft = np.clip((proj - 0.06) / (1.0 - 0.06), 0.0, 1.0)  # 원본 흰 배경 노이즈 제거
    alpha = np.ones((H, W), dtype=np.float32)
    alpha[outside] = 0.0
    alpha[outer_band] = soft[outer_band]
    alpha[core] = 1.0
    alpha[inside_white] = 1.0

    out = np.zeros((rgb.shape[0], rgb.shape[1], 4), dtype=np.float32)
    out[..., :3] = a
    # 바깥 가장자리는 고체색을 쓴다(흰 테두리 번짐 방지)
    band = outside | outer_band
    out[band, :3] = C[band]
    out[..., 3] = alpha * 255.0
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def place_and_resize(rgba_u8):
    """알파 경계 상자를 잘라 높이 TARGET_H로 줄이고 512 캔버스 가운데 놓는다."""
    ys, xs = np.where(rgba_u8[..., 3] > 8)
    crop = rgba_u8[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(np.float32)
    ph, pw = crop.shape[:2]
    nw, nh = int(round(pw * TARGET_H / ph)), TARGET_H
    # 프리멀티플라이드로 리사이즈 후 되돌리기(투명 배경에서 가장자리 깔끔)
    pm = crop.copy()
    pm[..., :3] *= pm[..., 3:4] / 255.0
    res = np.stack([
        np.asarray(Image.fromarray(pm[..., c].astype(np.uint8), "L").resize((nw, nh), Image.LANCZOS)).astype(np.float32)
        for c in range(4)
    ], axis=-1)
    al = res[..., 3]
    res[..., :3] = np.where(al[..., None] > 0, res[..., :3] * 255.0 / np.maximum(al[..., None], 1.0), 0.0)
    res[..., :3] = np.clip(res[..., :3], 0, 255)

    canvas = np.zeros((CANVAS, CANVAS, 4), dtype=np.float32)
    ox, oy = (CANVAS - nw) // 2, (CANVAS - nh) // 2
    canvas[oy:oy + nh, ox:ox + nw] = res
    canvas[canvas[..., 3] < 10, 3] = 0.0               # LANCZOS 링잉으로 남는 아주 옅은 알파 제거
    canvas[canvas[..., 3] == 0, :3] = 255.0            # 완전 투명 픽셀은 흰색으로 둠
    return np.clip(canvas + 0.5, 0, 255).astype(np.uint8), (ox, oy, nw, nh)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else SRC
    os.makedirs(OUT_DIR, exist_ok=True)
    rgb = np.asarray(Image.open(src).convert("RGB"))
    canvas, box = place_and_resize(build_alpha(rgb))

    p_tr = os.path.join(OUT_DIR, "logo-512-transparent.png")
    Image.fromarray(canvas, "RGBA").save(p_tr, "PNG", optimize=True)

    a = canvas.astype(np.float32)
    af = a[..., 3:4] / 255.0
    op = np.where(a[..., 3:4] > 0, a[..., :3] * af + 255.0 * (1.0 - af), 255.0)
    p_op = os.path.join(OUT_DIR, "logo-512.png")
    Image.fromarray(np.clip(op + 0.5, 0, 255).astype(np.uint8), "RGB").save(p_op, "PNG", optimize=True)

    print("source:", os.path.relpath(src, SITE), "| box (x,y,w,h):", box)
    for p in (p_op, p_tr):
        im = Image.open(p)
        print(" ", os.path.relpath(p, SITE), im.size, im.mode, os.path.getsize(p), "bytes")


if __name__ == "__main__":
    main()
