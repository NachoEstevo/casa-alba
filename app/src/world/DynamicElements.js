import * as THREE from 'three';

/**
 * Kinetic architectural elements:
 * 1. 46 Instanced Kinetic Wood Slats along the Dining Feature Wall (sequential wave flip + slide)
 * 2. Motorized Sheer Linen Curtains along Living & Master Suite south glazing (gentle breeze sway + glide)
 * 3. Living Fireplace volumetric flame tongues & glowing ember bed
 */
export class DynamicElements {
  constructor(scene, manifest, villaLoader) {
    this.scene = scene;
    this.manifest = manifest;
    this.loader = villaLoader;

    // Kinetic Slats state
    this.slatMesh = null;
    this.slatMat = null;
    this.slatAnim = { active: false, fromOpen: 1, toOpen: 1, progress: 1, dur: 1.45 };
    this.slatCount = manifest.feature_slats.count;
    this.slatDummy = new THREE.Object3D();

    // Curtains state
    this.curtains = [];
    this.curtainClosed = 0.0;
    this.curtainTarget = 0.0;

    // Fireplace state
    this.fireGroup = null;
    this.flameMat = null;
    this.fireStrength = 1.0;
  }

  async init() {
    await this._buildSlats();
    await this._buildCurtains();
    this._buildFireplace();
  }

  async _buildSlats() {
    const cfg = this.manifest.feature_slats;
    const h = cfg.y_top - cfg.y_bottom;
    const geo = new THREE.BoxGeometry(cfg.slat_depth, h, cfg.slat_width);
    const texSet = await this.loader.getTextureSet('oak_veneer_01');
    this.slatMat = new THREE.MeshStandardMaterial({
      map: texSet.diff,
      normalMap: texSet.nor,
      roughnessMap: texSet.arm,
      color: new THREE.Color('#E6D4BC'),
      roughness: 0.62,
      metalness: 0.0,
    });

    this.slatMesh = new THREE.InstancedMesh(geo, this.slatMat, this.slatCount);
    this.slatMesh.castShadow = true;
    this.slatMesh.receiveShadow = true;
    this.scene.add(this.slatMesh);
    this._updateSlatsTransform(1.0);
  }

  async setSlatStyle(option) {
    // option: { id: 'oak'|'walnut'|'none', tex, tint }
    if (option.id === 'none') {
      this.slatAnim = { active: true, fromOpen: this.slatAnim.toOpen, toOpen: 0, progress: 0, dur: 1.35 };
      return;
    }
    const texSet = await this.loader.getTextureSet(option.tex);
    this.slatMat.map = texSet.diff;
    this.slatMat.normalMap = texSet.nor;
    this.slatMat.roughnessMap = texSet.arm;
    this.slatMat.color.set(option.tint);
    this.slatMat.needsUpdate = true;

    if (this.slatAnim.toOpen < 0.5) {
      this.slatAnim = { active: true, fromOpen: 0, toOpen: 1, progress: 0, dur: 1.45 };
    } else {
      // Subtle celebratory ripple across existing slats when changing oak <-> walnut
      this.slatAnim = { active: true, fromOpen: 0.35, toOpen: 1, progress: 0, dur: 1.15 };
    }
  }

  _updateSlatsTransform(globalT) {
    if (!this.slatMesh) return;
    const cfg = this.manifest.feature_slats;
    const cy = (cfg.y_bottom + cfg.y_top) * 0.5;
    const zSpan = cfg.z_end - cfg.z_start;

    for (let i = 0; i < this.slatCount; i++) {
      const normI = i / Math.max(1, this.slatCount - 1);
      // Stagger wave from south to north
      const delay = normI * 0.48;
      const localT = THREE.MathUtils.clamp((globalT - delay) / 0.52, 0, 1);
      const ease = localT < 0.5 ? 4 * localT ** 3 : 1 - Math.pow(-2 * localT + 2, 3) / 2;
      const amt = THREE.MathUtils.lerp(this.slatAnim.fromOpen, this.slatAnim.toOpen, ease);

      const z = cfg.z_start + normI * zSpan;
      // Slide cleanly into wall & rotate 90 deg when hidden
      const x = cfg.x + (1 - amt) * 0.07;
      const rotY = (1 - amt) * (Math.PI * 0.5);
      const sy = Math.max(0.001, amt);

      this.slatDummy.position.set(x, cy, z);
      this.slatDummy.rotation.set(0, rotY, 0);
      this.slatDummy.scale.set(Math.max(0.01, amt), sy, 1);
      this.slatDummy.updateMatrix();
      this.slatMesh.setMatrixAt(i, this.slatDummy.matrix);
    }
    this.slatMesh.instanceMatrix.needsUpdate = true;
    this.slatMesh.visible = this.slatAnim.toOpen > 0.01 || globalT < 0.99;
  }

