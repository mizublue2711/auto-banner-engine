#!/usr/bin/env python3
"""
scripts/export_showcase_layers.py
Isolated export script: renders and synchronizes deliverable flat banners
and 7 isolated transparency layer stacks for COSRX & GS SHOP showcase landing page.

Strict Safety Policy:
- READ-ONLY for engine/, tasks/, config/, output/, assets/
- WRITE-ONLY to showcase_site/assets/deliverables/
"""

import os
import shutil
from PIL import Image
from psd_tools import PSDImage

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SHOWCASE_DELIV = os.path.join(ROOT_DIR, "showcase_site", "assets", "deliverables")

COSRX_OUT_DIR = os.path.join(SHOWCASE_DELIV, "cosrx")
COSRX_LAYERS_DIR = os.path.join(COSRX_OUT_DIR, "layers")

GSSHOP_OUT_DIR = os.path.join(SHOWCASE_DELIV, "gsshop")
GSSHOP_LAYERS_DIR = os.path.join(GSSHOP_OUT_DIR, "layers")


def ensure_dirs():
    for d in [COSRX_OUT_DIR, COSRX_LAYERS_DIR, GSSHOP_OUT_DIR, GSSHOP_LAYERS_DIR]:
        os.makedirs(d, exist_ok=True)
    print("✓ Created/verified destination directories")


def copy_flat_banners():
    print("\n--- [Step 1] Copying flat banners ---")
    cosrx_sources = {
        "cosrx_master_1200x1200.png": os.path.join(ROOT_DIR, "output", "TASK_COSRX", "cosrx_master_1200x1200.png"),
        "cosrx_meta_1080x1920.png": os.path.join(ROOT_DIR, "output", "TASK_COSRX", "resized", "cosrx_meta_1080x1920.png"),
        "cosrx_demandgen_1200x628.png": os.path.join(ROOT_DIR, "output", "TASK_COSRX", "resized", "cosrx_demandgen_1200x628.png"),
        "cosrx_criteo_800x1200.png": os.path.join(ROOT_DIR, "output", "TASK_COSRX", "resized", "cosrx_criteo_800x1200.png"),
    }
    for name, src in cosrx_sources.items():
        dst = os.path.join(COSRX_OUT_DIR, name)
        if os.path.exists(src):
            shutil.copy2(src, dst)
            print(f"  [COSRX] Copied {name} ({os.path.getsize(dst):,} bytes)")

    gsshop_sources = {
        "gsshop_master_1080x1080.png": os.path.join(ROOT_DIR, "output", "TASK_GSSHOP", "gsshop_master_1080x1080.png"),
        "gsshop_1200x600.png": os.path.join(ROOT_DIR, "output", "TASK_GSSHOP", "gsshop_1200x600.png"),
        "gsshop_300x250.png": os.path.join(ROOT_DIR, "output", "TASK_GSSHOP", "gsshop_300x250.png"),
        "gsshop_800x1500.png": os.path.join(ROOT_DIR, "output", "TASK_GSSHOP", "gsshop_800x1500.png"),
    }
    for name, src in gsshop_sources.items():
        dst = os.path.join(GSSHOP_OUT_DIR, name)
        if os.path.exists(src):
            shutil.copy2(src, dst)
            print(f"  [GS SHOP] Copied {name} ({os.path.getsize(dst):,} bytes)")


def composite_layers(psd_width, psd_height, layer_items):
    canvas = Image.new("RGBA", (psd_width, psd_height), (0, 0, 0, 0))
    for layer in layer_items:
        try:
            pil_img = layer.composite()
            if pil_img:
                canvas.alpha_composite(pil_img, dest=(layer.left, layer.top))
        except Exception as e:
            print(f"    Error compositing layer {layer.name}: {e}")
    return canvas


def get_all_leaf_layers(group_or_layer):
    leaves = []
    if group_or_layer.is_group():
        for child in group_or_layer:
            leaves.extend(get_all_leaf_layers(child))
    else:
        leaves.append(group_or_layer)
    return leaves


def find_layers_by_name(node, names_set):
    found = []
    if node.name in names_set:
        found.append(node)
    if node.is_group():
        for child in node:
            found.extend(find_layers_by_name(child, names_set))
    return found


