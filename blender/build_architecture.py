"""Builds the complete hyper-detailed architectural shell of Villa Aura in Blender 5.2.

Upgraded for seamless museum-grade continuous plaster, carved sink millwork,
brushed gunmetal undermount basin, swept cylindrical designer faucets, watertight
cove/skylight junctions, pool-safe pergola footing, and open Mediterranean horizon.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import config


def get_or_create_collection(name, parent=None):
    if name in bpy.data.collections:
        col = bpy.data.collections[name]
    else:
        col = bpy.data.collections.new(name)
        target = parent or bpy.context.scene.collection
        target.children.link(col)
    return col


def make_simple_mat(name, base_color=(0.82, 0.80, 0.76, 1.0), roughness=0.6, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    if name in bpy.data.materials:
        mat = bpy.data.materials[name]
    else:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = 0.90
        if "IOR" in bsdf.inputs:
            bsdf.inputs["IOR"].default_value = 1.50
    if emission is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def apply_world_box_uv(obj, scale=1.0):
    """Deterministic metric triplanar/box UV projection on UVMap (1m = scale UV)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mat_w = obj.matrix_world
    for face in bm.faces:
        n = (mat_w.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            p = mat_w @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x * scale, p.y * scale
            elif ax >= ay and ax >= az:
                u, v = p.y * scale, p.z * scale
            else:
                u, v = p.x * scale, p.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(obj.data)
    bm.free()


def ensure_uv_and_assign(obj, mat, scale_uv=1.0):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    mesh = obj.data
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    mesh.uv_layers.active = mesh.uv_layers["UVMap"]
    apply_world_box_uv(obj, scale=scale_uv)


def add_box(bm, x0, x1, y0, y1, z0, z1):
    if x1 <= x0 or y1 <= y0 or z1 <= z0:
        return []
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
    faces_idx = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    return [bm.faces.new([verts[i] for i in idxs]) for idxs in faces_idx]


def add_cyl(bm, cx, cy, z0, z1, r, segs=24):
    ring_b, ring_t = [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ring_b.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z0)))
        ring_t.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z1)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new([ring_b[i], ring_b[j], ring_t[j], ring_t[i]])
    bm.faces.new(list(reversed(ring_b)))
    bm.faces.new(ring_t)


