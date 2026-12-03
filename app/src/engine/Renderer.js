import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { SkyDome } from '../world/SkyDome.js';

/**
 * Manages the AgX WebGLRenderer, 3 mood HDRIs (sky background + PMREM IBL),
 * aligned directional Sun light for dynamic furniture shadows, and interior fill lights.
 */
export class VillaRenderer {
  constructor(canvas, scene, manifest) {
    this.canvas = canvas;
    this.scene = scene;
    this.manifest = manifest;
    this.dprCap = 1.5;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    this._hdrLoader = new HDRLoader();
    this.hdris = {}; // mood -> { envMap }
    this.hdriPromises = new Map();
    this.skyDome = new SkyDome(this.scene);
    this.camera = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.fireLight = null;
    this.poolLights = [];
    this.interiorFillLights = [];

    // Pre-allocated scratch objects for zero-GC per-frame updates
    this._sunPos = new THREE.Vector3();
    this._sunColorM = new THREE.Color();
    this._sunColorG = new THREE.Color();
    this._sunColorN = new THREE.Color();
    this._hemiSkyM = new THREE.Color(0xfff5e6);
    this._hemiSkyG = new THREE.Color(0xffe1b8);
    this._hemiSkyN = new THREE.Color(0xffd5a2);
    this._hemiGroundM = new THREE.Color(0xb29e86);
    this._hemiGroundG = new THREE.Color(0x9a7a5c);
    this._hemiGroundN = new THREE.Color(0x3a3028);
    this._fillM = new THREE.Color(0xfff3e4);
    this._fillG = new THREE.Color(0xffe0b8);
    this._fillN = new THREE.Color(0xffcea0);

    this._initLights();
  }

  markShadowsDirty() {
    this.renderer.shadowMap.needsUpdate = true;
  }

  setDprCap(cap) {
    this.dprCap = cap;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(dpr);
    return dpr;
  }

  setCamera(cam) {
    this.camera = cam;
  }

