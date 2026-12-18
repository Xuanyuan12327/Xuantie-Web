#!/usr/bin/env python3
"""
Generate shared 1024x1024 hard-surface mech Trim Sheet textures:
  - public/art/textures/mech_trim_normal_01.png
  - public/art/textures/mech_trim_orm_01.png

Designed to obey scripts/asset-audit.mjs limits:
  - Dimensions <= 1024x1024
  - Byte size <= 256 KB each
  - Naming: lowercase snake_case ending in _01
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'art', 'textures')
SIZE = 1024


def make_bevel_rect(h: np.ndarray, occ: np.ndarray, x0: int, y0: int, x1: int, y1: int, bevel: int = 8, depth: float = 0.25) -> None:
    """Carve a panel groove border and raise an inner beveled armor plate."""
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dx = np.minimum(xx - x0, (x1 - 1) - xx)
    dy = np.minimum(yy - y0, (y1 - 1) - yy)
    d = np.minimum(dx, dy)
    # Recessed seam (first 3 px)
    seam = d < 3
    # Bevel ramp from seam up to plate face
    ramp = np.clip((d - 3) / max(1, bevel), 0.0, 1.0)
    patch_h = np.where(seam, 0.22, 0.55 + depth * ramp)
    h[y0:y1, x0:x1] = np.minimum(h[y0:y1, x0:x1], np.where(seam, 0.20, h[y0:y1, x0:x1]))
    h[y0:y1, x0:x1] = np.where(d >= 3, np.maximum(h[y0:y1, x0:x1], patch_h), h[y0:y1, x0:x1])
    # AO darkening in the seam & bevel edge
    occ[y0:y1, x0:x1] = np.minimum(occ[y0:y1, x0:x1], np.where(seam, 0.56, 0.72 + 0.28 * ramp))


def add_hex_bolt(h: np.ndarray, occ: np.ndarray, cx: int, cy: int, r: int = 7) -> None:
    """Add a recessed socket with raised hex fastener."""
    y0, y1 = max(0, cy - r - 3), min(SIZE, cy + r + 4)
    x0, x1 = max(0, cx - r - 3), min(SIZE, cx + r + 4)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dist = np.hypot(xx - cx, yy - cy)
    # Outer circular recess + inner raised cap
    recess = (dist >= r * 0.62) & (dist <= r + 1.5)
    cap = dist < r * 0.62
    h_sub = h[y0:y1, x0:x1].copy()
    o_sub = occ[y0:y1, x0:x1].copy()
    h_sub[recess] = 0.28
    h_sub[cap] = 0.92 - 0.14 * (dist[cap] / max(1.0, r * 0.62))
    o_sub[recess] = 0.58
    h[y0:y1, x0:x1] = h_sub
    occ[y0:y1, x0:x1] = o_sub


def add_vent_grille(h: np.ndarray, occ: np.ndarray, rough: np.ndarray, x0: int, y0: int, x1: int, y1: int, pitch: int = 18) -> None:
    """Carve horizontal louver cooling slats."""
    yy, _ = np.mgrid[y0:y1, x0:x1]
    local_y = (yy - y0) % pitch
    slat = local_y / float(pitch)
    # Deep dark gap at top of each slat, slanted raised fin below
    is_gap = slat < 0.36
    h[y0:y1, x0:x1] = np.where(is_gap, 0.12, 0.45 + 0.42 * (1.0 - slat))
    occ[y0:y1, x0:x1] = np.where(is_gap, 0.52, 0.78 + 0.22 * (1.0 - slat))
    rough[y0:y1, x0:x1] = np.where(is_gap, 0.92, 0.52)


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    rng = np.random.default_rng(20260401)

    h = np.full((SIZE, SIZE), 0.72, dtype=np.float32)
    occ = np.full((SIZE, SIZE), 1.0, dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.58, dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.84, dtype=np.float32)

    # Subtle directional brushed metal grain (coarse enough to look crisp & compress well)
    streak = rng.normal(0.0, 0.014, (SIZE, 64)).astype(np.float32)
    streak = np.repeat(streak, SIZE // 64, axis=1)
    h += streak * 0.45
    rough = np.clip(rough + streak * 1.4, 0.42, 0.94)

    # Band 1 (0..256): Heavy armored modular blocks + corner bolts
    for col in range(4):
        x0, x1 = col * 256 + 4, (col + 1) * 256 - 4
        make_bevel_rect(h, occ, x0, 6, x1, 248, bevel=10, depth=0.22)
        make_bevel_rect(h, occ, x0 + 26, 30, x1 - 26, 224, bevel=6, depth=0.14)
        for bx in (x0 + 14, x1 - 14):
            for by in (18, 236):
                add_hex_bolt(h, occ, bx, by, r=6)

    # Band 2 (256..512): Asymmetrical split panels + rivet seams
    splits = [(0, 384), (384, 640), (640, 1024)]
    for sx0, sx1 in splits:
        make_bevel_rect(h, occ, sx0 + 4, 260, sx1 - 4, 380, bevel=8, depth=0.18)
        make_bevel_rect(h, occ, sx0 + 4, 386, sx1 - 4, 506, bevel=8, depth=0.20)
        for rx in range(sx0 + 28, sx1 - 24, 48):
            add_hex_bolt(h, occ, rx, 274, r=4)
            add_hex_bolt(h, occ, rx, 492, r=4)

    # Band 3 (512..768): Cooling radiator louver bays + bolted access plates
    for bay in range(4):
        bx0 = bay * 256
        make_bevel_rect(h, occ, bx0 + 6, 518, bx0 + 250, 760, bevel=8, depth=0.16)
        if bay % 2 == 0:
            add_vent_grille(h, occ, rough, bx0 + 24, 540, bx0 + 232, 740, pitch=20)
            metal[540:740, bx0 + 24:bx0 + 232] = 0.94
        else:
            make_bevel_rect(h, occ, bx0 + 32, 548, bx0 + 224, 730, bevel=10, depth=0.24)
            add_hex_bolt(h, occ, bx0 + 46, 562, r=5)
            add_hex_bolt(h, occ, bx0 + 210, 562, r=5)
            add_hex_bolt(h, occ, bx0 + 46, 716, r=5)
            add_hex_bolt(h, occ, bx0 + 210, 716, r=5)

    # Band 4 (768..1024): Structural conduit ribs + diagonal machined grooves
    make_bevel_rect(h, occ, 4, 774, 1020, 892, bevel=7, depth=0.16)
    make_bevel_rect(h, occ, 4, 898, 1020, 1018, bevel=7, depth=0.18)
    yy, xx = np.mgrid[786:880, 16:1008]
    diag = ((xx + yy) % 44) < 10
    h[786:880, 16:1008] = np.where(diag, 0.34, h[786:880, 16:1008])
    occ[786:880, 16:1008] = np.where(diag, 0.64, occ[786:880, 16:1008])
    for cx in range(40, 1000, 64):
        make_bevel_rect(h, occ, cx - 18, 912, cx + 18, 1004, bevel=5, depth=0.22)

    # Vertical/horizontal subtle tileable frame lines so any UV region shows crisp edge wear
    h[:, :2] = 0.25
    h[:2, :] = 0.25
    occ[:, :2] = 0.6
    occ[:2, :] = 0.6

    # Compute tangent-space normal map from wrapped finite differences
    h = np.clip(h, 0.0, 1.0)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 3.4
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 3.4
    nx = -dx
    ny = dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    normal_rgb = np.stack([
        np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255),
        np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)

    orm_rgb = np.stack([
        np.clip(occ * 255.0, 0, 255),
        np.clip(rough * 255.0, 0, 255),
        np.clip(metal * 255.0, 0, 255),
    ], axis=-1).astype(np.uint8)

    normal_path = os.path.join(OUT_DIR, 'mech_trim_normal_01.png')
    orm_path = os.path.join(OUT_DIR, 'mech_trim_orm_01.png')

    Image.fromarray(normal_rgb, mode='RGB').save(normal_path, optimize=True, compress_level=9)
    Image.fromarray(orm_rgb, mode='RGB').save(orm_path, optimize=True, compress_level=9)

    for p in (normal_path, orm_path):
        kb = os.path.getsize(p) / 1024.0
        print(f'[trim-sheet] wrote {p} ({kb:.1f} KB)')
        if kb > 250.0:
            # Quantize softly to 256-color adaptive palette if lossless exceeded asset-audit 256 KB limit
            im = Image.open(p).quantize(colors=192, method=Image.Quantize.FASTOCTREE).convert('RGB')
            im.save(p, optimize=True, compress_level=9)
            print(f'[trim-sheet] quantized {p} -> {os.path.getsize(p) / 1024.0:.1f} KB')


if __name__ == '__main__':
    main()
