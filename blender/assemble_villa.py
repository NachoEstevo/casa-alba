"""Assembles Villa Aura (Seamless Architecture + Quiet-Luxury Designer Furniture
+ Re-dressed Poly Haven Scanned Models + Sculpted Planters & Olive/Cypress Trees),
saves villa_aura.blend, exports villa_shell.glb, roof_cutaway.glb, all swappable
furniture/*.glb variants, validates GLBs, and writes app/public/manifest.json.
"""
import json
import math
import os
import struct
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config
import build_architecture
import build_hero_furniture


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _world_bbox(objs):
    inf = 1e9
    mn = Vector((inf, inf, inf))
    mx = Vector((-inf, -inf, -inf))
    for ob in objs:
        if ob.type != "MESH" or not ob.data or len(ob.data.vertices) == 0:
            continue
        for corner in ob.bound_box:
            wc = ob.matrix_world @ Vector(corner)
            mn.x = min(mn.x, wc.x)
            mn.y = min(mn.y, wc.y)
            mn.z = min(mn.z, wc.z)
            mx.x = max(mx.x, wc.x)
            mx.y = max(mx.y, wc.y)
            mx.z = max(mx.z, wc.z)
    return mn, mx


def tint_existing_material(mat, tint_rgb, roughness=None):
    """Multiply-tint a Poly Haven material's diffuse map cleanly while preserving its scanned normal/creases."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
    if not bsdf:
        return
    if roughness is not None:
        bsdf.inputs["Roughness"].default_value = roughness
    bc = bsdf.inputs["Base Color"]
    if bc.is_linked:
        src_out = bc.links[0].from_socket
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        mul.inputs[7].default_value = (*tint_rgb, 1.0)
        nt.links.new(src_out, mul.inputs[6])
        nt.links.new(mul.outputs[2], bc)
    else:
        bc.default_value = (*tint_rgb, 1.0)


def import_ph_asset(model_id, target_col, name_prefix="", target_max_xy=None, target_height=None, rot_z_deg=0.0, only_objects=None):
    asset_dir = os.path.join(config.MODELS_DIR, model_id)
    if not os.path.isdir(asset_dir):
        print(f"[WARN] Missing Poly Haven model dir: {asset_dir}", flush=True)
        return []
    blends = [f for f in os.listdir(asset_dir) if f.endswith(".blend")]
    if not blends:
        return []
    blend_path = os.path.join(asset_dir, blends[0])

    before_imgs = set(bpy.data.images)
    with bpy.data.libraries.load(blend_path, link=False) as (src, dst):
        if only_objects is not None:
            names = [n for n in src.objects if n in only_objects]
        else:
            names = [n for n in src.objects if not any(bad in n.lower() for bad in ("_lod1", "_lod2", "_lod3", "collider", "camera", "light", "sun"))]
        if not names:
            names = list(src.objects)
        dst.objects = names

    for img in set(bpy.data.images) - before_imgs:
        fp = img.filepath
        if fp.startswith("//"):
            rel = fp[2:].replace("\\", "/")
            cand = os.path.join(asset_dir, rel)
            if os.path.isfile(cand):
                img.filepath = cand

    mesh_objs = []
    for ob in dst.objects:
        if ob is None or ob.type != "MESH":
            continue
        bpy.context.scene.collection.objects.link(ob)
        mesh_objs.append(ob)

    bpy.context.view_layer.update()
    for ob in mesh_objs:
        mw = ob.matrix_world.copy()
        ob.parent = None
        ob.matrix_world = mw
        for m in list(ob.modifiers):
            try:
                ob.modifiers.remove(m)
            except Exception:
                pass
        poly_count = len(ob.data.polygons)
        if poly_count > 14000:
            dec = ob.modifiers.new("DecimateWeb", "DECIMATE")
            dec.ratio = 14000.0 / float(poly_count)
            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            try:
                bpy.ops.object.modifier_apply(modifier=dec.name)
            except Exception:
                pass
        bpy.context.scene.collection.objects.unlink(ob)
        target_col.objects.link(ob)

    if not mesh_objs:
        return []

    bpy.context.view_layer.update()
    mn, mx = _world_bbox(mesh_objs)
    size = mx - mn
    scale_factor = 1.0
    if target_max_xy is not None and max(size.x, size.y) > 1e-4:
        scale_factor = target_max_xy / max(size.x, size.y)
    elif target_height is not None and size.z > 1e-4:
        scale_factor = target_height / size.z

    cx = (mn.x + mx.x) * 0.5
    cy = (mn.y + mx.y) * 0.5
    min_z = mn.z

    rot = Matrix.Rotation(math.radians(rot_z_deg), 4, "Z")
    shift = Matrix.Translation((-cx, -cy, -min_z))
    scl = Matrix.Diagonal((scale_factor, scale_factor, scale_factor, 1.0))
    xf = rot @ scl @ shift

    for idx, ob in enumerate(mesh_objs):
        ob.matrix_world = xf @ ob.matrix_world
        if name_prefix:
            ob.name = f"{name_prefix}_{idx:02d}"

    bpy.context.view_layer.update()
    return mesh_objs


def place_objects(objs, pos, rot_z_deg=0.0):
    rot = Matrix.Rotation(math.radians(rot_z_deg), 4, "Z")
    tr = Matrix.Translation(pos)
    xf = tr @ rot
    for ob in objs:
        ob.matrix_world = xf @ ob.matrix_world


def duplicate_into_col(objs, target_col, prefix):
    out = []
    for idx, ob in enumerate(objs):
        dup = ob.copy()
        dup.data = ob.data.copy()
        dup.name = f"{prefix}_{idx:02d}"
        target_col.objects.link(dup)
        out.append(dup)
    return out


def assign_material_to_objs(objs, mat):
    for ob in objs:
        if ob.type != "MESH":
            continue
        ob.data.materials.clear()
        ob.data.materials.append(mat)


def build_polyhaven_variants(furn_root, pal):
    """Build designer furniture variants using correctly-oriented Poly Haven scanned assets + quiet-luxury dressing."""
    def subcol(name):
        c = bpy.data.collections.get(name)
        if not c:
            c = bpy.data.collections.new(name)
            furn_root.children.link(c)
        return c

    # 1. Living Sofa v2 (sofa_02 leather Chesterfield). v1 is the procedural Japandi low sofa.
    # Note: Poly Haven sofas face -Y natively -> rot_z_deg = 0.0!
    s2 = import_ph_asset("sofa_02", subcol("living_sofa_v2"), "sofa_v2", target_max_xy=2.65, rot_z_deg=0.0)
    for ob in s2:
        for m in ob.data.materials:
            if m and "plane" not in ob.name.lower():
                tint_existing_material(m, (0.48, 0.22, 0.11), roughness=0.38)

    # 2. Living Coffee Table v2 (v1 is the procedural Japandi oak drum table)
    c2 = import_ph_asset("modern_coffee_table_01", subcol("living_coffee_v2"), "coffee_v2", target_max_xy=1.32)
    for ob in c2:
        for m in ob.data.materials:
            if m:
                tint_existing_material(m, (0.48, 0.44, 0.40), roughness=0.38)

    # 3. Living Accent Chair v0 (mid_century_lounge_chair!), v1 (modern_arm_chair_01!), (v2 = sculpted ivory barrel in hero!)
    ch0 = import_ph_asset("mid_century_lounge_chair", subcol("living_chair_v0"), "chair_v0", target_max_xy=0.88, rot_z_deg=0.0)
    for ob in ch0:
        for m in ob.data.materials:
            if m:
                tint_existing_material(m, (0.96, 0.90, 0.82), roughness=0.68)

    ch1 = import_ph_asset("modern_arm_chair_01", subcol("living_chair_v1"), "chair_v1", target_max_xy=0.88, rot_z_deg=0.0)
    for ob in ch1:
        for m in ob.data.materials:
            if m:
                tint_existing_material(m, (0.58, 0.56, 0.54), roughness=0.62)

    # 4. Populate ALL 3 Dining Sets with REAL Scanned Poly Haven 'dining_chair_02' (duplicate BEFORE placing so zero compound offsets!)
    oval_spots = [
        (-0.62, 0.58, 10.0), (0.0, 0.63, 0.0), (0.62, 0.58, -10.0),
        (-0.62, -0.58, 170.0), (0.0, -0.63, 180.0), (0.62, -0.58, 190.0),
    ]
    rect_spots = [
        (-0.68, 0.60, 0.0), (0.0, 0.60, 0.0), (0.68, 0.60, 0.0),
        (-0.68, -0.60, 180.0), (0.0, -0.60, 180.0), (0.68, -0.60, 180.0),
    ]
    chair_tints = {
        "dining_set_v0": ((0.94, 0.90, 0.84), 0.78, oval_spots),
        "dining_set_v1": ((0.54, 0.34, 0.22), 0.44, rect_spots),
        "dining_set_v2": ((0.88, 0.82, 0.72), 0.82, oval_spots),
    }
    for dcol_name, (ctint, crough, chair_spots) in chair_tints.items():
        dcol = subcol(dcol_name)
        base_chair = import_ph_asset("dining_chair_02", dcol, f"{dcol_name}_chair_src", target_height=0.88, rot_z_deg=0.0)
        for ob in base_chair:
            for m in ob.data.materials:
                if m:
                    tint_existing_material(m, ctint, roughness=crough)
        dups = [duplicate_into_col(base_chair, dcol, f"{dcol_name}_c{idx}") for idx in range(1, len(chair_spots))]
        place_objects(base_chair, (chair_spots[0][0], chair_spots[0][1], 0.0), rot_z_deg=chair_spots[0][2])
        for dup, (cx, cy, rz) in zip(dups, chair_spots[1:]):
            place_objects(dup, (cx, cy, 0.0), rot_z_deg=rz)

    # 5. Kitchen island stools are all procedural (build_hero_furniture.build_oak_counter_stools / tubular v1).


def build_static_dressing(root_col):
    """Place permanent curated Poly Haven indoor/outdoor botanicals, Office lounge, sculpture & ceramics."""
    dress_col = bpy.data.collections.new("StaticPolyHavenProps")
    root_col.children.link(dress_col)

    placements = [
        # Indoor single-specimen plants inside travertine planters or self-potted
        ("pachira_aquatica_01", "prop_plant_living", (8.85, -0.15, 0.30), 1.55, 25.0, ("pachira_aquatica_01_bark_a", "pachira_aquatica_01_leaves_a")),
        ("calathea_orbifolia_01", "prop_plant_bath", (-4.72, 7.98, 0.20), 0.56, -40.0, ("calathea_orbifolia_01_a",)),
        ("calathea_orbifolia_01", "prop_plant_office", (14.18, 3.45, 0.20), 0.62, 18.0, ("calathea_orbifolia_01_b",)),
        ("potted_plant_01", "prop_plant_hall", (-3.80, 7.75, 0.0), 0.96, 15.0, None),
        ("potted_plant_02", "prop_plant_suite", (-9.15, -0.15, 0.0), 1.05, 60.0, None),
        ("potted_plant_04", "prop_plant_kitchen", (0.25, 7.15, 0.0), 0.58, 10.0, None),
        # Exterior botanical trees & lush shrubs (replacing low-poly cypress cones!)
        ("pachira_aquatica_01", "prop_tree_dining", (8.0, 9.8, 0.28), 3.10, 40.0, ("pachira_aquatica_01_bark_b", "pachira_aquatica_01_leaves_b")),
        ("pachira_aquatica_01", "prop_tree_sw", (-11.4, -5.8, 0.34), 3.55, 110.0, ("pachira_aquatica_01_bark_d", "pachira_aquatica_01_leaves_d")),
        ("pachira_aquatica_01", "prop_tree_se", (11.9, -5.2, 0.34), 3.65, -35.0, ("pachira_aquatica_01_bark_b", "pachira_aquatica_01_leaves_b")),
        ("pachira_aquatica_01", "prop_tree_office_zen", (13.6, 1.35, 0.30), 2.75, -15.0, ("pachira_aquatica_01_bark_c", "pachira_aquatica_01_leaves_c")),
        ("shrub_01", "prop_shrub_bath", (-6.2, 9.75, 0.26), 1.65, 22.0, ("shrub_01_a_LOD0",)),
        ("shrub_01", "prop_shrub_office", (12.95, 9.75, 0.26), 1.55, -28.0, ("shrub_01_b_LOD0",)),
        ("shrub_01", "prop_shrub_w1", (-11.4, -2.4, 0.26), 1.85, 65.0, ("shrub_01_c_LOD0",)),
        ("shrub_01", "prop_shrub_e1", (11.7, -2.0, 0.26), 1.85, -45.0, ("shrub_01_d_LOD0",)),
        # Office Reading Lounge Corner (North-West corner by picture window & gallery art)
        ("mid_century_lounge_chair", "prop_office_lounge_chair", (11.45, 7.35, 0.0), 0.84, -38.0, None),
        ("side_table_01", "prop_office_sidetable", (12.25, 7.60, 0.0), 0.52, 15.0, None),
        ("marble_bust_01", "prop_office_bust", (14.88, 6.20, 1.72), 0.36, -90.0, None),
        # Kitchen Island & Back Counter Styling (island top Z=0.92)
        ("ceramic_vase_01", "prop_vase_island", (1.24, 5.65, 0.92), 0.34, 20.0, None),
        ("wooden_bowl_01", "prop_bowl_island", (2.58, 5.62, 0.92), 0.14, 0.0, None),
        ("ceramic_vase_04", "prop_vase_kitchen_back", (2.15, 7.90, 0.92), 0.28, -15.0, None),
        # Bath Vanity Ceramic & Brass Accents (counter top Z=0.88)
        ("brass_vase_01", "prop_vase_bath_vanity", (-9.38, 5.25, 0.88), 0.22, 0.0, None),
        ("ceramic_vase_02", "prop_vase_bath_tub", (-4.90, 6.75, 0.0), 0.45, 35.0, None),
        # Living Hearth Styling (hearth bench Z=0.34)
        ("brass_candleholders", "prop_candles_hearth", (9.62, 2.72, 0.34), 0.28, 0.0, None),
    ]

    for model_id, prefix, pos, target_h, rot_z, only_objs in placements:
        obs = import_ph_asset(model_id, dress_col, prefix, target_height=target_h, only_objects=only_objs)
        if obs:
            if model_id == "marble_bust_01":
                for ob in obs:
                    for m in ob.data.materials:
                        if m and m.use_nodes:
                            nt = m.node_tree
                            bsdf = next((n for n in nt.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
                            diff_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "diff" in n.image.name.lower()), None)
                            if bsdf and diff_node:
                                for l in list(bsdf.inputs["Base Color"].links):
                                    nt.links.remove(l)
                                nt.links.new(diff_node.outputs["Color"], bsdf.inputs["Base Color"])
                                bsdf.inputs["Roughness"].default_value = 0.35
            if model_id == "mid_century_lounge_chair":
                for ob in obs:
                    for m in ob.data.materials:
                        if m:
                            tint_existing_material(m, (0.92, 0.86, 0.78), roughness=0.72)
            place_objects(obs, pos, rot_z_deg=rot_z)


def export_collection_glb(col_name, out_path):
    col = bpy.data.collections.get(col_name)
    if not col:
        raise KeyError(f"Collection not found for export: {col_name}")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")

    def select_recursive(c):
        for o in c.objects:
            o.select_set(True)
        for child in c.children:
            select_recursive(child)

    select_recursive(col)
    if not bpy.context.selected_objects:
        return
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_draco_mesh_compression_enable=False,
        export_lights=False,
        export_cameras=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"[GLB] {col_name} -> {os.path.relpath(out_path, config.ROOT)} ({size_kb:.0f} KB)", flush=True)


def validate_glbs():
    all_glbs = [
        os.path.join(config.EXPORT_MODELS_DIR, "villa_shell.glb"),
        os.path.join(config.EXPORT_MODELS_DIR, "roof_cutaway.glb"),
    ] + [
        os.path.join(config.EXPORT_FURNITURE_DIR, f)
        for f in sorted(os.listdir(config.EXPORT_FURNITURE_DIR))
        if f.endswith(".glb")
    ]
    broken = 0
    for p in all_glbs:
        with open(p, "rb") as f:
            f.read(12)
            clen, _ = struct.unpack("<I4s", f.read(8))
            gltf = json.loads(f.read(clen))
        imgs = gltf.get("images", [])
        for idx, t in enumerate(gltf.get("textures", [])):
            src = t.get("source")
            if src is None:
                src = t.get("extensions", {}).get("EXT_texture_webp", {}).get("source")
            if src is None or src >= len(imgs) or ("uri" not in imgs[src] and "bufferView" not in imgs[src]):
                print("BROKEN TEXTURE:", os.path.basename(p), "tex", idx, t)
                broken += 1
    print(f"[VALIDATE] {len(all_glbs)} GLBs verified, broken textures = {broken}, shell = {os.path.getsize(all_glbs[0])/1e6:.2f} MB", flush=True)


def export_shell_glb():
    os.makedirs(config.EXPORT_MODELS_DIR, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for cname in ("Architecture", "StaticHeroProps", "StaticPolyHavenProps"):
        c = bpy.data.collections.get(cname)
        if c:
            for o in c.objects:
                o.select_set(True)
    shell_path = os.path.join(config.EXPORT_MODELS_DIR, "villa_shell.glb")
    bpy.ops.export_scene.gltf(
        filepath=shell_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_draco_mesh_compression_enable=False,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[GLB] villa_shell.glb ({os.path.getsize(shell_path)/1e6:.2f} MB)", flush=True)


def export_all_glbs():
    os.makedirs(config.EXPORT_FURNITURE_DIR, exist_ok=True)
    export_shell_glb()

    export_collection_glb("RoofCutaway", os.path.join(config.EXPORT_MODELS_DIR, "roof_cutaway.glb"))

    furn_root = bpy.data.collections.get("FurnitureVariants")
    if furn_root:
        for variant_col in furn_root.children:
            out_path = os.path.join(config.EXPORT_FURNITURE_DIR, f"{variant_col.name}.glb")
            export_collection_glb(variant_col.name, out_path)


def main():
    reset_scene()
    scene_col = bpy.context.scene.collection

    print("[ASSEMBLE] Building architecture...", flush=True)
    build_architecture.build_all(scene_col)

    print("[ASSEMBLE] Building luxury furniture & Mediterranean planters/trees...", flush=True)
    pal = build_hero_furniture.get_luxury_palette()
    furn_root, _ = build_hero_furniture.build_all_hero_furniture(scene_col)

    print("[ASSEMBLE] Importing & re-dressing Poly Haven scanned models...", flush=True)
    build_polyhaven_variants(furn_root, pal)
    build_static_dressing(scene_col)

    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0

    blend_path = os.path.join(config.ROOT, "villa_aura.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[BLEND] Saved -> {blend_path}", flush=True)

    export_all_glbs()
    validate_glbs()
    config.write_manifest()


if __name__ == "__main__":
    main()
