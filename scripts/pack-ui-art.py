"""
Pack generated Boss portrait and Ending key visual raw JPG/PNG files into
budget-compliant WebP assets under public/art/ui/ for asset-audit & production build.
"""
import glob
import os
from pathlib import Path
from PIL import Image

ARTIFACT_DIR = Path(
    r"C:\Users\xuanyuan\.gemini\antigravity\brain\f2b3dce4-a7b8-40fa-a00a-1f4a819cd75f"
)
WEB_ROOT = Path(__file__).resolve().parent.parent
MAX_BYTES = 220 * 1024

TARGETS = [
    ("boss_zhenyue_raw_*.jpg", WEB_ROOT / "public/art/ui/bosses/ui_boss_zhenyue_01.webp", (640, 640)),
    ("boss_yuantong_raw_*.jpg", WEB_ROOT / "public/art/ui/bosses/ui_boss_yuantong_01.webp", (640, 640)),
    ("boss_lingshu_raw_*.jpg", WEB_ROOT / "public/art/ui/bosses/ui_boss_lingshu_01.webp", (640, 640)),
    ("boss_taixu_raw_*.jpg", WEB_ROOT / "public/art/ui/bosses/ui_boss_taixu_01.webp", (640, 640)),
    ("boss_primordial_raw_*.jpg", WEB_ROOT / "public/art/ui/bosses/ui_boss_primordial_01.webp", (640, 640)),
    ("ending_normal_raw_*.jpg", WEB_ROOT / "public/art/ui/endings/ui_ending_normal_01.webp", (960, 540)),
    ("ending_true_raw_*.jpg", WEB_ROOT / "public/art/ui/endings/ui_ending_true_01.webp", (960, 540)),
]


def save_webp_under_budget(src: Path, dst: Path, size: tuple[int, int]) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        rgb = im.convert("RGB")
        resized = rgb.resize(size, Image.Resampling.LANCZOS)
        for q in (84, 78, 72, 65):
            resized.save(dst, format="WEBP", quality=q, method=6)
            if dst.stat().st_size <= MAX_BYTES:
                break
        kb = dst.stat().st_size / 1024
        print(f"Packed {dst.relative_to(WEB_ROOT)} ({size[0]}x{size[1]}, {kb:.1f} KB)")


def main() -> None:
    for pattern, dst, size in TARGETS:
        matches = sorted(glob.glob(str(ARTIFACT_DIR / pattern)))
        if not matches:
            raise FileNotFoundError(f"Missing raw asset matching {pattern} in {ARTIFACT_DIR}")
        save_webp_under_budget(Path(matches[-1]), dst, size)


if __name__ == "__main__":
    main()
