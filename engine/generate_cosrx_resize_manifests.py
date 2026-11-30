#!/usr/bin/env python3
"""
EXECUTE_COSRX_MULTI_SIZE_RESIZING_WITH_INDIVIDUAL_PSDS (Step 1)
Generates deterministic, aspect-locked resize manifests for:
  1. META_STORY_REEL   (1080x1920) -> engine/manifests/cosrx_meta_1080x1920_manifest.json
  2. GOOGLE_DEMAND_GEN (1200x628)  -> engine/manifests/cosrx_demandgen_1200x628_manifest.json
  3. CRITEO_VERTICAL   (800x1200)  -> engine/manifests/cosrx_criteo_800x1200_manifest.json
Reads ONLY `engine/manifests/cosrx_master_manifest.json` as single source of truth.
"""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
MASTER_MANIFEST_PATH = ROOT / "engine" / "manifests" / "cosrx_master_manifest.json"
MANIFESTS_DIR = ROOT / "engine" / "manifests"
CTA_CANONICAL_ASSET = "assets/brands/COSRX/layers/comp_cta_capsule_shop_now.png"

# Active solid pill geometry inside comp_cta_capsule_shop_now.png (364x118):
# Solid orange pill sits at local x=26..338 (w=312), y=19..88 (h=69)
# Optical pill center y = 53.5 vs layer center y = 59.0 -> offset = -5.5px
CTA_CANONICAL_W, CTA_CANONICAL_H = 364, 118
CTA_PILL_PAD_L, CTA_PILL_PAD_T = 26, 19
CTA_PILL_W, CTA_PILL_H = 312, 69
CTA_PILL_CENTER_DY = 5.5  # layer_cy = pill_cy + 5.5 * scale

# Master visible geometry constants (measured from canonical master assets)
PROMO_30_VIS_H = 112.0  # visible height inside 642x160 comp_promo_30_mesh.png
BAG_FRONT_VIS_W = 755.0  # visible width of z04g_ulta_bag_front.png
MIRROR_VIS_CX = 612.0
MIRROR_VIS_TOP_Y = 29.0
MIRROR_ANCHOR_Y = 920.0
MIRROR_SCALE_RATIO = 0.95  # -5% mirror diameter anchored to pedestal
MIRROR_SHRUNK_TOP_Y = MIRROR_ANCHOR_Y - MIRROR_SCALE_RATIO * (MIRROR_ANCHOR_Y - MIRROR_VIS_TOP_Y)
PROD_TOP_MASTER_Y = 444.0  # top of z04a_product_holiday_kit in master

# Center band of comp_ribbon_early_access.png after source_crop [310, 155, 1562, 455] -> 1252x300
RIB_BAND_TOP = 93.0
RIB_BAND_BOT = 208.0
RIB_SRC_H = 300.0

# Natural ambient branch shadow parameters (light radiates from mirror center)
BRANCH_SHADOW_SPEC = {
    "blend_mode": "multiply",
    "color_tint": "#1a2634",
    "opacity": 0.38,
    "blur_radius": 13.0,
    "offset_dx": 0,
    "offset_dy": 7,
    "root_feather_frac": 0.14,
    "root_feather_blur": 4.0,
}


def _scale_wh_locked(src_w: int, src_h: int, scale: float) -> Tuple[int, int]:
    """Uniformly scale (w, h) keeping aspect ratio drift strictly < 0.35%."""
    ratio = src_w / float(src_h)
    target_w = max(1, int(round(src_w * scale)))
    best_w, best_h = target_w, max(1, int(round(target_w / ratio)))
    best_drift = abs((best_w / best_h) - ratio) / ratio
    if best_drift >= 0.0035:
        for dw in range(-4, 5):
            w = max(2, target_w + dw)
            h = max(1, int(round(w / ratio)))
            drift = abs((w / h) - ratio) / ratio
            if drift < best_drift:
                best_w, best_h, best_drift = w, h, drift
    return best_w, best_h


def _cta_active_bbox(layer_bbox: List[int], scale: float) -> Dict[str, int]:
    lx, ly, _, _ = layer_bbox
    return {
        "x": int(round(lx + CTA_PILL_PAD_L * scale)),
        "y": int(round(ly + CTA_PILL_PAD_T * scale)),
        "width": int(round(CTA_PILL_W * scale)),
        "height": int(round(CTA_PILL_H * scale)),
    }


