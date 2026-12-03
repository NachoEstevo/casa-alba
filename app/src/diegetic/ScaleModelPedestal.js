import * as THREE from 'three';
import { createEditorialLabelMesh } from './DiegeticText.js';

/**
 * 1:30 Miniature Architectural Villa resting on the Hall Travertine Pedestal,
 * plus 7 floating 3D Dollhouse Room Beacons (shown when Dollhouse Mode 'M' is active).
 */
export class ScaleModelPedestal {
  constructor(scene, manifest, state) {
    this.scene = scene;
    this.manifest = manifest;
    this.state = state;

    this.pedestalGroup = new THREE.Group();
    this.pedestalGroup.name = 'ScaleModelPedestal';
    this.scene.add(this.pedestalGroup);

    this.dollhouseGroup = new THREE.Group();
    this.dollhouseGroup.name = 'DollhouseBeacons';
    this.dollhouseGroup.visible = false;
    this.scene.add(this.dollhouseGroup);

    this.pedestalHit = null;
    this.roomHits = [];
    this.beacons = [];
    this.pedestalLabel = null;
    this.hoveredPedestal = false;
    this.hoveredRoom = null;

    this._buildPedestalModel();
    this._buildDollhouseBeacons();
  }

  _buildPedestalModel() {
    const cfg = this.manifest.scale_pedestal;
    const s = cfg.model_scale; // ~0.044 -> 20.5m house becomes ~0.90m wide on pedestal!
    this.pedestalGroup.position.set(cfg.pos[0], cfg.top_y + 0.01, cfg.pos[2]);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xe6ddd0,
      roughness: 0.45,
      metalness: 0.05,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xa47d54,
      roughness: 0.55,
    });
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x3ba8b8,
      roughness: 0.15,
      emissive: new THREE.Color(0x165560),
      emissiveIntensity: 0.5,
    });

    // Base plinth deck sized cleanly for full 8-room L-shaped Villa Aura
    const deck = new THREE.Mesh(new THREE.BoxGeometry(26.2 * s, 0.25 * s, 16.5 * s), stoneMat);
    deck.position.set(2.65 * s, 0.125 * s, -0.5 * s);
    this.pedestalGroup.add(deck);

    // Mini room volumes
    for (const room of this.manifest.rooms) {
      if (room.id === 'terrace') continue;
      const [x0, z0, x1, z1] = room.bounds_xz;
      const rw = (x1 - x0) * s;
      const rd = (z1 - z0) * s;
      const rh = 2.6 * s;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.94, rh, rd * 0.94), stoneMat);
      mesh.position.set(((x0 + x1) * 0.5) * s, rh * 0.5 + 0.25 * s, ((z0 + z1) * 0.5) * s);
      this.pedestalGroup.add(mesh);
    }

    // Mini Pergola & Pool
    const [px0, pz0, px1, pz1] = this.manifest.pool_bounds_xz;
    const poolMesh = new THREE.Mesh(
      new THREE.BoxGeometry((px1 - px0) * s, 0.12 * s, (pz1 - pz0) * s),
      poolMat
    );
    poolMesh.position.set(((px0 + px1) * 0.5) * s, 0.28 * s, ((pz0 + pz1) * 0.5) * s);
    this.pedestalGroup.add(poolMesh);

    const pergola = new THREE.Mesh(new THREE.BoxGeometry(9.6 * s, 0.22 * s, 2.9 * s), woodMat);
    pergola.position.set(5.0 * s, 2.8 * s, 2.4 * s);
    this.pedestalGroup.add(pergola);

    // Hit box over miniature model
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.36, 0.78),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.set(0, 0.15, 0);
    hit.userData.isScalePedestal = true;
    this.pedestalHit = hit;
    this.pedestalGroup.add(hit);

    this.pedestalLabel = createEditorialLabelMesh('Maqueta 1:30 · Modo Planta', 'Click o [M] para vista aérea', {
      worldWidth: 0.62,
    });
    this.pedestalLabel.position.set(0, 0.36, 0);
    this.pedestalLabel.visible = false;
    this.pedestalGroup.add(this.pedestalLabel);
  }

  _buildDollhouseBeacons() {
    const ringGeo = new THREE.RingGeometry(0.32, 0.42, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const room of this.manifest.rooms) {
      const [x0, z0, x1, z1] = room.bounds_xz;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const rw = x1 - x0;
      const rd = z1 - z0;

      const root = new THREE.Group();
      root.position.set(cx, 0.08, cz);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf4d396,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);

      const label = createEditorialLabelMesh(room.name, room.subtitle, {
        worldWidth: 2.35,
      });
      label.position.set(0, 2.4, 0);

      const hit = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.9, 1.5, rd * 0.9), hitMat);
      hit.position.y = 0.75;
      hit.userData.dollhouseRoomId = room.id;
      this.roomHits.push(hit);

      root.add(ring, label, hit);
      this.dollhouseGroup.add(root);
      this.beacons.push({ id: room.id, root, ring, ringMat, label, hoverBlend: 0 });
    }
  }

  getPedestalHitMeshes() {
    return this.state.dollhouseMode ? [] : [this.pedestalHit];
  }

  getDollhouseHitMeshes() {
    return this.state.dollhouseMode ? this.roomHits : [];
  }

  update(dt, time, camera) {
    // Pedestal hover label
    if (this.pedestalLabel) {
      this.pedestalLabel.visible = this.hoveredPedestal && !this.state.dollhouseMode;
      if (this.pedestalLabel.visible) {
        this.pedestalLabel.lookAt(camera.position);
      }
    }

    // Dollhouse floating room beacons
    this.dollhouseGroup.visible = this.state.dollhouseMode;
    if (!this.state.dollhouseMode) return;

    for (const b of this.beacons) {
      const hovered = this.hoveredRoom === b.id;
      b.hoverBlend += ((hovered ? 1 : 0) - b.hoverBlend) * (1 - Math.exp(-12 * dt));
      b.label.lookAt(camera.position);
      b.label.scale.setScalar(1 + b.hoverBlend * 0.16);
      b.ring.scale.setScalar(1 + Math.sin(time * 2.5) * 0.08 + b.hoverBlend * 0.35);
      b.ringMat.opacity = 0.55 + b.hoverBlend * 0.45;
    }
  }
}
