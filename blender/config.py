"""Single source of truth for Villa Aura metric floorplan (Blender Z-up meters),
lighting moods, material/furniture slots, diegetic UI anchors, and Three.js Y-up manifest.
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "assets_raw")
MODELS_DIR = os.path.join(RAW_DIR, "models")
HDRI_DIR = os.path.join(RAW_DIR, "hdri")
TEX_PH_DIR = os.path.join(RAW_DIR, "textures_ph")
TEX_ACG_DIR = os.path.join(RAW_DIR, "textures_acg")

APP_PUBLIC = os.path.join(ROOT, "app", "public")
EXPORT_MODELS_DIR = os.path.join(APP_PUBLIC, "models")
EXPORT_FURNITURE_DIR = os.path.join(EXPORT_MODELS_DIR, "furniture")
EXPORT_LIGHTMAPS_DIR = os.path.join(APP_PUBLIC, "lightmaps")
MANIFEST_PATH = os.path.join(APP_PUBLIC, "manifest.json")

# --------------------------------------------------------------------------- Architectural Constants (meters, Z-up)
FLOOR_Z = 0.0
TERRACE_Z = -0.04
CEILING_SOFFIT_Z = 3.22
CEILING_COVE_Z = 3.40
ROOF_TOP_Z = 3.64
WALL_EXT_T = 0.26
WALL_INT_T = 0.18
SHADOW_GAP_H = 0.024
SHADOW_GAP_D = 0.018

HOUSE_X_MIN = -10.0
HOUSE_X_MAX = 15.4
HOUSE_Y_MIN = -1.0
HOUSE_Y_MAX = 8.5

POOL_BOUNDS = {
    "x_min": -7.2,
    "x_max": 8.0,
    "y_min": -7.4,
    "y_max": -3.8,
    "water_z": -0.09,
    "floor_z": -1.35,
}

# Room definitions in Blender XY coordinates (used for both architecture & Three.js walkmesh/Dollhouse)
ROOMS = [
    {
        "id": "living",
        "name": "Living Principal",
        "subtitle": "Salón Panorámico · 56 m²",
        "bounds_xy": [0.2, -1.0, 10.5, 4.4],
        "camera_eye": [2.05, 1.95, 1.65],
        "camera_look": [6.55, 1.05, 1.18],
    },
    {
        "id": "kitchen",
        "name": "Cocina & Isla",
        "subtitle": "Monolito Escultórico · 32 m²",
        "bounds_xy": [-0.4, 4.4, 5.6, 8.5],
        "camera_eye": [0.9, 3.9, 1.65],
        "camera_look": [2.8, 6.2, 1.15],
    },
    {
        "id": "dining",
        "name": "Comedor",
        "subtitle": "Galería & Varillado · 26 m²",
        "bounds_xy": [5.6, 4.4, 10.5, 8.5],
        "camera_eye": [5.4, 4.3, 1.65],
        "camera_look": [8.4, 6.3, 1.20],
    },
    {
        "id": "hall",
        "name": "Hall & Galería",
        "subtitle": "Espejo Portal & Maqueta · 38 m²",
        "bounds_xy": [-4.4, -1.0, 0.2, 8.5],
        "camera_eye": [0.20, 1.45, 1.65],
        "camera_look": [-3.35, 4.15, 1.24],
    },
    {
        "id": "suite",
        "name": "Master Suite",
        "subtitle": "Vestidor & Acceso Deck · 28 m²",
        "bounds_xy": [-10.0, -1.0, -4.4, 4.0],
        "camera_eye": [-5.15, 1.40, 1.65],
        "camera_look": [-8.45, 1.35, 1.05],
    },
    {
        "id": "bath",
        "name": "Baño de Lujo",
        "subtitle": "Spa Travertino · 25 m²",
        "bounds_xy": [-10.0, 4.0, -4.4, 8.5],
        "camera_eye": [-4.68, 4.25, 1.65],
        "camera_look": [-6.55, 6.95, 1.04],
    },
    {
        "id": "terrace",
        "name": "Terraza & Piscina",
        "subtitle": "Pérgola & Infinito Sur · 75 m²",
        "bounds_xy": [-10.4, -8.2, 10.8, -1.0],
        "camera_eye": [4.5, -2.5, 1.65],
        "camera_look": [0.0, -5.6, 0.45],
    },
    {
        "id": "office",
        "name": "Estudio & Oficina",
        "subtitle": "Atelier Privado · 24 m²",
        "bounds_xy": [10.5, 2.8, 15.4, 8.5],
        "camera_eye": [10.95, 3.85, 1.65],
        "camera_look": [13.45, 6.15, 1.12],
    },
]

# Walkable rectangles in Blender XY (merged for sliding 1:1 collision, avoiding closed walls/pool water)
WALKABLE_RECTS_XY = [
    # Living + Dining + Kitchen open-plan interior
    [-0.15, -0.65, 9.75, 7.60],
    # Hall Spine
    [-4.10, -0.65, 0.15, 7.90],
    # Hall -> Living/Kitchen wide portal overlap
    [-0.60, 0.45, 0.40, 6.40],
    # Hall -> Master Suite doorway
    [-4.65, 1.25, -4.05, 2.35],
    # Master Suite interior
    [-9.45, -0.65, -4.60, 3.25],
    # Master Suite -> Bath doorway
    [-5.85, 3.20, -4.95, 4.35],
    # Bath interior
    [-9.30, 4.30, -4.65, 7.95],
    # Living open sliding glass passage onto terrace
    [2.70, -1.35, 7.20, -0.55],
    # Master Suite open sliding glass passage onto terrace
    [-7.80, -1.35, -5.50, -0.55],
    # Covered Terrace walkway between glass and pool
    [-9.80, -3.55, 10.20, -1.25],
    # West Pool Deck
    [-9.95, -7.60, -7.45, -3.40],
    # East Pool Deck
    [8.25, -7.60, 10.35, -3.40],
    # Dining -> Office glazed steel portal passage
    [9.60, 3.70, 11.05, 5.10],
    # Executive Office interior
    [10.85, 3.25, 14.35, 7.95],
]

# Furniture slot anchors (Blender coordinates: pos [x,y,z], rot_z radians)
FURNITURE_ANCHORS = {
    "living_sofa": {"pos": [4.95, 2.55, 0.0], "rot_z": 0.0},
    "living_coffee": {"pos": [4.95, 1.15, 0.0], "rot_z": 0.0},
    "living_chair": {"pos": [7.55, 1.35, 0.0], "rot_z": math.radians(-122)},
    "dining_set": {"pos": [7.80, 6.20, 0.0], "rot_z": 0.0},
    "island_stools": {"pos": [2.60, 5.02, 0.0], "rot_z": 0.0},
    "pendant_dining": {"pos": [7.80, 6.20, CEILING_SOFFIT_Z], "rot_z": 0.0},
    "pendant_island": {"pos": [2.60, 5.65, CEILING_SOFFIT_Z], "rot_z": 0.0},
    "master_bed": {"pos": [-8.45, 1.40, 0.0], "rot_z": math.radians(90)},
    "bath_tub": {"pos": [-6.15, 7.20, 0.0], "rot_z": 0.0},
    "office_desk": {"pos": [12.90, 5.65, 0.0], "rot_z": 0.0},
}

# Portal Mirror in Hall (facing +X into the Hall/Gallery)
PORTAL_MIRROR = {
    "center": [-4.25, 5.80, 1.48],
    "normal": [1.0, 0.0, 0.0],
    "up": [0.0, 0.0, 1.0],
    "width": 2.40,
    "height": 2.76,
}

# 3 Physical Style Totems flanking the Portal Mirror (south side so mirror view stays wide open)
STYLE_TOTEMS = [
    {"id": "mediterraneo", "label": "Mediterráneo", "pos": [-3.78, 4.18, 0.0], "height": 1.08},
    {"id": "penthouse_noir", "label": "Nocturno", "pos": [-3.78, 3.63, 0.0], "height": 1.14},
    {"id": "japandi", "label": "Japandi", "pos": [-3.78, 3.08, 0.0], "height": 1.08},
]

# Physical Wall Dimmer Plate on the Hall/Living architectural pier (facing West into Hall)
WALL_DIMMER = {
    "pos": [-0.42, -0.25, 1.32],
    "normal": [-1.0, 0.0, 0.0],
}

# Scale Model 1:30 Pedestal in Hall
SCALE_PEDESTAL = {
    "pos": [-2.25, 2.25, 0.0],
    "top_z": 0.92,
    "model_scale": 0.038,
}

# Curtain tracks along South glazing (Living + Master Suite)
CURTAIN_TRACKS = [
    {"id": "curtain_living_left", "x_open": 0.72, "x_closed": 4.95, "y": -0.82, "z_top": 3.16, "height": 3.12, "width": 4.4},
    {"id": "curtain_living_right", "x_open": 9.32, "x_closed": 5.05, "y": -0.82, "z_top": 3.16, "height": 3.12, "width": 4.4},
    {"id": "curtain_suite", "x_open": -8.98, "x_closed": -6.95, "y": -0.82, "z_top": 3.16, "height": 3.12, "width": 3.8},
]

# Fireplace ember/flame origin
FIREPLACE = {
    "pos": [9.65, 1.65, 0.56],
    "width": 1.45,
}

# Feature Wall animated kinetic wood slats (Dining East wall North of Office Portal)
FEATURE_SLATS = {
    "x": 10.16,
    "y_start": 5.45,
    "y_end": 8.15,
    "z_bottom": 0.04,
    "z_top": 3.18,
    "count": 30,
    "slat_width": 0.036,
    "slat_depth": 0.068,
}

# Diegetic 3D Spatial Pins (anchor positions in Blender coordinates)
SPATIAL_PINS = [
    {"id": "floor_main", "slot": "floor_main", "label": "Piso Principal", "pos": [3.8, 0.4, 0.25], "room": "living"},
    {"id": "wall_main", "slot": "wall_main", "label": "Muros & Estuco", "pos": [9.4, 3.2, 1.75], "room": "living"},
    {"id": "living_sofa", "slot": "living_sofa", "label": "Sofá Living", "pos": [4.95, 2.55, 1.05], "room": "living"},
    {"id": "living_coffee", "slot": "living_coffee", "label": "Mesa Ratona", "pos": [4.95, 1.15, 0.62], "room": "living"},
    {"id": "living_chair", "slot": "living_chair", "label": "Poltrona", "pos": [7.55, 1.35, 0.95], "room": "living"},
    {"id": "curtains", "slot": "curtains", "label": "Cortinas Motorizadas", "pos": [1.3, -0.68, 1.65], "room": "living"},
    {"id": "counter_island", "slot": "counter_island", "label": "Mesada & Cascada", "pos": [2.6, 5.65, 1.15], "room": "kitchen"},
    {"id": "cabinets_kitchen", "slot": "cabinets_kitchen", "label": "Carpintería Cocina", "pos": [0.7, 7.55, 1.65], "room": "kitchen"},
    {"id": "hardware_metal", "slot": "hardware_metal", "label": "Grifería & Herrajes", "pos": [2.1, 5.85, 1.28], "room": "kitchen"},
    {"id": "island_stools", "slot": "island_stools", "label": "Banquetas Isla", "pos": [3.46, 5.02, 0.96], "room": "kitchen"},
    {"id": "dining_set", "slot": "dining_set", "label": "Comedor", "pos": [7.8, 6.2, 1.05], "room": "dining"},
    {"id": "pendants", "slot": "pendants", "label": "Luminarias Colgantes", "pos": [7.8, 6.2, 2.05], "room": "dining"},
    {"id": "feature_slats", "slot": "feature_slats", "label": "Pared Varillada", "pos": [9.95, 6.4, 1.75], "room": "dining"},
    {"id": "master_bed", "slot": "master_bed", "label": "Cama Master Suite", "pos": [-8.1, 1.4, 1.08], "room": "suite"},
    {"id": "floor_bath", "slot": "floor_bath", "label": "Piedra Baño", "pos": [-7.4, 5.5, 0.25], "room": "bath"},
    {"id": "counter_bath", "slot": "counter_bath", "label": "Vanitory & Mesada", "pos": [-9.15, 5.2, 1.15], "room": "bath"},
    {"id": "bath_tub", "slot": "bath_tub", "label": "Bañera Exenta", "pos": [-6.15, 7.2, 0.88], "room": "bath"},
    {"id": "office_desk", "slot": "office_desk", "label": "Escritorio & Silla", "pos": [12.90, 5.65, 1.08], "room": "office"},
    {"id": "office_shelving", "slot": "cabinets_kitchen", "label": "Biblioteca & Carpintería", "pos": [14.48, 5.65, 1.68], "room": "office"},
    {"id": "office_floor", "slot": "floor_main", "label": "Piso Estudio", "pos": [12.10, 4.10, 0.25], "room": "office"},
]

# Lightmap atlas membership by Blender object name
ATLAS_GROUPS = {
    "social": [
        "arch_floor_main",
        "arch_walls_main",
        "arch_feature_wall",
        "arch_ceiling_main",
        "arch_counter_island",
        "arch_backsplash_kitchen",
        "arch_cabinets_kitchen",
        "arch_office_shelving",
        "arch_fireplace_hearth",
        "arch_rug_living",
        "arch_rug_office",
    ],
    "private": [
        "arch_floor_bath",
        "arch_walls_bath",
        "arch_counter_bath",
        "arch_cabinets_bath",
        "arch_wardrobe_suite",
    ],
    "exterior": [
        "arch_deck_pool",
        "arch_pergola",
        "arch_pool_basin",
        "arch_exterior_shell",
        "arch_window_frames",
        "arch_pedestal_base",
    ],
}

# 3 Lighting moods (HDRIs + sun settings)
LIGHTING_MOODS = {
    "morning": {
        "hdri_exr": "kloofendal_43d_clear_puresky_2k.exr",
        "hdri_hdr": "kloofendal_43d_clear_puresky_1k.hdr",
        "hdri_rot_deg": 40.0,
        "hdri_strength": 1.15,
        "sun_elevation_deg": 42.0,
        "sun_azimuth_deg": 148.0,
        "sun_energy": 4.2,
        "sun_color": [1.0, 0.96, 0.90],
        "led_strength": 0.15,
        "pool_light": 0.15,
        "fire_strength": 0.0,
    },
    "golden": {
        "hdri_exr": "qwantani_sunset_puresky_2k.exr",
        "hdri_hdr": "qwantani_sunset_puresky_1k.hdr",
        "hdri_rot_deg": 18.0,
        "hdri_strength": 1.05,
        "sun_elevation_deg": 14.0,
        "sun_azimuth_deg": 218.0,
        "sun_energy": 4.8,
        "sun_color": [1.0, 0.72, 0.44],
        "led_strength": 1.8,
        "pool_light": 1.2,
        "fire_strength": 1.8,
    },
    "night": {
        "hdri_exr": "qwantani_night_puresky_2k.exr",
        "hdri_hdr": "qwantani_night_puresky_1k.hdr",
        "hdri_rot_deg": 0.0,
        "hdri_strength": 0.22,
        "sun_elevation_deg": 34.0,
        "sun_azimuth_deg": 195.0,
        "sun_energy": 0.14,
        "sun_color": [0.48, 0.62, 0.96],
        "led_strength": 4.2,
        "pool_light": 3.4,
        "fire_strength": 3.2,
    },
}


def to_three(bx: float, by: float, bz: float):
    """Convert Blender Z-up coordinates to Three.js Y-up coordinates."""
    return [round(float(bx), 4), round(float(bz), 4), round(float(-by), 4)]


def rect_to_three(rect):
    """Convert Blender XY [x0, y0, x1, y1] -> Three.js XZ [x0, z0, x1, z1] (min/max sorted)."""
    x0, y0, x1, y1 = rect
    z0, z1 = sorted([-y0, -y1])
    return [round(float(x0), 4), round(float(z0), 4), round(float(x1), 4), round(float(z1), 4)]


def build_manifest() -> dict:
    rooms_out = []
    for r in ROOMS:
        rooms_out.append({
            "id": r["id"],
            "name": r["name"],
            "subtitle": r["subtitle"],
            "bounds_xz": rect_to_three(r["bounds_xy"]),
            "camera_eye": to_three(*r["camera_eye"]),
            "camera_look": to_three(*r["camera_look"]),
        })

    anchors_out = {}
    for k, v in FURNITURE_ANCHORS.items():
        anchors_out[k] = {
            "pos": to_three(*v["pos"]),
            "rot_y": round(float(v["rot_z"]), 5),
        }

    pins_out = []
    for p in SPATIAL_PINS:
        pins_out.append({
            "id": p["id"],
            "slot": p["slot"],
            "label": p["label"],
            "pos": to_three(*p["pos"]),
            "room": p["room"],
        })

    totems_out = []
    for t in STYLE_TOTEMS:
        totems_out.append({
            "id": t["id"],
            "label": t["label"],
            "pos": to_three(*t["pos"]),
            "height": t["height"],
        })

    curtains_out = []
    for c in CURTAIN_TRACKS:
        curtains_out.append({
            "id": c["id"],
            "x_open": c["x_open"],
            "x_closed": c["x_closed"],
            "z": round(-c["y"], 4),
            "y_top": c["z_top"],
            "height": c["height"],
            "width": c["width"],
        })

    return {
        "house_bounds_xz": rect_to_three([HOUSE_X_MIN, HOUSE_Y_MIN, HOUSE_X_MAX, HOUSE_Y_MAX]),
        "pool_bounds_xz": rect_to_three([POOL_BOUNDS["x_min"], POOL_BOUNDS["y_min"], POOL_BOUNDS["x_max"], POOL_BOUNDS["y_max"]]),
        "pool_water_y": POOL_BOUNDS["water_z"],
        "pool_floor_y": POOL_BOUNDS["floor_z"],
        "ceiling_y": CEILING_SOFFIT_Z,
        "rooms": rooms_out,
        "walkable_rects_xz": [rect_to_three(r) for r in WALKABLE_RECTS_XY],
        "furniture_anchors": anchors_out,
        "portal_mirror": {
            "center": to_three(*PORTAL_MIRROR["center"]),
            "normal": to_three(*PORTAL_MIRROR["normal"]),
            "up": to_three(*PORTAL_MIRROR["up"]),
            "width": PORTAL_MIRROR["width"],
            "height": PORTAL_MIRROR["height"],
        },
        "style_totems": totems_out,
        "wall_dimmer": {
            "pos": to_three(*WALL_DIMMER["pos"]),
            "normal": to_three(*WALL_DIMMER["normal"]),
        },
        "scale_pedestal": {
            "pos": to_three(*SCALE_PEDESTAL["pos"]),
            "top_y": SCALE_PEDESTAL["top_z"],
            "model_scale": SCALE_PEDESTAL["model_scale"],
        },
        "curtains": curtains_out,
        "fireplace": {
            "pos": to_three(*FIREPLACE["pos"]),
            "width": FIREPLACE["width"],
        },
        "feature_slats": {
            "x": FEATURE_SLATS["x"],
            "z_start": round(-FEATURE_SLATS["y_end"], 4),
            "z_end": round(-FEATURE_SLATS["y_start"], 4),
            "y_bottom": FEATURE_SLATS["z_bottom"],
            "y_top": FEATURE_SLATS["z_top"],
            "count": FEATURE_SLATS["count"],
            "slat_width": FEATURE_SLATS["slat_width"],
            "slat_depth": FEATURE_SLATS["slat_depth"],
        },
        "spatial_pins": pins_out,
        "atlas_groups": ATLAS_GROUPS,
        "lighting_moods": {
            k: {
                "hdri": v["hdri_hdr"],
                "hdri_rot_deg": v["hdri_rot_deg"],
                "sun_elevation_deg": v["sun_elevation_deg"],
                "sun_azimuth_deg": v["sun_azimuth_deg"],
                "sun_energy": v["sun_energy"],
                "sun_color": v["sun_color"],
                "led_strength": v["led_strength"],
                "pool_light": v["pool_light"],
                "fire_strength": v["fire_strength"],
            }
            for k, v in LIGHTING_MOODS.items()
        },
    }


def write_manifest(path=MANIFEST_PATH):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = build_manifest()
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    print(f"[MANIFEST] Written -> {path}")


if __name__ == "__main__":
    write_manifest()
