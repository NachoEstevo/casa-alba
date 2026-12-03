"""Sculpts and builds Quiet-Luxury Mediterranean designer furniture, bath caddies,
sculpted stone planters, lush Mediterranean olive/cypress trees, and gallery artworks.

Banned plaid textures completely: all upholstery uses solid quiet-luxury weaves,
bouclé-ivory linen, saddle cognac leather, smoked walnut, natural oak, and honed travertine.
"""
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config


_MAT_CACHE = {}


def _find_tex_paths(mat_id):
    web_dir = os.path.join(config.APP_PUBLIC, "textures", mat_id)
    if os.path.isdir(web_dir):
        diff = os.path.join(web_dir, "diff.webp")
        nor = os.path.join(web_dir, "nor.webp")
        return (
            diff if os.path.isfile(diff) else None,
            nor if os.path.isfile(nor) else None,
        )
    return (None, None)


def _load_image(path, colorspace="sRGB"):
    if not path or not os.path.isfile(path):
        return None
    norm = os.path.normpath(path)
    for img in bpy.data.images:
        if os.path.normpath(bpy.path.abspath(img.filepath)) == norm:
            img.colorspace_settings.name = colorspace
            return img
    img = bpy.data.images.load(norm, check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def get_pbr_mat(
    name,
    tex_id=None,
    tint=(1.0, 1.0, 1.0),
    base_color=(0.82, 0.80, 0.76, 1.0),
    roughness=0.55,
    metallic=0.0,
    uv_scale=1.0,
    normal_strength=0.45,
    emission=None,
    emission_strength=0.0,
):
    if name in _MAT_CACHE:
        return _MAT_CACHE[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if tex_id:
        diff_p, nor_p = _find_tex_paths(tex_id)
        tex_coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
        nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

        diff_img = _load_image(diff_p, "sRGB")
        if diff_img:
            td = nt.nodes.new("ShaderNodeTexImage")
            td.image = diff_img
            nt.links.new(mapping.outputs["Vector"], td.inputs["Vector"])
            if tint != (1.0, 1.0, 1.0):
                mul = nt.nodes.new("ShaderNodeMix")
                mul.data_type = "RGBA"
                mul.blend_type = "MULTIPLY"
                mul.inputs["Factor"].default_value = 1.0
                mul.inputs[7].default_value = (*tint, 1.0)
                nt.links.new(td.outputs["Color"], mul.inputs[6])
                nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
            else:
                nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])

        nor_img = _load_image(nor_p, "Non-Color")
        if nor_img:
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = nor_img
            nt.links.new(mapping.outputs["Vector"], tn.inputs["Vector"])
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = normal_strength
            nt.links.new(tn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    _MAT_CACHE[name] = mat
    return mat


def get_luxury_palette():
    return {
        "ivory_boucle": get_pbr_mat("Mat_Lux_IvoryBoucle", "rough_linen", tint=(0.95, 0.92, 0.87), roughness=0.88, uv_scale=3.2, normal_strength=0.35),
        "oat_linen": get_pbr_mat("Mat_Lux_OatLinen", "rough_linen", tint=(0.83, 0.76, 0.67), roughness=0.86, uv_scale=3.0, normal_strength=0.35),
        "taupe": get_pbr_mat("Mat_Lux_TaupeVelvet", "rough_linen", tint=(0.48, 0.43, 0.38), roughness=0.82, uv_scale=3.2, normal_strength=0.30),
        "charcoal": get_pbr_mat("Mat_Lux_CharcoalWool", "rough_linen", tint=(0.20, 0.21, 0.23), roughness=0.84, uv_scale=3.4, normal_strength=0.30),
        "cognac": get_pbr_mat("Mat_Lux_CognacLeather", "brown_leather", tint=(0.64, 0.36, 0.21), roughness=0.38, uv_scale=2.0, normal_strength=0.45),
        "oak": get_pbr_mat("Mat_Lux_NaturalOak", "oak_veneer_01", tint=(0.86, 0.76, 0.64), roughness=0.46, uv_scale=1.2, normal_strength=0.40),
        "walnut": get_pbr_mat("Mat_Lux_SmokedWalnut", "smoked_walnut_veneer", tint=(0.56, 0.42, 0.32), roughness=0.40, uv_scale=1.2, normal_strength=0.40),
        "travertine": get_pbr_mat("Mat_Lux_Travertine", "Travertine009", tint=(0.94, 0.90, 0.84), roughness=0.36, uv_scale=0.75, normal_strength=0.45),
        "cast_white": get_pbr_mat("Mat_Lux_CastWhite", "Plaster001", tint=(0.96, 0.94, 0.91), roughness=0.22, uv_scale=1.0, normal_strength=0.20),
        "basalt": get_pbr_mat("Mat_Lux_BasaltBlack", "Marble006", tint=(0.30, 0.31, 0.34), roughness=0.24, uv_scale=0.8, normal_strength=0.35),
        "brass": get_pbr_mat("Mat_Lux_Brass", None, base_color=(0.82, 0.66, 0.40, 1.0), roughness=0.22, metallic=0.96),
        "dark_steel": get_pbr_mat("Mat_Lux_DarkSteel", None, base_color=(0.08, 0.08, 0.09, 1.0), roughness=0.34, metallic=0.88),
        "opal": get_pbr_mat("Mat_Lux_OpalGlass", None, base_color=(1.0, 0.96, 0.88, 1.0), roughness=0.25, emission=(1.0, 0.84, 0.60), emission_strength=3.4),
        "ceramic": get_pbr_mat("Mat_Lux_Ceramic", "Plaster001", tint=(0.92, 0.88, 0.82), roughness=0.38, uv_scale=1.6, normal_strength=0.25),
        "terracotta": get_pbr_mat("Mat_Lux_Terracotta", "Plaster001", tint=(0.74, 0.46, 0.34), roughness=0.76, uv_scale=1.4, normal_strength=0.35),
        "soil": get_pbr_mat("Mat_Lux_Soil", None, base_color=(0.11, 0.08, 0.06, 1.0), roughness=0.95),
        "olive_bark": get_pbr_mat("Mat_Lux_OliveBark", "smoked_walnut_veneer", tint=(0.56, 0.50, 0.43), roughness=0.86, uv_scale=2.0, normal_strength=0.6),
        "olive_leaf": get_pbr_mat("Mat_Lux_OliveLeaf", "rough_linen", tint=(0.36, 0.43, 0.28), roughness=0.74, uv_scale=4.0, normal_strength=0.3),
        "cypress_leaf": get_pbr_mat("Mat_Lux_CypressLeaf", "rough_linen", tint=(0.18, 0.27, 0.16), roughness=0.80, uv_scale=4.0, normal_strength=0.35),
        "amber_glass": get_pbr_mat("Mat_Lux_AmberGlass", None, base_color=(0.45, 0.22, 0.06, 1.0), roughness=0.10, metallic=0.05),
    }


def _box_uv(bm, scale=1.0):
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x * scale, p.y * scale
            elif ax >= ay and ax >= az:
                u, v = p.y * scale, p.z * scale
            else:
                u, v = p.x * scale, p.z * scale
            loop[uv_layer].uv = (u, v)


def _mesh_obj(name, bm, col, mat, smooth=True, bevel=0.0, subdiv=0, uv_scale=1.0, preserve_uv=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0.0 and len(bm.edges) > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not preserve_uv:
        _box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    if subdiv > 0:
        mod = obj.modifiers.new("Subdiv", "SUBSURF")
        mod.levels = subdiv
        mod.render_levels = subdiv
    return obj


def _add_box(bm, x0, x1, y0, y1, z0, z1):
    verts = [
        bm.verts.new((x0, y0, z0)),
        bm.verts.new((x1, y0, z0)),
        bm.verts.new((x1, y1, z0)),
        bm.verts.new((x0, y1, z0)),
        bm.verts.new((x0, y0, z1)),
        bm.verts.new((x1, y0, z1)),
        bm.verts.new((x1, y1, z1)),
        bm.verts.new((x0, y1, z1)),
    ]
    for idxs in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([verts[i] for i in idxs])


def _add_cyl(bm, cx, cy, z0, z1, r, segs=32, flute_amp=0.0, flutes=26):
    ring_b, ring_t = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        rr = r + (flute_amp * math.cos(a * flutes) if flute_amp > 0.0 else 0.0)
        ring_b.append(bm.verts.new((cx + rr * math.cos(a), cy + rr * math.sin(a), z0)))
        ring_t.append(bm.verts.new((cx + rr * math.cos(a), cy + rr * math.sin(a), z1)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new([ring_b[i], ring_b[j], ring_t[j], ring_t[i]])
    bm.faces.new(list(reversed(ring_b)))
    bm.faces.new(ring_t)


def _add_pipe(bm, points, radius, segs=16):
    if len(points) < 2:
        return
    pts = [Vector(p) for p in points]
    rings = []
    tangents = []
    for i in range(len(pts)):
        t = (pts[1] - pts[0]) if i == 0 else (pts[-1] - pts[-2]) if i == len(pts) - 1 else (pts[i + 1] - pts[i - 1])
        tangents.append(t.normalized())
    up_ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.92 else Vector((1, 0, 0))
    n_vec = tangents[0].cross(up_ref).normalized()
    b_vec = tangents[0].cross(n_vec).normalized()
    for i, p in enumerate(pts):
        t = tangents[i]
        if i > 0:
            n_vec = n_vec - t * n_vec.dot(t)
            if n_vec.length < 1e-5:
                n_vec = t.orthogonal()
            n_vec.normalize()
            b_vec = t.cross(n_vec).normalized()
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            ring.append(bm.verts.new(p + (n_vec * math.cos(ang) + b_vec * math.sin(ang)) * radius))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new([rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]])
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def _add_loft_egg(bm, cx, cy, z0, z1, rx, ry, thickness=0.048, segs=44, rings=8):
    outer_rings, inner_rings = [], []
    for k in range(rings):
        t = k / (rings - 1)
        z = z0 + t * (z1 - z0)
        s = 0.70 + 0.30 * math.sin(t * math.pi * 0.56)
        orx, ory = rx * s, ry * s
        irx, iry = max(0.08, orx - thickness), max(0.08, ory - thickness)
        oring, iring = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            oring.append(bm.verts.new((cx + orx * math.cos(a), cy + ory * math.sin(a), z)))
            iring.append(bm.verts.new((cx + irx * math.cos(a), cy + iry * math.sin(a), max(z0 + 0.055, z))))
        outer_rings.append(oring)
        inner_rings.append(iring)
    for k in range(rings - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new([outer_rings[k][i], outer_rings[k][j], outer_rings[k + 1][j], outer_rings[k + 1][i]])
            bm.faces.new([inner_rings[k + 1][i], inner_rings[k + 1][j], inner_rings[k][j], inner_rings[k][i]])
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new([outer_rings[-1][i], outer_rings[-1][j], inner_rings[-1][j], inner_rings[-1][i]])
    bm.faces.new(list(reversed(outer_rings[0])))
    bm.faces.new(inner_rings[0])


def _new_col(name, parent):
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    return c


# --------------------------------------------------------------------------- Hero Furniture Builders

def build_curved_boucle_sofa(col, pal):
    """Minotti-inspired low modular ivory bouclé cloud sofa (~3.0m wide, facing -Y, ZERO plaid)."""
    bm = bmesh.new()
    _add_box(bm, -1.44, 1.44, -0.42, 0.44, 0.0, 0.08)
    _mesh_obj("sofa_v0_plinth", bm, col, pal["walnut"], smooth=False, bevel=0.008)

    for idx, cx in enumerate((-0.94, 0.0, 0.94)):
        arc_y = -0.07 * (1.0 - (cx / 1.1) ** 2)
        bm = bmesh.new()
        _add_box(bm, cx - 0.46, cx + 0.46, arc_y - 0.46, arc_y + 0.44, 0.08, 0.40)
        _mesh_obj(f"sofa_v0_seat_{idx}", bm, col, pal["ivory_boucle"], smooth=True, bevel=0.055)

    bm = bmesh.new()
    segs = 28
    bi, bo, ti, to = [], [], [], []
    for i in range(segs):
        t = i / (segs - 1)
        ang = math.radians(-115 + 230 * t)
        x_in, y_in = 1.24 * math.sin(ang), 0.06 + 0.39 * max(-0.2, math.cos(ang))
        x_out, y_out = 1.54 * math.sin(ang), 0.06 + 0.66 * max(-0.2, math.cos(ang))
        bi.append(bm.verts.new((x_in, y_in, 0.08)))
        bo.append(bm.verts.new((x_out, y_out, 0.08)))
        ti.append(bm.verts.new((x_in * 0.98, y_in * 0.98, 0.74)))
        to.append(bm.verts.new((x_out * 0.99, y_out, 0.72)))
    for i in range(segs - 1):
        bm.faces.new([bi[i], bi[i + 1], ti[i + 1], ti[i]])
        bm.faces.new([bo[i + 1], bo[i], to[i], to[i + 1]])
        bm.faces.new([ti[i], ti[i + 1], to[i + 1], to[i]])
        bm.faces.new([bo[i], bo[i + 1], bi[i + 1], bi[i]])
    bm.faces.new([bo[0], bi[0], ti[0], to[0]])
    bm.faces.new([bi[-1], bo[-1], to[-1], ti[-1]])
    _mesh_obj("sofa_v0_backrest", bm, col, pal["ivory_boucle"], smooth=True, bevel=0.045)

    # Asymmetric luxury throw pillows in oat linen & espresso-taupe
    pillows = [
        (-1.02, 0.24, -0.32, pal["taupe"]),
        (-0.44, 0.33, -0.12, pal["oat_linen"]),
        (0.44, 0.33, 0.12, pal["oat_linen"]),
        (1.02, 0.24, 0.32, pal["taupe"]),
    ]
    for i, (px, py, rz, pmat) in enumerate(pillows):
        bm = bmesh.new()
        _add_box(bm, -0.22, 0.22, -0.07, 0.07, 0.0, 0.40)
        p_obj = _mesh_obj(f"sofa_v0_pillow_{i}", bm, col, pmat, smooth=True, bevel=0.045)
        p_obj.location = (px, py, 0.39)
        p_obj.rotation_euler = Euler((math.radians(-16), 0.0, rz), "XYZ")


def build_travertine_coffee_table(col, pal):
    """Monolithic fluted travertine low coffee table (1.46 x 0.86 x 0.34m) + ceramic bowl + stacked art books."""
    bm = bmesh.new()
    _add_cyl(bm, -0.44, 0.0, 0.0, 0.285, 0.22, segs=64, flute_amp=0.011, flutes=28)
    _add_cyl(bm, 0.44, 0.0, 0.0, 0.285, 0.22, segs=64, flute_amp=0.011, flutes=28)
    _mesh_obj("coffee_v0_bases", bm, col, pal["travertine"], smooth=True, bevel=0.005)

    bm = bmesh.new()
    pts = []
    segs = 28
    for i in range(segs):
        a = -math.pi * 0.5 + math.pi * i / (segs - 1)
        pts.append((0.36 + 0.39 * math.cos(a), 0.42 * math.sin(a)))
    for i in range(segs):
        a = math.pi * 0.5 + math.pi * i / (segs - 1)
        pts.append((-0.36 + 0.39 * math.cos(a), 0.42 * math.sin(a)))
    bot = [bm.verts.new((x, y, 0.285)) for x, y in pts]
    top = [bm.verts.new((x, y, 0.338)) for x, y in pts]
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new([bot[i], bot[j], top[j], top[i]])
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    _mesh_obj("coffee_v0_top", bm, col, pal["travertine"], smooth=True, bevel=0.012)

    bm = bmesh.new()
    _add_loft_egg(bm, -0.24, 0.04, 0.338, 0.42, 0.17, 0.17, thickness=0.016, segs=28, rings=5)
    _mesh_obj("coffee_v0_bowl", bm, col, pal["ceramic"], smooth=True, subdiv=1)

    # Stacked hardcover architecture books on right side of coffee table
    bm1 = bmesh.new()
    _add_box(bm1, 0.10, 0.42, -0.14, 0.12, 0.338, 0.366)
    _mesh_obj("coffee_v0_book1", bm1, col, pal["charcoal"], smooth=False, bevel=0.003)
    bm2 = bmesh.new()
    _add_box(bm2, 0.12, 0.40, -0.12, 0.10, 0.366, 0.390)
    _mesh_obj("coffee_v0_book2", bm2, col, pal["oat_linen"], smooth=False, bevel=0.003)


def build_barrel_lounge_chair(col, pal):
    """Sculpted ivory bouclé barrel armchair + brushed brass swivel plinth (v2 variant)."""
    bm = bmesh.new()
    _add_cyl(bm, 0.0, 0.0, 0.0, 0.055, 0.34, segs=36)
    _mesh_obj("chair_v2_brass_base", bm, col, pal["brass"], smooth=True, bevel=0.005)

    bm = bmesh.new()
    _add_cyl(bm, 0.0, 0.0, 0.055, 0.40, 0.42, segs=36)
    _mesh_obj("chair_v2_seat", bm, col, pal["ivory_boucle"], smooth=True, bevel=0.045)

    bm = bmesh.new()
    segs = 24
    bi, bo, ti, to = [], [], [], []
    for i in range(segs):
        t = i / (segs - 1)
        ang = math.radians(-115 + 230 * t)
        x_in, y_in = 0.34 * math.sin(ang), 0.34 * math.cos(ang)
        x_out, y_out = 0.46 * math.sin(ang), 0.46 * math.cos(ang)
        bi.append(bm.verts.new((x_in, y_in, 0.10)))
        bo.append(bm.verts.new((x_out, y_out, 0.10)))
        ti.append(bm.verts.new((x_in, y_in, 0.75)))
        to.append(bm.verts.new((x_out, y_out, 0.74)))
    for i in range(segs - 1):
        bm.faces.new([bi[i], bi[i + 1], ti[i + 1], ti[i]])
        bm.faces.new([bo[i + 1], bo[i], to[i], to[i + 1]])
        bm.faces.new([ti[i], ti[i + 1], to[i + 1], to[i]])
        bm.faces.new([bo[i], bo[i + 1], bi[i + 1], bi[i]])
    bm.faces.new([bo[0], bi[0], ti[0], to[0]])
    bm.faces.new([bi[-1], bo[-1], to[-1], ti[-1]])
    _mesh_obj("chair_v2_back", bm, col, pal["ivory_boucle"], smooth=True, bevel=0.035)


def build_dining_tables(parent_col, pal):
    """Build 3 sculpted luxury dining tables ONLY (real scanned dining_chair_02 chairs are added in assemble_villa.py!)."""
    configs = [
        ("v0", pal["travertine"], pal["travertine"], True),
        ("v1", pal["walnut"], pal["walnut"], False),
        ("v2", pal["oak"], pal["oak"], True),
    ]
    for vid, m_top, m_legs, oval in configs:
        col = _new_col(f"dining_set_{vid}", parent_col)
        bm_top = bmesh.new()
        bm_legs = bmesh.new()
        if oval:
            _add_cyl(bm_legs, -0.66, 0.0, 0.0, 0.70, 0.23, segs=48, flute_amp=0.011, flutes=26)
            _add_cyl(bm_legs, 0.66, 0.0, 0.0, 0.70, 0.23, segs=48, flute_amp=0.011, flutes=26)
            pts = [(1.24 * math.cos(2.0 * math.pi * i / 36), 0.56 * math.sin(2.0 * math.pi * i / 36)) for i in range(36)]
            bot = [bm_top.verts.new((x, y, 0.70)) for x, y in pts]
            top = [bm_top.verts.new((x, y, 0.752)) for x, y in pts]
            for i in range(len(pts)):
                j = (i + 1) % len(pts)
                bm_top.faces.new([bot[i], bot[j], top[j], top[i]])
            bm_top.faces.new(list(reversed(bot)))
            bm_top.faces.new(top)
        else:
            _add_box(bm_legs, -0.82, -0.64, -0.32, 0.32, 0.0, 0.70)
            _add_box(bm_legs, 0.64, 0.82, -0.32, 0.32, 0.0, 0.70)
            _add_box(bm_top, -1.24, 1.24, -0.54, 0.54, 0.70, 0.752)

        _mesh_obj(f"dining_{vid}_legs", bm_legs, col, m_legs, smooth=oval, bevel=0.008)
        _mesh_obj(f"dining_{vid}_top", bm_top, col, m_top, smooth=oval, bevel=0.012)

        # Centerpiece ceramic sculptural vessel on table
        bm_v = bmesh.new()
        _add_loft_egg(bm_v, 0.0, 0.0, 0.752, 0.88, 0.14, 0.14, thickness=0.014, segs=24, rings=5)
        _mesh_obj(f"dining_{vid}_vessel", bm_v, col, pal["ceramic"], smooth=True, subdiv=1)


def build_tubular_saddle_stools(parent_col, pal):
    """Build v1 designer slender tubular matte-black steel + cognac leather bar stools (v0/v2: build_oak_counter_stools)."""
    col = _new_col("island_stools_v1", parent_col)
    bm_frame = bmesh.new()
    bm_seat = bmesh.new()
    for sx in (-0.86, 0.0, 0.86):
        # Continuous tubular sled frame left & right
        _add_pipe(bm_frame, [(sx - 0.18, -0.18, 0.015), (sx - 0.18, 0.18, 0.015), (sx - 0.17, 0.16, 0.63), (sx - 0.17, -0.16, 0.63), (sx - 0.18, -0.18, 0.015)], 0.011, segs=12)
        _add_pipe(bm_frame, [(sx + 0.18, -0.18, 0.015), (sx + 0.18, 0.18, 0.015), (sx + 0.17, 0.16, 0.63), (sx + 0.17, -0.16, 0.63), (sx + 0.18, -0.18, 0.015)], 0.011, segs=12)
        # Footrest crossbar
        _add_pipe(bm_frame, [(sx - 0.18, 0.17, 0.24), (sx + 0.18, 0.17, 0.24)], 0.010, segs=12)
        # Upholstered saddle leather seat & low curved lumbar support
        _add_box(bm_seat, sx - 0.20, sx + 0.20, -0.18, 0.18, 0.63, 0.685)
        _add_box(bm_seat, sx - 0.19, sx + 0.19, -0.20, -0.15, 0.685, 0.81)
    _mesh_obj("stools_v1_frame", bm_frame, col, pal["dark_steel"], smooth=True)
    _mesh_obj("stools_v1_seat", bm_seat, col, pal["cognac"], smooth=True, bevel=0.014)


def build_pendants(parent_col, pal):
    """Build 3 dining & 3 island designer pendant light sets (pivot Z=0 at ceiling rosette!)."""
    # Dining Pendants
    col = _new_col("pendant_dining_v0", parent_col)
    bm_m, bm_g = bmesh.new(), bmesh.new()
    _add_cyl(bm_m, 0.0, 0.0, -0.04, 0.0, 0.11, segs=24)
    for cx, cy in ((-0.52, 0.0), (0.52, 0.0), (0.0, 0.52), (0.0, -0.52)):
        _add_cyl(bm_m, cx, cy, -1.16, 0.0, 0.005, segs=8)
    segs = 48
    for r_in, r_out, z0, z1, bm_t in ((0.61, 0.65, -1.18, -1.11, bm_m), (0.58, 0.61, -1.175, -1.115, bm_g)):
        bi, bo, ti, to = [], [], [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs
            bi.append(bm_t.verts.new((r_in * math.cos(a), r_in * math.sin(a), z0)))
            bo.append(bm_t.verts.new((r_out * math.cos(a), r_out * math.sin(a), z0)))
            ti.append(bm_t.verts.new((r_in * math.cos(a), r_in * math.sin(a), z1)))
            to.append(bm_t.verts.new((r_out * math.cos(a), r_out * math.sin(a), z1)))
        for i in range(segs):
            j = (i + 1) % segs
            bm_t.faces.new([bi[i], bi[j], ti[j], ti[i]])
            bm_t.faces.new([bo[j], bo[i], to[i], to[j]])
            bm_t.faces.new([ti[i], ti[j], to[j], to[i]])
            bm_t.faces.new([bo[i], bo[j], bi[j], bi[i]])
    _mesh_obj("pendant_d0_metal", bm_m, col, pal["brass"], smooth=True)
    _mesh_obj("pendant_d0_glow", bm_g, col, pal["opal"], smooth=True)

    col = _new_col("pendant_dining_v1", parent_col)
    bm_m, bm_g = bmesh.new(), bmesh.new()
    _add_cyl(bm_m, 0.0, 0.0, -0.04, 0.0, 0.14, segs=24)
    for gx, gy, gz, gr in ((-0.45, 0.12, -1.08, 0.13), (-0.12, -0.18, -1.24, 0.15), (0.22, 0.16, -1.02, 0.12), (0.50, -0.08, -1.18, 0.14), (0.0, 0.02, -0.94, 0.11)):
        _add_cyl(bm_m, gx, gy, gz + gr * 0.8, 0.0, 0.006, segs=8)
        bmesh.ops.create_uvsphere(bm_g, u_segments=20, v_segments=12, radius=gr, matrix=Matrix.Translation((gx, gy, gz)))
    _mesh_obj("pendant_d1_metal", bm_m, col, pal["brass"], smooth=True)
    _mesh_obj("pendant_d1_glow", bm_g, col, pal["opal"], smooth=True)

    col = _new_col("pendant_dining_v2", parent_col)
    bm_m, bm_g = bmesh.new(), bmesh.new()
    _add_box(bm_m, -0.85, 0.85, -0.035, 0.035, -1.14, -1.08)
    _add_cyl(bm_m, -0.65, 0.0, -1.08, 0.0, 0.005, segs=8)
    _add_cyl(bm_m, 0.65, 0.0, -1.08, 0.0, 0.005, segs=8)
    _add_box(bm_g, -0.82, 0.82, -0.024, 0.024, -1.148, -1.138)
    _mesh_obj("pendant_d2_metal", bm_m, col, pal["dark_steel"], smooth=False, bevel=0.004)
    _mesh_obj("pendant_d2_glow", bm_g, col, pal["opal"], smooth=False)

    for vid, metal_mat in (("v0", pal["brass"]), ("v1", pal["brass"]), ("v2", pal["dark_steel"])):
        col = _new_col(f"pendant_island_{vid}", parent_col)
        bm_m, bm_g = bmesh.new(), bmesh.new()
        if vid == "v1":
            for sx in (-0.85, 0.0, 0.85):
                _add_cyl(bm_m, sx, 0.0, -1.05, 0.0, 0.006, segs=8)
                bmesh.ops.create_uvsphere(bm_g, u_segments=20, v_segments=12, radius=0.12, matrix=Matrix.Translation((sx, 0.0, -1.12)))
        else:
            _add_box(bm_m, -1.10, 1.10, -0.032, 0.032, -1.08, -1.03)
            _add_cyl(bm_m, -0.85, 0.0, -1.03, 0.0, 0.005, segs=8)
            _add_cyl(bm_m, 0.85, 0.0, -1.03, 0.0, 0.005, segs=8)
            _add_box(bm_g, -1.06, 1.06, -0.022, 0.022, -1.088, -1.078)
        _mesh_obj(f"pendant_i_{vid}_metal", bm_m, col, metal_mat, smooth=True, bevel=0.003)
        _mesh_obj(f"pendant_i_{vid}_glow", bm_g, col, pal["opal"], smooth=True)


# --------------------------------------------------------------------------- Master beds (cloth-simulated bedding)

def _grid_obj(name, col, x0, x1, y0, y1, z, nx, ny, jitter=0.0, seed=0):
    """Flat subdivided cloth panel (XY plane) with a tiny Z jitter so the sim breaks into soft natural wrinkles."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    rows = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x = x0 + (x1 - x0) * i / nx
            y = y0 + (y1 - y0) * j / ny
            row.append(bm.verts.new((x, y, z + (rnd.uniform(-jitter, jitter) if jitter > 0 else 0.0))))
        rows.append(row)
    for j in range(ny):
        for i in range(nx):
            bm.faces.new([rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def _pillow_blank(name, col, w, h, t, cuts=12):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:  # create_cube spans ±0.5 -> w/h/t are half-extents
        v.co.x *= 2.0 * w
        v.co.y *= 2.0 * h
        v.co.z *= 2.0 * t
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    return obj


def _add_cloth(obj, collider_col, mass=0.4, tension=15.0, bending=1.0, pressure=None, gravity=1.0, frames=50):
    mod = obj.modifiers.new("Cloth", "CLOTH")
    st = mod.settings
    st.quality = 10
    st.mass = mass
    st.air_damping = 1.0
    st.tension_stiffness = tension
    st.compression_stiffness = tension
    st.shear_stiffness = tension * 0.4
    st.bending_stiffness = bending
    st.effector_weights.gravity = gravity
    if pressure is not None:
        st.use_pressure = True
        st.uniform_pressure_force = pressure
    cs = mod.collision_settings
    cs.distance_min = 0.006
    cs.use_self_collision = False
    if collider_col is not None:
        cs.collection = collider_col
    mod.point_cache.frame_start = 1
    mod.point_cache.frame_end = frames
    return mod


def _simulate_and_freeze(objs, frames):
    """Step the scene so every cloth modifier settles, then bake the result into plain meshes."""
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in objs:
        frozen = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
        old = obj.data
        obj.modifiers.clear()
        obj.data = frozen
        if old.users == 0:
            bpy.data.meshes.remove(old)
    scene.frame_set(1)


def _finish_soft(obj, mat, uv_scale=1.6, solidify=0.0, subdiv=1):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    _box_uv(bm, scale=uv_scale)
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    if solidify > 0.0:
        sol = obj.modifiers.new("Thickness", "SOLIDIFY")
        sol.thickness = solidify
        sol.offset = 1.0
    if subdiv > 0:
        sub = obj.modifiers.new("Subdiv", "SUBSURF")
        sub.levels = subdiv
        sub.render_levels = subdiv


def _make_collider(obj, collider_col):
    obj.modifiers.new("Collision", "COLLISION")
    obj.collision.thickness_outer = 0.008
    obj.collision.cloth_friction = 8.0
    collider_col.objects.link(obj)


def _release_collider(obj, collider_col):
    for m in list(obj.modifiers):
        if m.type == "COLLISION":
            obj.modifiers.remove(m)
    if obj.name in collider_col.objects:
        collider_col.objects.unlink(obj)


def _place_copy(src, col, name, loc, rot_x_deg, rot_z_deg=0.0):
    ob = src.copy()
    ob.data = src.data.copy()
    ob.name = name
    col.objects.link(ob)
    ob.rotation_euler = Euler((math.radians(rot_x_deg), 0.0, math.radians(rot_z_deg)), "XYZ")
    ob.location = Vector(loc)
    return ob


def build_master_beds(parent_col, pal):
    """Build 3 Master Suite beds with cloth-simulated duvets, pressure-inflated pillows and draped throws.

    Footprint matches the manifest anchor (platform ±1.06 x ±1.05, headboard at +Y, nightstands at x ±1.40).
    """
    # Untextured on purpose: the web loader swaps in its warm linen weave (rough_linen's diffuse reads blue)
    sheet = get_pbr_mat("Mat_Lux_WhiteSheet", None, base_color=(0.93, 0.91, 0.87, 1.0), roughness=0.9)
    shade = get_pbr_mat("Mat_Lux_LinenShade", None, base_color=(0.96, 0.90, 0.80, 1.0), roughness=0.85,
                        emission=(1.0, 0.82, 0.58), emission_strength=1.1)

    specs = {
        "v0": dict(frame=pal["oak"], head=pal["ivory_boucle"], duvet=pal["ivory_boucle"], throw=pal["oat_linen"],
                   p_front=pal["oat_linen"], lumbar=pal["taupe"], z0=0.24, style="channel"),
        "v1": dict(frame=pal["walnut"], head=pal["cognac"], duvet=pal["charcoal"], throw=pal["taupe"],
                   p_front=pal["charcoal"], lumbar=pal["cognac"], z0=0.24, style="panel"),
        "v2": dict(frame=pal["oak"], head=pal["oak"], duvet=pal["oat_linen"], throw=pal["taupe"],
                   p_front=pal["ivory_boucle"], lumbar=pal["oat_linen"], z0=0.14, style="tatami"),
    }

    frames = 60
    for idx, (vid, sp) in enumerate(specs.items()):
        col = _new_col(f"master_bed_{vid}", parent_col)
        tmp = bpy.data.collections.new(f"_bed_colliders_{vid}")
        bpy.context.scene.collection.children.link(tmp)
        z0 = sp["z0"]
        z1 = z0 + 0.27  # mattress top
        tatami = sp["style"] == "tatami"

        # --- Rigid platform
        bm = bmesh.new()
        if tatami:
            _add_box(bm, -1.24, 1.24, -1.22, 1.06, 0.03, z0)
            _add_box(bm, -1.12, 1.12, -1.10, 0.96, 0.0, 0.03)
        else:
            _add_box(bm, -1.06, 1.06, -1.05, 1.05, 0.08, z0)
            _add_box(bm, -0.92, 0.92, -0.92, 0.92, 0.0, 0.08)
        frame = _mesh_obj(f"bed_{vid}_frame", bm, col, sp["frame"], smooth=False, bevel=0.008)

        bm = bmesh.new()
        _add_box(bm, -0.93, 0.93, -0.99, 0.93, z0, z1)
        mattress = _mesh_obj(f"bed_{vid}_mattress", bm, col, sheet, smooth=True, bevel=0.05, uv_scale=2.0)

        # --- Headboard
        bm = bmesh.new()
        if sp["style"] == "channel":
            _add_box(bm, -1.18, 1.18, 1.08, 1.13, z0, 1.16)
            _mesh_obj(f"bed_{vid}_headwall", bm, col, sp["frame"], smooth=False, bevel=0.006)
            bm = bmesh.new()
            n = 9
            for i in range(n):
                xa = -1.12 + 2.24 * i / n
                _add_box(bm, xa + 0.003, xa + 2.24 / n - 0.003, 0.98, 1.08, z0 + 0.06, 1.10)
            _mesh_obj(f"bed_{vid}_headboard", bm, col, sp["head"], smooth=True, bevel=0.03, subdiv=1, uv_scale=2.4)
        elif sp["style"] == "panel":
            _add_box(bm, -1.72, 1.72, 1.08, 1.14, z0, 1.34)
            _mesh_obj(f"bed_{vid}_headwall", bm, col, sp["frame"], smooth=False, bevel=0.006)
            bm = bmesh.new()
            for k in range(3):
                za = 0.52 + k * 0.21
                _add_box(bm, -1.04, 1.04, 0.97, 1.08, za + 0.004, za + 0.21 - 0.004)
            _mesh_obj(f"bed_{vid}_headboard", bm, col, sp["head"], smooth=True, bevel=0.035, uv_scale=2.0)
        else:
            _add_box(bm, -1.10, 1.10, 1.00, 1.06, z0, z0 + 0.06)
            for i in range(15):
                xa = -1.08 + i * (2.16 / 14) - 0.028
                _add_box(bm, xa, xa + 0.056, 1.00, 1.06, z0 + 0.06, 0.86)
            _add_box(bm, -1.10, 1.10, 1.00, 1.06, 0.86, 0.91)
            _mesh_obj(f"bed_{vid}_headboard", bm, col, sp["head"], smooth=False, bevel=0.006)

        # --- Duvet drapes over the mattress, then a turned-down sheet and a throw drape over the duvet
        _make_collider(frame, tmp)
        _make_collider(mattress, tmp)
        duvet = _grid_obj(f"bed_{vid}_duvet", col, -1.16, 1.16, -1.20, 0.46, z1 + 0.05, 64, 46, jitter=0.004, seed=11 + idx)
        _add_cloth(duvet, tmp, mass=0.5, tension=18.0, bending=2.5, frames=frames)
        _simulate_and_freeze([duvet], frames)
        _finish_soft(duvet, sp["duvet"], uv_scale=1.8, solidify=0.035, subdiv=0)

        _make_collider(duvet, tmp)
        fold = _grid_obj(f"bed_{vid}_fold", col, -1.14, 1.14, 0.22, 0.56, z1 + 0.10, 64, 10, jitter=0.002, seed=21 + idx)
        throw = _grid_obj(f"bed_{vid}_throw", col, -1.20, 1.20, -0.98, -0.44, z1 + 0.14, 64, 16, jitter=0.003, seed=31 + idx)
        _add_cloth(fold, tmp, mass=0.3, tension=15.0, bending=1.2, frames=frames)
        _add_cloth(throw, tmp, mass=0.35, tension=15.0, bending=0.8, frames=frames)
        _simulate_and_freeze([fold, throw], frames)
        _finish_soft(fold, sheet, uv_scale=2.4, solidify=0.02, subdiv=0)
        _finish_soft(throw, sp["throw"], uv_scale=2.4, solidify=0.018, subdiv=0)

        for ob in (frame, mattress, duvet):
            _release_collider(ob, tmp)
        bpy.data.collections.remove(tmp)

        # --- Pillows inflated with cloth pressure (no gravity): real seams and soft bellies
        blanks = [
            _pillow_blank(f"_pb_{vid}_back", col, 0.39, 0.26, 0.05),
            _pillow_blank(f"_pb_{vid}_front", col, 0.30, 0.22, 0.045),
            _pillow_blank(f"_pb_{vid}_lumbar", col, 0.30, 0.14, 0.04),
        ]
        _inflate(blanks)

        back, front, lumbar = blanks
        rnd = random.Random(41 + idx)
        placed = []
        for sx in (-0.45, 0.45):
            placed.append((_place_copy(back, col, f"bed_{vid}_pillow_back", (sx, 0.80, z1 + 0.25), 72, rnd.uniform(-3, 3)), sheet))
        for sx in (-0.34, 0.34):
            placed.append((_place_copy(front, col, f"bed_{vid}_pillow_front", (sx, 0.66, z1 + 0.20), 64, rnd.uniform(-4, 4)), sp["p_front"]))
        placed.append((_place_copy(lumbar, col, f"bed_{vid}_pillow_lumbar", (0.0, 0.53, z1 + 0.13), 56, rnd.uniform(-2, 2)), sp["lumbar"]))
        for bl in blanks:
            bpy.data.objects.remove(bl, do_unlink=True)
        for ob, mat in placed:
            _finish_soft(ob, mat, uv_scale=2.6, subdiv=1)

        # --- Nightstands + ceramic lamps with linen drum shades
        bm_n = bmesh.new()
        bm_d = bmesh.new()
        bm_l = bmesh.new()
        bm_sh = bmesh.new()
        top = 0.34 if tatami else 0.50
        for nx in (-1.40, 1.40):
            if tatami:
                _add_box(bm_n, nx - 0.24, nx + 0.24, 0.60, 1.04, 0.0, top)
            else:
                _add_box(bm_n, nx - 0.26, nx + 0.26, 0.60, 1.06, 0.30, top)
                _add_box(bm_d, nx - 0.22, nx + 0.22, 0.594, 0.602, 0.395, 0.405)
            _add_loft_egg(bm_l, nx, 0.84, top, top + 0.20, 0.085, 0.085, thickness=0.02, segs=28, rings=6)
            _add_cyl(bm_sh, nx, 0.84, top + 0.22, top + 0.42, 0.13, segs=32)
        _mesh_obj(f"bed_{vid}_nightstands", bm_n, col, sp["frame"], smooth=False, bevel=0.008)
        if len(bm_d.verts):
            _mesh_obj(f"bed_{vid}_drawer_gap", bm_d, col, pal["dark_steel"], smooth=False)
        else:
            bm_d.free()
        _mesh_obj(f"bed_{vid}_lamp_base", bm_l, col, pal["ceramic"], smooth=True, uv_scale=2.0)
        _mesh_obj(f"bed_{vid}_lamp_shade", bm_sh, col, shade, smooth=True, uv_scale=3.0)


def _inflate(blanks, frames=18, pressure=7.0):
    """Inflate closed box blanks with cloth pressure (no gravity, isolated from colliders)."""
    isolated = bpy.data.collections.new("_inflate_no_colliders")
    for i, bl in enumerate(blanks):
        bl.location = (0.0, 0.0, 6.0 + i * 2.0)
        _add_cloth(bl, isolated, mass=0.3, tension=12.0, bending=0.6, pressure=pressure, gravity=0.0, frames=frames)
    _simulate_and_freeze(blanks, frames)
    bpy.data.collections.remove(isolated)


def build_japandi_low_sofa(col, pal):
    """Low Japandi sofa: open oak tray frame + pressure-inflated oat linen cushions (~2.9m wide, facing -Y)."""
    bm = bmesh.new()
    _add_box(bm, -1.44, 1.44, -0.44, 0.46, 0.06, 0.20)       # platform
    _add_box(bm, -1.34, 1.34, -0.36, 0.38, 0.0, 0.06)        # recessed plinth
    _add_box(bm, -1.44, -1.38, -0.44, 0.46, 0.20, 0.50)      # arms
    _add_box(bm, 1.38, 1.44, -0.44, 0.46, 0.20, 0.50)
    _add_box(bm, -1.44, 1.44, 0.40, 0.46, 0.20, 0.56)        # back rail
    _mesh_obj("sofa_v1_frame", bm, col, pal["oak"], smooth=False, bevel=0.008)

    seat, back, accent = (
        _pillow_blank("_sofa_seat", col, 0.445, 0.40, 0.075, cuts=12),
        _pillow_blank("_sofa_back", col, 0.445, 0.22, 0.07, cuts=12),
        _pillow_blank("_sofa_accent", col, 0.22, 0.22, 0.05, cuts=10),
    )
    _inflate([seat, back, accent])
    placed = []
    for i, cx in enumerate((-0.92, 0.0, 0.92)):
        placed.append((_place_copy(seat, col, f"sofa_v1_seat_{i}", (cx, -0.03, 0.28), 0.0), pal["oat_linen"]))
        placed.append((_place_copy(back, col, f"sofa_v1_back_{i}", (cx, 0.29, 0.55), 76.0), pal["oat_linen"]))
    placed.append((_place_copy(accent, col, "sofa_v1_accent_0", (-1.10, 0.12, 0.52), 70.0, 14.0), pal["taupe"]))
    placed.append((_place_copy(accent, col, "sofa_v1_accent_1", (1.12, 0.12, 0.52), 70.0, -10.0), pal["ivory_boucle"]))
    for bl in (seat, back, accent):
        bpy.data.objects.remove(bl, do_unlink=True)
    for ob, mat in placed:
        _finish_soft(ob, mat, uv_scale=2.6, subdiv=1)


def build_oak_round_coffee(col, pal):
    """Low Japandi round coffee table: solid oak drum base, floating oak top, ceramic vessel (Ø1.1m x 0.34m)."""
    bm = bmesh.new()
    _add_cyl(bm, 0.0, 0.0, 0.0, 0.27, 0.36, segs=64)
    _mesh_obj("coffee_v1_base", bm, col, pal["oak"], smooth=True, bevel=0.006)
    bm = bmesh.new()
    _add_cyl(bm, 0.0, 0.0, 0.27, 0.29, 0.33, segs=64)
    _mesh_obj("coffee_v1_shadow_gap", bm, col, pal["walnut"], smooth=True)
    bm = bmesh.new()
    _add_cyl(bm, 0.0, 0.0, 0.29, 0.34, 0.55, segs=72)
    _mesh_obj("coffee_v1_top", bm, col, pal["oak"], smooth=True, bevel=0.012)
    bm = bmesh.new()
    _add_loft_egg(bm, 0.18, -0.06, 0.34, 0.52, 0.09, 0.09, thickness=0.012, segs=28, rings=6)
    _mesh_obj("coffee_v1_vase", bm, col, pal["ceramic"], smooth=True, subdiv=1)
    bm = bmesh.new()
    _add_box(bm, -0.34, -0.06, -0.12, 0.12, 0.34, 0.37)
    _mesh_obj("coffee_v1_book", bm, col, pal["oat_linen"], smooth=False, bevel=0.003)


def build_oak_counter_stools(col, pal, style):
    """3 counter stools (seat 0.66m for a 0.92m island) facing +Y toward the island, at x = -0.86 / 0 / 0.86.

    style "backed": square oak frame, low oak back rail, pressure-inflated linen cushion (Mediterranean).
    style "round":  backless round oak stool with footring and ivory bouclé pad (Japandi).
    """
    xs = (-0.86, 0.0, 0.86)
    bm_wood = bmesh.new()
    if style == "backed":
        for sx in xs:
            for lx in (-0.18, 0.18):
                for ly in (-0.17, 0.17):
                    top = 0.90 if ly < 0 else 0.62
                    _add_box(bm_wood, sx + lx - 0.016, sx + lx + 0.016, ly - 0.016, ly + 0.016, 0.0, top)
            _add_box(bm_wood, sx - 0.21, sx + 0.21, -0.20, 0.20, 0.60, 0.635)           # seat frame
            _add_box(bm_wood, sx - 0.18, sx + 0.18, 0.16, 0.18, 0.24, 0.27)             # front footrest
            for lx in (-0.18, 0.18):
                _add_box(bm_wood, sx + lx - 0.012, sx + lx + 0.012, -0.17, 0.17, 0.30, 0.32)  # side rails
            _add_box(bm_wood, sx - 0.20, sx + 0.20, -0.19, -0.155, 0.76, 0.88)         # back rail
        _mesh_obj("stools_v0_oak", bm_wood, col, pal["oak"], smooth=False, bevel=0.004)

        cushion = _pillow_blank("_stool_cushion", col, 0.20, 0.19, 0.035, cuts=10)
        _inflate([cushion], pressure=5.0)
        placed = [_place_copy(cushion, col, f"stools_v0_cushion_{i}", (sx, 0.0, 0.67), 0.0) for i, sx in enumerate(xs)]
        bpy.data.objects.remove(cushion, do_unlink=True)
        for ob in placed:
            _finish_soft(ob, pal["oat_linen"], uv_scale=2.6, subdiv=1)
    else:
        bm_pad = bmesh.new()
        for sx in xs:
            for k in range(4):
                a = math.radians(45 + 90 * k)
                _add_cyl(bm_wood, sx + 0.15 * math.cos(a), 0.15 * math.sin(a), 0.0, 0.62, 0.017, segs=14)
            ring = [(sx + 0.15 * math.cos(2 * math.pi * s / 32), 0.15 * math.sin(2 * math.pi * s / 32), 0.26) for s in range(33)]
            _add_pipe(bm_wood, ring, 0.011, segs=10)
            _add_cyl(bm_wood, sx, 0.0, 0.60, 0.635, 0.20, segs=48)
            _add_cyl(bm_pad, sx, 0.0, 0.635, 0.675, 0.185, segs=48)
        _mesh_obj("stools_v2_oak", bm_wood, col, pal["oak"], smooth=True, bevel=0.003)
        _mesh_obj("stools_v2_pad", bm_pad, col, pal["ivory_boucle"], smooth=True, bevel=0.018, uv_scale=2.4)


def build_bath_tubs(parent_col, pal):
    """Build 3 sculpted thin-rim soaking tubs + walnut bath caddy tray + folded towel & amber bottle."""
    tub_mats = {"v0": pal["travertine"], "v1": pal["cast_white"], "v2": pal["basalt"]}
    for vid, m_tub in tub_mats.items():
        col = _new_col(f"bath_tub_{vid}", parent_col)
        bm = bmesh.new()
        _add_loft_egg(bm, 0.0, 0.0, 0.0, 0.56, 0.90, 0.44, thickness=0.046, segs=44, rings=8)
        _mesh_obj(f"tub_{vid}_shell", bm, col, m_tub, smooth=True, subdiv=1)

        bm_d = bmesh.new()
        _add_cyl(bm_d, 0.0, 0.0, 0.055, 0.064, 0.036, segs=18)
        _mesh_obj(f"tub_{vid}_drain", bm_d, col, pal["brass"], smooth=True)

        # Walnut bath caddy tray spanning across the center rim + folded towel + amber bottle
        bm_c = bmesh.new()
        _add_box(bm_c, -0.14, 0.14, -0.45, 0.45, 0.558, 0.582)
        _mesh_obj(f"tub_{vid}_caddy", bm_c, col, pal["walnut"], smooth=False, bevel=0.004)

        bm_tw = bmesh.new()
        _add_box(bm_tw, -0.10, 0.10, -0.32, -0.02, 0.582, 0.625)
        _mesh_obj(f"tub_{vid}_towel", bm_tw, col, pal["ivory_boucle"], smooth=True, bevel=0.015)

        bm_bt = bmesh.new()
        _add_cyl(bm_bt, 0.02, 0.18, 0.582, 0.72, 0.032, segs=16)
        _add_cyl(bm_bt, 0.02, 0.18, 0.72, 0.76, 0.012, segs=12)
        _mesh_obj(f"tub_{vid}_bottle", bm_bt, col, pal["amber_glass"], smooth=True)


def build_office_desks(parent_col, pal):
    """Build 3 Executive Studio Desks + ergonomic swivel chairs + monitors + designer lamps + desk objects.
    Local origin (0,0,0) faces -X into the Office; chair rests neatly on +X facing the desk (-X).
    """
    specs = [
        ("v0", pal["oak"], pal["travertine"], pal["cognac"], pal["brass"], pal["opal"]),
        ("v1", pal["walnut"], pal["basalt"], pal["charcoal"], pal["dark_steel"], pal["opal"]),
        ("v2", pal["oak"], pal["oak"], pal["ivory_boucle"], pal["brass"], pal["opal"]),
    ]
    for vid, m_top, m_leg, m_chair, m_metal, m_glow in specs:
        col = _new_col(f"office_desk_{vid}", parent_col)

        # 1. Architectural Slab Desktop & Sculpted Support Pedestal + Slab Leg
        bm_top = bmesh.new()
        _add_box(bm_top, -0.44, 0.44, -1.02, 1.02, 0.705, 0.755)
        _mesh_obj(f"desk_{vid}_top", bm_top, col, m_top, smooth=False, bevel=0.008)

        bm_leg = bmesh.new()
        if vid == "v0":
            _add_cyl(bm_leg, 0.0, -0.64, 0.0, 0.705, 0.21, segs=44, flute_amp=0.009, flutes=24)
            _mesh_obj(f"desk_{vid}_leg_drum", bm_leg, col, m_leg, smooth=True, bevel=0.005)
            bm_s = bmesh.new()
            _add_box(bm_s, -0.38, 0.38, 0.74, 0.80, 0.0, 0.705)
            _mesh_obj(f"desk_{vid}_leg_slab", bm_s, col, m_top, smooth=False, bevel=0.005)
        elif vid == "v1":
            _add_box(bm_leg, -0.42, 0.42, -1.02, -0.95, 0.0, 0.705)
            _add_box(bm_leg, -0.42, 0.42, 0.74, 0.82, 0.0, 0.705)
            _add_box(bm_leg, -0.40, -0.32, -0.95, 0.74, 0.14, 0.705)
            _mesh_obj(f"desk_{vid}_legs", bm_leg, col, m_leg, smooth=False, bevel=0.006)
        else:
            for lx in (-0.34, 0.34):
                for ly in (-0.90, 0.90):
                    _add_cyl(bm_leg, lx, ly, 0.0, 0.705, 0.026, segs=18)
            _mesh_obj(f"desk_{vid}_legs", bm_leg, col, m_top, smooth=True)

        # 2. Ergonomic Executive Swivel Chair at (+0.58, 0.0, 0.0) facing -X (tucked smoothly under desk!)
        cx = 0.58
        bm_base = bmesh.new()
        _add_cyl(bm_base, cx, 0.0, 0.07, 0.42, 0.024, segs=16)
        for k in range(5):
            ang = k * (2.0 * math.pi / 5.0)
            ax, ay = cx + 0.30 * math.cos(ang), 0.30 * math.sin(ang)
            _add_pipe(bm_base, [(cx, 0.0, 0.085), (ax, ay, 0.045)], 0.014, segs=10)
            _add_cyl(bm_base, ax, ay, 0.0, 0.045, 0.022, segs=12)
        # Armrest brackets
        for side in (-0.27, 0.27):
            _add_pipe(bm_base, [(cx - 0.04, side * 0.78, 0.41), (cx - 0.04, side, 0.63), (cx - 0.16, side, 0.63)], 0.012, segs=10)
        _mesh_obj(f"desk_{vid}_chair_frame", bm_base, col, m_metal, smooth=True)

        bm_ch = bmesh.new()
        _add_box(bm_ch, cx - 0.24, cx + 0.22, -0.25, 0.25, 0.42, 0.49)   # contoured seat cushion
        _add_box(bm_ch, cx + 0.18, cx + 0.26, -0.24, 0.24, 0.47, 0.96)   # ergonomic backrest
        for side in (-0.27, 0.27):
            _add_box(bm_ch, cx - 0.20, cx + 0.06, side - 0.032, side + 0.032, 0.635, 0.665)
        _mesh_obj(f"desk_{vid}_chair_upholstery", bm_ch, col, m_chair, smooth=True, bevel=0.024)

        # 3. Studio Monitor + Leather Blotter + Minimalist Keyboard + Designer Desk Lamp + Coffee Cup + Book
        bm_pad = bmesh.new()
        _add_box(bm_pad, -0.10, 0.36, -0.44, 0.44, 0.755, 0.761)
        _mesh_obj(f"desk_{vid}_pad", bm_pad, col, m_chair, smooth=False, bevel=0.002)

        bm_tech = bmesh.new()
        # Curved wide brushed-steel/black studio monitor stand & chassis at X=-0.24
        _add_box(bm_tech, -0.32, -0.14, -0.11, 0.11, 0.755, 0.768)
        _add_box(bm_tech, -0.29, -0.25, -0.025, 0.025, 0.768, 1.00)
        _add_box(bm_tech, -0.26, -0.23, -0.36, 0.36, 0.85, 1.24)
        # Low-profile keyboard & mouse on leather pad
        _add_box(bm_tech, 0.04, 0.16, -0.18, 0.16, 0.761, 0.772)
        _add_box(bm_tech, 0.06, 0.15, 0.24, 0.31, 0.761, 0.778)
        _mesh_obj(f"desk_{vid}_tech", bm_tech, col, pal["dark_steel"], smooth=False, bevel=0.003)

        bm_scr = bmesh.new()
        _add_box(bm_scr, -0.228, -0.224, -0.345, 0.345, 0.865, 1.225)
        _mesh_obj(f"desk_{vid}_screen", bm_scr, col, pal["basalt"], smooth=False)

        # Designer Architectural Cantilevered Desk Lamp (at Y = +0.76)
        bm_lmp = bmesh.new()
        _add_cyl(bm_lmp, -0.14, 0.78, 0.755, 0.778, 0.085, segs=24)
        _add_pipe(bm_lmp, [(-0.14, 0.78, 0.775), (-0.18, 0.82, 1.12), (-0.02, 0.56, 1.18)], 0.010, segs=12)
        _add_cyl(bm_lmp, -0.02, 0.54, 1.15, 1.20, 0.065, segs=22)
        _mesh_obj(f"desk_{vid}_lamp", bm_lmp, col, m_metal, smooth=True)

        bm_glow = bmesh.new()
        _add_cyl(bm_glow, -0.02, 0.54, 1.145, 1.152, 0.055, segs=20)
        _mesh_obj(f"desk_{vid}_lamp_glow", bm_glow, col, m_glow, smooth=True)

        # Ceramic espresso cup & architectural sketchbook at Y = -0.58
        bm_acc = bmesh.new()
        _add_cyl(bm_acc, 0.10, -0.58, 0.755, 0.825, 0.036, segs=18)
        _mesh_obj(f"desk_{vid}_cup", bm_acc, col, pal["ceramic"], smooth=True)
        bm_bk = bmesh.new()
        _add_box(bm_bk, -0.06, 0.16, -0.86, -0.68, 0.755, 0.780)
        _mesh_obj(f"desk_{vid}_notebook", bm_bk, col, pal["oat_linen"], smooth=False, bevel=0.002)


def build_planter_pot(col, name, x, y, z_floor, r_bot, r_top, height, mat_pot, mat_soil):
    """Build a sculpted beveled stone/terracotta planter cylinder + dark organic soil bed."""
    bm_p = bmesh.new()
    segs = 28
    ob, ot, ib, it = [], [], [], []
    thick = 0.032
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        ob.append(bm_p.verts.new((x + r_bot * ca, y + r_bot * sa, z_floor)))
        ot.append(bm_p.verts.new((x + r_top * ca, y + r_top * sa, z_floor + height)))
        ib.append(bm_p.verts.new((x + max(0.04, r_bot - thick) * ca, y + max(0.04, r_bot - thick) * sa, z_floor + 0.04)))
        it.append(bm_p.verts.new((x + max(0.05, r_top - thick) * ca, y + max(0.05, r_top - thick) * sa, z_floor + height)))
    for i in range(segs):
        j = (i + 1) % segs
        bm_p.faces.new([ob[i], ob[j], ot[j], ot[i]])
        bm_p.faces.new([ot[i], ot[j], it[j], it[i]])
        bm_p.faces.new([it[i], it[j], ib[j], ib[i]])
    bm_p.faces.new(list(reversed(ob)))
    _mesh_obj(f"{name}_pot", bm_p, col, mat_pot, smooth=True, bevel=0.005)

    bm_s = bmesh.new()
    _add_cyl(bm_s, x, y, z_floor + height - 0.06, z_floor + height - 0.03, r_top - thick - 0.005, segs=22)
    _mesh_obj(f"{name}_soil", bm_s, col, mat_soil, smooth=True)


def build_mediterranean_trees(col, pal):
    """Build travertine estate planters for scanned Poly Haven trees/shrubs & sleek slatted cedar privacy screens."""
    def add_cedar_screen(name, x0, x1, y, z0=0.0, z1=2.65, slats=15):
        bm_post = bmesh.new()
        for px in (x0, x1):
            _add_box(bm_post, px - 0.025, px + 0.025, y - 0.025, y + 0.025, z0, z1)
        _mesh_obj(f"{name}_posts", bm_post, col, pal["dark_steel"], smooth=False, bevel=0.002)
        bm_slat = bmesh.new()
        for k in range(slats):
            sz = z0 + 0.18 + k * ((z1 - z0 - 0.24) / max(1, slats - 1))
            _add_box(bm_slat, x0 + 0.025, x1 - 0.025, y - 0.018, y + 0.018, sz, sz + 0.055)
        _mesh_obj(f"{name}_slats", bm_slat, col, pal["oak"], smooth=False, bevel=0.003)

    # Architectural slatted cedar privacy screens behind Bath & Office north windows (replace blobby icospheres!)
    add_cedar_screen("prop_screen_bath", -7.8, -4.6, 10.65, z0=-0.04, z1=2.65, slats=14)
    add_cedar_screen("prop_screen_office", 11.4, 14.5, 10.65, z0=-0.04, z1=2.65, slats=14)

    # Travertine estate planters populated cleanly with real Poly Haven botanical trees & shrubs in assemble_villa.py
    build_planter_pot(col, "prop_olive_sw", -11.4, -5.8, -0.02, 0.42, 0.50, 0.44, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_olive_se", 11.9, -5.2, -0.02, 0.44, 0.52, 0.46, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_olive_dining", 8.0, 9.8, -0.04, 0.35, 0.42, 0.37, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_tree_office_zen", 13.6, 1.35, -0.02, 0.36, 0.44, 0.38, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_shrub_bath", -6.2, 9.75, -0.04, 0.34, 0.40, 0.36, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_shrub_office", 12.95, 9.75, -0.04, 0.34, 0.40, 0.36, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_shrub_w1", -11.4, -2.4, -0.02, 0.36, 0.42, 0.38, pal["travertine"], pal["soil"])
    build_planter_pot(col, "prop_shrub_e1", 11.7, -2.0, -0.02, 0.36, 0.42, 0.38, pal["travertine"], pal["soil"])


def build_permanent_hero_props(static_col, pal):
    """Build Hall totem stands, 4 gallery artworks, poolside loungers, Living floor lamp, Office shelves & planters."""
    # 1. Three Style Totem Stands
    bm = bmesh.new()
    for t in config.STYLE_TOTEMS:
        tx, ty, _ = t["pos"]
        h = t["height"]
        _add_cyl(bm, tx, ty, 0.0, 0.03, 0.14, segs=24)
        _add_cyl(bm, tx, ty, 0.03, h - 0.13, 0.022, segs=16)
        _add_cyl(bm, tx, ty, h - 0.14, h - 0.11, 0.08, segs=24)
    _mesh_obj("prop_totem_stands", bm, static_col, pal["brass"], smooth=True, bevel=0.002)

    # 2. Gallery Framed Relief Artworks (Hall, Master Suite, Living Fireplace, AND Office Gallery Wall!)
    art_specs = [
        ("hall", -4.31, -4.25, -0.52, 0.72, 0.72, 2.48, -4.27, -4.23, -0.47, 0.67, 0.77, 2.43),
        ("suite", -4.55, -4.49, 2.65, 3.75, 0.85, 2.25, -4.57, -4.53, 2.70, 3.70, 0.90, 2.20),
        ("living", 9.48, 9.53, 1.00, 2.30, 1.32, 2.66, 9.46, 9.50, 1.05, 2.25, 1.37, 2.61),
        ("office", 10.48, 10.53, 5.75, 7.25, 1.05, 2.35, 10.50, 10.55, 5.80, 7.20, 1.10, 2.30),
    ]
    for aname, fx0, fx1, fy0, fy1, fz0, fz1, cx0, cx1, cy0, cy1, cz0, cz1 in art_specs:
        bm_f = bmesh.new()
        _add_box(bm_f, fx0, fx1, fy0, fy1, fz0, fz1)
        _mesh_obj(f"prop_art_{aname}_frame", bm_f, static_col, pal["walnut"], smooth=False, bevel=0.004)
        bm_c = bmesh.new()
        _add_box(bm_c, cx0, cx1, cy0, cy1, cz0, cz1)
        uv_layer = bm_c.loops.layers.uv.new("UVMap")
        dy = max(1e-4, cy1 - cy0)
        dz = max(1e-4, cz1 - cz0)
        flip_u = aname in ("living", "suite")
        for face in bm_c.faces:
            for loop in face.loops:
                p = loop.vert.co
                u = (cy1 - p.y) / dy if flip_u else (p.y - cy0) / dy
                v = (p.z - cz0) / dz
                loop[uv_layer].uv = (u, v)
        _mesh_obj(f"prop_art_{aname}_canvas", bm_c, static_col, pal["ivory_boucle"], smooth=False, bevel=0.003, preserve_uv=True)

    # 3. Poolside Teak & Oat-Linen Sun Loungers on West Deck
    for idx, ly in enumerate((-5.10, -6.55)):
        bm_f = bmesh.new()
        _add_box(bm_f, -9.65, -7.85, ly - 0.36, ly + 0.36, -0.04 + 0.24, -0.04 + 0.30)
        for lx in (-9.55, -7.95):
            for ldy in (-0.32, 0.32):
                _add_box(bm_f, lx - 0.03, lx + 0.03, ly + ldy - 0.03, ly + ldy + 0.03, -0.04, -0.04 + 0.24)
        _mesh_obj(f"prop_lounger_{idx}_frame", bm_f, static_col, pal["walnut"], smooth=False, bevel=0.005)

        bm_c = bmesh.new()
        _add_box(bm_c, -9.05, -7.88, ly - 0.33, ly + 0.33, -0.04 + 0.30, -0.04 + 0.38)
        _mesh_obj(f"prop_lounger_{idx}_cushion", bm_c, static_col, pal["oat_linen"], smooth=True, bevel=0.015)

        bm_b = bmesh.new()
        _add_box(bm_b, -0.32, 0.32, -0.33, 0.33, 0.0, 0.08)
        b_obj = _mesh_obj(f"prop_lounger_{idx}_back", bm_b, static_col, pal["oat_linen"], smooth=True, bevel=0.015)
        b_obj.location = (-9.30, ly, -0.04 + 0.31)
        b_obj.rotation_euler = Euler((0.0, math.radians(26), 0.0), "XYZ")

    bm_st = bmesh.new()
    _add_cyl(bm_st, -8.85, -5.82, -0.04, 0.38, 0.24, segs=24)
    _mesh_obj("prop_lounger_sidetable", bm_st, static_col, pal["travertine"], smooth=True, bevel=0.01)

    # 4. Stacked architectural linen hardcover books on Living Hearth (Z=0.34)
    bm_bk1 = bmesh.new()
    _add_box(bm_bk1, 9.48, 9.80, 0.40, 0.64, 0.34, 0.375)
    _add_box(bm_bk1, 9.50, 9.78, 0.42, 0.62, 0.408, 0.436)
    _mesh_obj("prop_hearth_books_linen", bm_bk1, static_col, pal["oat_linen"], smooth=False, bevel=0.003)
    bm_bk2 = bmesh.new()
    _add_box(bm_bk2, 9.49, 9.79, 0.41, 0.63, 0.375, 0.408)
    _mesh_obj("prop_hearth_books_walnut", bm_bk2, static_col, pal["walnut"], smooth=False, bevel=0.003)

    # 4B. Living Travertine Side Table & Arched Brass Reading Floor Lamp (west of sofa at 2.90, 2.50)
    bm_lst = bmesh.new()
    _add_cyl(bm_lst, 2.90, 2.40, 0.0, 0.46, 0.22, segs=36, flute_amp=0.008, flutes=22)
    _mesh_obj("prop_living_sidetable", bm_lst, static_col, pal["travertine"], smooth=True, bevel=0.006)
    bm_flp = bmesh.new()
    _add_cyl(bm_flp, 2.50, 2.95, 0.0, 0.028, 0.18, segs=28)
    _add_pipe(bm_flp, [(2.50, 2.95, 0.025), (2.50, 2.95, 1.48), (2.68, 2.80, 1.92), (3.02, 2.62, 1.98)], 0.012, segs=14)
    _mesh_obj("prop_living_floorlamp_stem", bm_flp, static_col, pal["brass"], smooth=True)
    bm_fls = bmesh.new()
    _add_cyl(bm_fls, 3.04, 2.60, 1.82, 2.00, 0.14, segs=28)
    _mesh_obj("prop_living_floorlamp_shade", bm_fls, static_col, pal["opal"], smooth=True)

    # 4C. Curated Books & Ceramic Vessels seated flush inside Office Built-In Shelves
    bm_obk1, bm_obk2 = bmesh.new(), bmesh.new()
    shelf_stacks = [
        (14.84, 4.10, 1.24, 0.28, 0.22, 0.036, bm_obk1),
        (14.84, 4.12, 1.276, 0.26, 0.20, 0.032, bm_obk2),
        (14.85, 5.15, 1.72, 0.22, 0.24, 0.26, bm_obk1),
        (14.85, 7.10, 2.20, 0.26, 0.22, 0.036, bm_obk2),
        (14.85, 7.12, 2.236, 0.24, 0.20, 0.030, bm_obk1),
    ]
    for bx, by, bz, dx, dy, dz, btarget in shelf_stacks:
        _add_box(btarget, bx - dx * 0.5, bx + dx * 0.5, by - dy * 0.5, by + dy * 0.5, bz, bz + dz)
    _mesh_obj("prop_office_shelf_books_oat", bm_obk1, static_col, pal["oat_linen"], smooth=False, bevel=0.002)
    _mesh_obj("prop_office_shelf_books_walnut", bm_obk2, static_col, pal["walnut"], smooth=False, bevel=0.002)

    bm_oc = bmesh.new()
    _add_loft_egg(bm_oc, 14.88, 5.15, 2.20, 2.48, 0.10, 0.10, thickness=0.012, segs=22, rings=5)
    _add_loft_egg(bm_oc, 14.88, 7.15, 1.24, 1.44, 0.11, 0.11, thickness=0.012, segs=22, rings=5)
    _mesh_obj("prop_office_shelf_vessels", bm_oc, static_col, pal["ceramic"], smooth=True, subdiv=1)

    # 5. Sculpted travertine planters for bare-stem Living Pachira, Bath Calathea, & Office Calathea
    build_planter_pot(static_col, "prop_pot_living", 8.85, -0.15, 0.0, 0.21, 0.27, 0.38, pal["travertine"], pal["soil"])
    build_planter_pot(static_col, "prop_pot_bath", -4.72, 7.98, 0.0, 0.16, 0.21, 0.26, pal["travertine"], pal["soil"])
    build_planter_pot(static_col, "prop_pot_office", 14.18, 3.45, 0.0, 0.16, 0.21, 0.26, pal["travertine"], pal["soil"])

    # 6. Lush Mediterranean Olive Trees, Shrubs, & Architectural Privacy Screens outside
    build_mediterranean_trees(static_col, pal)


def build_all_hero_furniture(root_col):
    pal = get_luxury_palette()
    furn_root = _new_col("FurnitureVariants", root_col)
    static_col = _new_col("StaticHeroProps", root_col)

    build_curved_boucle_sofa(_new_col("living_sofa_v0", furn_root), pal)
    build_japandi_low_sofa(_new_col("living_sofa_v1", furn_root), pal)
    build_travertine_coffee_table(_new_col("living_coffee_v0", furn_root), pal)
    build_oak_round_coffee(_new_col("living_coffee_v1", furn_root), pal)
    build_barrel_lounge_chair(_new_col("living_chair_v2", furn_root), pal)
    build_dining_tables(furn_root, pal)
    build_oak_counter_stools(_new_col("island_stools_v0", furn_root), pal, "backed")
    build_tubular_saddle_stools(furn_root, pal)
    build_oak_counter_stools(_new_col("island_stools_v2", furn_root), pal, "round")
    build_pendants(furn_root, pal)
    build_master_beds(furn_root, pal)
    build_bath_tubs(furn_root, pal)
    build_office_desks(furn_root, pal)
    build_permanent_hero_props(static_col, pal)
    return furn_root, static_col
