import * as THREE from 'three';
import { MATERIALS, SLOT_OPTIONS } from '../configurator/Catalog.js';
import { createEditorialLabelMesh } from './DiegeticText.js';

/**
 * 100% Diegetic 3D Material & Variant Selector:
 * Clicking any SpatialPin spawns a floating curved arc of REAL beveled 3D PBR
 * physical material slabs directly in front of the viewer.
 * Hover tilts the slab to catch room light and displays its editorial caption.
 * Selecting a slab fires an animated golden light filament beam to the pin!
 */
export class FloatingSwatchArc {
  constructor(scene, loader) {
    this.scene = scene;
    this.loader = loader;

    this.group = new THREE.Group();
    this.group.name = 'FloatingSwatchArc';
    this.group.visible = false;
    this.scene.add(this.group);

    this.openSlot = null;
    this.targetPinPos = new THREE.Vector3();
    this.items = []; // { root, slab, ring, label, hit, optionId, baseLocalPos, hoverBlend, delay }
    this.hitMeshes = [];
    this.hoveredOption = null;
    this.openTime = 0;

    // Animated golden light filament pulse from selected slab -> pin
    this.pulseBeam = null;
    this.pulseAnim = null;
    this._qPos = new THREE.Vector3();
    this._slabGeo = new THREE.BoxGeometry(0.19, 0.19, 0.022);
    this._frameGeo = new THREE.BoxGeometry(0.204, 0.204, 0.014);
    this._hitGeo = new THREE.BoxGeometry(0.26, 0.30, 0.14);
    this._hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this._initPulseBeam();
  }

  _initPulseBeam() {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xf4d396,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.pulseBeam = new THREE.Line(geo, mat);
    this.pulseBeam.visible = false;
    this.pulseBeam.renderOrder = 25;
    this.scene.add(this.pulseBeam);

    const orbGeo = new THREE.SphereGeometry(0.032, 16, 12);
    const orbMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
    this.pulseOrb = new THREE.Mesh(orbGeo, orbMat);
    this.pulseOrb.visible = false;
    this.pulseOrb.renderOrder = 26;
    this.scene.add(this.pulseOrb);
  }

  _clearItems() {
    for (const it of this.items) {
      this.group.remove(it.root);
      it.slab?.material?.dispose?.();
      it.frameMat?.dispose?.();
      if (it.label) {
        it.label.geometry?.dispose?.();
        it.label.material?.map?.dispose?.();
        it.label.material?.dispose?.();
      }
    }
    this.items = [];
    this.hitMeshes = [];
    this.hoveredOption = null;
  }

  isOpen() {
    return this.openSlot !== null;
  }

  getHitMeshes() {
    return this.openSlot ? this.hitMeshes : [];
  }

  close() {
    this.openSlot = null;
    this.group.visible = false;
    this._clearItems();
  }

  async open(slot, pinWorldPos, camera, currentSelection) {
    const slotCfg = SLOT_OPTIONS[slot];
    if (!slotCfg) return;
    this._clearItems();

    this.openSlot = slot;
    this.targetPinPos.copy(pinWorldPos);
    this.openTime = 0;

    // Position curved arc comfortably in front of the camera (1.28m forward, slightly below eye level)
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = THREE.MathUtils.clamp(forward.y, -0.25, 0.25);
    forward.normalize();
    const anchorPos = camera.position.clone().addScaledVector(forward, 1.32);
    anchorPos.y = THREE.MathUtils.clamp(anchorPos.y - 0.14, 0.85, 2.35);

    // Clamp inside architectural envelope (extended East for Executive Office) so slabs never clip inside walls
    anchorPos.x = THREE.MathUtils.clamp(anchorPos.x, -9.1, 14.8);
    anchorPos.z = THREE.MathUtils.clamp(anchorPos.z, -7.8, 7.6);

    this.group.position.copy(anchorPos);
    this.group.lookAt(camera.position.x, anchorPos.y, camera.position.z);
    this.group.visible = true;

    const opts = slotCfg.options;
    const count = opts.length;
    const arcRadius = 0.92;
    const angleSpread = Math.min(0.95, count * 0.28);

    const slabGeo = this._slabGeo;
    const frameGeo = this._frameGeo;
    const hitGeo = this._hitGeo;
    const hitMat = this._hitMat;

    for (let i = 0; i < count; i++) {
      const opt = opts[i];
      const optId = typeof opt === 'string' ? opt : opt.id;
      const matMeta = typeof opt === 'string' ? MATERIALS[opt] : opt;
      const texId = matMeta.tex || matMeta.previewMat || 'Travertine009';
      const title = matMeta.name;
      const subtitle = matMeta.origin || '';
      const isActive = optId === currentSelection;

      const root = new THREE.Group();
      const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const ang = t * angleSpread * 0.5;
      const lx = Math.sin(ang) * arcRadius;
      const lz = (Math.cos(ang) - 1) * arcRadius * 0.45;
      const ly = -Math.abs(t) * 0.02;

      const baseLocalPos = new THREE.Vector3(lx, ly, lz);
      root.position.copy(baseLocalPos);
      root.rotation.y = -ang * 0.65;

      // Real PBR physical slab sample reacting to room lighting
      const texSet = await this.loader.getTextureSet(texId);
      const slabMat = new THREE.MeshPhysicalMaterial({
        map: texSet.diff,
        normalMap: texSet.nor,
        roughnessMap: texSet.arm,
        color: new THREE.Color(matMeta.tint || matMeta.swatchColor || '#ffffff'),
        roughness: matMeta.roughness ?? 0.55,
        metalness: matMeta.metalness ?? 0.0,
        clearcoat: matMeta.clearcoat ?? 0.2,
      });
      const slab = new THREE.Mesh(slabGeo, slabMat);

      const frameMat = new THREE.MeshStandardMaterial({
        color: isActive ? 0xf4d396 : 0x6f5a38,
        metalness: 0.92,
        roughness: 0.26,
        emissive: new THREE.Color(isActive ? 0xf4d396 : 0x000000),
        emissiveIntensity: isActive ? 0.45 : 0.0,
      });
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.z = -0.006;

      const label = createEditorialLabelMesh(title, subtitle, {
        worldWidth: 0.44,
        active: isActive,
      });
      label.position.set(0, -0.17, 0.03);
      label.visible = isActive;

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.swatchOptionId = optId;
      hit.userData.swatchSlot = slot;
      this.hitMeshes.push(hit);

      root.add(frame, slab, label, hit);
      root.scale.setScalar(0.001);
      this.group.add(root);

      this.items.push({
        root,
        slab,
        frameMat,
        label,
        hit,
        optionId: optId,
        isActive,
        baseLocalPos,
        baseRotY: -ang * 0.65,
        hoverBlend: 0,
        delay: i * 0.055,
      });
    }
  }

