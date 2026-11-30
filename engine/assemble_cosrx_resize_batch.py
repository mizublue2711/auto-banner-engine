#!/usr/bin/env python3
"""
EXECUTE_COSRX_MULTI_SIZE_RESIZING_WITH_INDIVIDUAL_PSDS (Step 2)
Batch Deterministic Assembler (`engine/assemble_cosrx_resize_batch.py`)

Reads the 3 manifests in `engine/manifests/`:
  - cosrx_meta_1080x1920_manifest.json
  - cosrx_demandgen_1200x628_manifest.json
  - cosrx_criteo_800x1200_manifest.json
and exports paired `.png` + unmerged 8-group `.psd` + `.json` into `output/TASK_COSRX/resized/`.
"""

from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
from PIL import Image, ImageFilter
from psd_tools import PSDImage
from psd_tools.constants import Resource, Tag
from psd_tools.psd.image_resources import ImageResource, ResoulutionInfo

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.assemble_cosrx_master_math import (  # noqa: E402
    BLEND_MODE_MAP,
    SRGB_ICC,
    _apply_opacity,
    _clip_to_canvas,
    _composite_layer_onto_canvas,
    _defringe_for_psd,
    _measure_principal_axis_cw,
    _prepare_vburst_sprite,
    _rotate_premul_cw,
    _synthesize_inner_rim_shadow,
    _synthesize_studio_backdrop,
    _tight_crop_unclipped,
)
from engine.unclipped_asset_gatekeeper import UnclippedGatekeeperError, audit_layer_edges  # noqa: E402

MANIFEST_FILES = [
    ROOT / "engine" / "manifests" / "cosrx_meta_1080x1920_manifest.json",
    ROOT / "engine" / "manifests" / "cosrx_demandgen_1200x628_manifest.json",
    ROOT / "engine" / "manifests" / "cosrx_criteo_800x1200_manifest.json",
]


def _build_seamless_studio_backdrop(
    src_path: Path,
    cw: int,
    ch: int,
    horizon_y: int,
    content_padding: List[int] | None = None,
) -> Image.Image:
    """
    Extend the 1200x1200 dark studio wall + floor horizon cleanly to (cw, ch)
    without stretching or distorting the studio gradient.
    """
    with Image.open(src_path) as raw:
        src = raw.convert("RGBA")
    arr = np.array(src, dtype=np.uint8)
    if content_padding and len(content_padding) == 4:
        pl, pt, pr, pb = [int(v) for v in content_padding]
        arr = arr[pt : arr.shape[0] - pb, pl : arr.shape[1] - pr, :]
    src_horizon = 927  # measured wall/floor split in core 1200x1200 comp_stage_backdrop_wall.png

    wall_band = Image.fromarray(arr[:src_horizon, :, :], mode="RGBA").resize(
        (cw, max(1, horizon_y)), Image.Resampling.LANCZOS
    )
    floor_band = Image.fromarray(arr[src_horizon:, :, :], mode="RGBA").resize(
        (cw, max(1, ch - horizon_y)), Image.Resampling.LANCZOS
    )

    out = Image.new("RGBA", (cw, ch), (18, 18, 22, 255))
    out.paste(wall_band, (0, 0))
    out.paste(floor_band, (0, horizon_y))
    return out


