"""Rebuilds ONLY the procedural furniture variants that changed and re-exports their GLBs.

Avoids a full assemble (shell + lightmaps) for furniture-only edits:
    blender --background --factory-startup --python blender/rebuild_furniture.py
    blender --background --factory-startup --python blender/rebuild_furniture.py -- beds
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config
import build_hero_furniture as hf
from assemble_villa import export_collection_glb, reset_scene


def _single(builder, name):
    def run(furn_root, pal):
        builder(hf._new_col(name, furn_root), pal)
        return [name]
    return run


def _beds(furn_root, pal):
    hf.build_master_beds(furn_root, pal)
    return [f"master_bed_{v}" for v in ("v0", "v1", "v2")]


def _stools(furn_root, pal):
    hf.build_oak_counter_stools(hf._new_col("island_stools_v0", furn_root), pal, "backed")
    hf.build_oak_counter_stools(hf._new_col("island_stools_v2", furn_root), pal, "round")
    return ["island_stools_v0", "island_stools_v2"]


GROUPS = {
    "beds": _beds,
    "sofa": _single(hf.build_japandi_low_sofa, "living_sofa_v1"),
    "coffee": _single(hf.build_oak_round_coffee, "living_coffee_v1"),
    "stools": _stools,
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    groups = [g for g in argv if g in GROUPS] or list(GROUPS)
    reset_scene()
    pal = hf.get_luxury_palette()
    furn_root = bpy.data.collections.new("FurnitureVariants")
    bpy.context.scene.collection.children.link(furn_root)
    for g in groups:
        for name in GROUPS[g](furn_root, pal):
            export_collection_glb(name, os.path.join(config.EXPORT_FURNITURE_DIR, f"{name}.glb"))


if __name__ == "__main__":
    main()