def _kinematic_conversion_stack(
    promo_src_wh: Tuple[int, int],
    cx: float,
    promo_cy: float,
    s_promo: float,
    s_cta: float,
    gap_px: float,
) -> Tuple[List[int], List[int], Dict[str, int]]:
    """
    Canonical Conversion Stack (Parent-Child Kinematic Pairing):
      Parent: comp_promo_30_mesh centered at (cx, promo_cy) with uniform s_promo.
      Child : comp_cta_capsule_shop_now centered horizontally at cx, locked vertically by:
              cta_pill_cy = promo_cy + (promo_vis_h / 2) + gap_px + (cta_pill_h / 2)
    """
    pw, ph = _scale_wh_locked(promo_src_wh[0], promo_src_wh[1], s_promo)
    promo_box = [int(round(cx - pw / 2.0)), int(round(promo_cy - ph / 2.0)), pw, ph]

    cw, ch = _scale_wh_locked(CTA_CANONICAL_W, CTA_CANONICAL_H, s_cta)
    cta_pill_cy = promo_cy + (PROMO_30_VIS_H * s_promo) / 2.0 + gap_px + (CTA_PILL_H * s_cta) / 2.0
    cta_layer_cy = cta_pill_cy + CTA_PILL_CENTER_DY * s_cta
    cta_box = [int(round(cx - cw / 2.0)), int(round(cta_layer_cy - ch / 2.0)), cw, ch]
    cta_active = _cta_active_bbox(cta_box, s_cta)
    return promo_box, cta_box, cta_active


def _distribute_vertical_rhythm(
    top_anchor_y: float,
    bottom_anchor_y: float,
    item_heights: List[float],
    min_gap: float = 0.0,
) -> Tuple[List[float], float]:
    """
    Distribute items with equal vertical gaps between top_anchor_y and bottom_anchor_y.
    Returns (list of item center_y values, gap_px).
    """
    total_item_h = sum(item_heights)
    n_gaps = len(item_heights) + 1
    gap = (bottom_anchor_y - top_anchor_y - total_item_h) / float(n_gaps)
    if gap < min_gap:
        raise ValueError(
            f"Vertical rhythm violation: computed gap={gap:.1f}px < min_gap={min_gap:.1f}px "
            f"(span={bottom_anchor_y - top_anchor_y:.1f}px, items={total_item_h:.1f}px)"
        )
    centers: List[float] = []
    cursor = top_anchor_y + gap
    for h in item_heights:
        centers.append(cursor + h / 2.0)
        cursor += h + gap
    return centers, gap


def _transform_stage_layer(
    bbox: List[int],
    src_cx: float,
    src_cy: float,
    dst_cx: float,
    dst_cy: float,
    scale: float,
    extra_dx: int = 0,
    extra_dy: int = 0,
) -> List[int]:
    bx, by, bw, bh = [int(v) for v in bbox]
    nw, nh = _scale_wh_locked(bw, bh, scale)
    nx = int(round(dst_cx + (bx - src_cx) * scale)) + extra_dx
    ny = int(round(dst_cy + (by - src_cy) * scale)) + extra_dy
    return [nx, ny, nw, nh]


def _transform_mirror_layer(
    bbox: List[int],
    src_cx: float,
    src_cy: float,
    dst_cx: float,
    dst_cy: float,
    stage_scale: float,
) -> List[int]:
    """Scale the circular mirror by MIRROR_SCALE_RATIO (-5%) anchored at pedestal (612, 920)."""
    bx, by, bw, bh = [int(v) for v in bbox]
    nw, nh = _scale_wh_locked(bw, bh, stage_scale * MIRROR_SCALE_RATIO)
    mx = MIRROR_VIS_CX + (bx - MIRROR_VIS_CX) * MIRROR_SCALE_RATIO
    my = MIRROR_ANCHOR_Y + (by - MIRROR_ANCHOR_Y) * MIRROR_SCALE_RATIO
    nx = int(round(dst_cx + (mx - src_cx) * stage_scale))
    ny = int(round(dst_cy + (my - src_cy) * stage_scale))
    return [nx, ny, nw, nh]


def _make_branch_shadow_spec(branch_lyr: Dict[str, Any], z_index: str, shadow_id: str) -> Dict[str, Any]:
    """Create a procedural soft drop-shadow layer matching the transformed branch bbox."""
    return {
        "z_index": z_index,
        "layer_id": shadow_id,
        "group_name": "02_PEDESTAL_STAGE",
        "is_procedural": True,
        "procedural": "drop_shadow",
        "file_path": f"procedural:drop_shadow:{branch_lyr['layer_id']}",
        "source_file_path": branch_lyr["file_path"],
        "bbox": list(branch_lyr["bbox"]),
        "blend_mode": BRANCH_SHADOW_SPEC["blend_mode"],
        "color_tint": BRANCH_SHADOW_SPEC["color_tint"],
        "opacity": BRANCH_SHADOW_SPEC["opacity"],
        "blur_radius": BRANCH_SHADOW_SPEC["blur_radius"],
        "offset_dx": BRANCH_SHADOW_SPEC["offset_dx"],
        "offset_dy": BRANCH_SHADOW_SPEC["offset_dy"],
        "root_feather_frac": BRANCH_SHADOW_SPEC["root_feather_frac"],
        "root_feather_blur": BRANCH_SHADOW_SPEC["root_feather_blur"],
    }