  async _buildCurtains() {
    const texSet = await this.loader.getTextureSet('rough_linen');
    const curtainMat = new THREE.MeshPhysicalMaterial({
      map: texSet.diff,
      normalMap: texSet.nor,
      color: new THREE.Color('#f2ede4'),
      roughness: 0.92,
      sheen: 0.55,
      sheenColor: new THREE.Color('#fff8ee'),
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    curtainMat.userData.uTime = { value: 0 };
    curtainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = curtainMat.userData.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float drop = clamp((1.55 - position.y) / 3.1, 0.0, 1.0);
float breeze = sin(position.x * 2.8 + uTime * 1.3) * 0.028 * drop;
float pleat = sin(position.x * 24.0) * 0.025;
transformed.z += pleat + breeze;`
        );
    };
    this.curtainMat = curtainMat;

    for (const c of this.manifest.curtains) {
      const geo = new THREE.PlaneGeometry(c.width, c.height, 44, 16);
      const mesh = new THREE.Mesh(geo, curtainMat);
      mesh.position.set(c.x_open, c.y_top - c.height * 0.5, c.z);
      mesh.castShadow = true;
      mesh.raycast = () => {};
      this.scene.add(mesh);
      this.curtains.push({ cfg: c, mesh });
    }
  }

  setCurtainsTarget(closedFraction) {
    this.curtainTarget = THREE.MathUtils.clamp(closedFraction, 0, 1);
  }

  isAnimatingShadow() {
    return this.slatAnim.active || Math.abs(this.curtainTarget - this.curtainClosed) > 0.004;
  }

  _buildFireplace() {
    const fp = this.manifest.fireplace;
    this.fireGroup = new THREE.Group();
    this.fireGroup.position.set(fp.pos[0], fp.pos[1], fp.pos[2]);

    // Glowing dark charcoal & ember bed
    const emberGeo = new THREE.BoxGeometry(0.32, 0.05, fp.width * 0.72);
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0x1b1512,
      emissive: new THREE.Color(0xff5214),
      emissiveIntensity: 1.8,
      roughness: 0.9,
    });
    this.emberMat = emberMat;
    const emberMesh = new THREE.Mesh(emberGeo, emberMat);
    this.fireGroup.add(emberMesh);

    // Animated GLSL procedural flame ribbon
    this.flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.x += sin(uv.y * 5.0 - uTime * 5.5 + position.z * 8.0) * 0.025 * uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uStrength;
        void main() {
          float x = vUv.x * 12.0;
          float t = uTime * 3.8;
          float wave = 0.5 + 0.5 * sin(x + sin(x * 0.7 - t)) * cos(x * 1.4 + t * 1.3);
          float h = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.15, 0.78 + wave * 0.22, vUv.y));
          float edge = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
          float alpha = h * edge * uStrength;
          vec3 col = mix(vec3(1.0, 0.34, 0.06), vec3(1.0, 0.85, 0.42), pow(1.0 - vUv.y, 1.6));
          gl_FragColor = vec4(col * 2.2, alpha * 0.85);
        }
      `,
    });

    const fGeo = new THREE.PlaneGeometry(fp.width * 0.68, 0.36, 24, 6);
    fGeo.rotateY(-Math.PI / 2);
    const flameMesh = new THREE.Mesh(fGeo, this.flameMat);
    flameMesh.position.y = 0.19;
    this.fireGroup.add(flameMesh);
    this.scene.add(this.fireGroup);
  }

  update(dt, time, moodWeights) {
    // 1. Slats wave animation
    if (this.slatAnim.active) {
      this.slatAnim.progress = Math.min(1, this.slatAnim.progress + dt / this.slatAnim.dur);
      this._updateSlatsTransform(this.slatAnim.progress);
      if (this.slatAnim.progress >= 1) {
        this.slatAnim.active = false;
      }
    }

    // 2. Curtains smooth glide + breeze (compact pleated stack 0.15 when open so glass sliders stay wide open!)
    if (this.curtainMat) {
      this.curtainMat.userData.uTime.value = time;
    }
    this.curtainClosed += (this.curtainTarget - this.curtainClosed) * (1 - Math.exp(-3.2 * dt));
    for (const { cfg, mesh } of this.curtains) {
      const x = THREE.MathUtils.lerp(cfg.x_open, cfg.x_closed, this.curtainClosed);
      const sx = THREE.MathUtils.lerp(0.15, 1.0, this.curtainClosed);
      mesh.position.x = x;
      mesh.scale.x = sx;
    }

    // 3. Fireplace glow synced with mood
    if (this.flameMat) {
      const moods = this.manifest.lighting_moods;
      const fs =
        moods.morning.fire_strength * moodWeights.morning +
        moods.golden.fire_strength * moodWeights.golden +
        moods.night.fire_strength * moodWeights.night;
      this.flameMat.uniforms.uTime.value = time;
      this.flameMat.uniforms.uStrength.value = THREE.MathUtils.clamp(fs * 0.45, 0, 1.3);
      this.emberMat.emissiveIntensity = fs * 1.1;
      this.fireGroup.visible = fs > 0.04;
    }
  }
}