def _apply_soft_root_feather(
    rgba: Image.Image,
    feather_frac: float = 0.14,
    blur_radius: float = 4.0,
) -> Image.Image:
    """Apply a soft alpha feather & light blur ONLY at the bottom root zone of a branch sprite."""
    if feather_frac <= 0.0:
        return rgba
    arr = np.array(rgba.convert("RGBA"), dtype=np.float32)
    alpha = arr[..., 3]
    ys = np.where((alpha > 10.0).any(axis=1))[0]
    if len(ys) < 4:
        return rgba
    y_min, y_max = int(ys.min()), int(ys.max())
    vis_h = y_max - y_min
    if vis_h < 10:
        return rgba

    y_start = int(round(y_max - feather_frac * vis_h))
    if y_start >= y_max:
        return rgba

    if blur_radius > 0.0:
        blurred_alpha = np.array(
            rgba.getchannel("A").filter(ImageFilter.GaussianBlur(radius=blur_radius)),
            dtype=np.float32,
        )
    else:
        blurred_alpha = alpha

    # Smooth cosine ramp: 1.0 at y_start -> 0.0 at y_max
    ramp = np.ones((arr.shape[0], 1), dtype=np.float32)
    span = float(max(1, y_max - y_start))
    t = np.clip((np.arange(y_start, arr.shape[0], dtype=np.float32) - y_start) / span, 0.0, 1.0)
    ramp[y_start:, 0] = 0.5 * (1.0 + np.cos(np.pi * t))

    # Blend original crisp alpha into softly blurred alpha only inside root zone, then apply ramp
    root_blend = 1.0 - ramp
    new_alpha = ((1.0 - root_blend) * alpha + root_blend * blurred_alpha) * ramp
    arr[..., 3] = np.clip(np.round(new_alpha), 0.0, 255.0)
    return Image.fromarray(arr.astype(np.uint8), mode="RGBA")


def _synthesize_drop_shadow(
    src_path: Path,
    bx: int,
    by: int,
    bw: int,
    bh: int,
    color_tint: str = "#1a2634",
    blur_radius: float = 13.0,
    offset_dx: int = 0,
    offset_dy: int = 7,
    root_feather_frac: float = 0.0,
    root_feather_blur: float = 4.0,
) -> Tuple[Image.Image, int, int]:
    """Synthesize a soft tinted drop shadow from the source sprite's alpha channel."""
    with Image.open(src_path) as raw:
        src = raw.convert("RGBA")
    if src.size != (bw, bh):
        src = src.resize((bw, bh), Image.Resampling.LANCZOS)
    if root_feather_frac > 0.0:
        src = _apply_soft_root_feather(src, feather_frac=root_feather_frac, blur_radius=root_feather_blur)

    pad = int(math.ceil(blur_radius * 3.0))
    alpha_padded = Image.new("L", (bw + 2 * pad, bh + 2 * pad), 0)
    alpha_padded.paste(src.getchannel("A"), (pad, pad))
    if blur_radius > 0.0:
        alpha_blurred = alpha_padded.filter(ImageFilter.GaussianBlur(radius=blur_radius))
    else:
        alpha_blurred = alpha_padded

    hex_str = color_tint.lstrip("#")
    r, g, b = (int(hex_str[i : i + 2], 16) for i in (0, 2, 4))
    shadow = Image.new("RGBA", alpha_blurred.size, (r, g, b, 0))
    shadow.putalpha(alpha_blurred)
    return shadow, bx - pad + offset_dx, by - pad + offset_dy


SAFE_MARGIN_UI_LAYERS = {
    "z11b_hero_metric_30_mesh",
    "z12a_logo_cosrx",
    "z12b_logo_ulta",
    "z14_headline_black_friday",
    "z15_cta_capsule_shop_now",
}


