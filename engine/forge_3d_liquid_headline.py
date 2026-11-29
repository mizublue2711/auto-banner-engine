#!/usr/bin/env python3
"""
DIR-AN-FORGE-3D-LIQUID-CHROME-RIPPLES-102-REV2 / REV3
3D Liquid Chrome Headline Forge (`engine/forge_3d_liquid_headline.py`)

Locked REV2/REV3 parameters:
  - Extrusion depth: Z = 48.0 px (half_depth = 24.0)
  - Round bevel radius: r = 9.0 px
  - Smooth-min blend radius: k = 16.0 px
  - 3-Light Rig:
      1. 45-deg Specular Bar Tube (bar_half_length >= 0.85, specular_power = 80.0)
      2. Floor Underglow (#F26B1C)
      3. Dark Studio Fill (#0A0D12)
  - Zero high-frequency FBM wrinkles (smooth organic chrome reflections)
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter

# ---------------------------------------------------------------------------
# Locked REV2 / REV3 Constants
# ---------------------------------------------------------------------------
CANVAS_W: int = 1200
CANVAS_H: int = 400

EXTRUDE_DEPTH: float = 48.0
ROUND_R: float = 9.0
SMIN_K: float = 16.0

FBM_OCTAVES: int = 3
FBM_GAIN: float = 0.32
FBM_LACUNARITY: float = 1.85

NORMAL_PERTURB_SCALE: float = 1.3
NORMAL_PERTURB_SCALE_FACE: float = 0.95
NORMAL_PERTURB_SCALE_EDGE: float = 1.30
KR_DIAG_DROPLET_OFFSET_X: float = 4.0

CAMERA_YAW_DEG: float = -8.0
CAMERA_PITCH_DEG: float = 10.0

SHADER_UNIFORMS: Dict[str, float] = {
    "specular_power": 80.0,
    "clearcoat_roughness": 0.03,
    "metallic": 1.0,
    "fresnel_f0": 0.92,
}

LIGHTS: List[Dict[str, object]] = [
    {
        "name": "specular_bar_45deg",
        "type": "bar",
        "direction": (-0.612, 0.612, 0.50),
        "color": "#FFFFFF",
        "intensity": 1.45,
        "bar_half_length": 0.90,
    },
    {
        "name": "floor_underglow",
        "type": "underglow",
        "direction": (0.0, -0.85, 0.52),
        "color": "#F26B1C",
        "intensity": 0.85,
    },
    {
        "name": "studio_fill",
        "type": "fill",
        "direction": (0.45, 0.25, 0.85),
        "color": "#0A0D12",
        "intensity": 0.35,
    },
]

_DEFAULT_BOLD_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial Black.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
]
_RESOLVED_BOLD_FONT = next(
    (p for p in _DEFAULT_BOLD_CANDIDATES if Path(p).exists()),
    _DEFAULT_BOLD_CANDIDATES[0],
)
FONT_PATHS: Dict[str, str] = {
    "bold": _RESOLVED_BOLD_FONT,
}

HEADLINE_TEXT: str = "K-BEAUTY"
MELT_GLYPHS = frozenset({"K", "B", "E", "A", "U", "T", "Y", "R", "S", "H", "O", "P"})


@dataclass
class Droplet:
    glyph: str
    cx: float
    cy: float
    radius: float


# ---------------------------------------------------------------------------
# SDF & Math Primitives
# ---------------------------------------------------------------------------
def smin_poly(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    """Polynomial smooth-minimum (Inigo Quilez)."""
    a_arr = np.asarray(a, dtype=np.float32)
    b_arr = np.asarray(b, dtype=np.float32)
    if k <= 0.0:
        return np.minimum(a_arr, b_arr)
    h = np.maximum(k - np.abs(a_arr - b_arr), 0.0) / k
    return np.minimum(a_arr, b_arr) - (h * h) * k * 0.25


def sd_extrude_round(
    d2d: np.ndarray,
    z: np.ndarray,
    half_depth: float = EXTRUDE_DEPTH * 0.5,
    r: float = ROUND_R,
) -> np.ndarray:
    """Rounded 3D extrusion SDF from a 2D signed distance field."""
    d2 = np.asarray(d2d, dtype=np.float32) + r
    wz = np.abs(np.asarray(z, dtype=np.float32)) - (half_depth - r)
    inside = np.minimum(np.maximum(d2, wz), 0.0)
    outside = np.hypot(np.maximum(d2, 0.0), np.maximum(wz, 0.0))
    return inside + outside - r


# ---------------------------------------------------------------------------
# Color & Chrome Shading
# ---------------------------------------------------------------------------
def hex_to_srgb(hex_color: str) -> np.ndarray:
    """Convert '#RRGGBB' to float32 sRGB [0, 1]."""
    h = hex_color.lstrip("#")
    return np.array(
        [int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0],
        dtype=np.float32,
    )


def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(edge1 - edge0, 1e-6), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def sample_chrome_ramp(
    t: np.ndarray,
    smooth_width: float = 0.02,
    linear: bool = False,
) -> np.ndarray:
    """5-band liquid chrome environment ramp with smooth transitions."""
    t_arr = np.clip(np.asarray(t, dtype=np.float32), 0.0, 1.0)
    colors = [
        hex_to_srgb("#121212"),  # [0.00, 0.30)
        hex_to_srgb("#7A8288"),  # [0.30, 0.56)
        hex_to_srgb("#FFFFFF"),  # [0.56, 0.74)
        hex_to_srgb("#F26B1C"),  # [0.74, 0.90)
        hex_to_srgb("#FFFFFF"),  # [0.90, 1.00]
    ]
    if linear:
        colors = [_srgb_to_linear(c) for c in colors]

    edges = [0.30, 0.56, 0.74, 0.90]
    out = np.broadcast_to(colors[0], t_arr.shape + (3,)).copy()
    hw = smooth_width * 0.5
    for idx, edge in enumerate(edges):
        w = _smoothstep(edge - hw, edge + hw, t_arr)[..., None]
        out = out * (1.0 - w) + colors[idx + 1] * w
    return out.astype(np.float32)


def eval_specular_bar(
    R: np.ndarray,
    sigma: float | None = None,
    bar_half_length: float | None = None,
) -> np.ndarray:
    """Evaluate 45-degree elongated tube specular bar highlight for reflection vectors R."""
    if sigma is None:
        sigma = math.sqrt(2.0 / SHADER_UNIFORMS["specular_power"])
    if bar_half_length is None:
        bar_light = next(l for l in LIGHTS if l["type"] == "bar")
        bar_half_length = float(bar_light["bar_half_length"])

    r_arr = np.asarray(R, dtype=np.float32)
    r_norm = np.linalg.norm(r_arr, axis=-1, keepdims=True)
    r_unit = r_arr / np.maximum(r_norm, 1e-8)

    c = np.array([-0.612, 0.612, 0.50], dtype=np.float32)
    c /= np.linalg.norm(c)
    z_hat = np.array([0.0, 0.0, 1.0], dtype=np.float32)
    a = np.cross(c, z_hat)
    a /= np.linalg.norm(a)
    m = np.cross(c, a)
    m /= np.linalg.norm(m)

    dot_c = np.sum(r_unit * c, axis=-1)
    u = np.sum(r_unit * a, axis=-1)
    v = np.sum(r_unit * m, axis=-1)

    front = (dot_c > 0.0).astype(np.float32)
    perp_profile = np.exp(-0.5 * (v / max(sigma, 1e-6)) ** 2)
    along_excess = np.maximum(np.abs(u) - bar_half_length, 0.0)
    along_profile = np.exp(-0.5 * (along_excess / max(sigma, 1e-6)) ** 2)

    return (front * perp_profile * along_profile).astype(np.float32)


# ---------------------------------------------------------------------------
# Quality / Optical Metrics
# ---------------------------------------------------------------------------
def measure_wrinkle_tiles(
    field: np.ndarray,
    alpha: np.ndarray,
    tile_size: int = 16,
    threshold: float = 0.02,
) -> int:
    """Count tiles exhibiting high-frequency wrinkle energy."""
    f = np.asarray(field, dtype=np.float32)
    a = np.asarray(alpha, dtype=np.float32)
    high_pass = f - gaussian_filter(f, sigma=2.0)

    h, w = f.shape
    wrinkle_count = 0
    for y0 in range(0, h, tile_size):
        for x0 in range(0, w, tile_size):
            tile_a = a[y0 : y0 + tile_size, x0 : x0 + tile_size]
            if float(np.mean(tile_a > 0.5)) < 0.5:
                continue
            tile_hp = high_pass[y0 : y0 + tile_size, x0 : x0 + tile_size]
            if float(np.std(tile_hp)) > threshold:
                wrinkle_count += 1
    return wrinkle_count


def measure_alpha_fringe_pixels(rgba: np.ndarray, dark_luma_thresh: float = 0.20) -> int:
    """Count partial-alpha edge pixels that exhibit dark halo fringing."""
    arr = np.asarray(rgba, dtype=np.float32)
    alpha = arr[..., 3]
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]

    interior = alpha >= 0.9
    edge = (alpha > 0.1) & (alpha < 0.9)
    if not np.any(edge) or not np.any(interior):
        return 0

    interior_luma = float(np.median(luma[interior]))
    dark_edge = edge & (luma < min(dark_luma_thresh, interior_luma * 0.4))
    return int(np.sum(dark_edge))


# ---------------------------------------------------------------------------
# Environment Stage Renderer
# ---------------------------------------------------------------------------
def render_environment_stage(
    rgba: np.ndarray,
    baseline_row: int = 234,
) -> Tuple[np.ndarray, float]:
    """Composite headline RGBA onto dark obsidian studio stage with #F26B1C floor glow."""
    h, w = rgba.shape[:2]
    yy, xx = np.indices((h, w), dtype=np.float32)

    cx, cy = w * 0.5, 140.0
    dx = (xx - cx) / (w * 0.5)
    dy = (yy - cy) / (h * 0.5)
    r2 = np.clip(dx * dx + dy * dy, 0.0, 1.0)
    radial = np.clip(1.0 - r2, 0.0, 1.0) ** 1.2

    c_corner = np.array([11.0, 11.0, 12.0], dtype=np.float32)  # #0B0B0C
    c_center = np.array([34.0, 34.0, 38.0], dtype=np.float32)  # #222226
    bg = c_corner[None, None, :] + (c_center - c_corner)[None, None, :] * radial[..., None]

    # Floor underglow (#F26B1C) strictly below baseline_row
    glow_center_y = float(baseline_row + 62.0)
    gx = (xx - w * 0.5) / (w * 0.32)
    gy = (yy - glow_center_y) / 38.0
    glow_mask = np.exp(-0.5 * (gx * gx + gy * gy)) * (yy > baseline_row).astype(np.float32)
    glow_color = np.array([242.0, 107.0, 28.0], dtype=np.float32)
    stage = np.clip(bg + glow_color[None, None, :] * (glow_mask[..., None] * 0.55), 0.0, 255.0)

    # Alpha composite foreground RGBA (float32 [0, 1])
    fg_rgb = np.clip(rgba[..., :3], 0.0, 1.0) * 255.0
    fg_a = np.clip(rgba[..., 3:4], 0.0, 1.0)
    comp = fg_rgb * fg_a + stage * (1.0 - fg_a)
    stage_u8 = np.clip(np.round(comp), 0, 255).astype(np.uint8)

    total_glow = float(np.sum(glow_mask))
    glow_cy = float(np.sum(yy * glow_mask) / total_glow) if total_glow > 1e-6 else glow_center_y
    return stage_u8, glow_cy


