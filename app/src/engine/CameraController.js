import * as THREE from 'three';

const EYE_Y = 1.65;
const DOLLHOUSE_POS = new THREE.Vector3(2.4, 23.2, 22.0);
const DOLLHOUSE_TARGET = new THREE.Vector3(2.2, 0.2, -2.0);

/**
 * First-person 1:1 walkthrough with:
 * - Natural non-inverted look (mouse right = look right, mouse up = look up)
 * - Seamless Pointer Lock Free-Look on canvas click (move mouse without holding click!)
 * - Fallback non-inverted drag + Click-to-Walk floor reticle + WASD/Arrows + Q/E turn
 * - Smooth Dollhouse Mode orbital camera
 */
export class CameraController {
  constructor(camera, domElement, manifest, { onFootstep, onWalkStart, onFreeLookChange, aimDot } = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.manifest = manifest;
    this.onFootstep = onFootstep;
    this.onWalkStart = onWalkStart;
    this.onFreeLookChange = onFreeLookChange || null;
    this.aimDot = aimDot || null;

    this.walkRects = manifest.walkable_rects_xz || [];
    this.mode = 'walk'; // 'walk' | 'dollhouse'
    this.isPointerLocked = false;
    this.wantFreeLook = false;
    this.attractMode = false;

    // Eye pose (1:1 walkthrough)
    const startRoom = manifest.rooms.find((r) => r.id === 'living') || manifest.rooms[0];
    this.pos = new THREE.Vector3(...startRoom.camera_eye);
    this.pos.y = EYE_Y;
    const lookInit = new THREE.Vector3(...startRoom.camera_look);
    const dir = lookInit.clone().sub(this.pos).normalize();
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.75, 0.75));
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;

    // Attract camera anchor
    this.attractBasePos = this.pos.clone();
    this.attractBaseYaw = this.yaw;
    this.attractBasePitch = this.pitch;

    // Glide state
    this.glide = null;
    this.keys = new Set();
    this.strideDist = 0;
    this.bobPhase = 0;

    // Dollhouse spherical orbit
    this.dhTarget = DOLLHOUSE_TARGET.clone();
    this.dhOffset = DOLLHOUSE_POS.clone().sub(DOLLHOUSE_TARGET);
    this.dhSpherical = new THREE.Spherical().setFromVector3(this.dhOffset);
    this.dhTargetSpherical = this.dhSpherical.clone();
    this.dhBlend = 0;

    // Pointer tracking
    this.isDragging = false;
    this.dragDist = 0;
    this.lastX = 0;
    this.lastY = 0;
    this._lastSoftX = null;
    this._lastSoftY = null;
    this.pointerNDC = new THREE.Vector2(0, 0);

    // Click-to-Walk floor reticle
    this.reticleGroup = this._createFloorReticle();
    this.reticleValid = false;
    this.floorMeshes = [];
    this.raycaster = new THREE.Raycaster();
    this._lastReticleCheck = 0;
    this._lastReticleKey = '';

    // Pre-allocated scratch math objects (zero per-frame GC)
    this._forwardVec = new THREE.Vector3();
    this._rightVec = new THREE.Vector3();
    this._moveVec = new THREE.Vector3();
    this._eyePos = new THREE.Vector3();
    this._lookDir = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._lookMat = new THREE.Matrix4();
    this._walkQuat = new THREE.Quaternion();
    this._dhOff = new THREE.Vector3();
    this._dhPos = new THREE.Vector3();
    this._dhQuat = new THREE.Quaternion();
    this._attractOffset = new THREE.Vector3();

    this._bindEvents();
    this._applyPose();
  }

  isFreeLooking() {
    return this.mode === 'walk' && !this.attractMode && (this.isPointerLocked || this.wantFreeLook);
  }

  enableFreeLook({ requestLock = true } = {}) {
    if (this.mode !== 'walk' || this.attractMode) return;
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) {
      document.activeElement.blur();
    }
    const prev = this.isFreeLooking();
    this.wantFreeLook = true;
    this._lastSoftX = null;
    this._lastSoftY = null;
    this.pointerNDC.set(0, 0);
    this.isDragging = false;
    if (this.aimDot) {
      this.aimDot.classList.add('active');
    }
    if (!prev && this.onFreeLookChange) this.onFreeLookChange(true);
    if (requestLock) {
      this.requestPointerLock();
    }
  }

  disableFreeLook({ releaseLock = true } = {}) {
    const prev = this.isFreeLooking();
    this.wantFreeLook = false;
    this._lastSoftX = null;
    this._lastSoftY = null;
    if (this.aimDot) {
      this.aimDot.classList.remove('active');
    }
    if (prev && this.onFreeLookChange) this.onFreeLookChange(false);
    if (releaseLock) {
      this.exitPointerLock();
    }
  }

  setAttractMode(enable, roomId = null) {
    this.attractMode = enable;
    if (enable) {
      this.disableFreeLook({ releaseLock: true });
      this.mode = 'walk';
      this.dhBlend = 0;
      this.glide = null;
      this.reticleGroup.visible = false;
      this.setAttractRoom(roomId || 'living', true);
    } else {
      this.pos.copy(this.attractBasePos);
      this.yaw = this.targetYaw = this.attractBaseYaw;
      this.pitch = this.targetPitch = this.attractBasePitch;
      this._applyPose();
    }
  }

  setAttractRoom(roomId, snap = false) {
    const room = this.manifest.rooms.find((r) => r.id === roomId) || this.manifest.rooms[0];
    if (!room) return;
    this.attractBasePos.set(room.camera_eye[0], EYE_Y, room.camera_eye[2]);
    const dx = room.camera_look[0] - this.attractBasePos.x;
    const dy = room.camera_look[1] - EYE_Y;
    const dz = room.camera_look[2] - this.attractBasePos.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.attractBaseYaw = Math.atan2(-(dx / len), -(dz / len));
    this.attractBasePitch = Math.asin(THREE.MathUtils.clamp(dy / len, -0.75, 0.75));
    if (snap) {
      this.pos.copy(this.attractBasePos);
      this.yaw = this.targetYaw = this.attractBaseYaw;
      this.pitch = this.targetPitch = this.attractBasePitch;
      this._applyPose();
    }
  }

  _createFloorReticle() {
    const group = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(0.22, 0.255, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xf4d396,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const innerGeo = new THREE.RingGeometry(0.05, 0.085, 32);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.reticleOuter = new THREE.Mesh(outerGeo, outerMat);
    this.reticleInner = new THREE.Mesh(innerGeo, innerMat);
    group.add(this.reticleOuter, this.reticleInner);
    group.visible = false;
    return group;
  }

  setFloorMeshes(meshes) {
    this.floorMeshes = meshes;
  }

  requestPointerLock() {
    if (this.mode !== 'walk' || this.attractMode) return;
    if (document.pointerLockElement !== this.domElement && this.domElement.requestPointerLock) {
      try {
        const res = this.domElement.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Soft Free-Look remains active seamlessly if browser blocks or cools down pointer lock
      }
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  _bindEvents() {
    const el = this.domElement;

    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.isPointerLocked;
      this.isPointerLocked = document.pointerLockElement === el;
      if (this.isPointerLocked) {
        this.wantFreeLook = true;
        this.pointerNDC.set(0, 0);
        this.isDragging = false;
        this._lastSoftX = null;
        this._lastSoftY = null;
      } else if (wasLocked && !this.isPointerLocked) {
        // Esc or external lock exit cleanly restores pointer mode
        this.wantFreeLook = false;
        this._lastSoftX = null;
        this._lastSoftY = null;
      }
      const fl = this.isFreeLooking();
      if (this.aimDot) {
        this.aimDot.classList.toggle('active', fl);
      }
      if (this.onFreeLookChange) this.onFreeLookChange(fl);
    });

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.attractMode) return;
      this.updatePointerFromEvent(e);
      this.isDragging = true;
      this.dragDist = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.attractMode) return;

      // Case A: Hardware Pointer Lock Free-Look (no mouse button required!)
      if (this.isPointerLocked && this.mode === 'walk') {
        this.pointerNDC.set(0, 0);
        const mx = e.movementX || 0;
        const my = e.movementY || 0;
        // Natural FPS look: mouse right (+X) -> turn right (-yaw); mouse up (-Y) -> look up (+pitch)
        this.targetYaw -= mx * 0.0022;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - my * 0.0020, -1.15, 1.15);
        return;
      }

      // Case B: Soft Free-Look (active immediately on click-outside even during Chrome PointerLock cooldown!)
      if (this.wantFreeLook && this.mode === 'walk') {
        if (e.target?.closest?.('.ui-interactive')) {
          this._lastSoftX = null;
          this._lastSoftY = null;
        } else {
          this.pointerNDC.set(0, 0);
          let dx = 0;
          let dy = 0;
          if (e.movementX || e.movementY) {
            dx = THREE.MathUtils.clamp(e.movementX, -70, 70);
            dy = THREE.MathUtils.clamp(e.movementY, -70, 70);
          } else if (this._lastSoftX !== null) {
            dx = THREE.MathUtils.clamp(e.clientX - this._lastSoftX, -70, 70);
            dy = THREE.MathUtils.clamp(e.clientY - this._lastSoftY, -70, 70);
          }
          this._lastSoftX = e.clientX;
          this._lastSoftY = e.clientY;
          if (dx !== 0 || dy !== 0) {
            this.targetYaw -= dx * 0.0025;
            this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.0021, -1.15, 1.15);
          }
          return;
        }
      }

      const rect = el.getBoundingClientRect();
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.dragDist += Math.hypot(dx, dy);
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.mode === 'walk') {
        // Natural camera rotation: drag right = look right, drag up = look up
        this.targetYaw -= dx * 0.0030;
        this.targetPitch = THREE.MathUtils.clamp(this.targetPitch - dy * 0.0026, -1.15, 1.15);
      } else {
        // Natural Dollhouse turntable orbit
        this.dhTargetSpherical.theta -= dx * 0.005;
        this.dhTargetSpherical.phi = THREE.MathUtils.clamp(
          this.dhTargetSpherical.phi - dy * 0.004,
          0.32,
          1.22
        );
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDragging = false;
    });

    el.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'dollhouse') return;
        e.preventDefault();
        this.dhTargetSpherical.radius = THREE.MathUtils.clamp(
          this.dhTargetSpherical.radius + e.deltaY * 0.012,
          11.0,
          30.0
        );
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.isDragging = false;
      this._lastSoftX = null;
      this._lastSoftY = null;
    });
  }

  updatePointerFromEvent(e) {
    if (this.isFreeLooking()) {
      this.pointerNDC.set(0, 0);
      return;
    }
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
  }

  wasClick() {
    return this.dragDist < 6;
  }

  isWalkable(x, z) {
    for (const [x0, z0, x1, z1] of this.walkRects) {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
    }
    return false;
  }

  clampMove(nx, nz) {
    if (this.isWalkable(nx, nz)) return [nx, nz];
    if (this.isWalkable(nx, this.pos.z)) return [nx, this.pos.z];
    if (this.isWalkable(this.pos.x, nz)) return [this.pos.x, nz];
    return [this.pos.x, this.pos.z];
  }

  nearestWalkablePoint(x, z) {
    if (this.isWalkable(x, z)) return [x, z];
    let best = [this.pos.x, this.pos.z];
    let bestD = Infinity;
    for (const [x0, z0, x1, z1] of this.walkRects) {
      const cx = THREE.MathUtils.clamp(x, x0, x1);
      const cz = THREE.MathUtils.clamp(z, z0, z1);
      const d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = [cx, cz];
      }
    }
    return best;
  }

  walkTo(x, z, lookAt = null, duration = null) {
    const [tx, tz] = this.nearestWalkablePoint(x, z);
    const dist = Math.hypot(tx - this.pos.x, tz - this.pos.z);
    if (dist < 0.08 && !lookAt) return;
    const dur = duration ?? THREE.MathUtils.clamp(dist * 0.34, 0.45, 2.2);
    let endYaw = this.targetYaw;
    let endPitch = this.targetPitch;
    if (lookAt) {
      const d = new THREE.Vector3(lookAt[0] - tx, lookAt[1] - EYE_Y, lookAt[2] - tz).normalize();
      endYaw = Math.atan2(-d.x, -d.z);
      endPitch = Math.asin(THREE.MathUtils.clamp(d.y, -0.75, 0.75));
    }
    this.glide = {
      startPos: this.pos.clone(),
      endPos: new THREE.Vector3(tx, EYE_Y, tz),
      startYaw: this.targetYaw,
      endYaw,
      startPitch: this.targetPitch,
      endPitch,
      hasLook: Boolean(lookAt),
      t: 0,
      dur,
    };
    if (this.onWalkStart) this.onWalkStart();
  }

  flyToRoom(roomId) {
    const room = this.manifest.rooms.find((r) => r.id === roomId);
    if (!room) return;
    this.mode = 'walk';
    this.walkTo(room.camera_eye[0], room.camera_eye[2], room.camera_look, 1.25);
  }

  setPoseImmediate(eye, look) {
    this.mode = 'walk';
    this.dhBlend = 0;
    this.glide = null;
    this.pos.set(eye[0], eye[1] ?? EYE_Y, eye[2]);
    const dir = new THREE.Vector3(look[0] - this.pos.x, look[1] - this.pos.y, look[2] - this.pos.z).normalize();
    this.yaw = this.targetYaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = this.targetPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.75, 0.75));
    this._applyPose();
  }

  setDollhouse(enable) {
    this.mode = enable ? 'dollhouse' : 'walk';
    this.glide = null;
    if (enable) {
      this.disableFreeLook({ releaseLock: true });
      this.reticleGroup.visible = false;
    }
  }

  tryFloorWalkClick() {
    if (this.mode !== 'walk' || !this.reticleValid) return false;
    this.walkTo(this.reticleGroup.position.x, this.reticleGroup.position.z);
    return true;
  }

  updateReticle(time, suppressReticle = false) {
    if (this.mode !== 'walk' || this.attractMode || suppressReticle || this.floorMeshes.length === 0) {
      this.reticleGroup.visible = false;
      this.reticleValid = false;
      return;
    }
    if (this.reticleValid) {
      const pulse = 1.0 + Math.sin(time * 3.6) * 0.08;
      this.reticleOuter.scale.setScalar(pulse);
    }

    const poseKey = `${this.pos.x.toFixed(2)}|${this.pos.z.toFixed(2)}|${this.yaw.toFixed(2)}|${this.pitch.toFixed(2)}|${this.pointerNDC.x.toFixed(2)}|${this.pointerNDC.y.toFixed(2)}`;
    if (poseKey === this._lastReticleKey && time - this._lastReticleCheck < 0.06) {
      return;
    }
    if (time - this._lastReticleCheck < 0.045) return;
    this._lastReticleCheck = time;
    this._lastReticleKey = poseKey;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.floorMeshes, false);
    if (hits.length > 0 && hits[0].distance < 24.0) {
      const p = hits[0].point;
      if (this.isWalkable(p.x, p.z)) {
        this.reticleGroup.position.set(p.x, p.y + 0.012, p.z);
        this.reticleGroup.visible = true;
        this.reticleValid = true;
        return;
      }
    }
    this.reticleGroup.visible = false;
    this.reticleValid = false;
  }

  update(dt, time, suppressReticle = false) {
    const safeDt = Math.min(dt, 0.05);

    if (this.attractMode) {
      const k = 1 - Math.exp(-2.8 * safeDt);
      this.pos.lerp(this.attractBasePos, k);
      let dy = ((this.attractBaseYaw - this.targetYaw + Math.PI) % (2 * Math.PI)) - Math.PI;
      if (dy < -Math.PI) dy += 2 * Math.PI;
      this.targetYaw += dy * k;
      this.targetPitch += (this.attractBasePitch - this.targetPitch) * k;

      const swaySide = Math.sin(time * 0.24) * 0.30;
      const swayYaw = Math.sin(time * 0.19) * 0.07;
      this.yaw = this.targetYaw + swayYaw;
      this.pitch = this.targetPitch + Math.sin(time * 0.15) * 0.015;

      this._attractOffset.set(Math.cos(this.targetYaw), 0, -Math.sin(this.targetYaw)).multiplyScalar(swaySide);
      this._eyePos.copy(this.pos).add(this._attractOffset);
      this._eyePos.y = EYE_Y;
      this._lookDir.set(
        -Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      this._lookTarget.copy(this._eyePos).add(this._lookDir);
      this._walkQuat.setFromRotationMatrix(this._lookMat.lookAt(this._eyePos, this._lookTarget, this._upVec));
      this.camera.position.copy(this._eyePos);
      this.camera.quaternion.copy(this._walkQuat);
      this.reticleGroup.visible = false;
      return;
    }

    // Optional keyboard Q/E smooth turn
    const keyTurn = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);
    if (keyTurn !== 0 && this.mode === 'walk') {
      this.targetYaw += keyTurn * 1.55 * safeDt;
    }

    const rotAlpha = 1 - Math.exp(-16 * safeDt);
    this.yaw += (this.targetYaw - this.yaw) * rotAlpha;
    this.pitch += (this.targetPitch - this.pitch) * rotAlpha;

    const targetDh = this.mode === 'dollhouse' ? 1 : 0;
    this.dhBlend += (targetDh - this.dhBlend) * (1 - Math.exp(-4.2 * safeDt));

    if (this.mode === 'walk') {
      let moved = false;
      const prevX = this.pos.x;
      const prevZ = this.pos.z;

      const fwd =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const strafe =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

      if (fwd !== 0 || strafe !== 0) {
        this.glide = null;
        const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 4.4 : 2.75;
        this._forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this._rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        this._moveVec
          .set(0, 0, 0)
          .addScaledVector(this._forwardVec, fwd)
          .addScaledVector(this._rightVec, strafe)
          .normalize()
          .multiplyScalar(speed * safeDt);
        const [nx, nz] = this.clampMove(this.pos.x + this._moveVec.x, this.pos.z + this._moveVec.z);
        this.pos.x = nx;
        this.pos.z = nz;
        moved = true;
      } else if (this.glide) {
        this.glide.t += safeDt;
        const raw = Math.min(1, this.glide.t / this.glide.dur);
        const e = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        this.pos.lerpVectors(this.glide.startPos, this.glide.endPos, e);
        if (this.glide.hasLook) {
          let dy = ((this.glide.endYaw - this.glide.startYaw + Math.PI) % (2 * Math.PI)) - Math.PI;
          if (dy < -Math.PI) dy += 2 * Math.PI;
          this.targetYaw = this.glide.startYaw + dy * e;
          this.targetPitch = THREE.MathUtils.lerp(this.glide.startPitch, this.glide.endPitch, e);
        }
        moved = true;
        if (raw >= 1) this.glide = null;
      }

      const stepDelta = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
      if (moved && stepDelta > 0.001) {
        this.strideDist += stepDelta;
        this.bobPhase += stepDelta * 3.1;
        if (this.strideDist >= 0.72) {
          this.strideDist = 0;
          if (this.onFootstep) this.onFootstep(this.pos);
        }
      }
    } else {
      const sAlpha = 1 - Math.exp(-8 * safeDt);
      this.dhSpherical.theta += (this.dhTargetSpherical.theta - this.dhSpherical.theta) * sAlpha;
      this.dhSpherical.phi += (this.dhTargetSpherical.phi - this.dhSpherical.phi) * sAlpha;
      this.dhSpherical.radius += (this.dhTargetSpherical.radius - this.dhSpherical.radius) * sAlpha;
    }

    this._applyPose();
    this.updateReticle(time, suppressReticle);
  }

  _applyPose() {
    const bobY = Math.sin(this.bobPhase * 2.0) * 0.012 * (this.mode === 'walk' ? 1 : 0);
    this._eyePos.set(this.pos.x, EYE_Y + bobY, this.pos.z);
    this._lookDir.set(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this._lookTarget.copy(this._eyePos).add(this._lookDir);
    this._walkQuat.setFromRotationMatrix(
      this._lookMat.lookAt(this._eyePos, this._lookTarget, this._upVec)
    );

    if (this.dhBlend < 0.001) {
      this.camera.position.copy(this._eyePos);
      this.camera.quaternion.copy(this._walkQuat);
      if (Math.abs(this.camera.fov - 54) > 0.05) {
        this.camera.fov = 54;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    this._dhOff.setFromSpherical(this.dhSpherical);
    this._dhPos.copy(this.dhTarget).add(this._dhOff);
    this._dhQuat.setFromRotationMatrix(
      this._lookMat.lookAt(this._dhPos, this.dhTarget, this._upVec)
    );

    const b = this.dhBlend * this.dhBlend * (3 - 2 * this.dhBlend);
    this.camera.position.lerpVectors(this._eyePos, this._dhPos, b);
    this.camera.quaternion.slerpQuaternions(this._walkQuat, this._dhQuat, b);
    const fov = THREE.MathUtils.lerp(54, 38, b);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
