import * as THREE from 'three';
import { WHOLE_PRESETS } from '../configurator/Catalog.js';
import { createEditorialLabelMesh } from './DiegeticText.js';

/**
 * 3 Sculpted Style Totem Spheres beside the Hall Portal Mirror.
 * Clicking a totem loads that residence style live inside the Portal Mirror;
 * clicking the armed totem again (or clicking the mirror) unleashes the 360° Master Wave.
 */
export class StyleTotems {
  constructor(scene, manifest, loader, state) {
    this.scene = scene;
    this.manifest = manifest;
    this.loader = loader;
    this.state = state;

    this.group = new THREE.Group();
    this.group.name = 'StyleTotems';
    this.scene.add(this.group);

    this.totems = [];
    this.hitTargets = [];
    this.hoveredId = null;
    this.mirrorLabel = null;
  }

  async init() {
    const sphereGeo = new THREE.SphereGeometry(0.112, 32, 24);
    const haloGeo = new THREE.TorusGeometry(0.138, 0.006, 12, 36);
    haloGeo.rotateX(Math.PI / 2);
    const hitGeo = new THREE.SphereGeometry(0.19, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const cfg of this.manifest.style_totems) {
      const preset = WHOLE_PRESETS[cfg.id];
      const texSet = await this.loader.getTextureSet(preset?.tex || 'Travertine009');

      const root = new THREE.Group();
      const baseY = cfg.height + 0.05;
      root.position.set(cfg.pos[0], baseY, cfg.pos[2]);

      const sphereMat = new THREE.MeshPhysicalMaterial({
        map: texSet.diff,
        normalMap: texSet.nor,
        roughnessMap: texSet.arm,
        color: new THREE.Color('#ffffff'),
        roughness: cfg.id === 'penthouse_noir' ? 0.25 : 0.45,
        clearcoat: 0.45,
      });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.castShadow = true;

      const haloMat = new THREE.MeshStandardMaterial({
        color: 0xd9b779,
        metalness: 0.92,
        roughness: 0.22,
        emissive: new THREE.Color(0xf4d396),
        emissiveIntensity: 0.3,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = -0.10;

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.totemPresetId = cfg.id;
      this.hitTargets.push(hit);

      const label = createEditorialLabelMesh(preset.name, preset.subtitle, {
        worldWidth: 0.68,
        active: this.state.portalPreset === cfg.id,
      });
      label.position.set(0, 0.25, 0);
      label.visible = false;

      root.add(sphere, halo, hit, label);
      this.group.add(root);

      this.totems.push({
        id: cfg.id,
        root,
        sphere,
        halo,
        haloMat,
        label,
        baseY,
        hoverBlend: 0,
      });
    }

    // Floating plaque subtly framing upper edge inside viewport (not clipped by ceiling!)
    const m = this.manifest.portal_mirror;
    this.mirrorLabel = createEditorialLabelMesh(
      'Espejo Portal · Vista Previa',
      'Toca un tótem para reflejar · Toca el espejo para transformar',
      { worldWidth: 0.92 }
    );
    this.mirrorLabel.position.set(m.center[0] + 0.14, m.center[1] + m.height * 0.5 - 0.18, m.center[2]);
    this.mirrorLabel.rotation.y = Math.PI / 2;
    this.scene.add(this.mirrorLabel);
  }

  getHitMeshes() {
    return this.hitTargets;
  }

  setHover(presetId) {
    this.hoveredId = presetId;
  }

  update(dt, time, camera) {
    const camPos = camera.position;
    for (let i = 0; i < this.totems.length; i++) {
      const t = this.totems[i];
      const isArmed = this.state.portalPreset === t.id;
      const isCurrent = this.state.activePreset === t.id;
      const isHovered = this.hoveredId === t.id;

      t.hoverBlend += ((isHovered ? 1 : 0) - t.hoverBlend) * (1 - Math.exp(-12 * dt));
      t.root.position.y = t.baseY + Math.sin(time * 1.8 + i * 1.1) * 0.015 + t.hoverBlend * 0.045;
      t.sphere.rotation.y += dt * (0.28 + t.hoverBlend * 0.85);
      t.halo.rotation.z = Math.sin(time * 1.2 + i) * 0.06;
      t.haloMat.emissiveIntensity = isArmed ? 1.1 : isCurrent ? 0.55 : 0.18;

      t.label.visible = isHovered;
      if (isHovered) {
        t.label.lookAt(camPos);
      }
    }

    if (this.mirrorLabel) {
      const d = camPos.distanceTo(this.mirrorLabel.position);
      this.mirrorLabel.visible = d < 8.5 && !this.state.dollhouseMode;
    }
  }
}
