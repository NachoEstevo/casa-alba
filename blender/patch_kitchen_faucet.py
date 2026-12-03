"""One-off: mirrors the kitchen island faucet in villa_aura.blend to the stool-side strip and re-exports villa_shell.glb.

build_architecture.py already builds it in the new position; this patch avoids a full re-assemble + lightmap bake
(arch_hardware_metal is not in any lightmap atlas, so no other mesh changes).
    blender -b villa_aura.blend --python blender/patch_kitchen_faucet.py
"""
import os
import sys

import bpy
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config
from assemble_villa import export_shell_glb

SINK_CENTER_Y = 5.64  # sink spans Y=5.38..5.90
REGION = ((1.78, 1.97), (5.70, 6.06), (0.90, 1.32))  # old faucet (drain at Z=0.68 stays)


def inside(co):
    return all(lo <= v <= hi for v, (lo, hi) in zip(co, REGION))


def main():
    ob = bpy.data.objects["arch_hardware_metal"]
    if not ob.matrix_world.is_identity:
        raise RuntimeError("arch_hardware_metal expected with identity transform")
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    faces = [f for f in bm.faces if all(inside(v.co) for v in f.verts)]
    verts = {v for f in faces for v in f.verts}
    if not faces:
        raise RuntimeError("Kitchen faucet not found (already patched?)")
    for v in verts:
        v.co.y = 2.0 * SINK_CENTER_Y - v.co.y
    bmesh.ops.reverse_faces(bm, faces=faces)  # mirroring flips winding
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    print(f"[FAUCET] mirrored {len(verts)} verts / {len(faces)} faces", flush=True)
    export_shell_glb()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(config.ROOT, "villa_aura.blend"))


if __name__ == "__main__":
    main()
