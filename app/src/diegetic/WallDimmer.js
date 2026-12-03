import * as THREE from 'three';
import { LIGHTING_LABELS } from '../configurator/Catalog.js';
import { createEditorialLabelMesh } from './DiegeticText.js';

const MOOD_ORDER = ['morning', 'golden', 'night'];

/**
 * Physical Brushed-Brass Wall Dimmer Plate mounted on the Hall/Living architectural pier.
 * Clicking any tactile rocker switch depresses it physically and crossfades Cycles lightmaps + HDRI + LEDs.
 */
export class WallDimmer {
  constructor(scene, manifest, state) {
    this.scene = scene;
    this.manifest = manifest;
    this.state = state;

    this.group = new THREE.Group();
    this.group.name = 'WallDimmer';
    this.scene.add(this.group);

    this.buttons = [];
    this.hitMeshes = [];
    this.hoveredMood = null;
    this.label = null;

    this._build();
  }

  _build() {
    const cfg = this.manifest.wall_dimmer;
    this.group.position.set(...cfg.pos);
    const n = new THREE.Vector3(...cfg.normal).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.group.quaternion.copy(q);

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcba667,
      metalness: 0.92,
      roughness: 0.26,
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.012), brassMat);
    plate.castShadow = true;
    this.group.add(plate);

    const btnGeo = new THREE.BoxGeometry(0.088, 0.052, 0.014);
    const ledGeo = new THREE.BoxGeometry(0.044, 0.006, 0.004);
    const hitGeo = new THREE.BoxGeometry(0.115, 0.072, 0.045);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const offsetsY = [0.068, 0.0, -0.068];
    MOOD_ORDER.forEach((moodId, idx) => {
      const bGroup = new THREE.Group();
      bGroup.position.set(0, offsetsY[idx], 0.008);

      const bMat = new THREE.MeshStandardMaterial({
        color: 0xd6b57a,
        metalness: 0.9,
        roughness: 0.28,
      });
      const btn = new THREE.Mesh(btnGeo, bMat);

      const ledMat = new THREE.MeshBasicMaterial({ color: 0xf4d396 });
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0, -0.016, 0.007);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.dimmerMood = moodId;
      this.hitMeshes.push(hit);

      bGroup.add(btn, led, hit);
      this.group.add(bGroup);

      this.buttons.push({ moodId, bGroup, btn, ledMat, press: 0 });
    });

    this.label = createEditorialLabelMesh('Luz Arquitectónica', 'Mañana · Golden Hour · Noche', {
      worldWidth: 0.56,
    });
    this.label.position.set(0, 0.22, 0.05);
    this.label.visible = false;
    this.group.add(this.label);
  }

  getHitMeshes() {
    return this.hitMeshes;
  }

  setHover(moodId) {
    this.hoveredMood = moodId;
  }

  update(dt) {
    this.label.visible = this.hoveredMood !== null;
    for (const b of this.buttons) {
      const active = this.state.mood === b.moodId;
      const targetPress = active ? 1 : 0;
      b.press += (targetPress - b.press) * (1 - Math.exp(-15 * dt));
      b.bGroup.position.z = 0.009 - b.press * 0.004;
      b.ledMat.color.setHex(active ? 0xffcf7a : this.hoveredMood === b.moodId ? 0x998055 : 0x3b3328);
    }
  }
}
