"""Derives `lime_plaster_soft` from CC0 Plaster001: a calm, low-contrast lime plaster for walls and ceilings.

white_plaster_02 has dark high-contrast blotches that read as damp stains at room scale. This keeps
Plaster001's seamless fine grain, halves its contrast and re-centres it on white_plaster_02's mean
so the existing per-preset wall tints keep their calibrated tone.

    python tools/make_soft_plaster.py
"""
import os
import shutil

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "app", "public", "textures")
SRC, REF, OUT = "Plaster001", "white_plaster_02", "lime_plaster_soft"
CONTRAST = 0.5


def main():
    src = np.asarray(Image.open(os.path.join(TEX, SRC, "diff.webp")).convert("RGB"), dtype=np.float32)
    ref = np.asarray(Image.open(os.path.join(TEX, REF, "diff.webp")).convert("RGB"), dtype=np.float32)
    lum = src.mean(axis=2, keepdims=True)
    target = ref.reshape(-1, 3).mean(axis=0).mean()
    soft = target + (lum - lum.mean()) * CONTRAST
    soft = np.clip(np.repeat(soft, 3, axis=2), 0, 255).astype(np.uint8)
    os.makedirs(os.path.join(TEX, OUT), exist_ok=True)
    Image.fromarray(soft).save(os.path.join(TEX, OUT, "diff.webp"), quality=90)
    for name in ("nor.webp", "arm.webp"):
        shutil.copyfile(os.path.join(TEX, SRC, name), os.path.join(TEX, OUT, name))
    print(f"[soft plaster] {OUT}: mean {soft.mean():.1f} (ref {target:.1f})")


if __name__ == "__main__":
    main()