  _initLights() {
    const moods = this.manifest.lighting_moods;
    this._sunColorM.setRGB(...moods.morning.sun_color);
    this._sunColorG.setRGB(...moods.golden.sun_color);
    this._sunColorN.setRGB(...moods.night.sun_color);

    // Directional Sun aligned per mood for real-time dynamic furniture shadows & glossy highlights
    this.sunLight = new THREE.DirectionalLight(0xfff0dc, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 48.0;
    this.sunLight.shadow.camera.left = -15;
    this.sunLight.shadow.camera.right = 15;
    this.sunLight.shadow.camera.top = 15;
    this.sunLight.shadow.camera.bottom = -15;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.sunLight.target.position.set(0, 0.5, -1.5);

    // Warm hemisphere light so dynamic furniture harmonizes with warm Cycles-baked walls
    this.hemiLight = new THREE.HemisphereLight(0xffe0b8, 0x7d6149, 0.34);
    this.scene.add(this.hemiLight);

    // Subtle shadowless warm interior ceiling bounce lights (zero shadow-map overhead)
    const fillCoords = [
      [5.2, 2.75, -2.1, 13.0],  // Living
      [5.2, 2.75, -6.0, 13.0],  // Kitchen & Dining
      [-7.2, 2.75, -1.6, 11.0], // Master Suite
      [12.7, 2.75, -5.6, 11.0], // Executive Office
    ];
    for (const [fx, fy, fz, dist] of fillCoords) {
      const fl = new THREE.PointLight(0xffe2be, 2.4, dist, 1.4);
      fl.castShadow = false;
      fl.position.set(fx, fy, fz);
      this.scene.add(fl);
      this.interiorFillLights.push(fl);
    }

    // Fireplace warm point light
    const fp = this.manifest.fireplace.pos;
    this.fireLight = new THREE.PointLight(0xff8438, 0.0, 9.5, 1.8);
    this.fireLight.position.set(fp[0] - 0.25, fp[1] + 0.22, fp[2]);
    this.scene.add(this.fireLight);

    // Underwater pool accent lights (for Golden & Night mood shimmer)
    for (const px of [-4.5, 0.4, 5.2]) {
      const pl = new THREE.PointLight(0x3be8f5, 0.0, 11.0, 1.6);
      pl.position.set(px, -0.55, 5.6);
      this.scene.add(pl);
      this.poolLights.push(pl);
    }
  }

  ensureHdriLoaded(moodId) {
    if (this.hdris[moodId]) return Promise.resolve(this.hdris[moodId]);
    if (this.hdriPromises.has(moodId)) return this.hdriPromises.get(moodId);
    const cfg = this.manifest.lighting_moods[moodId];
    if (!cfg) return Promise.resolve(null);
    const url = `./textures/hdri/${cfg.hdri}`;
    const p = this._hdrLoader
      .loadAsync(url)
      .then((tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const env = this.pmrem.fromEquirectangular(tex).texture;
        tex.dispose();
        const entry = { envMap: env };
        this.hdris[moodId] = entry;
        return entry;
      })
      .catch((err) => {
        console.warn(`[VillaRenderer] HDRI load error (${moodId}):`, err);
        return null;
      });
    this.hdriPromises.set(moodId, p);
    return p;
  }

  async loadInitialHDRI(moodId = 'golden', onProgress) {
    await this.ensureHdriLoaded(moodId);
    if (onProgress) onProgress(1);
  }

  async loadHDRIs(onProgress) {
    const keys = Object.keys(this.manifest.lighting_moods);
    for (let i = 0; i < keys.length; i++) {
      await this.ensureHdriLoaded(keys[i]);
      if (onProgress) onProgress((i + 1) / keys.length);
    }
  }

  _sunPosFromAngles(elevDeg, azimDeg) {
    const el = THREE.MathUtils.degToRad(elevDeg);
    const az = THREE.MathUtils.degToRad(azimDeg);
    // Blender (bx, by, bz) -> Three (bx, bz, -by)
    const bx = Math.cos(el) * Math.cos(az);
    const by = Math.cos(el) * Math.sin(az);
    const bz = Math.sin(el);
    return this._sunPos.set(bx, bz, -by).multiplyScalar(22.0);
  }

  applyMoodMix(weights, time = 0) {
    // weights: { morning, golden, night } summing to ~1
    const moods = this.manifest.lighting_moods;
    const wm = weights.morning;
    const wg = weights.golden;
    const wn = weights.night;

    // Pick dominant HDRI PMREM for PBR reflections; lazy-load if not streamed yet
    const dom = wm >= wg && wm >= wn ? 'morning' : wg >= wn ? 'golden' : 'night';
    const hdriEntry = this.hdris[dom] || this.hdris.golden || Object.values(this.hdris)[0];
    if (!this.hdris[dom]) this.ensureHdriLoaded(dom);
    if (hdriEntry) {
      this.scene.environment = hdriEntry.envMap;
      const rotRad = THREE.MathUtils.degToRad(moods[dom].hdri_rot_deg || 0);
      this.scene.environmentRotation.y = rotRad;
    }

    this.scene.background = null;
    this.scene.environmentIntensity = 0.88 * wm + 0.82 * wg + 0.14 * wn;

    // Interpolate Sun direction & color (zero allocations)
    const elev =
      moods.morning.sun_elevation_deg * wm +
      moods.golden.sun_elevation_deg * wg +
      moods.night.sun_elevation_deg * wn;
    const azim =
      moods.morning.sun_azimuth_deg * wm +
      moods.golden.sun_azimuth_deg * wg +
      moods.night.sun_azimuth_deg * wn;
    this.sunLight.position.copy(this._sunPosFromAngles(elev, azim));

    this.skyDome.update(this.camera?.position, weights, this.sunLight.position, time);

    this.sunLight.color.setRGB(
      this._sunColorM.r * wm + this._sunColorG.r * wg + this._sunColorN.r * wn,
      this._sunColorM.g * wm + this._sunColorG.g * wg + this._sunColorN.g * wn,
      this._sunColorM.b * wm + this._sunColorG.b * wg + this._sunColorN.b * wn
    );

    this.sunLight.intensity = 2.1 * wm + 2.4 * wg + 0.14 * wn;

    // Warm mood-tinted hemisphere & interior fill bounce so fabrics match baked walls cleanly
    this.hemiLight.color.setRGB(
      this._hemiSkyM.r * wm + this._hemiSkyG.r * wg + this._hemiSkyN.r * wn,
      this._hemiSkyM.g * wm + this._hemiSkyG.g * wg + this._hemiSkyN.g * wn,
      this._hemiSkyM.b * wm + this._hemiSkyG.b * wg + this._hemiSkyN.b * wn
    );
    this.hemiLight.groundColor.setRGB(
      this._hemiGroundM.r * wm + this._hemiGroundG.r * wg + this._hemiGroundN.r * wn,
      this._hemiGroundM.g * wm + this._hemiGroundG.g * wg + this._hemiGroundN.g * wn,
      this._hemiGroundM.b * wm + this._hemiGroundG.b * wg + this._hemiGroundN.b * wn
    );
    this.hemiLight.intensity = 0.44 * wm + 0.40 * wg + 0.16 * wn;

    const fillInt = 2.4 * wm + 2.8 * wg + 2.2 * wn;
    const fillR = this._fillM.r * wm + this._fillG.r * wg + this._fillN.r * wn;
    const fillG = this._fillM.g * wm + this._fillG.g * wg + this._fillN.g * wn;
    const fillB = this._fillM.b * wm + this._fillG.b * wg + this._fillN.b * wn;
    for (const fl of this.interiorFillLights) {
      fl.color.setRGB(fillR, fillG, fillB);
      fl.intensity = fillInt;
    }

    const fireK = moods.golden.fire_strength * wg + moods.night.fire_strength * wn;
    const flicker = 0.88 + Math.sin(time * 7.3) * 0.08 + Math.cos(time * 13.1) * 0.04;
    this.fireLight.intensity = fireK * 2.4 * flicker;

    const poolK = moods.morning.pool_light * wm + moods.golden.pool_light * wg + moods.night.pool_light * wn;
    for (const pl of this.poolLights) {
      pl.intensity = poolK * 1.6;
    }

    this.renderer.toneMappingExposure = 0.92 * wm + 0.96 * wg + 0.96 * wn;
  }

  resize(w, h) {
    this.renderer.setSize(w, h);
  }
}
