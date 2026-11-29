#!/usr/bin/env python3
"""
Unit tests for engine/qa_resize_inspector.py
Covers the 4-Pass Independent Multi-Size Resize QA Pipeline:
  - Pass 1: Asset Aspect Ratio Integrity / Zero Distortion (< 0.5%)
  - Pass 2: Safe-Zone & Bleed Margins (40px standard margin)
  - Pass 3: CTA Typography Fill Ratio (68.0% - 82.0%) & Center/Split-Left Alignment
  - Pass 4: Layer & Alpha Completeness + Compliance Table generation
"""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import qa_resize_inspector as qri


def _make_manifest(width: int = 1080, height: int = 1080, layers=None, elements=None):
    return {
        "dimensions": {"width": width, "height": height},
        "layers": layers if layers is not None else [],
        "elements": elements if elements is not None else [],
    }


class TestQAResizeInspector(unittest.TestCase):
    # ------------------------------------------------------------------
    # PASS 1: Asset Ratio Integrity / Zero Distortion
    # ------------------------------------------------------------------
    def test_pass1_zero_distortion_passes_exact_ratio(self):
        master = _make_manifest(
            1080,
            1080,
            layers=[
                {"layer_id": "hero_puffer", "bbox": {"x": 100, "y": 200, "width": 400, "height": 500}},
                {"layer_id": "gift_box", "bbox": {"x": 300, "y": 500, "width": 300, "height": 300}},
            ],
        )
        target = _make_manifest(
            800,
            1500,
            layers=[
                {"layer_id": "hero_puffer", "bbox": {"x": 80, "y": 400, "width": 320, "height": 400}},
                {"layer_id": "gift_box", "bbox": {"x": 200, "y": 800, "width": 240, "height": 240}},
            ],
        )
        res = qri.assert_zero_distortion_integrity(target, master, max_distortion_pct=0.5)
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["checked_layers"], 2)
        self.assertLess(res["max_drift_percent"], 0.5)

    def test_pass1_zero_distortion_detects_stretching(self):
        master = _make_manifest(
            1080,
            1080,
            layers=[
                {"layer_id": "hero_puffer", "bbox": {"x": 100, "y": 200, "width": 400, "height": 500}},
            ],
        )
        # Stretched width by +15% -> aspect ratio drift >> 0.5%
        target = _make_manifest(
            1200,
            600,
            layers=[
                {"layer_id": "hero_puffer", "bbox": {"x": 600, "y": 100, "width": 460, "height": 500}},
            ],
        )
        with self.assertRaises(AssertionError) as ctx:
            qri.audit_aspect_ratio_preservation(target, master, max_distortion_pct=0.5)
        self.assertIn("STRETCHING DETECTED", str(ctx.exception))

    def test_pass1_exempt_layers_ignored(self):
        master = _make_manifest(
            1080,
            1080,
            layers=[
                {"layer_id": "bg_gradient", "bbox": {"x": 0, "y": 0, "width": 1080, "height": 1080}},
            ],
        )
        target = _make_manifest(
            1200,
            600,
            layers=[
                {"layer_id": "bg_gradient", "bbox": {"x": 0, "y": 0, "width": 1200, "height": 600}},
            ],
        )
        res = qri.audit_aspect_ratio_preservation(
            target, master, max_distortion_pct=0.5, exempt_ids={"bg_gradient"}
        )
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["checked_layers"], 0)

    # ------------------------------------------------------------------
    # PASS 2: Safe-Zone Margin (40px standard)
    # ------------------------------------------------------------------
    def test_pass2_safe_zone_40px_pass(self):
        target = _make_manifest(
            1080,
            1080,
            elements=[
                {"role": "logo", "bbox": {"x": 48, "y": 48, "width": 160, "height": 44}},
                {"role": "headline", "bbox": {"x": 140, "y": 180, "width": 800, "height": 160}},
                {"role": "cta", "bbox": {"x": 290, "y": 940, "width": 500, "height": 84}},
            ],
        )
        margins = {"top": 40, "bottom": 40, "left": 40, "right": 40}
        res = qri.audit_safe_zones(target, margins, canvas_size=(1080, 1080))
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["issues"], [])

    def test_pass2_safe_zone_40px_violation(self):
        target = _make_manifest(
            1080,
            1080,
            elements=[
                # x=12 violates left=40px safe margin
                {"role": "logo", "bbox": {"x": 12, "y": 48, "width": 160, "height": 44}},
            ],
        )
        margins = {"top": 40, "bottom": 40, "left": 40, "right": 40}
        res = qri.audit_safe_zones(target, margins, canvas_size=(1080, 1080))
        self.assertEqual(res["status"], "FAIL")
        self.assertGreater(len(res["issues"]), 0)

    # ------------------------------------------------------------------
    # PASS 3: CTA Typography Fill Ratio (68% - 82%) & Alignment Rules
    # ------------------------------------------------------------------
    def test_pass3_cta_fill_ratio_pass_and_fail_bounds(self):
        # 75.0% fill -> PASS
        manifest_ok = _make_manifest(
            1080,
            1080,
            elements=[
                {
                    "role": "cta",
                    "bbox": {"x": 290, "y": 940, "width": 500, "height": 84},
                    "cta_text_bbox": {"x": 352, "y": 960, "width": 375, "height": 40},
                }
            ],
        )
        res_ok = qri.assert_cta_typography_fill_ratio(None, manifest_ok, 68.0, 82.0)
        self.assertEqual(res_ok["status"], "PASS")
        self.assertAlmostEqual(res_ok["metrics"]["fill_ratio_percent"], 75.0, places=1)

        # 50.0% fill -> FAIL (< 68%)
        manifest_low = _make_manifest(
            1080,
            1080,
            elements=[
                {
                    "role": "cta",
                    "bbox": {"x": 290, "y": 940, "width": 500, "height": 84},
                    "cta_text_bbox": {"x": 415, "y": 960, "width": 250, "height": 40},
                }
            ],
        )
        res_low = qri.assert_cta_typography_fill_ratio(None, manifest_low, 68.0, 82.0)
        self.assertEqual(res_low["status"], "FAIL")

        # 90.0% fill -> FAIL (> 82%)
        manifest_high = _make_manifest(
            1080,
            1080,
            elements=[
                {
                    "role": "cta",
                    "bbox": {"x": 290, "y": 940, "width": 500, "height": 84},
                    "cta_text_bbox": {"x": 315, "y": 960, "width": 450, "height": 40},
                }
            ],
        )
        res_high = qri.assert_cta_typography_fill_ratio(None, manifest_high, 68.0, 82.0)
        self.assertEqual(res_high["status"], "FAIL")

    def test_pass3_cta_fill_ratio_pixel_scan_fallback(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            img_path = Path(tmpdir) / "cta_test.png"
            img = Image.new("RGB", (600, 200), (15, 120, 255))
            draw = ImageDraw.Draw(img)
            # CTA button at x=[50..550] (width=500), white text bar width=370 (74.0%)
            draw.rectangle([50, 60, 550, 140], fill=(0, 85, 210))
            draw.rectangle([115, 85, 485, 115], fill=(255, 255, 255))
            img.save(img_path)

            manifest = _make_manifest(
                600,
                200,
                elements=[{"role": "cta", "bbox": {"x": 50, "y": 60, "width": 500, "height": 80}}],
            )
            res = qri.assert_cta_typography_fill_ratio(img_path, manifest, 68.0, 82.0)
            self.assertEqual(res["status"], "PASS")
            self.assertGreaterEqual(res["metrics"]["fill_ratio_percent"], 68.0)
            self.assertLessEqual(res["metrics"]["fill_ratio_percent"], 82.0)

    def test_pass3_alignment_center_and_split_left(self):
        # Center-aligned 800x1500 (center X = 400.0)
        center_manifest = _make_manifest(
            800,
            1500,
            elements=[
                {"role": "logo", "bbox": {"x": 320, "y": 50, "width": 160, "height": 40}},
                {"role": "glass_capsule", "bbox": {"x": 250, "y": 110, "width": 300, "height": 50}},
                {"role": "headline", "bbox": {"x": 100, "y": 200, "width": 600, "height": 140}},
                {"role": "cta", "bbox": {"x": 180, "y": 1340, "width": 440, "height": 80}},
            ],
        )
        res_center = qri.assert_layout_alignment_rules(
            center_manifest, "CENTER_MODE", {"width": 800, "height": 1500, "alignment_mode": "CENTER_MODE"}
        )
        self.assertEqual(res_center["status"], "PASS")

        # Split-left 1200x600 (flush-left anchor X = 50px, left col right <= 540px)
        split_manifest = _make_manifest(
            1200,
            600,
            elements=[
                {"role": "logo", "bbox": {"x": 50, "y": 40, "width": 160, "height": 40}},
                {"role": "glass_capsule", "bbox": {"x": 50, "y": 100, "width": 260, "height": 44}},
                {"role": "headline", "bbox": {"x": 50, "y": 170, "width": 460, "height": 140}},
                {"role": "cta", "bbox": {"x": 50, "y": 460, "width": 340, "height": 64}},
            ],
        )
        res_split = qri.assert_layout_alignment_rules(
            split_manifest, "TWO_COLUMN_SPLIT", {"width": 1200, "height": 600, "alignment_mode": "SPLIT_LEFT_MODE"}
        )
        self.assertEqual(res_split["status"], "PASS")

    # ------------------------------------------------------------------
    # PASS 4: Compliance Table Generation
    # ------------------------------------------------------------------
    def test_pass4_compliance_table_generation(self):
        sample_result = {
            "target_image": "output/TASK_GSSHOP/gsshop_1200x600.png",
            "size_key": "1200x600",
            "layout_mode": "TWO_COLUMN_SPLIT",
            "status": "PASS",
            "passes": {
                "pass_1_aspect_ratio": {"status": "PASS", "max_drift_percent": 0.0, "checked_layers": 5},
                "pass_2_safe_zones": {"status": "PASS"},
                "pass_3_layout_integrity": {"status": "PASS"},
                "pass_4_layer_completeness": {"status": "PASS"},
            },
        }
        table = qri.generate_qa_compliance_table(sample_result)
        self.assertIn("1200x600", table)
        self.assertIn("PASS", table)


if __name__ == "__main__":
    unittest.main()
