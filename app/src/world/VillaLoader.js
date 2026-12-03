import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { MATERIALS, SLOT_OPTIONS, WHOLE_PRESETS } from '../configurator/Catalog.js';
import { createArchitecturalMaterial, DUMMY_ARM, DUMMY_NORMAL, DUMMY_WHITE } from '../shaders/ArchitecturalPBR.js';
import { patchDissolveMaterial } from '../shaders/DissolveMaterial.js';
import {
  createMediterraneanSeaMaterial,
  createPoolCausticsOverlayMaterial,
  createPoolWaterMaterial,
} from '../shaders/WaterCaustics.js';

function createWarmBoucleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Neutral warm off-white bouclé base (replaced dusty-blue rough_linen diffuse scan)
  ctx.fillStyle = '#f5efe6';
  ctx.fillRect(0, 0, size, size);

  // Fine organic warp/weft bouclé weave threads
  for (let y = 0; y < size; y += 3) {
    const tone = (y * 13) % 7 === 0 ? 'rgba(195, 182, 164, 0.14)' : 'rgba(255, 252, 246, 0.22)';
    ctx.fillStyle = tone;
    ctx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 3) {
    const tone = (x * 11) % 5 === 0 ? 'rgba(182, 168, 148, 0.13)' : 'rgba(255, 250, 242, 0.18)';
    ctx.fillStyle = tone;
    ctx.fillRect(x, 0, 1.5, size);
  }
  for (let i = 0; i < 480; i++) {
    const sx = (i * 73) % size;
    const sy = (i * 137) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(210, 196, 178, 0.16)' : 'rgba(255, 252, 246, 0.20)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createSoftShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(14, 10, 8, 0.52)');
  grad.addColorStop(0.55, 'rgba(14, 10, 8, 0.22)');
  grad.addColorStop(1.0, 'rgba(14, 10, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates bespoke Studio KO / Atelier CPH minimalist textured relief gallery paintings.
 */
function createGalleryArtTexture(variant = 'hall') {
  const w = 1024;
  const h = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Warm raw linen / lime plaster ground
  ctx.fillStyle = variant === 'hall' ? '#ebe2d3' : variant === 'living' ? '#e4d8c7' : '#ded4c4';
  ctx.fillRect(0, 0, w, h);

  // Subtle mineral plaster noise strokes
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,242,0.08)' : 'rgba(120,104,88,0.06)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 140, 2 + Math.random() * 6);
  }

  if (variant === 'hall') {
    // Architectural charcoal & terracotta monolith composition
    ctx.fillStyle = '#2b2825';
    ctx.beginPath();
    ctx.arc(w * 0.48, h * 0.44, w * 0.26, Math.PI, 0);
    ctx.lineTo(w * 0.74, h * 0.78);
    ctx.lineTo(w * 0.22, h * 0.78);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#c48665';
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.34, w * 0.13, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#efe7da';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h * 0.62);
    ctx.lineTo(w * 0.84, h * 0.62);
    ctx.stroke();
  } else if (variant === 'living') {
    // Minimalist horizontal travertine & espresso balance
    ctx.fillStyle = '#332d27';
    ctx.fillRect(w * 0.16, h * 0.20, w * 0.68, h * 0.36);
    ctx.fillStyle = '#b9936a';
    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.68, w * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (variant === 'office') {
    // Architectural brutalist ivory, espresso & warm brass composition
    ctx.strokeStyle = '#2d2823';
    ctx.lineWidth = 22;
    ctx.strokeRect(w * 0.20, h * 0.18, w * 0.60, h * 0.44);
    ctx.fillStyle = '#c49a6c';
    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.72, w * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Serene sand & ink organic curve for Master Suite
    ctx.strokeStyle = '#38322c';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.52, w * 0.27, 0.2, Math.PI * 1.45);
    ctx.stroke();
    ctx.fillStyle = '#c8aa82';
    ctx.beginPath();
    ctx.arc(w * 0.56, h * 0.44, w * 0.10, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const BathMirrorShader = {
  name: 'AuraBathMirrorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    void main() {
      vec4 base = texture2DProj(tDiffuse, vUv);
      gl_FragColor = vec4(base.rgb * color, 1.0);
    }
  `,
};

export class VillaLoader {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.gltfLoader = new GLTFLoader();
    this.texLoader = new THREE.TextureLoader();

    this.manifest = null;
    this.lightmaps = {};
    this.texCache = new Map();
    this.texResolved = new Map();

    this.shellGroup = null;
    this.roofGroup = null;
    this.roofMaterials = [];
    this.ceilingMeshes = [];

    this.slotMaterials = {};
    this.allArchMaterials = [];
    this.rugMaterials = [];

    this.loadedMoods = new Set();
    this.moodLoadPromises = new Map();
    this.furniturePromises = new Map();
    this.loadedFurnitureCount = 0;
    this.totalFurnitureCount = 0;
    this.anisotropy = 4;
    this.onAssetsStreamed = null;

    this._moodVec = new THREE.Vector3();
    this._sunDir = new THREE.Vector3();
    this._poolSkyM = new THREE.Color(0x93c4e2);
    this._poolSkyG = new THREE.Color(0xd9a06c);
    this._poolSkyN = new THREE.Color(0x081326);
    this._seaSkyM = new THREE.Color(0x7cb8e0);
    this._seaSkyG = new THREE.Color(0x5c7da0);
    this._seaSkyN = new THREE.Color(0x060d1c);
    this._mirrorToCam = new THREE.Vector3();
    this._mirrorForward = new THREE.Vector3();
    this._mirrorToPlane = new THREE.Vector3();
    this._lastMoodKey = '';

    this.furniture = {};
    this.floorMeshes = [];
    this.ledMaterials = [];
    this.waterMat = null;
    this.causticsMat = null;
    this.seaMat = null;
    this.bathMirror = null;
    this.bathMirrorCenter = new THREE.Vector3();
    this.bathMirrorNormal = new THREE.Vector3(1, 0, 0);
    this.warmBoucleTex = createWarmBoucleTexture();
    this.softShadowTex = createSoftShadowTexture();
  }

  _fixLinenColorCast(mat) {
    const mn = mat?.name || '';
    if (mn.includes('IvoryBoucle')) {
      mat.map = this.warmBoucleTex;
      mat.color.set('#F2EAE0');
      mat.needsUpdate = true;
    } else if (mn.includes('OatLinen')) {
      mat.map = this.warmBoucleTex;
      mat.color.set('#D8C8B4');
      mat.needsUpdate = true;
    } else if (mn.includes('TaupeVelvet')) {
      mat.map = this.warmBoucleTex;
      mat.color.set('#867768');
      mat.needsUpdate = true;
    } else if (mn.includes('CharcoalWool')) {
      mat.map = this.warmBoucleTex;
      mat.color.set('#3A3938');
      mat.needsUpdate = true;
    } else if (mn.includes('WhiteSheet') || mn.includes('LinenShade')) {
      mat.map = this.warmBoucleTex;
      mat.color.set(mn.includes('WhiteSheet') ? '#F6F2EC' : '#F4E8D6');
      mat.needsUpdate = true;
    }
  }

  async loadManifest() {
    const res = await fetch('./manifest.json');
    if (!res.ok) throw new Error(`Failed manifest.json: ${res.status}`);
    this.manifest = await res.json();
    const anchorCount = Object.keys(this.manifest.furniture_anchors || {}).length;
    this.totalFurnitureCount = anchorCount * 3;
    return this.manifest;
  }

  setAnisotropy(val) {
    this.anisotropy = val;
    for (const set of this.texResolved.values()) {
      for (const k of ['diff', 'nor', 'arm']) {
        const tex = set?.[k];
        if (tex && tex !== DUMMY_WHITE && tex !== DUMMY_NORMAL && tex !== DUMMY_ARM) {
          tex.anisotropy = val;
          tex.needsUpdate = true;
        }
      }
    }
  }

  setBathMirrorResolution(px) {
    const rt = this.bathMirror?.getRenderTarget?.();
    if (rt) {
      rt.setSize(px, px);
    }
  }

  setRugTint(hexColor) {
    for (const mat of this.rugMaterials) {
      if (mat.userData.auraUniforms?.uTintA) {
        mat.userData.auraUniforms.uTintA.value.set(hexColor);
      }
    }
  }

  _loadTex(url, isColor) {
    return new Promise((resolve) => {
      this.texLoader.load(
        url,
        (tex) => {
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = this.anisotropy;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  async getTextureSet(texId) {
    if (!texId) return { diff: DUMMY_WHITE, nor: DUMMY_NORMAL, arm: DUMMY_ARM };
    if (this.texResolved.has(texId)) return this.texResolved.get(texId);
    if (!this.texCache.has(texId)) {
      const p = Promise.all([
        texId === 'rough_linen'
          ? Promise.resolve(this.warmBoucleTex)
          : this._loadTex(`./textures/${texId}/diff.webp`, true),
        this._loadTex(`./textures/${texId}/nor.webp`, false),
        this._loadTex(`./textures/${texId}/arm.webp`, false),
      ]).then(([diff, nor, arm]) => {
        const res = {
          diff: diff || DUMMY_WHITE,
          nor: nor || DUMMY_NORMAL,
          arm: arm || DUMMY_ARM,
        };
        this.texResolved.set(texId, res);
        return res;
      });
      this.texCache.set(texId, p);
    }
    return this.texCache.get(texId);
  }

  async loadMoodLightmaps(mood) {
    if (this.loadedMoods.has(mood)) return;
    if (this.moodLoadPromises.has(mood)) return this.moodLoadPromises.get(mood);

    const atlases = Object.keys(this.manifest.atlas_groups);
    const uniformKey = mood === 'morning' ? 'uLmMorning' : mood === 'golden' ? 'uLmGolden' : 'uLmNight';

    const p = Promise.all(
      atlases.map(
        (atlas) =>
          new Promise((resolve) => {
            if (!this.lightmaps[atlas]) this.lightmaps[atlas] = {};
            this.texLoader.load(
              `./lightmaps/lm_${atlas}_${mood}.png`,
              (tex) => {
                tex.colorSpace = THREE.NoColorSpace;
                tex.flipY = false;
                tex.wrapS = THREE.ClampToEdgeWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.needsUpdate = true;
                this.lightmaps[atlas][mood] = tex;

                // Patch already-compiled materials referencing this atlas
                for (const mat of this.allArchMaterials) {
                  if (mat.userData.auraAtlas === atlas && mat.userData.auraUniforms?.[uniformKey]) {
                    mat.userData.auraUniforms[uniformKey].value = tex;
                  }
                }
                resolve();
              },
              undefined,
              () => {
                console.warn(`[VillaLoader] Missing lightmap lm_${atlas}_${mood}.png`);
                resolve();
              }
            );
          })
      )
    ).then(() => {
      this.loadedMoods.add(mood);
      if (this.onAssetsStreamed) this.onAssetsStreamed();
    });

    this.moodLoadPromises.set(mood, p);
    return p;
  }

  async loadLightmaps() {
    const moods = Object.keys(this.manifest.lighting_moods);
    await Promise.all(moods.map((m) => this.loadMoodLightmaps(m)));
  }

  _atlasForMesh(meshName) {
    for (const [atlas, names] of Object.entries(this.manifest.atlas_groups)) {
      if (names.includes(meshName)) return atlas;
    }
    return null;
  }

  _slotForMesh(meshName) {
    for (const [slot, cfg] of Object.entries(SLOT_OPTIONS)) {
      if (cfg.meshes && cfg.meshes.includes(meshName)) return slot;
    }
    return null;
  }

  async loadVilla(onProgress, initialPresetId = 'mediterraneo') {
    const initialPreset = WHOLE_PRESETS[initialPresetId] || WHOLE_PRESETS.mediterraneo;
    const initMood = initialPreset.mood || 'golden';

    if (onProgress) onProgress(0.15, 'Cargando mapas de irradiancia Cycles…');
    await this.loadMoodLightmaps(initMood);

    // Seed remaining moods temporarily with initial mood's lightmap until streamed in background
    for (const atlas of Object.keys(this.manifest.atlas_groups)) {
      const baseTex = this.lightmaps[atlas]?.[initMood];
      if (!baseTex) continue;
      for (const m of Object.keys(this.manifest.lighting_moods)) {
        if (!this.lightmaps[atlas][m]) {
          this.lightmaps[atlas][m] = baseTex;
        }
      }
    }

    // Preload ONLY active preset textures + static arch + dynamic slats/curtains + style totem thumbnails
    const initialTexIds = new Set([
      'lime_plaster_soft',
      'wood_floor_deck',
      'oak_veneer_01',
      'Plaster001',
      'Travertine009',
      'poly_wool_herringbone',
      'rough_linen',
      'smoked_walnut_veneer',
      'Marble006',
      'oak_wood_planks',
    ]);
    for (const [slot, val] of Object.entries(initialPreset.slots)) {
      if (MATERIALS[val]?.tex) initialTexIds.add(MATERIALS[val].tex);
    }
    await Promise.all([...initialTexIds].map((id) => this.getTextureSet(id)));

    if (onProgress) onProgress(0.45, 'Construyendo la casa…');
    const [shellGltf, roofGltf] = await Promise.all([
      this.gltfLoader.loadAsync('./models/villa_shell.glb'),
      this.gltfLoader.loadAsync('./models/roof_cutaway.glb'),
    ]);

    this.shellGroup = shellGltf.scene;
    this.scene.add(this.shellGroup);

    const staticArchConfigs = {
      arch_ceiling_main: { tex: 'lime_plaster_soft', tint: '#ECE7DF', repeat: 0.6, roughness: 0.90, metalness: 0.0, clearcoat: 0.0, tile: [0, 0, 0, 0], relief: [0.0, 0.08, 0.25, 0.0] },
      arch_deck_pool: { tex: 'wood_floor_deck', tint: '#C29D7A', repeat: 0.48, roughness: 0.72, metalness: 0.0, clearcoat: 0.08, tile: [0, 0, 0, 0], relief: [0.0, 0.35, 0.75, 0.0] },
      arch_pergola: { tex: 'oak_veneer_01', tint: '#A87D56', repeat: 0.65, roughness: 0.65, metalness: 0.0, clearcoat: 0.05, tile: [0, 0, 0, 0], relief: [0.0, 0.35, 0.65, 0.0] },
      arch_pool_basin: { tex: 'Plaster001', tint: '#3896A6', repeat: 0.45, roughness: 0.42, metalness: 0.0, clearcoat: 0.15, tile: [0.60, 0.60, 0.0030, 0.0], relief: [0.12, 0.35, 0.65, 0.0] },
      arch_exterior_shell: { tex: 'Travertine009', tint: '#D8CEBE', repeat: 0.25, roughness: 0.85, metalness: 0.0, clearcoat: 0.0, tile: [0, 0, 0, 0], relief: [0.15, 0.55, 0.85, 0.0] },
      arch_rug_living: { tex: 'poly_wool_herringbone', tint: initialPreset.rugTint || '#DFD5C6', repeat: 1.4, roughness: 0.95, metalness: 0.0, clearcoat: 0.0, tile: [0, 0, 0, 0], relief: [0.0, 0.65, 1.05, 0.0] },
      arch_rug_office: { tex: 'poly_wool_herringbone', tint: initialPreset.rugTint || '#D8CEBF', repeat: 1.4, roughness: 0.95, metalness: 0.0, clearcoat: 0.0, tile: [0, 0, 0, 0], relief: [0.0, 0.65, 1.05, 0.0] },
      arch_window_frames: { tex: null, tint: '#19191C', repeat: 1.0, roughness: 0.34, metalness: 0.88, clearcoat: 0.10, tile: [0, 0, 0, 0], relief: [0.0, 0.05, 0.25, 0.0] },
    };

    const slotAtlasMatCache = {};
    const getOrCreateSlotMat = async (slot, atlas) => {
      const key = `${slot}__${atlas || 'none'}`;
      if (slotAtlasMatCache[key]) return slotAtlasMatCache[key];
      const matId = initialPreset.slots[slot];
      const spec = MATERIALS[matId];
      const texSet = await this.getTextureSet(spec.tex);
      const lm = atlas ? this.lightmaps[atlas] : null;
      const mat = createArchitecturalMaterial({
        lightmaps: lm,
        useLightmap: Boolean(atlas),
        waveMode: SLOT_OPTIONS[slot].waveMode ?? 0,
        initialMat: spec,
        textures: texSet,
      });
      mat.userData.auraAtlas = atlas;
      slotAtlasMatCache[key] = mat;
      if (!this.slotMaterials[slot]) this.slotMaterials[slot] = [];
      this.slotMaterials[slot].push(mat);
      this.allArchMaterials.push(mat);
      return mat;
    };

    const meshes = [];
    this.shellGroup.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });

    for (const mesh of meshes) {
      const name = mesh.name || '';
      const atlas = this._atlasForMesh(name);
      const slot = this._slotForMesh(name);

      if (name === 'arch_window_glass' || name === 'arch_shower_glass') {
        mesh.material = new THREE.MeshPhysicalMaterial({
          color: 0xd9eef2,
          roughness: 0.04,
          metalness: 0.08,
          reflectivity: 0.95,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        mesh.raycast = () => {};
        mesh.renderOrder = 3;
        continue;
      }

      if (name === 'arch_led_coves' || name === 'arch_bath_mirror_glow') {
        const ledMat = new THREE.MeshStandardMaterial({
          color: 0xffe4bc,
          emissive: new THREE.Color(0xffba6b),
          emissiveIntensity: 1.5,
          roughness: 0.35,
        });
        mesh.material = ledMat;
        this.ledMaterials.push(ledMat);
        if (name === 'arch_led_coves') {
          mesh.userData.baseY = mesh.position.y;
          this.ceilingMeshes.push(mesh);
        }
        continue;
      }

      if (name === 'arch_sink_metal') {
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0x2b2d32,
          roughness: 0.28,
          metalness: 0.92,
        });
        mesh.receiveShadow = true;
        continue;
      }

      if (name === 'arch_bath_mirror') {
        // Real-time planar reflector in Bathroom active only when viewer enters & faces mirror
        mesh.visible = false;
        const bBox = new THREE.Box3().setFromObject(mesh);
        const mCenter = bBox.getCenter(new THREE.Vector3());
        const mSize = bBox.getSize(new THREE.Vector3());
        const mirrorGeo = new THREE.PlaneGeometry(mSize.z, mSize.y);
        const refl = new Reflector(mirrorGeo, {
          textureWidth: 384,
          textureHeight: 384,
          clipBias: 0.003,
          color: 0xd8dce0,
          multisample: 0,
          shader: BathMirrorShader,
        });
        refl.position.copy(mCenter);
        refl.position.x += 0.012;
        refl.rotation.y = Math.PI / 2;
        this.bathMirrorCenter.copy(refl.position);
        const origRender = refl.onBeforeRender;
        let busy = false;
        let frameCount = 0;
        refl.onBeforeRender = (r, s, c) => {
          if (busy || s.overrideMaterial || c.position.x > -3.8 || c.position.z > -3.5) return;
          this._mirrorToCam.subVectors(c.position, this.bathMirrorCenter);
          if (this._mirrorToCam.dot(this.bathMirrorNormal) <= 0.05) return;
          c.getWorldDirection(this._mirrorForward);
          this._mirrorToPlane.copy(this._mirrorToCam).negate().normalize();
          if (this._mirrorForward.dot(this._mirrorToPlane) < 0.05) return;
          if (frameCount++ % 2 !== 0) return;

          busy = true;
          try {
            origRender.call(refl, r, s, c);
          } finally {
            busy = false;
          }
        };
        this.bathMirror = refl;
        this.scene.add(refl);
        continue;
      }

      if (name === 'prop_art_hall_canvas' || name === 'prop_art_suite_canvas' || name === 'prop_art_living_canvas' || name === 'prop_art_office_canvas') {
        const variant = name.includes('hall') ? 'hall' : name.includes('living') ? 'living' : name.includes('office') ? 'office' : 'suite';
        mesh.material = new THREE.MeshStandardMaterial({
          map: createGalleryArtTexture(variant),
          roughness: 0.85,
          metalness: 0.0,
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        continue;
      }

      if (slot) {
        mesh.material = await getOrCreateSlotMat(slot, atlas);
        mesh.receiveShadow = true;
        mesh.castShadow = !name.startsWith('arch_floor');
        if (name === 'arch_floor_main' || name === 'arch_floor_bath') {
          this.floorMeshes.push(mesh);
        }
        continue;
      }

      if (staticArchConfigs[name]) {
        const spec = staticArchConfigs[name];
        const texSet = await this.getTextureSet(spec.tex);
        const lm = atlas ? this.lightmaps[atlas] : null;
        const mat = createArchitecturalMaterial({
          lightmaps: lm,
          useLightmap: Boolean(atlas),
          waveMode: 0,
          initialMat: spec,
          textures: texSet,
        });
        mat.userData.auraAtlas = atlas;
        mesh.material = mat;
        this.allArchMaterials.push(mat);
        if (name === 'arch_rug_living' || name === 'arch_rug_office') {
          this.rugMaterials.push(mat);
        }
        mesh.receiveShadow = true;
        mesh.castShadow = name === 'arch_pergola' || name === 'arch_window_frames';
        if (name === 'arch_deck_pool') {
          this.floorMeshes.push(mesh);
        }
        if (name === 'arch_ceiling_main') {
          mesh.userData.baseY = mesh.position.y;
          this.ceilingMeshes.push(mesh);
        }
        continue;
      }

      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const isExteriorProp =
        name.includes('olive') ||
        name.includes('shrub') ||
        name.includes('tree') ||
        name.includes('screen') ||
        name.includes('lounger') ||
        name.includes('pool');
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        this._fixLinenColorCast(m);
        if (!isExteriorProp && typeof m.metalness === 'number' && m.metalness < 0.25) {
          m.envMapIntensity = m.roughness > 0.45 ? 0.04 : 0.12;
        }
      }
    }

    // 3. Roof cutaway setup
    this.roofGroup = roofGltf.scene;
    this.roofGroup.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          patchDissolveMaterial(m, { yMin: 3.35, yMax: 3.80 });
          this.roofMaterials.push(m);
        }
      }
    });
    this.scene.add(this.roofGroup);

    // 4. Infinity Pool Water, Caustics & Mediterranean Sea Horizon
    this._createPoolWaterAndHorizon();

    // 5. Load ONLY initial preset's 10 furniture GLBs up front (~66% less startup weight!)
    if (onProgress) onProgress(0.68, 'Preparando mobiliario y luminarias de diseño…');
    await this._loadInitialFurniture(initialPreset);

    if (onProgress) onProgress(1.0, 'Residencia lista');
  }

  _createPoolWaterAndHorizon() {
    const [x0, z0, x1, z1] = this.manifest.pool_bounds_xz;
    const w = x1 - x0;
    const d = z1 - z0;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    const waterGeo = new THREE.PlaneGeometry(w, d, 48, 24);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = createPoolWaterMaterial();
    const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    waterMesh.position.set(cx, this.manifest.pool_water_y, cz);
    waterMesh.renderOrder = 2;
    waterMesh.raycast = () => {};
    this.scene.add(waterMesh);

    const causGeo = new THREE.PlaneGeometry(w - 0.16, d - 0.16, 1, 1);
    causGeo.rotateX(-Math.PI / 2);
    this.causticsMat = createPoolCausticsOverlayMaterial();
    const causMesh = new THREE.Mesh(causGeo, this.causticsMat);
    causMesh.position.set(cx, this.manifest.pool_floor_y + 0.035, cz);
    causMesh.renderOrder = 1;
    causMesh.raycast = () => {};
    this.scene.add(causMesh);

    // Open Mediterranean Sea horizon south of the infinity pool (z > 8.5)
    const seaGeo = new THREE.PlaneGeometry(260, 140, 1, 1);
    seaGeo.rotateX(-Math.PI / 2);
    this.seaMat = createMediterraneanSeaMaterial();
    const seaMesh = new THREE.Mesh(seaGeo, this.seaMat);
    seaMesh.position.set(0, -3.8, 78);
    seaMesh.raycast = () => {};
    this.scene.add(seaMesh);
  }

  async ensureFurnitureVariant(anchorName, vid, makeVisible = false) {
    if (!this.furniture[anchorName]) this.furniture[anchorName] = {};
    if (this.furniture[anchorName][vid]) {
      if (makeVisible) this.furniture[anchorName][vid].visible = true;
      return this.furniture[anchorName][vid];
    }

    const cacheKey = `${anchorName}_${vid}`;
    if (this.furniturePromises.has(cacheKey)) {
      const grp = await this.furniturePromises.get(cacheKey);
      if (grp && makeVisible) grp.visible = true;
      return grp;
    }

    const anchor = this.manifest.furniture_anchors[anchorName];
    if (!anchor) return null;
    const isCeiling = anchorName.startsWith('pendant_');
    const url = `./models/furniture/${anchorName}_${vid}.glb`;

    const p = this.gltfLoader
      .loadAsync(url)
      .then((gltf) => {
        const root = new THREE.Group();
        root.name = cacheKey;
        root.position.set(...anchor.pos);
        root.rotation.y = anchor.rot_y;
        root.userData.baseY = anchor.pos[1];
        root.userData.isCeiling = isCeiling;

        const model = gltf.scene;
        const bbox = new THREE.Box3().setFromObject(model);
        const size = bbox.getSize(new THREE.Vector3());
        const yMin = Number.isFinite(bbox.min.y) ? bbox.min.y : 0;
        const yMax = Number.isFinite(bbox.max.y) ? bbox.max.y : 1.2;

        const dissolveMats = [];
        model.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            this._fixLinenColorCast(m);
            // Match ArchitecturalPBR's low diffuse IBL scale so matte indoor fabrics never catch blue outdoor sky
            if (typeof m.metalness === 'number' && m.metalness < 0.25) {
              m.envMapIntensity = m.roughness > 0.45 ? 0.04 : 0.12;
            }
            patchDissolveMaterial(m, { yMin, yMax });
            dissolveMats.push(m);
          }
        });

        root.add(model);

        let shadowMesh = null;
        if (!isCeiling && size.x > 0.1 && size.z > 0.1) {
          const sGeo = new THREE.PlaneGeometry(size.x * 1.24, size.z * 1.24);
          sGeo.rotateX(-Math.PI / 2);
          const sMat = new THREE.MeshBasicMaterial({
            map: this.softShadowTex,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
          });
          shadowMesh = new THREE.Mesh(sGeo, sMat);
          shadowMesh.position.set(
            (bbox.min.x + bbox.max.x) * 0.5,
            0.005,
            (bbox.min.z + bbox.max.z) * 0.5
          );
          shadowMesh.raycast = () => {};
          root.add(shadowMesh);
        }

        root.userData.dissolveMats = dissolveMats;
        root.userData.shadowMesh = shadowMesh;
        root.visible = makeVisible;
        this.scene.add(root);
        this.furniture[anchorName][vid] = root;
        this.loadedFurnitureCount++;
        if (this.onAssetsStreamed) this.onAssetsStreamed();
        return root;
      })
      .catch((err) => {
        console.warn(`[VillaLoader] Failed furniture ${url}:`, err);
        return null;
      });

    this.furniturePromises.set(cacheKey, p);
    return p;
  }

  async _loadInitialFurniture(initialPreset) {
    const jobs = [];
    for (const anchorName of Object.keys(this.manifest.furniture_anchors)) {
      this.furniture[anchorName] = {};
      const slotKey = anchorName.startsWith('pendant_') ? 'pendants' : anchorName;
      const activeVar = initialPreset.slots[slotKey] || 'v0';
      jobs.push(this.ensureFurnitureVariant(anchorName, activeVar, true));
    }
    await Promise.all(jobs);
  }

  startBackgroundStreaming(portalPresetId, villaRenderer) {
    if (this._streamingStarted) return;
    this._streamingStarted = true;

    const pause = (ms) => new Promise((r) => setTimeout(r, ms));

    const run = async () => {
      await pause(300);

      // 1. Stream remaining HDRIs & Cycles lightmaps first for instant mood crossfades
      for (const mood of Object.keys(this.manifest.lighting_moods)) {
        if (!villaRenderer.hdris[mood]) {
          await villaRenderer.ensureHdriLoaded(mood);
          await pause(35);
        }
        if (!this.loadedMoods.has(mood)) {
          await this.loadMoodLightmaps(mood);
          await pause(35);
        }
      }

      // 2. Prioritize Portal Mirror target preset furniture variants
      const portalPreset = WHOLE_PRESETS[portalPresetId];
      const priorityPairs = [];
      const restPairs = [];
      for (const anchorName of Object.keys(this.manifest.furniture_anchors)) {
        const slotKey = anchorName.startsWith('pendant_') ? 'pendants' : anchorName;
        const pVar = portalPreset?.slots?.[slotKey];
        for (const vid of ['v0', 'v1', 'v2']) {
          if (this.furniture[anchorName]?.[vid]) continue;
          if (vid === pVar) priorityPairs.push([anchorName, vid]);
          else restPairs.push([anchorName, vid]);
        }
      }

      const queue = [...priorityPairs, ...restPairs];
      for (let i = 0; i < queue.length; i += 2) {
        const slice = queue.slice(i, i + 2);
        await Promise.all(slice.map(([a, v]) => this.ensureFurnitureVariant(a, v, false)));
        await pause(40);
      }

      // 3. Stream remaining surface textures silently for instant Swatch Arc / Master Wave
      const allTex = Object.values(MATERIALS)
        .map((m) => m?.tex)
        .filter(Boolean);
      for (const texId of new Set(allTex)) {
        if (!this.texResolved.has(texId)) {
          await this.getTextureSet(texId);
          await pause(25);
        }
      }

      villaRenderer.markShadowsDirty();
    };

    run().catch(() => {});
  }

  setMoodUniforms(weights, time = 0, sunPos = null) {
    this._moodVec.set(weights.morning, weights.golden, weights.night);
    if (sunPos) this._sunDir.copy(sunPos).normalize();
    const moodKey = `${weights.morning.toFixed(4)}|${weights.golden.toFixed(4)}|${weights.night.toFixed(4)}|${
      sunPos ? `${this._sunDir.x.toFixed(3)},${this._sunDir.y.toFixed(3)},${this._sunDir.z.toFixed(3)}` : '0'
    }`;

    if (moodKey !== this._lastMoodKey) {
      this._lastMoodKey = moodKey;
      for (const mat of this.allArchMaterials) {
        if (mat.userData.auraUniforms) {
          mat.userData.auraUniforms.uLmWeights.value.copy(this._moodVec);
          if (sunPos) mat.userData.auraUniforms.uSunDir.value.copy(this._sunDir);
        }
      }
      const moods = this.manifest.lighting_moods;
      const ledK =
        moods.morning.led_strength * weights.morning +
        moods.golden.led_strength * weights.golden +
        moods.night.led_strength * weights.night;
      for (const lm of this.ledMaterials) {
        lm.emissiveIntensity = Math.max(0.05, ledK * 0.85);
      }
    }

    const moods = this.manifest.lighting_moods;
    const pSkyR = this._poolSkyM.r * weights.morning + this._poolSkyG.r * weights.golden + this._poolSkyN.r * weights.night;
    const pSkyG = this._poolSkyM.g * weights.morning + this._poolSkyG.g * weights.golden + this._poolSkyN.g * weights.night;
    const pSkyB = this._poolSkyM.b * weights.morning + this._poolSkyG.b * weights.golden + this._poolSkyN.b * weights.night;

    const sSkyR = this._seaSkyM.r * weights.morning + this._seaSkyG.r * weights.golden + this._seaSkyN.r * weights.night;
    const sSkyG = this._seaSkyM.g * weights.morning + this._seaSkyG.g * weights.golden + this._seaSkyN.g * weights.night;
    const sSkyB = this._seaSkyM.b * weights.morning + this._seaSkyG.b * weights.golden + this._seaSkyN.b * weights.night;

    if (this.waterMat) {
      this.waterMat.uniforms.uTime.value = time;
      const poolK =
        moods.morning.pool_light * weights.morning +
        moods.golden.pool_light * weights.golden +
        moods.night.pool_light * weights.night;
      this.waterMat.uniforms.uPoolLight.value = poolK * 0.42;
      this.waterMat.uniforms.uSkyColor.value.setRGB(pSkyR, pSkyG, pSkyB);
    }
    if (this.causticsMat) {
      this.causticsMat.uniforms.uTime.value = time;
      this.causticsMat.uniforms.uIntensity.value =
        0.42 * weights.morning + 0.34 * weights.golden + 0.24 * weights.night;
    }
    if (this.seaMat) {
      this.seaMat.uniforms.uTime.value = time;
      this.seaMat.uniforms.uSkyColor.value.setRGB(sSkyR, sSkyG, sSkyB);
      this.seaMat.uniforms.uDeepSea.value.setRGB(
        0.025 * weights.morning + 0.03 * weights.golden + 0.005 * weights.night,
        0.14 * weights.morning + 0.11 * weights.golden + 0.012 * weights.night,
        0.26 * weights.morning + 0.21 * weights.golden + 0.030 * weights.night
      );
      this.seaMat.uniforms.uSunColor.value.setRGB(
        1.0 * weights.morning + 1.0 * weights.golden + 0.28 * weights.night,
        0.95 * weights.morning + 0.68 * weights.golden + 0.35 * weights.night,
        0.85 * weights.morning + 0.40 * weights.golden + 0.55 * weights.night
      );
    }
  }
}