def _audit_safe_margins_pre_save(
    placement: str,
    cw: int,
    ch: int,
    compiled_meta: List[Dict[str, Any]],
    lateral_margin: int = 40,
) -> List[str]:
    """Check all text/logo/CTA bounding boxes against lateral and bottom safe margins before saving PNG."""
    warnings: List[str] = []
    for item in compiled_meta:
        lid = item["layer_id"]
        if lid not in SAFE_MARGIN_UI_LAYERS:
            continue
        x, y, w, h = item["bbox"]
        right = x + w
        bottom = y + h
        if x < lateral_margin:
            warnings.append(f"[SAFE-MARGIN WARNING] {placement}/{lid}: left={x}px < {lateral_margin}px")
        if cw - right < lateral_margin:
            warnings.append(f"[SAFE-MARGIN WARNING] {placement}/{lid}: right_margin={cw - right}px < {lateral_margin}px")
        if lid == "z15_cta_capsule_shop_now":
            if placement == "META_STORY_REEL" and ch - bottom < 210:
                warnings.append(
                    f"[SAFE-MARGIN WARNING] {placement}/{lid}: bottom_margin={ch - bottom}px encroaches Meta bottom UI"
                )
            elif ch - bottom < 24:
                warnings.append(
                    f"[SAFE-MARGIN WARNING] {placement}/{lid}: bottom_margin={ch - bottom}px < 24px"
                )
    for wmsg in warnings:
        print(f"  ! {wmsg}")
    return warnings


