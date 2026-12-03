"""Cycles OPTIX Lightmap Baker for Villa Aura.

Bakes 3 UVLightmap atlases (social, private, exterior) x 3 lighting moods
(morning, golden, night) into linear HDR RGBM 8-bit PNGs (MAX_RANGE = 8.0).

Usage:
  blender -b villa_aura.blend --python blender/bake_lightmaps.py -- --samples 32 --res 1024
  blender -b villa_aura.blend --python blender/bake_lightmaps.py -- --samples 160 --res 2048
Each atlas is denoised with OIDN after baking (Cycles never denoises bakes); --no-denoise skips it.
"""
import argparse
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Euler, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config

MAX_RANGE = 8.0


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--res", type=int, default=2048)
    p.add_argument("--moods", type=str, default="morning,golden,night")
    p.add_argument("--atlases", type=str, default="social,private,exterior")
    p.add_argument("--no-denoise", action="store_true", help="skip the OIDN pass (bakes are never denoised by Cycles)")
    return p.parse_args(argv)


def configure_cycles_optix(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.008
    # Render denoising does not apply to bakes; see denoise_image() for the lightmap pass.
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = "EXTEND"
    scene.render.bake.use_clear = True


def setup_neutral_bake_world(mood_cfg):
    scene = bpy.context.scene
    if not scene.world:
        scene.world = bpy.data.worlds.new("BakeWorld")
    world = scene.world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = mood_cfg["hdri_strength"]

    hdri_path = os.path.join(config.HDRI_DIR, mood_cfg["hdri_exr"])
    if os.path.isfile(hdri_path):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(mood_cfg["hdri_rot_deg"]))
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri_path, check_existing=True)
        nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (0.8, 0.85, 0.95, 1.0)

    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def _sun_direction(elev_deg, azim_deg):
    el = math.radians(elev_deg)
    az = math.radians(azim_deg)
    # Direction FROM sun TOWARD origin
    dx = -math.cos(el) * math.cos(az)
    dy = -math.cos(el) * math.sin(az)
    dz = -math.sin(el)
    return Vector((dx, dy, dz)).normalized()


def clear_bake_lights():
    for ob in list(bpy.data.objects):
        if ob.name.startswith("_BakeLight_"):
            bpy.data.objects.remove(ob, do_unlink=True)