def _build_variant(
    master: Dict[str, Any],
    placement: str,
    slug: str,
    width: int,
    height: int,
    layout_mode: str,
    stage_dst_cx: float,
    stage_dst_cy: float,
    stage_scale: float,
    horizon_y: int,
    particle_spread: float,
    ui_overrides: Dict[str, Dict[str, Any]],
    ui_qa_elements: List[Dict[str, Any]],
) -> Dict[str, Any]:
    src_cx, src_cy = 600.0, 720.0
    layers: List[Dict[str, Any]] = []

    for src in master["layers"]:
        lyr = deepcopy(src)
        lid = lyr["layer_id"]
        gname = lyr["group_name"]

        # Abolish horizontal dock bar z11a on all resize variants
        if lid == "z11a_ui_dock_capsule_bar":
            continue

        if lid == "z01_backdrop_obsidian_wall":
            lyr["bbox"] = [0, 0, width, height]
            lyr["horizon_y"] = horizon_y
        elif lid in ui_overrides:
            ov = ui_overrides[lid]
            if "file_path" in ov:
                lyr["file_path"] = ov["file_path"]
            lyr["bbox"] = list(ov["bbox"])
            if "opacity" in ov:
                lyr["opacity"] = ov["opacity"]
        elif lid == "z02a_stage_circular_mirror":
            lyr["bbox"] = _transform_mirror_layer(
                lyr["bbox"], src_cx, src_cy, stage_dst_cx, stage_dst_cy, stage_scale
            )
        elif gname in ("02_PEDESTAL_STAGE", "03_ULTA_BAG", "04_PRODUCTS", "05_PARTICLES_SWATCHES"):
            dx, dy = 0, 0
            if lid == "z09b_swatch_pdrn_biogel":
                dx, dy = int(round(-particle_spread)), int(round(-particle_spread * 0.6))
            elif lid == "z10a_fx_droplets_serum":
                dx, dy = int(round(particle_spread)), int(round(-particle_spread * 0.6))
            elif lid == "z10b_fx_crystals_hyaluronic":
                dx, dy = int(round(particle_spread * 0.7)), int(round(particle_spread * 0.3))

            lyr["bbox"] = _transform_stage_layer(
                lyr["bbox"], src_cx, src_cy, stage_dst_cx, stage_dst_cy, stage_scale, dx, dy
            )
            if lyr.get("kinematic_lock") == "bag_twin_1024x768":
                lyr["cx"] = round(stage_dst_cx + (float(lyr["cx"]) - src_cx) * stage_scale, 2)
                lyr["base_y"] = round(stage_dst_cy + (float(lyr["base_y"]) - src_cy) * stage_scale, 2)
                lyr["scale"] = float(lyr["scale"]) * stage_scale
            elif "target_h" in lyr:
                lyr["cx"] = round(stage_dst_cx + (float(lyr["cx"]) - src_cx) * stage_scale, 2)
                lyr["cy"] = round(stage_dst_cy + (float(lyr["cy"]) - src_cy) * stage_scale, 2)
                lyr["target_h"] = max(1, int(round(float(lyr["target_h"]) * stage_scale)))
            elif lyr.get("procedural"):
                lyr["is_procedural"] = True
                lyr["file_path"] = f"procedural:{lyr['procedural']}"
                if "cx" in lyr:
                    lyr["cx"] = round(stage_dst_cx + (float(lyr["cx"]) - src_cx) * stage_scale, 2)
                if "cy" in lyr:
                    lyr["cy"] = round(stage_dst_cy + (float(lyr["cy"]) - src_cy) * stage_scale, 2)

            if lid == "z02b_stage_branches_left":
                lyr["root_feather_frac"] = BRANCH_SHADOW_SPEC["root_feather_frac"]
                lyr["root_feather_blur"] = BRANCH_SHADOW_SPEC["root_feather_blur"]
                layers.append(_make_branch_shadow_spec(lyr, "Z=02a1", "z02b_shadow_branches_left"))
            elif lid == "z02c_stage_branches_right":
                lyr["root_feather_frac"] = BRANCH_SHADOW_SPEC["root_feather_frac"]
                lyr["root_feather_blur"] = BRANCH_SHADOW_SPEC["root_feather_blur"]
                layers.append(_make_branch_shadow_spec(lyr, "Z=02b1", "z02c_shadow_branches_right"))

        layers.append(lyr)

    return {
        "directive": "EXECUTE_COSRX_MULTI_SIZE_RESIZING_WITH_INDIVIDUAL_PSDS",
        "brand": "cosrx",
        "placement": placement,
        "banner_id": slug,
        "layout_mode": layout_mode,
        "master_source": "engine/manifests/cosrx_master_manifest.json",
        "version": "1.1.0",
        "canvas": {
            "width": width,
            "height": height,
            "dpi": 72,
            "color_space": "sRGB",
            "background_rgba": [18, 18, 22, 255],
            "horizon_y": horizon_y,
        },
        "outputs": {
            "png": f"output/TASK_COSRX/resized/{slug}.png",
            "psd": f"output/TASK_COSRX/resized/{slug}.psd",
            "qa_json": f"output/TASK_COSRX/resized/{slug}.json",
        },
        "psd_groups_order": list(master["psd_groups_order"]),
        "layers": layers,
        "ui_qa_elements": ui_qa_elements,
    }


