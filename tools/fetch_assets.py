"""Resumable CC0 asset downloader for Villa Aura (Poly Haven + ambientCG).

Downloads into ../assets_raw/:
  - hdri/: 2k .exr (for Cycles baking) + 1k .hdr (for Three.js PMREM)
  - textures_ph/: 2k Diffuse (.jpg), nor_gl (.png), arm (.png)
  - textures_acg/: 2K-JPG zips extracted (Color, NormalGL, Roughness, AmbientOcclusion)
  - models/: Poly Haven .blend + included textures (1k/2k)

Usage:
  python tools/fetch_assets.py
"""
import io
import json
import os
import shutil
import sys
import time
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RAW = os.path.join(ROOT, "assets_raw")
SHARED_PH = os.path.normpath(os.path.join(ROOT, "..", "assets", "polyhaven"))

UA = {"User-Agent": "villa-aura-builder/1.0"}

HDRIS = [
    "kloofendal_43d_clear_puresky",
    "qwantani_sunset_puresky",
    "qwantani_night_puresky",
]

PH_TEXTURES = [
    # Floors / Decking / Stone
    "herringbone_parquet",
    "oak_wood_planks",
    "wood_floor_deck",
    "slate_floor_02",
    "terrazzo_tiles",
    "marble_tiles",
    "marble_01",
    "granite_tile_02",
    # Plaster / Stucco / Walls
    "clay_plaster",
    "white_plaster_02",
    "plaster_grey_04",
    "patterned_clay_plaster",
    # Wood Veneers
    "oak_veneer_01",
    "smoked_walnut_veneer",
    "black_oak_veneer",
    # Fabrics & Upholstery
    "wool_boucle",
    "rough_linen",
    "brown_leather",
    "poly_wool_herringbone",
]

ACG_TEXTURES = [
    "Travertine009",
    "Travertine005",
    "Marble012",
    "Marble006",
    "Onyx013",
    "Plaster001",
    "Terrazzo013",
]

PH_MODELS = {
    # Hero swappable seating / tables (2k textures)
    "sofa_02": "2k",
    "sofa_03": "2k",
    "mid_century_lounge_chair": "2k",
    "modern_arm_chair_01": "2k",
    "dining_chair_02": "2k",
    "bar_chair_round_01": "2k",
    "wooden_stool_02": "1k",
    "Ottoman_01": "1k",
    "modern_coffee_table_01": "2k",
    "modern_coffee_table_02": "2k",
    "coffee_table_round_01": "2k",
    "WoodenTable_01": "2k",
    "round_wooden_table_01": "2k",
    "side_table_01": "1k",
    "ClassicConsole_01": "1k",
    # Lighting & Decor (1k textures)
    "modern_ceiling_lamp_01": "1k",
    "Chandelier_03": "1k",
    "ceramic_vase_01": "1k",
    "ceramic_vase_02": "1k",
    "ceramic_vase_04": "1k",
    "brass_vase_01": "1k",
    "brass_candleholders": "1k",
    "decorative_book_set_01": "1k",
    "throw_pillows_01": "1k",
    "wooden_bowl_01": "1k",
    "hanging_picture_frame_01": "1k",
    "marble_bust_01": "1k",
    # Greenery (1k)
    "pachira_aquatica_01": "1k",
    "calathea_orbifolia_01": "1k",
    "potted_plant_01": "1k",
    "potted_plant_02": "1k",
    "potted_plant_04": "1k",
    # Exterior Mediterranean trees / shrubs
    "tree_small_02": "1k",
    "shrub_01": "1k",
}


def get_json(url, retries=3):
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.load(r)
        except Exception as e:
            last_err = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed JSON {url}: {last_err}")


def fetch_file(url, dest, expected_size=None, retries=3):
    if os.path.exists(dest):
        if expected_size is None or os.path.getsize(dest) == expected_size:
            return 0
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as f:
                while chunk := r.read(1 << 19):
                    f.write(chunk)
            size = os.path.getsize(tmp)
            if expected_size and size != expected_size:
                raise IOError(f"Size mismatch for {dest}: got {size}, expected {expected_size}")
            os.replace(tmp, dest)
            return size
        except Exception as e:
            last_err = e
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed download {url}: {last_err}")


def fetch_hdris():
    total = 0
    out_dir = os.path.join(RAW, "hdri")
    os.makedirs(out_dir, exist_ok=True)
    for hid in HDRIS:
        data = get_json(f"https://api.polyhaven.com/files/{hid}")["hdri"]
        # 2k EXR for Cycles baking
        exr = data["2k"]["exr"]
        total += fetch_file(exr["url"], os.path.join(out_dir, f"{hid}_2k.exr"), exr.get("size"))
        # 1k HDR for fast Three.js runtime PMREM
        hdr = data["1k"]["hdr"]
        total += fetch_file(hdr["url"], os.path.join(out_dir, f"{hid}_1k.hdr"), hdr.get("size"))
        print(f"[HDRI] {hid} OK", flush=True)
    return total