def export_cosrx_layers():
    print("\n--- [Step 2] Rendering & Exporting COSRX 7 Layers from Master PSD ---")
    psd_path = os.path.join(ROOT_DIR, "output", "TASK_COSRX", "cosrx_master_1200x1200.psd")
    print(f"  Loading master PSD: {psd_path}")
    psd = PSDImage.open(psd_path)
    W, H = psd.width, psd.height

    top_layers = {l.name: l for l in psd}
    all_leaves = {l.name: l for l in get_all_leaf_layers(psd)}

    def collect(names):
        res = []
        for n in names:
            if n in top_layers:
                res.extend(get_all_leaf_layers(top_layers[n]))
            elif n in all_leaves:
                res.append(all_leaves[n])
            else:
                matches = find_layers_by_name(psd, {n})
                if matches:
                    for m in matches:
                        res.extend(get_all_leaf_layers(m))
                else:
                    print(f"    Warning: layer name '{n}' not found in COSRX PSD")
        return res

    layers_def = [
        (
            "01_backdrop_obsidian.png",
            ["01_BACKDROP", "02_PEDESTAL_STAGE"],
            "Nền đen obsidian kèm gương và bệ đá",
        ),
        (
            "02a_ulta_bag_back.png",
            ["z03b_ulta_bag_back"],
            "Lưng túi cam Ulta và quai xách sau",
        ),
        (
            "03_products_floating.png",
            [
                "z04a_product_holiday_kit",
                "z04b_product_snail_essence",
                "z04c_product_peptide_serum",
                "z04e_accessory_brush_applicator",
                "z04d_product_pdrn_glaze_mask",
                "z04f_product_snail_cream",
                "05_PARTICLES_SWATCHES",
            ],
            "Cụm 5-6 sản phẩm mỹ phẩm lơ lửng kèm hiệu ứng",
        ),
        (
            "02b_ulta_bag_front.png",
            ["z03a_ulta_bag_contact_shadow", "z04_shadow_inner_rim", "z04g_ulta_bag_front"],
            "Mặt trước túi cam Ulta & bóng tiếp xúc",
        ),
        (
            "04_liquid_chrome_headline.png",
            ["z12a_logo_cosrx", "z12b_logo_ulta", "z14_headline_black_friday"],
            "Chữ 3D BLACK FRIDAY kèm logos",
        ),
        (
            "05_silver_ribbon.png",
            ["z13_ribbon_early_access"],
            "Dải nơ bạc EARLY ACCESS",
        ),
        (
            "06_discount_badge.png",
            ["z11b_hero_metric_30_mesh"],
            "Huy hiệu UP TO 30% OFF",
        ),
        (
            "07_cta_dock.png",
            ["z11a_ui_dock_capsule_bar", "z15_cta_capsule_shop_now"],
            "Thanh dock và nút SHOP NOW >",
        ),
    ]

    # Clean legacy 02_ulta_bag.png if present
    legacy_file = os.path.join(COSRX_LAYERS_DIR, "02_ulta_bag.png")
    if os.path.exists(legacy_file):
        os.remove(legacy_file)
        print("  [COSRX] Removed legacy 02_ulta_bag.png")

    for filename, item_names, desc in layers_def:
        leaf_nodes = collect(item_names)
        canvas = composite_layers(W, H, leaf_nodes)
        out_path = os.path.join(COSRX_LAYERS_DIR, filename)
        canvas.save(out_path, format="PNG")
        print(f"  [COSRX Layer] {filename} -> {desc} ({os.path.getsize(out_path):,} bytes, {canvas.size})")