def setup_mood_lights(mood_name, mood_cfg):
    clear_bake_lights()
    scene = bpy.context.scene

    # 1. Sun Lamp
    sun_data = bpy.data.lights.new("_BakeLight_Sun", type="SUN")
    sun_data.energy = mood_cfg["sun_energy"]
    sun_data.color = mood_cfg["sun_color"]
    sun_data.angle = math.radians(2.4 if mood_name != "night" else 6.0)
    sun_obj = bpy.data.objects.new("_BakeLight_Sun", sun_data)
    scene.collection.objects.link(sun_obj)
    dvec = _sun_direction(mood_cfg["sun_elevation_deg"], mood_cfg["sun_azimuth_deg"])
    sun_obj.rotation_euler = dvec.to_track_quat("-Z", "Y").to_euler()

    # 2. Update Emissive Cove & Mirror Materials
    led_mat = bpy.data.materials.get("Mat_LED_Cove")
    if led_mat and led_mat.use_nodes:
        bsdf = next((n for n in led_mat.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
        if bsdf and "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = mood_cfg["led_strength"] * 3.5

    # 3. Practical Architectural Interior & Pool Lights (warm 2700K fill scaled by mood)
    led_k = mood_cfg["led_strength"]
    if led_k > 0.05:
        area_specs = [
            # Social ceiling soft architectural wash (Living, Dining, Kitchen, Hall)
            ("LivingWash", (5.2, 1.6, 3.05), (4.5, 3.2), 38.0 * led_k, (1.0, 0.80, 0.56), (0.0, 0.0, 0.0)),
            ("KitchenIslandWash", (2.6, 5.65, 2.95), (2.4, 0.9), 26.0 * led_k, (1.0, 0.82, 0.60), (0.0, 0.0, 0.0)),
            ("DiningWash", (7.8, 6.2, 2.95), (2.2, 1.2), 28.0 * led_k, (1.0, 0.80, 0.56), (0.0, 0.0, 0.0)),
            ("HallGalleryWash", (-2.2, 4.2, 3.05), (1.8, 4.2), 24.0 * led_k, (1.0, 0.81, 0.58), (0.0, 0.0, 0.0)),
            # Master Suite warm cove wash & bedside warm pools
            ("SuiteWash", (-7.2, 1.4, 3.05), (3.2, 2.6), 24.0 * led_k, (1.0, 0.78, 0.52), (0.0, 0.0, 0.0)),
            # Bath spa warm wash + vanity halo
            ("BathSkylightWash", (-6.2, 6.8, 3.02), (1.8, 1.8), 22.0 * led_k, (1.0, 0.83, 0.62), (0.0, 0.0, 0.0)),
            ("BathVanityGlow", (-9.40, 5.25, 1.75), (0.2, 1.6), 12.0 * led_k, (1.0, 0.82, 0.60), (0.0, math.radians(-90), 0.0)),
            # Office Studio warm wash + backlit architectural shelf glow
            ("OfficeWash", (12.9, 5.6, 3.05), (3.2, 3.6), 28.0 * led_k, (1.0, 0.81, 0.58), (0.0, 0.0, 0.0)),
            ("OfficeShelfGlow", (14.55, 5.65, 1.85), (0.25, 3.6), 16.0 * led_k, (1.0, 0.78, 0.50), (0.0, math.radians(90), 0.0)),
            # Terrace pergola warm dining/lounge glow
            ("PergolaGlow", (5.0, -2.4, 2.92), (5.5, 2.2), 18.0 * led_k, (1.0, 0.76, 0.50), (0.0, 0.0, 0.0)),
        ]
        for lname, pos, size_xy, energy, col, rot in area_specs:
            ld = bpy.data.lights.new(f"_BakeLight_{lname}", type="AREA")
            ld.shape = "RECTANGLE"
            ld.size = size_xy[0]
            ld.size_y = size_xy[1]
            ld.energy = energy
            ld.color = col
            lo = bpy.data.objects.new(f"_BakeLight_{lname}", ld)
            lo.location = pos
            lo.rotation_euler = Euler(rot, "XYZ")
            scene.collection.objects.link(lo)

    # Underwater Pool Lights (turquoise architectural glow)
    pool_k = mood_cfg["pool_light"]
    if pool_k > 0.05:
        for idx, px in enumerate((-4.5, 0.4, 5.2)):
            ld = bpy.data.lights.new(f"_BakeLight_Pool_{idx}", type="POINT")
            ld.energy = 28.0 * pool_k
            ld.color = (0.28, 0.88, 0.96)
            ld.shadow_soft_size = 0.45
            lo = bpy.data.objects.new(f"_BakeLight_Pool_{idx}", ld)
            lo.location = (px, -5.6, -0.65)
            scene.collection.objects.link(lo)

    # Fireplace Warm Ember Glow
    fire_k = mood_cfg["fire_strength"]
    if fire_k > 0.05:
        ld = bpy.data.lights.new("_BakeLight_Fireplace", type="POINT")
        ld.energy = 32.0 * fire_k
        ld.color = (1.0, 0.52, 0.20)
        ld.shadow_soft_size = 0.35
        lo = bpy.data.objects.new("_BakeLight_Fireplace", ld)
        fx, fy, fz = config.FIREPLACE["pos"]
        lo.location = (fx - 0.15, fy, fz + 0.18)
        scene.collection.objects.link(lo)


def make_bake_material(name, target_img, base_color=(0.78, 0.77, 0.74, 1.0)):
    if name in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials[name])
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = 0.88
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Active selected Image Texture node required by Cycles bake
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = target_img
    tex.select = True
    nt.nodes.active = tex
    return mat


def _set_node_option(node, name, value):
    """Blender 5.x moved many node options to input sockets; support both."""
    if name in node.inputs:
        node.inputs[name].default_value = value
    elif hasattr(node, name.lower()):
        setattr(node, name.lower(), value)


def denoise_image(src_img):
    """Run OIDN (compositor Denoise node) over a float bake image and return a new float image.

    Cycles' render denoiser does not apply to bakes, so lightmaps need this explicit pass.
    The scene render is a cheap Workbench frame at the image size; only the compositor does real work.
    The result is written as a linear float EXR (the Viewer image is not refreshed in background mode).
    """
    scene = bpy.context.scene
    rs, ims = scene.render, scene.render.image_settings
    saved = (rs.engine, rs.resolution_x, rs.resolution_y, rs.resolution_percentage, rs.filepath,
             rs.use_compositing, scene.camera, scene.compositing_node_group,
             ims.file_format, ims.color_depth, ims.color_mode, scene.view_settings.view_transform)
    cam = bpy.data.objects.new("_DenoiseCam", bpy.data.cameras.new("_DenoiseCam"))
    scene.collection.objects.link(cam)

    tree = bpy.data.node_groups.new("_LightmapDenoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    n_img = tree.nodes.new("CompositorNodeImage")
    n_img.image = src_img
    n_den = tree.nodes.new("CompositorNodeDenoise")
    _set_node_option(n_den, "HDR", True)
    _set_node_option(n_den, "Prefilter", "None")
    _set_node_option(n_den, "Quality", "High")
    n_out = tree.nodes.new("NodeGroupOutput")
    tree.links.new(n_img.outputs["Image"], n_den.inputs["Image"])
    tree.links.new(n_den.outputs["Image"], n_out.inputs[0])

    tmp_path = os.path.join(bpy.app.tempdir, f"{src_img.name}_dn.exr")
    try:
        scene.compositing_node_group = tree
        rs.use_compositing = True
        rs.engine = "BLENDER_WORKBENCH"
        rs.resolution_x, rs.resolution_y = src_img.size  # compositor domain follows render size
        rs.resolution_percentage = 100
        rs.filepath = tmp_path
        ims.file_format = "OPEN_EXR"
        ims.color_depth = "32"
        ims.color_mode = "RGB"
        scene.view_settings.view_transform = "Standard"
        scene.camera = cam
        bpy.ops.render.render(write_still=True)
        out = bpy.data.images.load(tmp_path)
        out.colorspace_settings.name = "Non-Color"
        out.pixels[0]  # force load before the temp file goes away
        out.pack()
        if tuple(out.size) != tuple(src_img.size):
            raise RuntimeError(f"Denoised size {tuple(out.size)} != {tuple(src_img.size)}")
        return out
    finally:
        (rs.engine, rs.resolution_x, rs.resolution_y, rs.resolution_percentage, rs.filepath,
         rs.use_compositing, scene.camera, scene.compositing_node_group,
         ims.file_format, ims.color_depth, ims.color_mode, scene.view_settings.view_transform) = saved
        bpy.data.node_groups.remove(tree)
        bpy.data.objects.remove(cam, do_unlink=True)
        if os.path.isfile(tmp_path):
            os.remove(tmp_path)


def encode_and_save_rgbm(blender_img, out_path):
    w, h = blender_img.size
    arr = np.array(blender_img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    rgb = np.clip(arr[:, :, :3], 0.0, MAX_RANGE)
    max_c = np.max(rgb, axis=-1, keepdims=True)
    m = np.clip(np.ceil(max_c / MAX_RANGE * 255.0) / 255.0, 1.0 / 255.0, 1.0)
    out_rgb = np.clip(rgb / (m * MAX_RANGE), 0.0, 1.0)
    out_rgba = np.concatenate([out_rgb, m], axis=-1).astype(np.float32)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp_img = bpy.data.images.new("_BakeOutRGBM", width=w, height=h, alpha=True, float_buffer=False)
    tmp_img.colorspace_settings.name = "Non-Color"
    tmp_img.alpha_mode = "STRAIGHT"
    tmp_img.pixels.foreach_set(out_rgba.ravel())
    tmp_img.filepath_raw = out_path
    tmp_img.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA"
    bpy.context.scene.render.image_settings.color_depth = "8"
    tmp_img.save()
    bpy.data.images.remove(tmp_img)


def set_collection_visibility(col_name, hide_render):
    col = bpy.data.collections.get(col_name)
    if not col:
        return
    for ob in col.objects:
        ob.hide_render = hide_render
    for child in col.children:
        set_collection_visibility(child.name, hide_render)


def main():
    args = parse_args()
    moods = [m.strip() for m in args.moods.split(",") if m.strip()]
    atlases = [a.strip() for a in args.atlases.split(",") if a.strip()]

    configure_cycles_optix(args.samples)

    # Save original materials & prepare neutral visibility flags
    orig_mats = {}
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            orig_mats[ob.name] = list(ob.data.materials)

    # Hide swappable furniture so dynamic swaps don't leave baked floor holes; keep RoofCutaway visible!
    set_collection_visibility("FurnitureVariants", True)
    set_collection_visibility("RoofCutaway", False)

    # Disable shadow casting on glass panes so full sunlight enters rooms cleanly
    for glass_name in ("arch_window_glass", "arch_shower_glass"):
        g_ob = bpy.data.objects.get(glass_name)
        if g_ob:
            g_ob.visible_shadow = False
            g_ob.hide_render = True

    os.makedirs(config.EXPORT_LIGHTMAPS_DIR, exist_ok=True)

    # Assign neutral bounce materials to ALL swappable surfaces first so color doesn't bleed across moods
    neutral_bounce = bpy.data.materials.new("_Bake_NeutralBounce")
    neutral_bounce.use_nodes = True
    bsdf_nb = next(n for n in neutral_bounce.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled")
    bsdf_nb.inputs["Base Color"].default_value = (0.78, 0.77, 0.74, 1.0)
    bsdf_nb.inputs["Roughness"].default_value = 0.88

    swappable_names = set(config.ATLAS_GROUPS["social"] + config.ATLAS_GROUPS["private"]) - {"arch_rug_living"}
    for name in swappable_names:
        ob = bpy.data.objects.get(name)
        if ob and ob.type == "MESH":
            ob.data.materials.clear()
            ob.data.materials.append(neutral_bounce)

    for mood_name in moods:
        mood_cfg = config.LIGHTING_MOODS[mood_name]
        setup_neutral_bake_world(mood_cfg)
        setup_mood_lights(mood_name, mood_cfg)

        for atlas_name in atlases:
            t0 = time.time()
            img_name = f"_BakeImg_{atlas_name}_{mood_name}"
            if img_name in bpy.data.images:
                bpy.data.images.remove(bpy.data.images[img_name])
            bake_img = bpy.data.images.new(img_name, width=args.res, height=args.res, alpha=False, float_buffer=True)

            bake_mat = make_bake_material(f"_BakeTarget_{atlas_name}", bake_img)
            target_objs = []
            saved_atlas_mats = {}
            for name in config.ATLAS_GROUPS[atlas_name]:
                ob = bpy.data.objects.get(name)
                if not ob or ob.type != "MESH" or "UVLightmap" not in ob.data.uv_layers:
                    continue
                saved_atlas_mats[name] = list(ob.data.materials)
                ob.data.materials.clear()
                ob.data.materials.append(bake_mat)
                ob.data.uv_layers.active = ob.data.uv_layers["UVLightmap"]
                ob.data.uv_layers["UVLightmap"].active_render = True
                target_objs.append(ob)

            bpy.ops.object.select_all(action="DESELECT")
            for ob in target_objs:
                ob.select_set(True)
            bpy.context.view_layer.objects.active = target_objs[0]

            print(f"[BAKE] {atlas_name} | {mood_name} ({args.samples} spp @ {args.res}px)...", flush=True)
            bpy.ops.object.bake(
                type="DIFFUSE",
                pass_filter={"DIRECT", "INDIRECT"},
                use_clear=True,
                margin=16,
                margin_type="EXTEND",
            )

            out_path = os.path.join(config.EXPORT_LIGHTMAPS_DIR, f"lm_{atlas_name}_{mood_name}.png")
            if args.no_denoise:
                encode_and_save_rgbm(bake_img, out_path)
            else:
                clean_img = denoise_image(bake_img)
                encode_and_save_rgbm(clean_img, out_path)
                bpy.data.images.remove(clean_img)

            # Restore neutral bounce material onto this atlas before next atlas
            for name, mats_list in saved_atlas_mats.items():
                ob = bpy.data.objects[name]
                ob.data.materials.clear()
                for m in mats_list:
                    ob.data.materials.append(m)

            bpy.data.images.remove(bake_img)
            print(f"[BAKE] Saved {os.path.basename(out_path)} in {time.time() - t0:.1f}s", flush=True)

    clear_bake_lights()
    print("[BAKE] All lightmaps complete!", flush=True)


if __name__ == "__main__":
    main()
