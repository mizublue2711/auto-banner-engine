#!/usr/bin/env python3
"""
scripts/generate_repo_tree.py
Tự động sinh file TREE.txt làm "Bản đồ sống" cho các AI Worker.
"""
import os

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT_FILE = os.path.join(PROJECT_ROOT, "TREE.txt")

# Danh sách thư mục được phép hiển thị chi tiết file
DETAILED_DIRS = [
    "engine",
    "engine/manifests",
    "scripts",
    "config",
    "assets/brands/COSRX/layers",
    "showcase_site",
    "showcase_site/css",
    "showcase_site/data",
    "showcase_site/data/projects",
    "showcase_site/js",
    "showcase_site/locales",
    "showcase_site/deliverables",
    "showcase_site/deliverables/task1_xexymix",
    "showcase_site/deliverables/task2_meritz",
    "showcase_site/assets",
    "showcase_site/assets/cutouts",
    "showcase_site/assets/cutouts/gsshop",
    "showcase_site/assets/cutouts/meritz",
    "showcase_site/assets/cutouts/xexymix",
    "showcase_site/assets/deliverables",
    "showcase_site/assets/deliverables/cosrx",
    "showcase_site/assets/deliverables/gsshop"
]

# Các thư mục chỉ hiển thị tên folder, không liệt kê rác bên trong
COLLAPSED_DIRS = [
    "output",
    "deprecated_quarantine",
    "assets/brands/COSRX/layers/quarantine_junk",
    ".git",
    "node_modules",
    "__pycache__"
]

def generate_tree():
    lines = []
    lines.append("=" * 65)
    lines.append("AUTO-BANNER-ENGINE: BẢN ĐỒ SỐNG CẤU TRÚC CHUẨN (CANONICAL TOPOLOGY)")
    lines.append("Ghi chú: AI Worker TUYỆT ĐỐI KHÔNG tự ý tạo folder/file ngoài bản đồ này.")
    lines.append("=" * 65)

    for root, dirs, files in os.walk(PROJECT_ROOT):
        rel_root = os.path.relpath(root, PROJECT_ROOT)
        if rel_root == ".":
            level = 0
            lines.append("auto-banner-engine/")
        else:
            # Bỏ qua nếu nằm trong collapsed dirs
            if any(rel_root.startswith(c) for c in COLLAPSED_DIRS):
                continue
            level = rel_root.count(os.sep) + 1
            indent = "  " * level
            lines.append(f"{indent}├── {os.path.basename(root)}/")

        indent_file = "  " * (level + 1)

        # Lọc hiển thị file
        if rel_root == ".":
            for f in sorted(files):
                if f.endswith((".mjs", ".md", ".json", ".txt")):
                    lines.append(f"{indent_file}├── {f}")
        elif any(rel_root == d for d in DETAILED_DIRS):
            for f in sorted(files):
                if not f.startswith(".") and not f.endswith(".pyc"):
                    lines.append(f"{indent_file}├── {f}")
        elif any(rel_root.startswith(c) for c in COLLAPSED_DIRS):
            lines.append(f"{indent_file}└── [VÙNG CÁCH LY / OUTPUT - KHÔNG ĐƯỢC CAN THIỆP]")

    lines.append("=" * 65)
    content = "\n".join(lines)

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        f.write(content)
    print(f"[OK] Đã cập nhật Bản đồ sống: {OUTPUT_FILE}")

if __name__ == "__main__":
    generate_tree()