def export_gsshop_layers():
    print("\n--- [Step 3] Rendering & Exporting GS SHOP 7 Layers from Master PSD ---")
    psd_path = os.path.join(ROOT_DIR, "output", "TASK_GSSHOP", "gsshop_master_1080x1080.psd")
    print(f"  Loading master PSD: {psd_path}")
    psd = PSDImage.open(psd_path)
    W, H = psd.width, psd.height

    top_layers = {l.name: l for l in psd}
    all_leaves = {l.name: l for l in get_all_leaf_layers(psd)}

    def collect(names):
        res = []
        for n in names:
            if n in top_layers:
                res.extend(get_all_leaf_layers(top_layers[n]))
            elif n in all_leaves:
                res.append(all_leaves[n])
            else:
                matches = find_layers_by_name(psd, {n})
                if matches:
                    for m in matches:
                        res.extend(get_all_leaf_layers(m))
                else:
                    print(f"    Warning: layer name '{n}' not found in GS SHOP PSD")
        return res

    layers_def = [
        (
            "01_backdrop_azure.png",
            [
                "01_Backdrop",
                "Snow_Tier_2_Box_Bed (snow_tier_2_box_bed.png)",
                "04_Atmosphere_Particles",
            ],
            "Nền xanh gradient tuyết & hạt tuyết",
        ),
        (
            "02_giftbox_base.png",
            [
                "Box_Contact_Shadow (decor_box_contact_shadow.png)",
                "Box_Back_Interior (decor_box_back_interior.png)",
                "Box_Front_Rim (decor_box_front_rim.png)",
            ],
            "Đáy hộp quà mở nắp & lòng hộp",
        ),
        (
            "03_products_burst.png",
            [
                "Tucked_Toilet_Paper (Lốc giấy Kleenex)",
                "Tucked_Toilet_Paper (Lốc giấy Kleenex) copy",
                "Tucked_Tangerine_Cluster (tangerine_overflow_cluster.png)",
                "Tucked_Tangerine_Cluster (tangerine_overflow_cluster.png) copy",
                "Shopping_Bag_Pink (08_hero_shopping_bag_pink.png)",
                "Burst_Knit_Sweater (08_hero_knit_sweater.png)",
                "Burst_Puffer_Jacket (08_hero_puffer_jacket.png)",
                "Decor_Bauble (10_decor_bauble.png)",
                "Decor_Bauble_Sparkles (10_decor_bauble_sparkles.png)",
                "Decor_Candy_Cane (10_decor_candy_cane.png)",
                "Decor_Snowflake (10_decor_snowflake.png)",
                "Decor_Snowflake (10_decor_snowflake.png) copy",
                "Flying_Tangerine_Left (10_decor_flying_tangerine + leaves)",
                "Flying_Tangerine_Right (10_decor_flying_tangerine + leaves)",
            ],
            "Cụm sản phẩm mùa đông & decor bung tỏa",
        ),
        (
            "04_giftbox_lid_ribbon.png",
            [
                "Ribbon_Flutter_Left (decor_ribbon_flutter_left.png)",
                "Ribbon_Flutter_Right (decor_ribbon_flutter_right.png)",
                "Decor_Flying_Lid (09_decor_box_lid_flying.png)",
            ],
            "Nắp hộp quà & nơ xanh bay",
        ),
        (
            "05_live_badge.png",
            [
                "Header_Mobile_Live_Logo (MOBILE LIVE)",
                "Header_Frosted_Glass_Capsule",
            ],
            "Badge LIVE màu hồng & capsule thanh điều hướng",
        ),
        (
            "06_headline_copy.png",
            [
                "Headline_3D (GS SHOP 라이브특가 — 13_ui_headline_3d.png)",
            ],
            "Chữ tiêu đề 3D 모바일라이브 겨울 혜택",
        ),
        (
            "07_cta_dock.png",
            [
                "Bottom_CTA_Pill",
            ],
            "Nút CTA pill",
        ),
    ]

    for filename, item_names, desc in layers_def:
        leaf_nodes = collect(item_names)
        canvas = composite_layers(W, H, leaf_nodes)
        out_path = os.path.join(GSSHOP_LAYERS_DIR, filename)
        canvas.save(out_path, format="PNG")
        print(f"  [GS SHOP Layer] {filename} -> {desc} ({os.path.getsize(out_path):,} bytes, {canvas.size})")


def main():
    print("================================================================")
    print("EXPORT & SYNC LAYER STACKS FOR SHOWCASE LANDING PAGE")
    print("================================================================")
    ensure_dirs()
    copy_flat_banners()
    export_cosrx_layers()
    export_gsshop_layers()
    print("\n✅ ALL EXPORT TASKS COMPLETED SUCCESSFULLY!")


if __name__ == "__main__":
    main()