def assemble_variant(manifest_path: Path) -> Dict[str, Any]:
    t0 = time.time()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    cfg = manifest["canvas"]
    cw, ch = int(cfg["width"]), int(cfg["height"])
    dpi = int(cfg.get("dpi", 72))
    bg_rgba = tuple(int(c) for c in cfg.get("background_rgba", [18, 18, 22, 255]))
    horizon_y = int(cfg.get("horizon_y", int(round(ch * 0.77))))

    out_png = ROOT / manifest["outputs"]["png"]
    out_psd = ROOT / manifest["outputs"]["psd"]
    out_json = ROOT / manifest["outputs"]["qa_json"]

    group_order: List[str] = list(manifest["psd_groups_order"])
    layers_spec: List[Dict[str, Any]] = list(manifest["layers"])

    psd = PSDImage.new(mode="RGBA", size=(cw, ch), color=bg_rgba)
    try:
        psd.image_resources[Resource.ICC_PROFILE] = ImageResource(name="", data=SRGB_ICC)
        dpi_fixed = dpi << 16
        psd.image_resources[Resource.RESOLUTION_INFO] = ImageResource(
            name="",
            data=ResoulutionInfo(
                horizontal=dpi_fixed,
                horizontal_unit=1,
                width_unit=1,
                vertical=dpi_fixed,
                vertical_unit=1,
                height_unit=1,
            ),
        )
    except Exception:
        pass

    for existing in list(psd):
        psd.remove(existing)

    groups_map: Dict[str, Any] = {}
    for gname in group_order:
        grp = psd.create_group(name=gname, open_folder=True)
        grp.tagged_blocks.set_data(Tag.UNICODE_LAYER_NAME, gname)
        groups_map[gname] = grp

    composite_rgba = Image.new("RGBA", (cw, ch), bg_rgba)
    products_alpha_canvas = np.zeros((ch, cw), dtype=np.float32)
    compiled_meta: List[Dict[str, Any]] = []

    for spec in layers_spec:
        lid = spec["layer_id"]
        gname = spec["group_name"]
        bx, by, bw, bh = [int(v) for v in spec["bbox"]]
        blend_mode = str(spec.get("blend_mode", "normal")).lower()
        opacity = float(spec.get("opacity", 1.0))
        procedural_kind = spec.get("procedural")
        is_procedural = bool(spec.get("is_procedural") or procedural_kind)

        if procedural_kind == "inner_rim_ao":
            im = _synthesize_inner_rim_shadow(
                bx,
                by,
                bw,
                bh,
                products_alpha_canvas,
                color_tint=str(spec.get("color_tint", "#260F04")),
            )
            file_ref = spec.get("file_path", "procedural:inner_rim_ao")
        elif procedural_kind == "drop_shadow":
            src_fp = ROOT / spec["source_file_path"]
            if not src_fp.is_file():
                raise FileNotFoundError(f"Missing source asset for drop_shadow {lid}: {src_fp}")
            im, bx, by = _synthesize_drop_shadow(
                src_fp,
                bx,
                by,
                bw,
                bh,
                color_tint=str(spec.get("color_tint", "#1a2634")),
                blur_radius=float(spec.get("blur_radius", 13.0)),
                offset_dx=int(spec.get("offset_dx", 0)),
                offset_dy=int(spec.get("offset_dy", 7)),
                root_feather_frac=float(spec.get("root_feather_frac", 0.0)),
                root_feather_blur=float(spec.get("root_feather_blur", 4.0)),
            )
            file_ref = spec.get("file_path", f"procedural:drop_shadow:{lid}")
        else:
            file_ref = spec["file_path"]
            fpath = ROOT / file_ref
            is_backdrop_fallback = (lid == "z01_backdrop_obsidian_wall") and (not fpath.is_file())
            if not fpath.is_file() and not is_backdrop_fallback:
                raise FileNotFoundError(f"Missing layer asset: {fpath}")
            if fpath.is_file() and "assets/brands/COSRX/layers/" in file_ref.replace("\\", "/"):
                p0 = audit_layer_edges(fpath)
                if not p0.passed:
                    raise UnclippedGatekeeperError(
                        f"Pass 0 blocked resize assembly for {lid} ({fpath.name}): "
                        f"{p0.error_code} on {p0.truncated_edges}"
                    )

            if lid == "z01_backdrop_obsidian_wall":
                if fpath.is_file():
                    im = _build_seamless_studio_backdrop(
                        fpath, cw, ch, horizon_y, content_padding=spec.get("content_padding")
                    )
                else:
                    im = _synthesize_studio_backdrop(cw, ch, bg_rgba)
                bx, by = 0, 0
            else:
                with Image.open(fpath) as raw:
                    im = raw.convert("RGBA")
                    src_crop = spec.get("source_crop")
                    if src_crop and len(src_crop) == 4:
                        im = im.crop(tuple(int(v) for v in src_crop))
                    if spec.get("kinematic_lock") == "bag_twin_1024x768":
                        if im.size != (1024, 768):
                            raise ValueError(f"Expected 1024x768 twin bag frame for {lid}, got {im.size}")
                        bag_scale = float(spec["scale"])
                        bag_cx = float(spec["cx"])
                        bag_base_y = float(spec["base_y"])
                        scaled_w = int(round(1024 * bag_scale))
                        scaled_h = int(round(768 * bag_scale))
                        bx = int(round(bag_cx - 512.0 * bag_scale))
                        by = int(round(bag_base_y - 705.0 * bag_scale))
                        im = im.resize((scaled_w, scaled_h), Image.Resampling.LANCZOS)
                    elif "target_h" in spec:
                        im, bx, by = _prepare_vburst_sprite(im, spec)
                    else:
                        if im.size != (bw, bh):
                            im = im.resize((bw, bh), Image.Resampling.LANCZOS)
                        if "angle" in spec and abs(float(spec["angle"])) >= 0.05:
                            native_cw = _measure_principal_axis_cw(im)
                            delta_cw = float(spec["angle"]) - native_cw
                            if abs(delta_cw) >= 1.0:
                                im = _rotate_premul_cw(im, delta_cw)
                                if "cx" in spec and "cy" in spec:
                                    bx = int(round(float(spec["cx"]) - im.width / 2.0))
                                    by = int(round(float(spec["cy"]) - im.height / 2.0))
                    is_white_ok = any(
                        k in lid.lower()
                        for k in (
                            "metric_30", "logo_", "cta_", "headline_", "product_",
                            "accessory_", "ulta_bag_", "circular_mirror", "swatch",
                            "droplets", "crystals", "sparkles",
                        )
                    )
                    im = _defringe_for_psd(im, allow_white_surface=is_white_ok)
                    if float(spec.get("root_feather_frac", 0.0)) > 0.0:
                        im = _apply_soft_root_feather(
                            im,
                            feather_frac=float(spec["root_feather_frac"]),
                            blur_radius=float(spec.get("root_feather_blur", 4.0)),
                        )

        # 1. Composite strictly onto cw x ch PNG buffer
        clipped_im, cl_x, cl_y = _clip_to_canvas(im, bx, by, cw, ch)
        if gname == "04_PRODUCTS" and (not is_procedural) and ("ulta_bag_front" not in lid):
            ca = np.array(clipped_im, dtype=np.float32)[..., 3] / 255.0
            products_alpha_canvas[cl_y : cl_y + clipped_im.height, cl_x : cl_x + clipped_im.width] = np.maximum(
                products_alpha_canvas[cl_y : cl_y + clipped_im.height, cl_x : cl_x + clipped_im.width],
                ca,
            )

        composite_rgba = _composite_layer_onto_canvas(
            composite_rgba, clipped_im, cl_x, cl_y, blend_mode, opacity
        )

        # 2. Append unmerged, UNCLIPPED full-body PixelLayer into PSD Group
        psd_im, psd_x, psd_y = _tight_crop_unclipped(im, bx, by)
        if blend_mode == "multiply":
            psd_layer_im = psd_im
        else:
            psd_layer_im = _apply_opacity(psd_im, opacity) if opacity < 0.999 else psd_im
        pl = groups_map[gname].create_pixel_layer(psd_layer_im, name=lid, top=psd_y, left=psd_x)
        pl.tagged_blocks.set_data(Tag.UNICODE_LAYER_NAME, lid)
        if blend_mode in BLEND_MODE_MAP:
            pl.blend_mode = BLEND_MODE_MAP[blend_mode]
        if blend_mode == "multiply" and opacity < 0.999:
            pl.opacity = int(round(opacity * 255))

        compiled_meta.append({
            "z_index": spec["z_index"],
            "layer_id": lid,
            "group_name": gname,
            "is_procedural": is_procedural,
            "file_path": file_ref,
            "bbox": [cl_x, cl_y, clipped_im.width, clipped_im.height],
            "psd_bbox_unclipped": [psd_x, psd_y, psd_im.width, psd_im.height],
            "target_bbox": [bx, by, bw, bh],
            "blend_mode": blend_mode,
            "opacity": opacity,
        })

    _audit_safe_margins_pre_save(manifest["placement"], cw, ch, compiled_meta, lateral_margin=40)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    composite_rgba.convert("RGB").save(out_png, format="PNG", icc_profile=SRGB_ICC)
    psd.save(out_psd)

    reopened = PSDImage.open(out_psd)
    actual_groups = [l.name for l in reopened if l.is_group()]
    if actual_groups != group_order:
        raise RuntimeError(f"PSD group mismatch in {out_psd.name}: {actual_groups} != {group_order}")

    qa_payload = {
        "directive_id": manifest["directive"],
        "banner_id": manifest["banner_id"],
        "placement": manifest["placement"],
        "layout_mode": manifest["layout_mode"],
        "manifest_source": str(manifest_path.relative_to(ROOT)),
        "dimensions": {"width": cw, "height": ch},
        "deliverables": {
            "png": manifest["outputs"]["png"],
            "psd": manifest["outputs"]["psd"],
        },
        "psd_groups": actual_groups,
        "layers": compiled_meta,
        "elements": manifest.get("ui_qa_elements", []),
        "elapsed_sec": round(time.time() - t0, 3),
    }
    out_json.write_text(json.dumps(qa_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    psd_mb = out_psd.stat().st_size / (1024 * 1024)
    print(
        f"[OK] {manifest['placement']:18s} ({cw}x{ch}) -> "
        f"{out_png.name} + {out_psd.name} ({len(actual_groups)} groups, {len(compiled_meta)} layers, {psd_mb:.2f} MB) in {qa_payload['elapsed_sec']}s"
    )
    return qa_payload


def main() -> int:
    for mp in MANIFEST_FILES:
        assemble_variant(mp)
    return 0


if __name__ == "__main__":
    sys.exit(main())
