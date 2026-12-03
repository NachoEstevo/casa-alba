"""Converts raw Poly Haven & ambientCG PBR maps and HDRIs into optimized web assets.

Outputs to ../app/public/textures/:
  - <mat_id>/diff.webp  (albedo, RGB)
  - <mat_id>/nor.webp   (OpenGL tangent-space normal, RGB)
  - <mat_id>/arm.webp   (R=AO, G=Roughness, B=Metalness, RGB)
  - hdri/<name>.hdr     (1k equirectangular HDR for Three.js PMREMGenerator)

Usage:
  python tools/prepare_web_textures.py
"""
import os
import shutil
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join(ROOT, "assets_raw")
OUT_TEX = os.path.join(ROOT, "app", "public", "textures")

# Hero surfaces stay 2048px; accents/fabrics use 1024px to keep web payload crisp and fast.
HERO_2K = {
    "herringbone_parquet",
    "oak_wood_planks",
    "slate_floor_02",
    "terrazzo_tiles",
    "marble_tiles",
    "marble_01",
    "Travertine009",
    "Travertine005",
    "Marble012",
    "Marble006",
    "Onyx013",
    "Terrazzo013",
}


def resize_img(img: Image.Image, target_size: int) -> Image.Image:
    if img.width == target_size and img.height == target_size:
        return img
    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def save_webp(img: Image.Image, path: str, quality: int = 88, lossless: bool = False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if lossless:
        img.save(path, "WEBP", lossless=True, method=4)
    else:
        img.save(path, "WEBP", quality=quality, method=4)


def find_first(folder: str, candidates):
    for name in candidates:
        p = os.path.join(folder, name)
        if os.path.isfile(p):
            return p
    return None


def process_polyhaven_textures():
    src_root = os.path.join(RAW, "textures_ph")
    if not os.path.isdir(src_root):
        return 0
    count = 0
    for mat_id in sorted(os.listdir(src_root)):
        src_dir = os.path.join(src_root, mat_id)
        if not os.path.isdir(src_dir):
            continue
        size = 2048 if mat_id in HERO_2K else 1024
        out_dir = os.path.join(OUT_TEX, mat_id)
        os.makedirs(out_dir, exist_ok=True)

        diff_p = find_first(src_dir, ["diff.jpg", "diff.png", "diff.webp"])
        nor_p = find_first(src_dir, ["nor.png", "nor.jpg"])
        arm_p = find_first(src_dir, ["arm.png", "arm.jpg"])
        rough_p = find_first(src_dir, ["rough.png", "rough.jpg"])

        if diff_p and not os.path.exists(os.path.join(out_dir, "diff.webp")):
            with Image.open(diff_p) as im:
                save_webp(resize_img(im.convert("RGB"), size), os.path.join(out_dir, "diff.webp"), quality=88)

        if nor_p and not os.path.exists(os.path.join(out_dir, "nor.webp")):
            with Image.open(nor_p) as im:
                save_webp(resize_img(im.convert("RGB"), size), os.path.join(out_dir, "nor.webp"), quality=92)

        arm_out = os.path.join(out_dir, "arm.webp")
        if not os.path.exists(arm_out):
            if arm_p:
                with Image.open(arm_p) as im:
                    save_webp(resize_img(im.convert("RGB"), size), arm_out, quality=90)
            elif rough_p:
                with Image.open(rough_p) as im:
                    g = np.array(resize_img(im.convert("L"), size), dtype=np.uint8)
                    ao = np.full_like(g, 255)
                    metal = np.zeros_like(g)
                    rgb = np.stack([ao, g, metal], axis=-1)
                    save_webp(Image.fromarray(rgb, mode="RGB"), arm_out, quality=90)
        count += 1
        print(f"[WEB TEX PH] {mat_id} ({size}px)", flush=True)
    return count


def process_ambientcg_textures():
    src_root = os.path.join(RAW, "textures_acg")
    if not os.path.isdir(src_root):
        return 0
    count = 0
    for mat_id in sorted(os.listdir(src_root)):
        src_dir = os.path.join(src_root, mat_id)
        if not os.path.isdir(src_dir):
            continue
        size = 2048 if mat_id in HERO_2K else 1024
        out_dir = os.path.join(OUT_TEX, mat_id)
        os.makedirs(out_dir, exist_ok=True)

        files = os.listdir(src_dir)
        col_f = next((f for f in files if "_color." in f.lower()), None)
        nor_f = next((f for f in files if "_normalgl." in f.lower()), None)
        rgh_f = next((f for f in files if "_roughness." in f.lower()), None)
        ao_f = next((f for f in files if "_ambientocclusion." in f.lower()), None)

        if col_f and not os.path.exists(os.path.join(out_dir, "diff.webp")):
            with Image.open(os.path.join(src_dir, col_f)) as im:
                save_webp(resize_img(im.convert("RGB"), size), os.path.join(out_dir, "diff.webp"), quality=88)

        if nor_f and not os.path.exists(os.path.join(out_dir, "nor.webp")):
            with Image.open(os.path.join(src_dir, nor_f)) as im:
                save_webp(resize_img(im.convert("RGB"), size), os.path.join(out_dir, "nor.webp"), quality=92)

        arm_out = os.path.join(out_dir, "arm.webp")
        if not os.path.exists(arm_out) and rgh_f:
            with Image.open(os.path.join(src_dir, rgh_f)) as im_r:
                g = np.array(resize_img(im_r.convert("L"), size), dtype=np.uint8)
            if ao_f:
                with Image.open(os.path.join(src_dir, ao_f)) as im_a:
                    ao = np.array(resize_img(im_a.convert("L"), size), dtype=np.uint8)
            else:
                ao = np.full_like(g, 255)
            metal = np.zeros_like(g)
            rgb = np.stack([ao, g, metal], axis=-1)
            save_webp(Image.fromarray(rgb, mode="RGB"), arm_out, quality=90)
        count += 1
        print(f"[WEB TEX ACG] {mat_id} ({size}px)", flush=True)
    return count


def copy_hdris():
    src_dir = os.path.join(RAW, "hdri")
    out_dir = os.path.join(OUT_TEX, "hdri")
    os.makedirs(out_dir, exist_ok=True)
    copied = 0
    if not os.path.isdir(src_dir):
        return 0
    for f in sorted(os.listdir(src_dir)):
        if f.endswith("_1k.hdr"):
            dst = os.path.join(out_dir, f)
            if not os.path.exists(dst) or os.path.getsize(dst) != os.path.getsize(os.path.join(src_dir, f)):
                shutil.copy2(os.path.join(src_dir, f), dst)
            copied += 1
            print(f"[WEB HDRI] {f}", flush=True)
    return copied


def main():
    os.makedirs(OUT_TEX, exist_ok=True)
    n_ph = process_polyhaven_textures()
    n_acg = process_ambientcg_textures()
    n_hdr = copy_hdris()
    print(f"WEB TEXTURES READY: {n_ph} Poly Haven + {n_acg} ambientCG + {n_hdr} HDRIs -> {OUT_TEX}")


if __name__ == "__main__":
    main()
