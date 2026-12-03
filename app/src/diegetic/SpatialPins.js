import * as THREE from 'three';
import { createEditorialLabelMesh } from './DiegeticText.js';

/**
 * 100% Diegetic Spatial Pins:
 * Sculpted brushed-brass rings + glowing frosted glass cores anchored directly to
 * editable surfaces & furniture across the 7 rooms. Toggleable with 'H'.
 */
export class SpatialPins {
  constructor(scene, manifest) {
    this.scene = scene;
    this.manifest = manifest;
    this.group = new THREE.Group();
    this.group.name = 'SpatialPins';
    this.scene.add(this.group);

    this.pins = [];
    this.hitTargets = [];
    this.hoveredPin = null;
    this.activePinId = null;
    this.visible = true;

    this._buildPins();
  }

  _buildPins() {
    const ringGeo = new THREE.TorusGeometry(0.068, 0.009, 14, 36);
    const pulseRingGeo = new THREE.RingGeometry(0.082, 0.095, 36);
    const coreGeo = new THREE.SphereGeometry(0.036, 18, 14);
    const hitGeo = new THREE.SphereGeometry(0.16, 10, 8);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9b779,
      metalness: 0.92,
      roughness: 0.24,
      emissive: new THREE.Color(0x523c1b),
      emissiveIntensity: 0.35,
    });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const cfg of this.manifest.spatial_pins) {
      const root = new THREE.Group();
      root.position.set(...cfg.pos);

      const coreMat = new THREE.MeshPhysicalMaterial({
        color: 0xfff8eb,
        roughness: 0.18,
        metalness: 0.05,
        emissive: new THREE.Color(0xf4d396),
        emissiveIntensity: 0.55,
      });
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xf4d396,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const ring = new THREE.Mesh(ringGeo, brassMat);
      const pulse = new THREE.Mesh(pulseRingGeo, pulseMat);
      const core = new THREE.Mesh(coreGeo, coreMat);
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.pinId = cfg.id;

      const label = createEditorialLabelMesh(cfg.label, 'Tocá para cambiar', {
        worldWidth: 0.62,
      });
      label.position.set(0, 0.20, 0);
      label.visible = false;

      root.add(ring, pulse, core, hit, label);
      this.group.add(root);
      this.hitTargets.push(hit);

      this.pins.push({
        cfg,
        root,
        ring,
        pulse,
        pulseMat,
        core,
        coreMat,
        hit,
        label,
        basePos: new THREE.Vector3(...cfg.pos),
        hoverBlend: 0,
      });
    }
  }

  setVisible(vis) {
    this.visible = vis;
    this.group.visible = vis;
  }

  setActivePin(pinId) {
    this.activePinId = pinId;
  }

  getHitMeshes() {
    return this.visible ? this.hitTargets : [];
  }

  getPinById(id) {
    return this.pins.find((p) => p.cfg.id === id) || null;
  }

  setHover(pinId) {
    this.hoveredPin = pinId;
  }

  update(dt, time, camera) {
    if (!this.visible) return;
    const camPos = camera.position;
    const camQuat = camera.quaternion;

    for (let i = 0; i < this.pins.length; i++) {
      const p = this.pins[i];
      const dist = camPos.distanceTo(p.basePos);

      // Hide pins very far away (>13m) or directly behind camera for uncluttered gallery feel
      const inRange = dist < 13.5 && dist > 0.45;
      p.root.visible = inRange;
      if (!inRange) continue;

      const isHover = this.hoveredPin === p.cfg.id;
      const isActive = this.activePinId === p.cfg.id;
      p.hoverBlend += ((isHover || isActive ? 1 : 0) - p.hoverBlend) * (1 - Math.exp(-12 * dt));

      // Gentle float & billboard facing camera
      p.root.position.y = p.basePos.y + Math.sin(time * 1.9 + i * 0.7) * 0.018;
      p.root.quaternion.copy(camQuat);

      // Distance-compensated scale so pins stay tasteful up close & readable across a room
      const distScale = THREE.MathUtils.clamp(dist * 0.24, 0.55, 1.45);
      p.root.scale.setScalar(distScale * (1 + p.hoverBlend * 0.28));

      // Breathing outer pulse ring
      const pulsePhase = ((time * 0.55 + i * 0.17) % 1);
      p.pulse.scale.setScalar(0.95 + pulsePhase * 0.65);
      p.pulseMat.opacity = (1 - pulsePhase) * (0.45 + p.hoverBlend * 0.35);

      p.coreMat.emissiveIntensity = 0.55 + p.hoverBlend * 1.15;
      p.label.visible = isHover && !isActive;
    }
  }
}