def generate_all_resize_manifests() -> List[Path]:
    master = json.loads(MASTER_MANIFEST_PATH.read_text(encoding="utf-8"))
    by_id = {l["layer_id"]: l for l in master["layers"]}
    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)
    written: List[Path] = []

    src_cx, src_cy = 600.0, 720.0

    def centered_box(lid: str, scale: float, cx: float, cy: float) -> List[int]:
        _, _, sw, sh = by_id[lid]["bbox"]
        nw, nh = _scale_wh_locked(sw, sh, scale)
        nx = int(round(cx - nw / 2.0))
        ny = int(round(cy - nh / 2.0))
        return [nx, ny, nw, nh]

    # ==================================================================
    # 1. META_STORY_REEL (1080x1920, Vertical Extended 9:16)
    # ==================================================================
    s_logos_meta = 1.05
    logo_cy_meta = 220.0
    cosrx_w, cosrx_h = _scale_wh_locked(by_id["z12a_logo_cosrx"]["bbox"][2], by_id["z12a_logo_cosrx"]["bbox"][3], s_logos_meta)
    ulta_w, ulta_h = _scale_wh_locked(by_id["z12b_logo_ulta"]["bbox"][2], by_id["z12b_logo_ulta"]["bbox"][3], s_logos_meta)
    cosrx_meta = [65, int(round(logo_cy_meta - cosrx_h / 2.0)), cosrx_w, cosrx_h]
    ulta_meta = [1080 - 65 - ulta_w, int(round(logo_cy_meta - ulta_h / 2.0)), ulta_w, ulta_h]
    ulta_vis_bot_meta = logo_cy_meta + (66.0 * s_logos_meta) / 2.0

    # Stage scaled down to ~86.5% (0.96 -> 0.83) and lifted to cy=1010 for generous CTA bottom margin
    stage_cx_meta = 540.0
    stage_cy_meta = 1010.0
    stage_scale_meta = 0.83
    mirror_top_meta = stage_cy_meta + (MIRROR_SHRUNK_TOP_Y - src_cy) * stage_scale_meta
    prod_top_meta = stage_cy_meta + (PROD_TOP_MASTER_Y - src_cy) * stage_scale_meta

    # Vertical Rhythm: equal gap Logo -> BLACK FRIDAY -> Mirror Top (>= 20px)
    s_hl_meta = 1.12
    hl_h_meta = by_id["z14_headline_black_friday"]["bbox"][3] * s_hl_meta
    (hl_cy_meta,), hl_gap_meta = _distribute_vertical_rhythm(
        ulta_vis_bot_meta, mirror_top_meta, [hl_h_meta], min_gap=20.0
    )
    hl_meta = centered_box("z14_headline_black_friday", s_hl_meta, 540.0, hl_cy_meta)

    # Vertical Rhythm: Ribbon centered between Mirror Top and Top Product (above Snail cap & Holiday Kit)
    s_rib_meta = stage_scale_meta * 0.92
    rib_band_h_meta = (RIB_BAND_BOT - RIB_BAND_TOP) * s_rib_meta
    (rib_band_cy_meta,), rib_gap_meta = _distribute_vertical_rhythm(
        mirror_top_meta, prod_top_meta, [rib_band_h_meta], min_gap=30.0
    )
    rib_layer_top_meta = (rib_band_cy_meta - rib_band_h_meta / 2.0) - RIB_BAND_TOP * s_rib_meta
    rib_meta_cy = rib_layer_top_meta + (RIB_SRC_H * s_rib_meta) / 2.0
    mirror_meta_cx = stage_cx_meta + (MIRROR_VIS_CX - src_cx) * stage_scale_meta
    rib_meta_cx = mirror_meta_cx - 12.0 * stage_scale_meta
    rib_meta = centered_box("z13_ribbon_early_access", s_rib_meta, rib_meta_cx, rib_meta_cy)

    # Conversion Stack anchored with bottom_margin = 255px (>= 240px Meta Story safe)
    s_promo_meta, s_cta_meta, gap_pc_meta = 1.12, 1.02, 28.0
    cta_pill_bot_meta = 1920.0 - 255.0
    promo_cy_meta = (
        cta_pill_bot_meta
        - CTA_PILL_H * s_cta_meta
        - gap_pc_meta
        - (PROMO_30_VIS_H * s_promo_meta) / 2.0
    )
    m30_meta, cta_meta, cta_act_meta = _kinematic_conversion_stack(
        promo_src_wh=(by_id["z11b_hero_metric_30_mesh"]["bbox"][2], by_id["z11b_hero_metric_30_mesh"]["bbox"][3]),
        cx=540.0,
        promo_cy=promo_cy_meta,
        s_promo=s_promo_meta,
        s_cta=s_cta_meta,
        gap_px=gap_pc_meta,
    )

    rib_qa_w_meta = int(round(275 * s_rib_meta))
    rib_qa_h_meta = int(round(26 * s_rib_meta))
    rib_qa_y_meta = int(round(rib_meta[1] + 150 * s_rib_meta))
    rib_qa_x_meta = int(round(rib_meta_cx - rib_qa_w_meta / 2.0))

    meta_manifest = _build_variant(
        master=master,
        placement="META_STORY_REEL",
        slug="cosrx_meta_1080x1920",
        width=1080,
        height=1920,
        layout_mode="CENTER_VERTICAL_STORY",
        stage_dst_cx=stage_cx_meta,
        stage_dst_cy=stage_cy_meta,
        stage_scale=stage_scale_meta,
        horizon_y=1185,
        particle_spread=16.0,
        ui_overrides={
            "z12a_logo_cosrx": {"bbox": cosrx_meta},
            "z12b_logo_ulta": {"bbox": ulta_meta},
            "z14_headline_black_friday": {"bbox": hl_meta},
            "z13_ribbon_early_access": {"bbox": rib_meta},
            "z11b_hero_metric_30_mesh": {"bbox": m30_meta},
            "z15_cta_capsule_shop_now": {"file_path": CTA_CANONICAL_ASSET, "bbox": cta_meta},
        },
        ui_qa_elements=[
            {"id": "cosrx_logo", "role": "logo", "bbox": {"x": cosrx_meta[0], "y": cosrx_meta[1], "width": cosrx_meta[2], "height": cosrx_meta[3]}},
            {"id": "ulta_logo", "role": "logo", "bbox": {"x": ulta_meta[0], "y": ulta_meta[1], "width": ulta_meta[2], "height": ulta_meta[3]}},
            {"id": "headline_black_friday", "role": "headline", "bbox": {"x": hl_meta[0], "y": hl_meta[1], "width": hl_meta[2], "height": hl_meta[3]}},
            {"id": "ribbon_early_access_text", "role": "ribbon", "bbox": {"x": rib_qa_x_meta, "y": rib_qa_y_meta, "width": rib_qa_w_meta, "height": rib_qa_h_meta}},
            {"id": "hero_metric_30", "role": "discount", "bbox": {"x": m30_meta[0], "y": m30_meta[1], "width": m30_meta[2], "height": m30_meta[3]}},
            {"id": "cta_capsule_shop_now", "role": "cta", "bbox": cta_act_meta},
        ],
    )
    p_meta = MANIFESTS_DIR / "cosrx_meta_1080x1920_manifest.json"
    p_meta.write_text(json.dumps(meta_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    written.append(p_meta)

    # ==================================================================
    # 2. GOOGLE_DEMAND_GEN (1200x628, Wide Display 1.91:1)
    # ==================================================================
    # Right Column: Stage scaled to ~86% (0.68 -> 0.585), cx=915, cy=338
    stage_cx_dg = 915.0
    stage_cy_dg = 338.0
    stage_scale_dg = 0.585
    mirror_top_dg = stage_cy_dg + (MIRROR_SHRUNK_TOP_Y - src_cy) * stage_scale_dg
    prod_top_dg = stage_cy_dg + (PROD_TOP_MASTER_Y - src_cy) * stage_scale_dg

    # Ribbon in right column: centered above Top Product (between max(mirror_top, 10) and prod_top)
    s_rib_dg = stage_scale_dg * 0.90
    rib_band_h_dg = (RIB_BAND_BOT - RIB_BAND_TOP) * s_rib_dg
    (rib_band_cy_dg,), _ = _distribute_vertical_rhythm(
        max(mirror_top_dg, 10.0), prod_top_dg, [rib_band_h_dg], min_gap=20.0
    )
    rib_layer_top_dg = (rib_band_cy_dg - rib_band_h_dg / 2.0) - RIB_BAND_TOP * s_rib_dg
    rib_dg_cy = rib_layer_top_dg + (RIB_SRC_H * s_rib_dg) / 2.0
    mirror_dg_cx = stage_cx_dg + (MIRROR_VIS_CX - src_cx) * stage_scale_dg
    rib_dg_cx = mirror_dg_cx - 12.0 * stage_scale_dg
    rib_dg = centered_box("z13_ribbon_early_access", s_rib_dg, rib_dg_cx, rib_dg_cy)

    # Left Column: Equal vertical rhythm across [Logos] -> [BLACK FRIDAY] -> [Conversion Stack]
    s_logos_dg = 0.85
    s_hl_dg = 0.70
    s_promo_dg, s_cta_dg, gap_pc_dg = 0.85, 0.80, 24.0
    h_logo_dg = 66.0 * s_logos_dg
    h_hl_dg = by_id["z14_headline_black_friday"]["bbox"][3] * s_hl_dg
    h_conv_dg = PROMO_30_VIS_H * s_promo_dg + gap_pc_dg + CTA_PILL_H * s_cta_dg

    # Distribute equally inside y=[56 .. 572] (56px top & bottom safe margins)
    (logo_cy_dg, hl_cy_dg, conv_cy_dg), dg_gap = _distribute_vertical_rhythm(
        56.0, 572.0, [h_logo_dg, h_hl_dg, h_conv_dg], min_gap=24.0
    )
    # Place logos at top=56, conv bottom=572, headline centered in between
    logo_cy_dg = 56.0 + h_logo_dg / 2.0
    promo_top_dg = 572.0 - h_conv_dg
    promo_cy_dg = promo_top_dg + (PROMO_30_VIS_H * s_promo_dg) / 2.0
    (hl_cy_dg,), _ = _distribute_vertical_rhythm(
        56.0 + h_logo_dg, promo_top_dg, [h_hl_dg], min_gap=24.0
    )

    cosrx_dg_w, cosrx_dg_h = _scale_wh_locked(by_id["z12a_logo_cosrx"]["bbox"][2], by_id["z12a_logo_cosrx"]["bbox"][3], s_logos_dg)
    ulta_dg_w, ulta_dg_h = _scale_wh_locked(by_id["z12b_logo_ulta"]["bbox"][2], by_id["z12b_logo_ulta"]["bbox"][3], s_logos_dg)
    logo_gap_dg = 18
    dual_logo_w = cosrx_dg_w + logo_gap_dg + ulta_dg_w
    cosrx_dg_x = int(round(270.0 - dual_logo_w / 2.0))
    ulta_dg_x = cosrx_dg_x + cosrx_dg_w + logo_gap_dg
    cosrx_dg = [cosrx_dg_x, int(round(logo_cy_dg - cosrx_dg_h / 2.0)), cosrx_dg_w, cosrx_dg_h]
    ulta_dg = [ulta_dg_x, int(round(logo_cy_dg - ulta_dg_h / 2.0)), ulta_dg_w, ulta_dg_h]

    hl_dg = centered_box("z14_headline_black_friday", s_hl_dg, 270.0, hl_cy_dg)
    m30_dg, cta_dg, cta_act_dg = _kinematic_conversion_stack(
        promo_src_wh=(by_id["z11b_hero_metric_30_mesh"]["bbox"][2], by_id["z11b_hero_metric_30_mesh"]["bbox"][3]),
        cx=270.0,
        promo_cy=promo_cy_dg,
        s_promo=s_promo_dg,
        s_cta=s_cta_dg,
        gap_px=gap_pc_dg,
    )

    rib_qa_w_dg = int(round(275 * s_rib_dg))
    rib_qa_h_dg = int(round(26 * s_rib_dg))
    rib_qa_y_dg = int(round(rib_dg[1] + 150 * s_rib_dg))
    rib_qa_x_dg = int(round(rib_dg_cx - rib_qa_w_dg / 2.0))

    dg_manifest = _build_variant(
        master=master,
        placement="GOOGLE_DEMAND_GEN",
        slug="cosrx_demandgen_1200x628",
        width=1200,
        height=628,
        layout_mode="SPLIT_LEFT",
        stage_dst_cx=stage_cx_dg,
        stage_dst_cy=stage_cy_dg,
        stage_scale=stage_scale_dg,
        horizon_y=435,
        particle_spread=6.0,
        ui_overrides={
            "z12a_logo_cosrx": {"bbox": cosrx_dg},
            "z12b_logo_ulta": {"bbox": ulta_dg},
            "z14_headline_black_friday": {"bbox": hl_dg},
            "z13_ribbon_early_access": {"bbox": rib_dg},
            "z11b_hero_metric_30_mesh": {"bbox": m30_dg},
            "z15_cta_capsule_shop_now": {"file_path": CTA_CANONICAL_ASSET, "bbox": cta_dg},
        },
        ui_qa_elements=[
            {"id": "cosrx_logo", "role": "logo", "bbox": {"x": cosrx_dg[0], "y": cosrx_dg[1], "width": cosrx_dg[2], "height": cosrx_dg[3]}},
            {"id": "ulta_logo", "role": "logo", "bbox": {"x": ulta_dg[0], "y": ulta_dg[1], "width": ulta_dg[2], "height": ulta_dg[3]}},
            {"id": "headline_black_friday", "role": "headline", "bbox": {"x": hl_dg[0], "y": hl_dg[1], "width": hl_dg[2], "height": hl_dg[3]}},
            {"id": "ribbon_early_access_text", "role": "ribbon", "bbox": {"x": rib_qa_x_dg, "y": rib_qa_y_dg, "width": rib_qa_w_dg, "height": rib_qa_h_dg}},
            {"id": "hero_metric_30", "role": "discount", "bbox": {"x": m30_dg[0], "y": m30_dg[1], "width": m30_dg[2], "height": m30_dg[3]}},
            {"id": "cta_capsule_shop_now", "role": "cta", "bbox": cta_act_dg},
        ],
    )
    p_dg = MANIFESTS_DIR / "cosrx_demandgen_1200x628_manifest.json"
    p_dg.write_text(json.dumps(dg_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    written.append(p_dg)

    # ==================================================================
    # 3. CRITEO_VERTICAL (800x1200, Vertical Compact 2:3)
    # ==================================================================
    s_logos_cr = 0.88
    logo_cy_cr = 72.0
    cosrx_cr_w, cosrx_cr_h = _scale_wh_locked(by_id["z12a_logo_cosrx"]["bbox"][2], by_id["z12a_logo_cosrx"]["bbox"][3], s_logos_cr)
    ulta_cr_w, ulta_cr_h = _scale_wh_locked(by_id["z12b_logo_ulta"]["bbox"][2], by_id["z12b_logo_ulta"]["bbox"][3], s_logos_cr)
    cosrx_cr = [48, int(round(logo_cy_cr - cosrx_cr_h / 2.0)), cosrx_cr_w, cosrx_cr_h]
    ulta_cr = [800 - 48 - ulta_cr_w, int(round(logo_cy_cr - ulta_cr_h / 2.0)), ulta_cr_w, ulta_cr_h]
    ulta_vis_bot_cr = logo_cy_cr + (66.0 * s_logos_cr) / 2.0

    # Stage scaled down to ~86% (0.7417 -> 0.64) and lifted to cy=640 for CTA safe bottom margin >= 40px
    stage_cx_cr = 400.0
    stage_cy_cr = 640.0
    stage_scale_cr = 0.64
    mirror_top_cr = stage_cy_cr + (MIRROR_SHRUNK_TOP_Y - src_cy) * stage_scale_cr
    prod_top_cr = stage_cy_cr + (PROD_TOP_MASTER_Y - src_cy) * stage_scale_cr

    # Vertical Rhythm: equal gap Logo -> BLACK FRIDAY -> Mirror Top (>= 20px)
    s_hl_cr = 0.92
    hl_h_cr = by_id["z14_headline_black_friday"]["bbox"][3] * s_hl_cr
    (hl_cy_cr,), hl_gap_cr = _distribute_vertical_rhythm(
        ulta_vis_bot_cr, mirror_top_cr, [hl_h_cr], min_gap=20.0
    )
    hl_cr = centered_box("z14_headline_black_friday", s_hl_cr, 400.0, hl_cy_cr)

    # Vertical Rhythm: Ribbon centered between Mirror Top and Top Product
    s_rib_cr = stage_scale_cr * 0.92
    rib_band_h_cr = (RIB_BAND_BOT - RIB_BAND_TOP) * s_rib_cr
    (rib_band_cy_cr,), rib_gap_cr = _distribute_vertical_rhythm(
        mirror_top_cr, prod_top_cr, [rib_band_h_cr], min_gap=24.0
    )
    rib_layer_top_cr = (rib_band_cy_cr - rib_band_h_cr / 2.0) - RIB_BAND_TOP * s_rib_cr
    rib_cr_cy = rib_layer_top_cr + (RIB_SRC_H * s_rib_cr) / 2.0
    mirror_cr_cx = stage_cx_cr + (MIRROR_VIS_CX - src_cx) * stage_scale_cr
    rib_cr_cx = mirror_cr_cx - 12.0 * stage_scale_cr
    rib_cr = centered_box("z13_ribbon_early_access", s_rib_cr, rib_cr_cx, rib_cr_cy)

    # Conversion Stack anchored with bottom_margin = 52px (>= 40px safe margin)
    s_promo_cr, s_cta_cr, gap_pc_cr = 0.92, 0.88, 24.0
    cta_pill_bot_cr = 1200.0 - 52.0
    promo_cy_cr = (
        cta_pill_bot_cr
        - CTA_PILL_H * s_cta_cr
        - gap_pc_cr
        - (PROMO_30_VIS_H * s_promo_cr) / 2.0
    )
    m30_cr, cta_cr, cta_act_cr = _kinematic_conversion_stack(
        promo_src_wh=(by_id["z11b_hero_metric_30_mesh"]["bbox"][2], by_id["z11b_hero_metric_30_mesh"]["bbox"][3]),
        cx=400.0,
        promo_cy=promo_cy_cr,
        s_promo=s_promo_cr,
        s_cta=s_cta_cr,
        gap_px=gap_pc_cr,
    )

    rib_qa_w_cr = int(round(275 * s_rib_cr))
    rib_qa_h_cr = int(round(26 * s_rib_cr))
    rib_qa_y_cr = int(round(rib_cr[1] + 150 * s_rib_cr))
    rib_qa_x_cr = int(round(rib_cr_cx - rib_qa_w_cr / 2.0))

    cr_manifest = _build_variant(
        master=master,
        placement="CRITEO_VERTICAL",
        slug="cosrx_criteo_800x1200",
        width=800,
        height=1200,
        layout_mode="CENTER_VERTICAL_COMPACT",
        stage_dst_cx=stage_cx_cr,
        stage_dst_cy=stage_cy_cr,
        stage_scale=stage_scale_cr,
        horizon_y=755,
        particle_spread=10.0,
        ui_overrides={
            "z12a_logo_cosrx": {"bbox": cosrx_cr},
            "z12b_logo_ulta": {"bbox": ulta_cr},
            "z14_headline_black_friday": {"bbox": hl_cr},
            "z13_ribbon_early_access": {"bbox": rib_cr},
            "z11b_hero_metric_30_mesh": {"bbox": m30_cr},
            "z15_cta_capsule_shop_now": {"file_path": CTA_CANONICAL_ASSET, "bbox": cta_cr},
        },
        ui_qa_elements=[
            {"id": "cosrx_logo", "role": "logo", "bbox": {"x": cosrx_cr[0], "y": cosrx_cr[1], "width": cosrx_cr[2], "height": cosrx_cr[3]}},
            {"id": "ulta_logo", "role": "logo", "bbox": {"x": ulta_cr[0], "y": ulta_cr[1], "width": ulta_cr[2], "height": ulta_cr[3]}},
            {"id": "headline_black_friday", "role": "headline", "bbox": {"x": hl_cr[0], "y": hl_cr[1], "width": hl_cr[2], "height": hl_cr[3]}},
            {"id": "ribbon_early_access_text", "role": "ribbon", "bbox": {"x": rib_qa_x_cr, "y": rib_qa_y_cr, "width": rib_qa_w_cr, "height": rib_qa_h_cr}},
            {"id": "hero_metric_30", "role": "discount", "bbox": {"x": m30_cr[0], "y": m30_cr[1], "width": m30_cr[2], "height": m30_cr[3]}},
            {"id": "cta_capsule_shop_now", "role": "cta", "bbox": cta_act_cr},
        ],
    )
    p_cr = MANIFESTS_DIR / "cosrx_criteo_800x1200_manifest.json"
    p_cr.write_text(json.dumps(cr_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    written.append(p_cr)

    for p in written:
        print(f"[OK] Generated resize manifest -> {p.relative_to(ROOT)}")
    return written


if __name__ == "__main__":
    generate_all_resize_manifests()