def add_pipe_path(bm, points, radius, segs=20, cap_ends=True):
    """Sweep a smooth circular tube along a 3D polyline using parallel-transport frames."""
    if len(points) < 2:
        return
    pts = [Vector(p) for p in points]
    rings = []

    tangents = []
    for i in range(len(pts)):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        tangents.append(t)

    up_ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.92 else Vector((1, 0, 0))
    n_vec = tangents[0].cross(up_ref).normalized()
    b_vec = tangents[0].cross(n_vec).normalized()

    for i, p in enumerate(pts):
        t = tangents[i]
        if i > 0:
            # Parallel transport previous normal
            n_vec = (n_vec - t * n_vec.dot(t))
            if n_vec.length < 1e-5:
                n_vec = t.orthogonal()
            n_vec.normalize()
            b_vec = t.cross(n_vec).normalized()
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            offset = (n_vec * math.cos(ang) + b_vec * math.sin(ang)) * radius
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for s in range(segs):
            ns = (s + 1) % segs
            bm.faces.new([rings[i][s], rings[i][ns], rings[i + 1][ns], rings[i + 1][s]])

    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def finalize_bmesh(name, bm, col, mat, bevel_width=0.0, uv_scale=1.0, smooth=False, weld=False, sharp_bevel_only=False):
    if weld:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.002)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    if bevel_width > 0.0 and len(bm.edges) > 0:
        if sharp_bevel_only:
            edges = [
                e for e in bm.edges
                if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(28)
            ]
        else:
            edges = list(bm.edges)
        if edges:
            bmesh.ops.bevel(
                bm,
                geom=edges,
                offset=bevel_width,
                segments=2,
                affect="EDGES",
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    ensure_uv_and_assign(obj, mat, scale_uv=uv_scale)
    if bevel_width > 0.0 and not smooth:
        wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
    return obj


# --------------------------------------------------------------------------- Architectural Builders

def build_floors_and_terrace(col, mats):
    """Build non-overlapping interior main floor (incl. East Office wing), bath stone floor, pool deck, and pool basin."""
    bm = bmesh.new()
    add_box(bm, -4.40, 10.50, -1.00, 8.50, -0.18, 0.0)
    add_box(bm, -10.00, -4.40, -1.00, 4.00, -0.18, 0.0)
    add_box(bm, 10.50, 15.40, 2.80, 8.50, -0.18, 0.0)
    finalize_bmesh("arch_floor_main", bm, col, mats["floor_main"], bevel_width=0.006, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    bm = bmesh.new()
    add_box(bm, -10.00, -4.40, 4.00, 8.50, -0.18, 0.0)
    add_box(bm, -9.74, -7.70, 6.40, 8.24, -0.004, 0.004)
    finalize_bmesh("arch_floor_bath", bm, col, mats["floor_bath"], bevel_width=0.004, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    pb = config.POOL_BOUNDS
    bm = bmesh.new()
    add_box(bm, -10.50, 11.00, pb["y_max"], -1.00, -0.22, config.TERRACE_Z)
    add_box(bm, -10.50, pb["x_min"], pb["y_min"] - 0.65, pb["y_max"], -0.22, config.TERRACE_Z)
    add_box(bm, pb["x_max"], 11.00, pb["y_min"] - 0.65, pb["y_max"], -0.22, config.TERRACE_Z)
    add_box(bm, pb["x_min"] - 0.25, pb["x_max"] + 0.25, pb["y_max"] - 0.02, pb["y_max"] + 0.28, config.TERRACE_Z, -0.015)
    add_box(bm, pb["x_min"] - 0.25, pb["x_min"] + 0.02, pb["y_min"], pb["y_max"], config.TERRACE_Z, -0.015)
    add_box(bm, pb["x_max"] - 0.02, pb["x_max"] + 0.25, pb["y_min"], pb["y_max"], config.TERRACE_Z, -0.015)
    finalize_bmesh("arch_deck_pool", bm, col, mats["deck_pool"], bevel_width=0.006, uv_scale=0.5)

    bm = bmesh.new()
    x0, x1, y0, y1 = pb["x_min"], pb["x_max"], pb["y_min"], pb["y_max"]
    fz = pb["floor_z"]
    add_box(bm, x0 - 0.2, x1 + 0.2, y0 - 0.2, y1 + 0.2, fz - 0.22, fz)
    add_box(bm, x0 - 0.22, x0, y0, y1, fz, -0.02)
    add_box(bm, x1, x1 + 0.22, y0, y1, fz, -0.02)
    add_box(bm, x0, x1, y1, y1 + 0.22, fz, -0.02)
    add_box(bm, x0 - 0.22, x1 + 0.22, y0 - 0.16, y0, fz, pb["water_z"] - 0.006)
    add_box(bm, x0 - 0.22, x1 + 0.22, y0 - 0.65, y0 - 0.16, fz, fz + 0.55)
    add_box(bm, x0 - 0.22, x1 + 0.22, y0 - 0.78, y0 - 0.65, fz, -0.25)
    for i in range(4):
        sx0 = x1 - 1.35 + i * 0.34
        sz1 = -0.28 - i * 0.26
        add_box(bm, sx0, x1, y1 - 1.75, y1, fz, sz1)
    finalize_bmesh("arch_pool_basin", bm, col, mats["pool_basin"], bevel_width=0.006, uv_scale=0.5, weld=True, sharp_bevel_only=True)


def add_wall_with_openings(bm, axis, fixed_coord, thickness, start, end, z_bottom, z_top, openings, gap_h=config.SHADOW_GAP_H, gap_d=config.SHADOW_GAP_D):
    half_t = thickness * 0.5
    ops = sorted(openings, key=lambda o: o[0])

    def emit(s0, s1, zb, zt):
        if s1 <= s0 or zt <= zb:
            return
        if abs(zb - z_bottom) < 1e-4 and (zt - zb) > gap_h + 0.04:
            in_t = max(0.04, half_t - gap_d)
            if axis == "x":
                add_box(bm, s0, s1, fixed_coord - in_t, fixed_coord + in_t, zb, zb + gap_h)
                add_box(bm, s0, s1, fixed_coord - half_t, fixed_coord + half_t, zb + gap_h, zt)
            else:
                add_box(bm, fixed_coord - in_t, fixed_coord + in_t, s0, s1, zb, zb + gap_h)
                add_box(bm, fixed_coord - half_t, fixed_coord + half_t, s0, s1, zb + gap_h, zt)
        else:
            if axis == "x":
                add_box(bm, s0, s1, fixed_coord - half_t, fixed_coord + half_t, zb, zt)
            else:
                add_box(bm, fixed_coord - half_t, fixed_coord + half_t, s0, s1, zb, zt)

    cursor = start
    for o0, o1, oz0, oz1 in ops:
        if o0 > cursor:
            emit(cursor, o0, z_bottom, z_top)
        if oz0 > z_bottom:
            emit(o0, o1, z_bottom, oz0)
        if oz1 < z_top:
            emit(o0, o1, oz1, z_top)
        cursor = max(cursor, o1)
    if cursor < end:
        emit(cursor, end, z_bottom, z_top)


def build_walls_and_openings(col, mats):
    """Build seamless plaster walls (weld + sharp-bevel only) with zero internal block seams."""
    zt = config.CEILING_COVE_Z

    bm = bmesh.new()
    add_wall_with_openings(
        bm, "x", 8.37, config.WALL_EXT_T, -10.00, 15.40, 0.0, zt,
        openings=[
            (-7.40, -5.00, 1.35, 2.85),
            (-3.60, -1.70, 0.00, 2.78),
            (6.60, 9.40, 1.10, 2.78),
            (11.60, 14.30, 1.05, 2.78),
        ],
    )
    add_wall_with_openings(bm, "y", -9.87, config.WALL_EXT_T, -1.00, 8.24, 0.0, zt, openings=[])
    add_wall_with_openings(bm, "y", 10.37, config.WALL_EXT_T, -1.00, 8.24, 0.0, zt, openings=[(3.55, 5.25, 0.00, 2.88)])
    add_wall_with_openings(bm, "y", 15.27, config.WALL_EXT_T, 2.80, 8.24, 0.0, zt, openings=[])
    add_wall_with_openings(bm, "x", 2.93, config.WALL_EXT_T, 10.50, 15.14, 0.0, zt, openings=[(10.95, 14.65, 0.00, 2.88)])
    add_wall_with_openings(
        bm, "x", -0.87, config.WALL_EXT_T, -9.74, 10.24, 0.0, zt,
        openings=[
            (-9.30, -5.00, 0.00, 2.88),
            (-4.00, -0.70, 0.00, 2.88),
            (0.20, 9.75, 0.00, 2.88),
        ],
    )
    add_wall_with_openings(
        bm, "x", 4.00, config.WALL_INT_T, -9.74, -4.40, 0.0, zt,
        openings=[(-6.00, -4.80, 0.00, 2.66)],
    )
    add_wall_with_openings(
        bm, "y", -4.40, config.WALL_INT_T, -0.74, 8.24, 0.0, zt,
        openings=[(1.10, 2.50, 0.00, 2.66)],
    )
    add_wall_with_openings(
        bm, "y", -0.40, 0.22, -0.74, 8.24, 0.0, zt,
        openings=[(0.30, 6.60, 0.00, 2.88)],
    )
    finalize_bmesh("arch_walls_main", bm, col, mats["walls_main"], bevel_width=0.005, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    # Bath interior stone lining raised cleanly to Z = 3.40 (closes ceiling corner light-leak!)
    bm = bmesh.new()
    add_box(bm, -9.74, -9.724, 4.09, 8.24, 0.024, zt)
    add_box(bm, -4.506, -4.49, 4.09, 8.24, 0.024, zt)
    add_box(bm, -9.724, -6.00, 4.09, 4.106, 0.024, zt)
    add_box(bm, -4.80, -4.506, 4.09, 4.106, 0.024, zt)
    add_box(bm, -6.00, -4.80, 4.09, 4.106, 2.66, zt)
    add_box(bm, -9.724, -7.40, 8.224, 8.24, 0.024, zt)
    add_box(bm, -5.00, -4.506, 8.224, 8.24, 0.024, zt)
    add_box(bm, -7.40, -5.00, 8.224, 8.24, 0.024, 1.35)
    add_box(bm, -7.40, -5.00, 8.224, 8.24, 2.85, zt)
    finalize_bmesh("arch_walls_bath", bm, col, mats["walls_bath"], bevel_width=0.003, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    bm = bmesh.new()
    add_box(bm, 10.215, 10.24, 5.38, 8.22, 0.024, 3.22)
    finalize_bmesh("arch_feature_wall", bm, col, mats["feature_wall"], bevel_width=0.004, uv_scale=0.5)

    # Seamless monolithic Fireplace Hearth (weld + sharp-bevel only)
    bm = bmesh.new()
    add_box(bm, 9.30, 10.24, 0.05, 3.25, 0.0, 0.34)
    add_box(bm, 9.52, 10.24, 0.25, 0.92, 0.34, zt)
    add_box(bm, 9.52, 10.24, 2.38, 3.05, 0.34, zt)
    add_box(bm, 9.52, 10.24, 0.92, 2.38, 0.34, 0.48)
    add_box(bm, 9.52, 10.24, 0.92, 2.38, 1.02, zt)
    finalize_bmesh("arch_fireplace_hearth", bm, col, mats["fireplace"], bevel_width=0.008, uv_scale=0.5, weld=True, sharp_bevel_only=True)


def build_ceiling_coves_and_roof(col, roof_col, mats):
    """Build smooth dropped soffit ceiling, recessed LED coves (incl. backlit Office shelves), and Dollhouse roof cutaway."""
    bm = bmesh.new()
    add_box(bm, -4.10, 9.98, -0.52, 7.98, 3.12, 3.22)
    add_box(bm, -9.50, -4.72, -0.52, 3.68, 3.12, 3.22)
    add_box(bm, -9.50, -7.20, 4.30, 7.98, 3.12, 3.22)
    add_box(bm, -5.10, -4.72, 4.30, 7.98, 3.12, 3.22)
    add_box(bm, -7.20, -5.10, 4.30, 6.25, 3.12, 3.22)
    add_box(bm, -7.28, -7.20, 6.20, 8.00, 3.12, 3.64)
    add_box(bm, -5.10, -5.02, 6.20, 8.00, 3.12, 3.64)
    add_box(bm, -7.20, -5.10, 6.17, 6.25, 3.12, 3.64)
    add_box(bm, -7.20, -5.10, 7.95, 8.03, 3.12, 3.64)
    # Office Pavilion ceiling soffit
    add_box(bm, 10.80, 14.84, 3.24, 7.98, 3.12, 3.22)
    finalize_bmesh("arch_ceiling_main", bm, col, mats["ceiling"], bevel_width=0.004, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    bm = bmesh.new()
    add_box(bm, -4.12, 10.00, 7.99, 8.05, 3.23, 3.27)
    add_box(bm, -4.12, 10.00, -0.58, -0.52, 3.23, 3.27)
    add_box(bm, 9.99, 10.05, -0.54, 8.00, 3.23, 3.27)
    add_box(bm, -4.18, -4.12, -0.54, 8.00, 3.23, 3.27)
    add_box(bm, -9.56, -9.50, -0.54, 3.70, 3.23, 3.27)
    add_box(bm, -9.52, -4.70, 3.68, 3.74, 3.23, 3.27)
    add_box(bm, -7.19, -5.11, 6.25, 6.29, 3.26, 3.30)
    add_box(bm, -7.19, -5.11, 7.91, 7.95, 3.26, 3.30)
    add_box(bm, 1.02, 4.18, 7.62, 7.68, 2.16, 2.19)
    add_box(bm, 9.48, 9.54, 0.21, 0.25, 0.36, 3.12)
    add_box(bm, 9.48, 9.54, 3.05, 3.09, 0.36, 3.12)
    # Office perimeter ceiling LED coves + 4 recessed warm shelf LED strips
    add_box(bm, 10.76, 14.88, 7.99, 8.05, 3.23, 3.27)
    add_box(bm, 10.76, 14.88, 3.20, 3.25, 3.23, 3.27)
    add_box(bm, 14.86, 14.92, 3.24, 8.00, 3.23, 3.27)
    add_box(bm, 10.74, 10.80, 3.24, 8.00, 3.23, 3.27)
    for sz in (1.18, 1.66, 2.14, 2.62):
        add_box(bm, 14.96, 15.02, 3.72, 7.68, sz, sz + 0.018)
    finalize_bmesh("arch_led_coves", bm, col, mats["led_cove"], bevel_width=0.0, uv_scale=1.0)

    bm = bmesh.new()
    add_box(bm, -5.10, 10.95, -2.10, 8.95, 3.40, 3.64)
    add_box(bm, -10.45, -7.20, -2.10, 8.95, 3.40, 3.64)
    add_box(bm, -7.20, -5.10, -2.10, 6.25, 3.40, 3.64)
    add_box(bm, -7.20, -5.10, 7.95, 8.95, 3.40, 3.64)
    # Office wing roof deck
    add_box(bm, 10.95, 15.85, 2.35, 8.95, 3.40, 3.64)
    # Roof parapets
    add_box(bm, -10.45, 10.95, -2.10, -1.92, 3.64, 3.76)
    add_box(bm, -10.45, 15.85, 8.77, 8.95, 3.64, 3.76)
    add_box(bm, -10.45, -10.27, -1.92, 8.77, 3.64, 3.76)
    add_box(bm, 10.77, 10.95, -1.92, 2.35, 3.64, 3.76)
    add_box(bm, 10.77, 15.85, 2.35, 2.53, 3.64, 3.76)
    add_box(bm, 15.67, 15.85, 2.53, 8.77, 3.64, 3.76)
    finalize_bmesh("arch_roof_cutaway", bm, roof_col, mats["exterior"], bevel_width=0.010, uv_scale=0.5, weld=True, sharp_bevel_only=True)


def build_glazing_doors_and_pergola(col, mats):
    """Build slim anodized mullions, clear glass, pivot door, and pool-safe pergola."""
    bm = bmesh.new()

    def frame_rect(axis, pos, s0, s1, z0, z1, m=0.045, d=0.08):
        if axis == "x":
            add_box(bm, s0, s1, pos - d * 0.5, pos + d * 0.5, z0, z0 + m)
            add_box(bm, s0, s1, pos - d * 0.5, pos + d * 0.5, z1 - m, z1)
            add_box(bm, s0, s0 + m, pos - d * 0.5, pos + d * 0.5, z0 + m, z1 - m)
            add_box(bm, s1 - m, s1, pos - d * 0.5, pos + d * 0.5, z0 + m, z1 - m)
        else:
            add_box(bm, pos - d * 0.5, pos + d * 0.5, s0, s1, z0, z0 + m)
            add_box(bm, pos - d * 0.5, pos + d * 0.5, s0, s1, z1 - m, z1)
            add_box(bm, pos - d * 0.5, pos + d * 0.5, s0, s0 + m, z0 + m, z1 - m)
            add_box(bm, pos - d * 0.5, pos + d * 0.5, s1 - m, s1, z0 + m, z1 - m)

    frame_rect("x", -0.87, 0.20, 9.75, 0.0, 2.88, m=0.042, d=0.14)
    frame_rect("x", -0.83, 0.24, 2.62, 0.03, 2.84, m=0.038, d=0.05)
    frame_rect("x", -0.91, 0.34, 2.72, 0.03, 2.84, m=0.038, d=0.05)
    frame_rect("x", -0.83, 7.33, 9.71, 0.03, 2.84, m=0.038, d=0.05)
    frame_rect("x", -0.91, 7.23, 9.61, 0.03, 2.84, m=0.038, d=0.05)

    frame_rect("x", -0.87, -4.00, -0.70, 0.0, 2.88, m=0.042, d=0.09)
    add_box(bm, -2.37, -2.33, -0.91, -0.83, 0.04, 2.84)

    frame_rect("x", -0.87, -9.30, -5.00, 0.0, 2.88, m=0.042, d=0.14)
    frame_rect("x", -0.83, -9.26, -7.15, 0.03, 2.84, m=0.038, d=0.05)
    frame_rect("x", -0.91, -9.10, -7.05, 0.03, 2.84, m=0.038, d=0.05)

    frame_rect("x", 8.37, 6.60, 9.40, 1.10, 2.78, m=0.042, d=0.10)
    frame_rect("x", 8.37, -7.40, -5.00, 1.35, 2.85, m=0.042, d=0.10)
    frame_rect("x", 8.37, -3.60, -1.70, 0.0, 2.78, m=0.045, d=0.12)
    add_box(bm, -3.12, -3.06, 8.31, 8.43, 0.0, 2.74)

    add_box(bm, -4.49, -4.31, 1.07, 1.11, 0.0, 2.66)
    add_box(bm, -4.49, -4.31, 2.49, 2.53, 0.0, 2.66)
    add_box(bm, -4.49, -4.31, 1.10, 2.50, 2.64, 2.68)
    add_box(bm, -6.03, -5.99, 3.91, 4.09, 0.0, 2.66)
    add_box(bm, -4.81, -4.77, 3.91, 4.09, 0.0, 2.66)
    add_box(bm, -6.00, -4.80, 3.91, 4.09, 2.64, 2.68)

    # Dining -> Office minimalist black-steel architectural partition & open glass portal (X=10.37, Y=3.55..5.25)
    frame_rect("y", 10.37, 3.55, 5.25, 0.0, 2.88, m=0.036, d=0.14)
    add_box(bm, 10.32, 10.42, 4.88, 4.92, 0.03, 2.84)   # sidelight vertical mullion
    add_box(bm, 10.32, 10.42, 3.58, 5.21, 2.46, 2.50)   # sleek top transom bar

    # Office South panoramic glazing (Y=2.93, X=10.95..14.65) + Office North window (Y=8.37, X=11.60..14.30)
    frame_rect("x", 2.93, 10.95, 14.65, 0.0, 2.88, m=0.042, d=0.14)
    add_box(bm, 12.78, 12.82, 2.86, 3.00, 0.04, 2.84)
    frame_rect("x", 8.37, 11.60, 14.30, 1.05, 2.78, m=0.042, d=0.10)

    # Recessed matte shadow-gap baseboard trim channels & flush anodized slider floor tracks
    add_box(bm, 0.20, 9.75, -0.94, -0.80, -0.002, 0.007)
    add_box(bm, -9.30, -5.00, -0.94, -0.80, -0.002, 0.007)
    add_box(bm, 10.95, 14.65, 2.86, 3.00, -0.002, 0.007)
    for sx0, sx1, sy0, sy1 in (
        (-4.32, -4.305, -0.74, 1.09), (-4.32, -4.305, 2.51, 8.24),
        (-9.75, -9.735, -0.74, 3.92), (10.23, 10.245, -0.74, 3.55),
        (10.23, 10.245, 5.25, 8.24), (15.13, 15.145, 3.06, 8.24),
        (-0.29, 9.75, 8.235, 8.25), (10.50, 15.14, 8.235, 8.25),
    ):
        add_box(bm, sx0, sx1, sy0, sy1, 0.0, 0.022)

    # Portal Mirror frame
    add_box(bm, -4.32, -4.23, 4.56, 7.04, 0.06, 0.09)
    add_box(bm, -4.32, -4.23, 4.56, 7.04, 2.85, 2.88)
    add_box(bm, -4.32, -4.23, 4.56, 4.59, 0.09, 2.85)
    add_box(bm, -4.32, -4.23, 7.01, 7.04, 0.09, 2.85)
    finalize_bmesh("arch_window_frames", bm, col, mats["frame_dark"], bevel_width=0.003, uv_scale=1.0)

    bm = bmesh.new()
    add_box(bm, -3.05, -1.74, 8.33, 8.41, 0.02, 2.73)
    finalize_bmesh("arch_entry_door", bm, col, mats["wood_warm"], bevel_width=0.005, uv_scale=0.5)

    bm = bmesh.new()
    add_box(bm, 0.28, 2.58, -0.84, -0.82, 0.06, 2.81)
    add_box(bm, 0.38, 2.68, -0.92, -0.90, 0.06, 2.81)
    add_box(bm, 7.37, 9.67, -0.84, -0.82, 0.06, 2.81)
    add_box(bm, 7.27, 9.57, -0.92, -0.90, 0.06, 2.81)
    add_box(bm, -3.96, -2.37, -0.88, -0.86, 0.05, 2.83)
    add_box(bm, -2.33, -0.74, -0.88, -0.86, 0.05, 2.83)
    add_box(bm, -9.22, -7.19, -0.84, -0.82, 0.06, 2.81)
    add_box(bm, -9.06, -7.09, -0.92, -0.90, 0.06, 2.81)
    add_box(bm, 6.64, 9.36, 8.36, 8.38, 1.14, 2.74)
    add_box(bm, -7.36, -5.04, 8.36, 8.38, 1.39, 2.81)
    add_box(bm, -3.56, -3.12, 8.36, 8.38, 0.04, 2.74)
    add_box(bm, -7.20, -5.10, 6.25, 7.95, 3.60, 3.62)
    # Office fixed glass (portal sidelight & transom, Office South & Office North windows)
    add_box(bm, 10.36, 10.38, 4.92, 5.21, 0.04, 2.46)
    add_box(bm, 10.36, 10.38, 3.59, 5.21, 2.50, 2.84)
    add_box(bm, 11.00, 12.78, 2.92, 2.94, 0.04, 2.84)
    add_box(bm, 12.82, 14.61, 2.92, 2.94, 0.04, 2.84)
    add_box(bm, 11.64, 14.26, 8.36, 8.38, 1.09, 2.74)
    finalize_bmesh("arch_window_glass", bm, col, mats["glass_clear"], bevel_width=0.0, uv_scale=1.0)

    bm = bmesh.new()
    add_box(bm, -9.72, -8.45, 6.38, 6.40, 0.0, 2.45)
    finalize_bmesh("arch_shower_glass", bm, col, mats["glass_clear"], bevel_width=0.002, uv_scale=1.0)

    # Pergola pulled safely onto stone coping deck at Y = -3.62 (pool starts at Y = -3.80!)
    bm = bmesh.new()
    add_box(bm, 0.15, 9.85, -3.72, -3.56, 2.96, 3.18)
    add_box(bm, 0.15, 0.32, -3.56, -1.00, 2.96, 3.18)
    add_box(bm, 9.68, 9.85, -3.56, -1.00, 2.96, 3.18)
    # Posts rest solidly on stone coping (Z = -0.015) at Y = -3.64
    add_box(bm, 0.18, 0.30, -3.70, -3.58, -0.02, 2.96)
    add_box(bm, 9.70, 9.82, -3.70, -3.58, -0.02, 2.96)
    n_louvers = 24
    for i in range(n_louvers):
        lx = 0.55 + i * ((9.45 - 0.55) / (n_louvers - 1))
        add_box(bm, lx - 0.025, lx + 0.025, -3.56, -1.00, 2.98, 3.14)
    finalize_bmesh("arch_pergola", bm, col, mats["wood_warm"], bevel_width=0.004, uv_scale=0.6)


def build_kitchen_and_bath_millwork(col, mats):
    """Build seamless waterfall kitchen island with carved sink recess, real gunmetal sink,
    backlit cabinetry with finger-pull grooves, bath vanity, wardrobe, and swept tubular designer faucets.
    """
    # 1. Monolithic Waterfall Island Stone Slab (clean grid splits around sink so weld merges zero T-junction creases!)
    bm = bmesh.new()
    add_box(bm, 0.95, 1.02, 5.10, 6.20, 0.0, 0.85)
    add_box(bm, 4.18, 4.25, 5.10, 6.20, 0.0, 0.85)
    for y0, y1 in ((5.10, 5.38), (5.38, 5.90), (5.90, 6.20)):
        add_box(bm, 0.95, 1.45, y0, y1, 0.85, 0.92)
        add_box(bm, 2.25, 4.25, y0, y1, 0.85, 0.92)
    add_box(bm, 1.45, 2.25, 5.10, 5.38, 0.85, 0.92)
    add_box(bm, 1.45, 2.25, 5.90, 6.20, 0.85, 0.92)
    add_box(bm, 1.00, 4.20, 7.62, 8.24, 0.85, 0.92)
    finalize_bmesh("arch_counter_island", bm, col, mats["counter_island"], bevel_width=0.006, uv_scale=0.45, weld=True, sharp_bevel_only=True)

    # Undermount Brushed Gunmetal Steel Sink Liner + Linear Shower Channel Drain
    bm = bmesh.new()
    add_box(bm, 1.45, 2.25, 5.38, 5.90, 0.66, 0.68)      # bottom floor
    add_box(bm, 1.445, 1.465, 5.38, 5.90, 0.68, 0.858)  # west wall
    add_box(bm, 2.235, 2.255, 5.38, 5.90, 0.68, 0.858)  # east wall
    add_box(bm, 1.465, 2.235, 5.375, 5.395, 0.68, 0.858)  # south wall
    add_box(bm, 1.465, 2.235, 5.885, 5.905, 0.68, 0.858)  # north wall
    # Recessed gunmetal linear floor drain in walk-in shower
    add_box(bm, -9.62, -9.54, 6.55, 8.12, 0.002, 0.008)
    finalize_bmesh("arch_sink_metal", bm, col, mats["sink_metal"], bevel_width=0.004, uv_scale=1.0, weld=True, sharp_bevel_only=True)

    # 2. Kitchen Backsplash Stone Wall inside Back Niche
    bm = bmesh.new()
    add_box(bm, 1.00, 4.20, 8.19, 8.24, 0.92, 2.20)
    finalize_bmesh("arch_backsplash_kitchen", bm, col, mats["counter_island"], bevel_width=0.004, uv_scale=0.45)

    # 3. Kitchen Cabinetry (CARVED below Z=0.63 under sink [1.40..2.30, 5.32..5.96] so ZERO wood pokes into sink!)
    bm = bmesh.new()
    # Island left of sink, right of sink, and under-sink low apron
    add_box(bm, 1.03, 1.42, 5.42, 6.18, 0.04, 0.85)
    add_box(bm, 2.28, 4.17, 5.42, 6.18, 0.04, 0.85)
    add_box(bm, 1.42, 2.28, 5.42, 6.18, 0.04, 0.63)
    add_box(bm, 1.42, 2.28, 5.94, 6.18, 0.63, 0.85)
    # Back tall left towers (2 doors)
    add_box(bm, -0.20, 0.38, 7.62, 8.24, 0.04, 3.20)
    add_box(bm, 0.40, 0.98, 7.62, 8.24, 0.04, 3.20)
    # Back tall right towers (2 doors)
    add_box(bm, 4.22, 4.80, 7.62, 8.24, 0.04, 3.20)
    add_box(bm, 4.82, 5.40, 7.62, 8.24, 0.04, 3.20)
    # Central base doors (4 modules) & upper cabinets (4 modules)
    for i in range(4):
        x0 = 1.01 + i * 0.80
        add_box(bm, x0, x0 + 0.785, 7.62, 8.22, 0.04, 0.85)
        add_box(bm, x0, x0 + 0.785, 7.62, 8.22, 2.20, 3.20)
    add_box(bm, 1.06, 4.14, 5.48, 6.14, 0.0, 0.04)
    add_box(bm, -0.18, 5.38, 7.68, 8.22, 0.0, 0.04)
    finalize_bmesh("arch_cabinets_kitchen", bm, col, mats["cabinets_kitchen"], bevel_width=0.004, uv_scale=0.6)

    # Dark Appliances + Gola Finger-Pull Channels + Fireplace Firebox + Ceiling Downlights (incl. Office)
    bm = bmesh.new()
    # Induction glass plate
    add_box(bm, 2.95, 3.75, 5.38, 5.88, 0.918, 0.926)
    # Recessed matte-black Gola finger-pull channels on Kitchen Island, Back Counter, & Bath Vanity
    add_box(bm, 1.03, 4.17, 5.40, 5.425, 0.822, 0.850)
    add_box(bm, 1.01, 4.19, 7.605, 7.625, 0.822, 0.850)
    add_box(bm, -9.17, -9.145, 4.27, 6.23, 0.658, 0.680)
    # Built-in glass oven + horizontal handle
    add_box(bm, 4.25, 4.77, 7.60, 7.63, 0.95, 1.55)
    add_box(bm, 4.30, 4.72, 7.55, 7.60, 1.46, 1.48)
    # Fireplace recessed dark steel firebox + ceramic logs
    add_box(bm, 9.54, 10.02, 0.92, 2.38, 0.47, 0.50)
    add_box(bm, 9.95, 10.04, 0.92, 2.38, 0.48, 1.02)
    add_pipe_path(bm, [(9.68, 1.25, 0.54), (9.74, 1.75, 0.58)], 0.042, segs=12)
    add_pipe_path(bm, [(9.76, 1.55, 0.53), (9.70, 2.05, 0.59)], 0.038, segs=12)
    # Trimless dark recessed ceiling downlight bezels (main villa + Office wing)
    for dx, dy in (
        (3.4, 1.6), (6.8, 1.6), (2.6, 4.8), (7.8, 4.8),
        (-2.2, 5.5), (-7.2, 1.4), (-6.2, 5.5),
        (11.8, 4.4), (13.8, 4.4), (11.8, 6.9), (13.8, 6.9),
    ):
        add_cyl(bm, dx, dy, 3.116, 3.124, 0.052, segs=18)
    finalize_bmesh("arch_appliances_dark", bm, col, mats["frame_dark"], bevel_width=0.002, uv_scale=1.0)

    # 4. Bath Floating Double Vanity Countertop (weld + sharp-bevel only)
    bm = bmesh.new()
    add_box(bm, -9.72, -9.12, 4.25, 6.25, 0.68, 0.76)
    add_box(bm, -9.72, -9.54, 4.25, 6.25, 0.76, 0.88)
    add_box(bm, -9.22, -9.12, 4.25, 6.25, 0.76, 0.88)
    add_box(bm, -9.54, -9.22, 4.25, 4.55, 0.76, 0.88)
    add_box(bm, -9.54, -9.22, 5.05, 5.45, 0.76, 0.88)
    add_box(bm, -9.54, -9.22, 5.95, 6.25, 0.76, 0.88)
    finalize_bmesh("arch_counter_bath", bm, col, mats["counter_bath"], bevel_width=0.005, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    bm = bmesh.new()
    add_box(bm, -9.72, -9.16, 4.27, 5.24, 0.46, 0.68)
    add_box(bm, -9.72, -9.16, 5.26, 6.23, 0.46, 0.68)
    finalize_bmesh("arch_cabinets_bath", bm, col, mats["cabinets_bath"], bevel_width=0.004, uv_scale=0.6)

    bm = bmesh.new()
    add_box(bm, -9.72, -9.69, 4.35, 6.15, 1.05, 2.38)
    finalize_bmesh("arch_bath_mirror", bm, col, mats["mirror_chrome"], bevel_width=0.004, uv_scale=1.0)
    bm = bmesh.new()
    add_box(bm, -9.725, -9.71, 4.32, 6.18, 1.02, 2.41)
    finalize_bmesh("arch_bath_mirror_glow", bm, col, mats["led_cove"], bevel_width=0.0, uv_scale=1.0)

    # 5. Master Suite Built-in Wardrobe Wall
    bm = bmesh.new()
    for i in range(4):
        wx0 = -9.66 + i * 0.62
        add_box(bm, wx0, wx0 + 0.60, 3.33, 3.90, 0.04, 3.10)
    add_box(bm, -7.14, -6.20, 3.38, 3.90, 0.04, 0.48)
    add_box(bm, -7.14, -6.20, 3.38, 3.90, 2.55, 3.10)
    add_box(bm, -7.14, -7.08, 3.38, 3.90, 0.48, 2.55)
    add_box(bm, -6.26, -6.20, 3.38, 3.90, 0.48, 2.55)
    for sz in (0.98, 1.48, 1.98):
        add_box(bm, -7.08, -6.26, 3.40, 3.88, sz, sz + 0.03)
    finalize_bmesh("arch_wardrobe_suite", bm, col, mats["wardrobe_suite"], bevel_width=0.004, uv_scale=0.6)

    # 5B. Executive Office Built-In Architectural Shelving Wall (X = 14.62..15.14, Y = 3.65..7.75)
    bm = bmesh.new()
    add_box(bm, 14.66, 15.14, 3.67, 7.73, 0.0, 0.04)  # recessed plinth toe-kick
    for i in range(5):
        sy0 = 3.65 + i * 0.822
        add_box(bm, 14.62, 15.14, sy0, sy0 + 0.815, 0.04, 0.72)  # flush lower credenza doors
    add_box(bm, 15.105, 15.14, 3.65, 7.75, 0.72, 3.12)  # full-height oak back panel
    for vy in (3.65, 4.67, 5.70, 6.73, 7.71):
        add_box(bm, 14.66, 15.11, vy, vy + 0.04, 0.72, 3.12)  # 5 architectural vertical fins
    for sz in (1.20, 1.68, 2.16, 2.64):
        add_box(bm, 14.67, 15.11, 3.69, 7.71, sz, sz + 0.04)  # 4 thick floating display shelves
    finalize_bmesh("arch_office_shelving", bm, col, mats["cabinets_kitchen"], bevel_width=0.004, uv_scale=0.6)

    # 6. SCULPTED TUBULAR DESIGNER FAUCETS & FIXTURES ("Las Canillas")
    bm = bmesh.new()

    # A) Kitchen Island Gooseneck Designer Faucet (smooth 20-seg swept cylindrical tube + side lever + sink drain!)
    # Mounted on the stool-side counter strip (Y=5.10..5.38), spout arching toward +Y over the sink (Y=5.38..5.90)
    add_cyl(bm, 1.85, 5.26, 0.92, 0.935, 0.025, segs=24)  # deck collar
    k_pts = [(1.85, 5.26, 0.93)]
    # Vertical stem up to 1.15
    k_pts.append((1.85, 5.26, 1.15))
    # Smooth 180-deg semicircular gooseneck curve toward +Y (over sink at Y=5.54)
    for s in range(1, 13):
        a = math.pi * (s / 12.0)
        ky = 5.40 - 0.14 * math.cos(a)
        kz = 1.15 + 0.15 * math.sin(a)
        k_pts.append((1.85, ky, kz))
    k_pts.append((1.85, 5.54, 1.10))
    add_pipe_path(bm, k_pts, 0.013, segs=20, cap_ends=True)
    # Aerator spout collar + sleek side mixer pin-lever
    add_cyl(bm, 1.85, 5.54, 1.09, 1.115, 0.0155, segs=20)
    add_pipe_path(bm, [(1.85, 5.26, 0.96), (1.92, 5.26, 0.96)], 0.012, segs=16)
    add_pipe_path(bm, [(1.91, 5.26, 0.96), (1.91, 5.33, 1.01)], 0.0055, segs=12)
    # Circular sink drain collar inside basin
    add_cyl(bm, 1.85, 5.64, 0.680, 0.684, 0.042, segs=24)

    # B) Bath Twin Vanity Curved Designer Faucets + Side Pin Levers + Pop-up Drains
    for fy in (4.80, 5.70):
        add_cyl(bm, -9.60, fy, 0.88, 0.892, 0.022, segs=22)
        b_pts = [(-9.60, fy, 0.89), (-9.60, fy, 1.01)]
        for s in range(1, 9):
            a = math.pi * 0.78 * (s / 8.0)
            bx = -9.50 - 0.10 * math.cos(a)
            bz = 1.01 + 0.08 * math.sin(a)
            b_pts.append((bx, fy, bz))
        add_pipe_path(bm, b_pts, 0.011, segs=18, cap_ends=True)
        # Side lever
        add_pipe_path(bm, [(-9.60, fy + 0.055, 0.88), (-9.60, fy + 0.055, 0.92)], 0.014, segs=16)
        add_pipe_path(bm, [(-9.60, fy + 0.055, 0.915), (-9.53, fy + 0.055, 0.925)], 0.005, segs=12)
        # Basin drain
        add_cyl(bm, -9.38, fy, 0.760, 0.764, 0.032, segs=20)

    # C) Bath Floor-Mounted Freestanding Tub Filler + Handheld Wand (-5.12, 7.20)
    add_cyl(bm, -5.12, 7.20, 0.0, 0.018, 0.046, segs=24)  # floor rosette
    tf_pts = [(-5.12, 7.20, 0.015), (-5.12, 7.20, 0.82)]
    for s in range(1, 10):
        a = math.pi * 0.85 * (s / 9.0)
        tx = -5.26 + 0.14 * math.cos(a)
        tz = 0.82 + 0.11 * math.sin(a)
        tf_pts.append((tx, 7.20, tz))
    add_pipe_path(bm, tf_pts, 0.016, segs=20, cap_ends=True)
    # Handheld wand beside filler
    add_pipe_path(bm, [(-5.12, 7.25, 0.76), (-5.12, 7.31, 0.76)], 0.008, segs=12)
    add_cyl(bm, -5.12, 7.31, 0.68, 0.84, 0.012, segs=16)

    # D) Bath Overhead Circular Rainfall Showerhead + Wall Thermostatic Mixer
    add_cyl(bm, -8.75, 7.35, 2.57, 3.12, 0.014, segs=16)
    add_cyl(bm, -8.75, 7.35, 2.55, 2.572, 0.165, segs=36)  # sleek 33cm circular rainfall disc
    # Wall thermostatic mixer dial on West shower wall (-9.72, 7.35, 1.15)
    add_pipe_path(bm, [(-9.72, 7.35, 1.15), (-9.67, 7.35, 1.15)], 0.032, segs=20)
    add_pipe_path(bm, [(-9.72, 7.50, 1.15), (-9.67, 7.50, 1.15)], 0.024, segs=18)

    # E) Sculpted Vertical Entry Door Pull Handle & Flush Architectural Switch Plates
    add_pipe_path(bm, [(-2.90, 8.28, 0.85), (-2.90, 8.28, 2.25)], 0.014, segs=16)
    add_pipe_path(bm, [(-2.90, 8.28, 0.95), (-2.90, 8.33, 0.95)], 0.010, segs=12)
    add_pipe_path(bm, [(-2.90, 8.28, 2.15), (-2.90, 8.33, 2.15)], 0.010, segs=12)
    for sx0, sx1, sy0, sy1 in (
        (-4.31, -4.29, 0.88, 0.96),   # Hall -> Suite switch plate
        (-4.68, -4.60, 4.09, 4.11),   # Suite -> Bath switch plate
        (10.50, 10.52, 3.35, 3.43),   # Office portal switch plate
    ):
        add_box(bm, sx0, sx1, sy0, sy1, 1.18, 1.26)

    finalize_bmesh("arch_hardware_metal", bm, col, mats["hardware_metal"], bevel_width=0.0, uv_scale=1.0, smooth=True)


def build_exterior_stage_and_pedestal(col, mats):
    """Build coastal terrace curbs open to the Mediterranean Sea horizon + Office Zen courtyard + Hall pedestal + rugs."""
    bm = bmesh.new()
    # Low sunken coastal terrain shelf below infinity pool (far below sea level so sea plane shines!)
    add_box(bm, -16.0, 19.0, -10.0, 13.0, -1.65, -1.36)
    # West planter terrace & East Office Zen Courtyard stone plinth
    add_box(bm, -12.6, -10.5, -8.2, 9.2, -1.36, -0.02)
    add_box(bm, 11.0, 16.2, -8.2, 9.2, -1.36, -0.02)
    add_box(bm, -10.5, 16.2, 8.50, 12.2, -0.35, -0.04)
    # Low architectural garden wall only along North rear behind Dining/Bath/Office windows
    add_box(bm, -13.2, 16.2, 12.0, 12.4, -0.35, 0.55)
    finalize_bmesh("arch_exterior_shell", bm, col, mats["exterior"], bevel_width=0.010, uv_scale=0.25)

    bm = bmesh.new()
    px, py, _ = config.SCALE_PEDESTAL["pos"]
    pt = config.SCALE_PEDESTAL["top_z"]
    add_box(bm, px - 0.56, px + 0.56, py - 0.36, py + 0.36, 0.03, pt)
    add_box(bm, px - 0.50, px + 0.50, py - 0.30, py + 0.30, 0.0, 0.03)
    finalize_bmesh("arch_pedestal_base", bm, col, mats["counter_island"], bevel_width=0.008, uv_scale=0.5, weld=True, sharp_bevel_only=True)

    bm = bmesh.new()
    add_box(bm, 2.75, 7.55, 0.10, 3.35, 0.0, 0.014)
    finalize_bmesh("arch_rug_living", bm, col, mats["rug"], bevel_width=0.006, uv_scale=0.8)

    bm = bmesh.new()
    add_box(bm, 11.45, 14.45, 4.05, 7.10, 0.0, 0.014)
    finalize_bmesh("arch_rug_office", bm, col, mats["rug"], bevel_width=0.006, uv_scale=0.8)


def pack_lightmap_uvs(atlas_groups):
    for atlas_name, obj_names in atlas_groups.items():
        objs = [bpy.data.objects[n] for n in obj_names if n in bpy.data.objects and bpy.data.objects[n].type == "MESH"]
        if not objs:
            continue
        for o in objs:
            mesh = o.data
            if "UVLightmap" not in mesh.uv_layers:
                mesh.uv_layers.new(name="UVLightmap")
            mesh.uv_layers.active = mesh.uv_layers["UVLightmap"]

        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.008, scale_to_bounds=False)
        bpy.ops.uv.pack_islands(rotate=True, margin=0.006)
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.select_all(action="DESELECT")
        print(f"[UVLM] Packed {len(objs)} meshes into atlas '{atlas_name}'", flush=True)


def build_all(scene_col=None):
    arch_col = get_or_create_collection("Architecture", scene_col)
    roof_col = get_or_create_collection("RoofCutaway", scene_col)

    mats = {
        "floor_main": make_simple_mat("Mat_Floor_Main", (0.76, 0.72, 0.65, 1.0), roughness=0.45),
        "floor_bath": make_simple_mat("Mat_Floor_Bath", (0.74, 0.71, 0.66, 1.0), roughness=0.40),
        "deck_pool": make_simple_mat("Mat_Deck_Pool", (0.58, 0.45, 0.34, 1.0), roughness=0.65),
        "pool_basin": make_simple_mat("Mat_Pool_Basin", (0.28, 0.56, 0.62, 1.0), roughness=0.25),
        "walls_main": make_simple_mat("Mat_Walls_Main", (0.88, 0.85, 0.80, 1.0), roughness=0.82),
        "walls_bath": make_simple_mat("Mat_Walls_Bath", (0.80, 0.77, 0.72, 1.0), roughness=0.65),
        "feature_wall": make_simple_mat("Mat_Feature_Wall", (0.72, 0.68, 0.63, 1.0), roughness=0.75),
        "ceiling": make_simple_mat("Mat_Ceiling_Main", (0.91, 0.89, 0.86, 1.0), roughness=0.85),
        "led_cove": make_simple_mat("Mat_LED_Cove", (1.0, 0.86, 0.68, 1.0), roughness=0.4, emission=(1.0, 0.78, 0.52), emission_strength=2.0),
        "frame_dark": make_simple_mat("Mat_Frame_Dark", (0.09, 0.08, 0.08, 1.0), roughness=0.35, metallic=0.85),
        "sink_metal": make_simple_mat("Mat_Sink_Metal", (0.18, 0.19, 0.21, 1.0), roughness=0.28, metallic=0.92),
        "glass_clear": make_simple_mat("Mat_Glass_Clear", (0.86, 0.94, 0.96, 0.25), roughness=0.05, alpha=0.25),
        "wood_warm": make_simple_mat("Mat_Wood_Warm", (0.54, 0.40, 0.27, 1.0), roughness=0.55),
        "counter_island": make_simple_mat("Mat_Counter_Island", (0.86, 0.84, 0.80, 1.0), roughness=0.28),
        "counter_bath": make_simple_mat("Mat_Counter_Bath", (0.82, 0.78, 0.72, 1.0), roughness=0.32),
        "cabinets_kitchen": make_simple_mat("Mat_Cabinets_Kitchen", (0.62, 0.49, 0.36, 1.0), roughness=0.50),
        "cabinets_bath": make_simple_mat("Mat_Cabinets_Bath", (0.58, 0.45, 0.32, 1.0), roughness=0.52),
        "wardrobe_suite": make_simple_mat("Mat_Wardrobe_Suite", (0.60, 0.47, 0.34, 1.0), roughness=0.50),
        "hardware_metal": make_simple_mat("Mat_Hardware_Metal", (0.80, 0.64, 0.39, 1.0), roughness=0.22, metallic=0.96),
        "fireplace": make_simple_mat("Mat_Fireplace", (0.76, 0.73, 0.68, 1.0), roughness=0.78),
        "mirror_chrome": make_simple_mat("Mat_Bath_Mirror", (0.92, 0.93, 0.95, 1.0), roughness=0.03, metallic=1.0),
        "exterior": make_simple_mat("Mat_Exterior", (0.83, 0.80, 0.74, 1.0), roughness=0.82),
        "rug": make_simple_mat("Mat_Rug_Living", (0.80, 0.76, 0.69, 1.0), roughness=0.92),
    }

    build_floors_and_terrace(arch_col, mats)
    build_walls_and_openings(arch_col, mats)
    build_ceiling_coves_and_roof(arch_col, roof_col, mats)
    build_glazing_doors_and_pergola(arch_col, mats)
    build_kitchen_and_bath_millwork(arch_col, mats)
    build_exterior_stage_and_pedestal(arch_col, mats)

    pack_lightmap_uvs(config.ATLAS_GROUPS)
    return arch_col, roof_col, mats