  markActive(optionId) {
    for (const it of this.items) {
      it.isActive = it.optionId === optionId;
      it.frameMat.color.setHex(it.isActive ? 0xf4d396 : 0x6f5a38);
      it.frameMat.emissive.setHex(it.isActive ? 0xf4d396 : 0x000000);
      it.frameMat.emissiveIntensity = it.isActive ? 0.45 : 0.0;
    }
  }

  fireSelectionPulse(optionId) {
    const it = this.items.find((x) => x.optionId === optionId);
    if (!it) return;
    const start = new THREE.Vector3();
    it.slab.getWorldPosition(start);
    const end = this.targetPinPos.clone();
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 0.25;
    this.pulseAnim = { start, mid, end, t: 0, dur: 0.55 };
    this.pulseBeam.visible = true;
    this.pulseOrb.visible = true;
  }

  setHover(optionId) {
    this.hoveredOption = optionId;
  }

  update(dt, time) {
    if (this.pulseAnim) {
      this.pulseAnim.t += dt;
      const p = Math.min(1, this.pulseAnim.t / this.pulseAnim.dur);
      const { start, mid, end } = this.pulseAnim;
      this._qPos
        .set(0, 0, 0)
        .addScaledVector(start, (1 - p) * (1 - p))
        .addScaledVector(mid, 2 * (1 - p) * p)
        .addScaledVector(end, p * p);
      this.pulseOrb.position.copy(this._qPos);

      const posAttr = this.pulseBeam.geometry.attributes.position;
      posAttr.setXYZ(0, start.x, start.y, start.z);
      posAttr.setXYZ(1, this._qPos.x, this._qPos.y, this._qPos.z);
      posAttr.setXYZ(2, this._qPos.x, this._qPos.y, this._qPos.z);
      posAttr.needsUpdate = true;
      this.pulseBeam.material.opacity = 1 - p * 0.7;

      if (p >= 1) {
        this.pulseAnim = null;
        this.pulseBeam.visible = false;
        this.pulseOrb.visible = false;
      }
    }

    if (!this.openSlot) return;
    this.openTime += dt;

    for (const it of this.items) {
      const appearT = THREE.MathUtils.clamp((this.openTime - it.delay) / 0.28, 0, 1);
      const sEase = appearT === 0 ? 0.001 : 1 + 1.5 * Math.pow(appearT - 1, 3) + 0.5 * Math.pow(appearT - 1, 2);

      const hovered = this.hoveredOption === it.optionId;
      it.hoverBlend += ((hovered ? 1 : 0) - it.hoverBlend) * (1 - Math.exp(-14 * dt));

      it.root.scale.setScalar(Math.max(0.001, sEase * (1 + it.hoverBlend * 0.14)));
      it.root.position.z = it.baseLocalPos.z + it.hoverBlend * 0.065;
      it.root.position.y = it.baseLocalPos.y + Math.sin(time * 2.1 + it.delay * 8) * 0.006 + it.hoverBlend * 0.015;

      // Tilt plaque smoothly toward light on hover
      it.root.rotation.x = -it.hoverBlend * 0.16;
      it.root.rotation.y = it.baseRotY + it.hoverBlend * 0.12;
      it.label.visible = hovered || it.isActive;
    }
  }
}