def fetch_ph_textures():
    total = 0
    base_dir = os.path.join(RAW, "textures_ph")
    for tid in PH_TEXTURES:
        data = get_json(f"https://api.polyhaven.com/files/{tid}")
        dest_dir = os.path.join(base_dir, tid)
        os.makedirs(dest_dir, exist_ok=True)
        # Diffuse (.jpg at 2k), nor_gl (.png at 2k), arm (.png at 2k), Rough (.png fallback)
        picks = [
            ("Diffuse", "jpg", "diff.jpg"),
            ("nor_gl", "png", "nor.png"),
            ("arm", "png", "arm.png"),
        ]
        for chan, ext, fname in picks:
            if chan not in data or "2k" not in data[chan]:
                continue
            fmt_dict = data[chan]["2k"]
            use_ext = ext if ext in fmt_dict else next(iter(fmt_dict.keys()))
            info = fmt_dict[use_ext]
            out_name = fname if use_ext == ext else f"{os.path.splitext(fname)[0]}.{use_ext}"
            total += fetch_file(info["url"], os.path.join(dest_dir, out_name), info.get("size"))
        # If arm wasn't present, fetch Rough
        if "arm" not in data and "Rough" in data and "2k" in data["Rough"]:
            fmt_dict = data["Rough"]["2k"]
            use_ext = "png" if "png" in fmt_dict else next(iter(fmt_dict.keys()))
            info = fmt_dict[use_ext]
            total += fetch_file(info["url"], os.path.join(dest_dir, f"rough.{use_ext}"), info.get("size"))
        print(f"[PH TEX] {tid} OK", flush=True)
    return total


def fetch_acg_textures():
    total = 0
    base_dir = os.path.join(RAW, "textures_acg")
    for aid in ACG_TEXTURES:
        dest_dir = os.path.join(base_dir, aid)
        marker = os.path.join(dest_dir, ".done")
        if os.path.exists(marker):
            print(f"[ACG TEX] {aid} cached", flush=True)
            continue
        meta = get_json(f"https://ambientcg.com/api/v2/full_json?id={aid}&include=downloadData")
        dls = meta["foundAssets"][0]["downloadFolders"]["default"]["downloadFiletypeCategories"]["zip"]["downloads"]
        pick = next((d for d in dls if d["attribute"] == "2K-JPG"), None) or next(
            (d for d in dls if "2K" in d["attribute"]), dls[0]
        )
        zip_path = os.path.join(base_dir, f"{aid}_2K.zip")
        total += fetch_file(pick["downloadLink"], zip_path, pick.get("size"))
        os.makedirs(dest_dir, exist_ok=True)
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.namelist():
                lower = member.lower()
                if any(k in lower for k in ["_color.", "_normalgl.", "_roughness.", "_ambientocclusion."]):
                    zf.extract(member, dest_dir)
        os.remove(zip_path)
        with open(marker, "w", encoding="utf-8") as f:
            f.write("ok\n")
        print(f"[ACG TEX] {aid} OK", flush=True)
    return total


def fetch_ph_models():
    total = 0
    base_dir = os.path.join(RAW, "models")
    for mid, res in PH_MODELS.items():
        dest_dir = os.path.join(base_dir, mid)
        shared_dir = os.path.join(SHARED_PH, mid)
        if not os.path.exists(dest_dir) and os.path.isdir(shared_dir):
            # Reuse existing shared Poly Haven blend if present
            blend_exists = any(f.endswith(".blend") for f in os.listdir(shared_dir))
            if blend_exists:
                shutil.copytree(shared_dir, dest_dir)
                print(f"[PH MODEL] {mid} reused from shared assets", flush=True)
                continue
        data = get_json(f"https://api.polyhaven.com/files/{mid}")
        blend_dict = data["blend"]
        use_res = res if res in blend_dict else next(iter(blend_dict.keys()))
        b = blend_dict[use_res]["blend"]
        total += fetch_file(b["url"], os.path.join(dest_dir, os.path.basename(b["url"])), b.get("size"))
        for rel, inc in b.get("include", {}).items():
            total += fetch_file(inc["url"], os.path.join(dest_dir, *rel.split("/")), inc.get("size"))
        print(f"[PH MODEL] {mid} ({use_res}) OK", flush=True)
    return total


def main():
    os.makedirs(RAW, exist_ok=True)
    t0 = time.time()
    downloaded = 0
    downloaded += fetch_hdris()
    downloaded += fetch_ph_textures()
    downloaded += fetch_acg_textures()
    downloaded += fetch_ph_models()
    dt = time.time() - t0
    print(f"DONE: {downloaded / 1e6:.1f} MB downloaded in {dt:.1f}s -> {RAW}", flush=True)


if __name__ == "__main__":
    main()