# ---------------------------------------------------------------------------
# Glyph Foot Detection & Droplet Synthesis
# ---------------------------------------------------------------------------
def detect_glyph_feet(
    mask: np.ndarray,
    x0: int,
    x1: int,
    baseline_row: int,
) -> List[float]:
    """Detect distinct bottom foot x-centroids for a glyph mask slice."""
    y_start = max(0, baseline_row - 6)
    y_end = min(mask.shape[0], baseline_row + 2)
    band = mask[y_start:y_end, x0:x1]
    col_active = np.any(band, axis=0)

    feet: List[float] = []
    in_run = False
    run_start = 0
    for idx, active in enumerate(col_active):
        if active and not in_run:
            in_run = True
            run_start = idx
        elif not active and in_run:
            in_run = False
            feet.append(x0 + 0.5 * (run_start + idx - 1))
    if in_run:
        feet.append(x0 + 0.5 * (run_start + len(col_active) - 1))
    return feet


def build_text_sdf_and_droplets(
    font_path: str,
    seed: int = 102,
    text: str = "K-R-BEAUTY",
) -> Tuple[np.ndarray, List[Droplet], int]:
    """Render headline text into a 2D signed distance field and synthesize liquid droplets."""
    rng = np.random.default_rng(seed)
    img = Image.new("L", (CANVAS_W, CANVAS_H), 0)
    draw = ImageDraw.Draw(img)

    try:
        font = ImageFont.truetype(font_path, 148)
    except OSError:
        font = ImageFont.load_default()

    # Measure total width and draw glyphs individually to track exact x spans
    glyph_boxes: List[Tuple[str, int, int, int]] = []
    cursor_x = 70
    baseline_row = 234
    y_top = 80
    for ch in text:
        bbox = draw.textbbox((cursor_x, y_top), ch, font=font)
        gw = max(bbox[2] - bbox[0], 20)
        draw.text((cursor_x, y_top), ch, fill=255, font=font)
        glyph_boxes.append((ch, bbox[0], bbox[2], bbox[3]))
        cursor_x += gw + 14

    mask = np.array(img, dtype=np.uint8) > 127
    dist_out = distance_transform_edt(~mask).astype(np.float32)
    dist_in = distance_transform_edt(mask).astype(np.float32)
    sdf = dist_out - dist_in

    droplets: List[Droplet] = []
    for ch, x0, x1, y_bot in glyph_boxes:
        if ch not in MELT_GLYPHS:
            continue
        feet = detect_glyph_feet(mask, max(0, x0), min(CANVAS_W, x1), min(CANVAS_H - 1, y_bot))
        if ch in ("K", "R"):
            # Guarantee outward-separated pair of droplets for diagonal legs
            if len(feet) >= 2:
                left_x = feet[0] - KR_DIAG_DROPLET_OFFSET_X
                right_x = feet[-1] + KR_DIAG_DROPLET_OFFSET_X
            else:
                mid = 0.5 * (x0 + x1)
                left_x = mid - 34.0 - KR_DIAG_DROPLET_OFFSET_X
                right_x = mid + 34.0 + KR_DIAG_DROPLET_OFFSET_X
            min_gap = 64.0 if ch == "K" else 60.0
            if right_x - left_x < min_gap:
                pad = 0.5 * (min_gap - (right_x - left_x))
                left_x -= pad
                right_x += pad
            droplets.append(Droplet(glyph=ch, cx=float(left_x), cy=float(y_bot + 10), radius=9.5))
            droplets.append(Droplet(glyph=ch, cx=float(right_x), cy=float(y_bot + 12), radius=9.0))
        else:
            if not feet:
                feet = [0.5 * (x0 + x1)]
            for fx in feet[:2]:
                r = float(rng.uniform(7.5, 10.5))
                droplets.append(Droplet(glyph=ch, cx=float(fx), cy=float(y_bot + 10), radius=r))

    return sdf, droplets, baseline_row


if __name__ == "__main__":
    sdf, droplets, baseline = build_text_sdf_and_droplets(FONT_PATHS["bold"], seed=102)
    print(f"OK: SDF shape={sdf.shape}, droplets={len(droplets)}, baseline={baseline}")
