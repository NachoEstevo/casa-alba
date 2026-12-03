import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

const PortalMirrorShader = {
  name: 'AuraPortalMirrorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uPortalArmed: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUvProj;
    varying vec2 vPlaneUv;
    void main() {
      vPlaneUv = uv;
      vUvProj = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uPortalArmed;
    varying vec4 vUvProj;
    varying vec2 vPlaneUv;

    void main() {
      vec4 base = texture2DProj(tDiffuse, vUvProj);
      vec3 refl = base.rgb * color;

      // Subtle beveled edge & animated champagne shimmer when Portal Preview is armed
      vec2 edgeD = min(vPlaneUv, 1.0 - vPlaneUv);
      float minEdge = min(edgeD.x, edgeD.y);
      float rim = smoothstep(0.032, 0.0, minEdge);
      float wave = 0.65 + 0.35 * sin(vPlaneUv.y * 10.0 - uTime * 2.4 + vPlaneUv.x * 6.0);
      vec3 portalGlow = vec3(1.15, 0.92, 0.56) * rim * wave * uPortalArmed * 0.85;

      gl_FragColor = vec4(refl + portalGlow, 1.0);
    }
  `,
};

/**
 * Full-height Hall Portal Mirror (homenaje a @smallfly):
 * Renders real-time reflected 1:1 perspective of an alternate Whole Preset inside the mirror plane.
 */
export class PortalMirror {
  constructor(scene, manifest, { onBeforeMirrorPass, onAfterMirrorPass, onActivatePortal } = {}) {
    this.scene = scene;
    this.manifest = manifest;
    this.onBeforeMirrorPass = onBeforeMirrorPass;
    this.onAfterMirrorPass = onAfterMirrorPass;
    this.onActivatePortal = onActivatePortal;

    const cfg = manifest.portal_mirror;
    this.center = new THREE.Vector3(...cfg.center);
    this.normal = new THREE.Vector3(...cfg.normal).normalize();
    this.triggeredCooldown = 0;

    // Pre-allocated scratch vectors for zero-GC culling
    this._toCam = new THREE.Vector3();
    this._camForward = new THREE.Vector3();
    this._toMirror = new THREE.Vector3();
    this._frameCounter = 0;
    this._needsRefresh = true;

    const geo = new THREE.PlaneGeometry(cfg.width, cfg.height);
    this.reflector = new Reflector(geo, {
      textureWidth: 512,
      textureHeight: 512,
      clipBias: 0.003,
      color: 0xf4f0e8,
      multisample: 0,
      shader: PortalMirrorShader,
    });

    this.reflector.position.copy(this.center);
    // Align plane +Z normal to mirror normal (+X)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.normal);
    this.reflector.quaternion.copy(q);
    this.reflector.name = 'portal_mirror_plane';
    this.scene.add(this.reflector);

    // Wrap Reflector's internal onBeforeRender so we can render the alternate preset cleanly!
    const origBeforeRender = this.reflector.onBeforeRender;
    let isRenderingMirror = false;

    this.reflector.onBeforeRender = (renderer, scn, cam) => {
      if (isRenderingMirror || scn.overrideMaterial) return;
      if (cam.position.x > 4.6 || cam.position.z > 1.4) return;
      if (cam.position.distanceToSquared(this.center) > 144.0) return;

      // Skip if camera is behind mirror plane
      this._toCam.subVectors(cam.position, this.center);
      if (this._toCam.dot(this.normal) <= 0.05) return;

      // Skip if camera is facing away from the mirror plane
      cam.getWorldDirection(this._camForward);
      this._toMirror.copy(this._toCam).negate().normalize();
      if (this._camForward.dot(this._toMirror) < 0.12) return;

      if (!this._needsRefresh && this._frameCounter++ % 2 !== 0) return;
      this._needsRefresh = false;

      isRenderingMirror = true;
      try {
        if (this.onBeforeMirrorPass) this.onBeforeMirrorPass();
        origBeforeRender.call(this.reflector, renderer, scn, cam);
      } finally {
        if (this.onAfterMirrorPass) this.onAfterMirrorPass();
        isRenderingMirror = false;
      }
    };
  }

  invalidate() {
    this._needsRefresh = true;
  }

  setResolution(px) {
    const rt = this.reflector?.getRenderTarget?.();
    if (rt) {
      rt.setSize(px, px);
      this._needsRefresh = true;
    }
  }

  getMesh() {
    return this.reflector;
  }

  triggerPortal() {
    if (this.onActivatePortal) {
      this.onActivatePortal(this.center.clone());
    }
  }

  update(dt, time, cameraPos, portalArmed = true) {
    this.reflector.material.uniforms.uTime.value = time;
    this.reflector.material.uniforms.uPortalArmed.value = portalArmed ? 1.0 : 0.15;

    if (this.triggeredCooldown > 0) {
      this.triggeredCooldown = Math.max(0, this.triggeredCooldown - dt);
      return;
    }

    // Walking right up to the Portal Mirror (<0.85m in front of it) automatically triggers the 360° wave!
    if (portalArmed && cameraPos) {
      const dx = cameraPos.x - this.center.x;
      const dz = Math.abs(cameraPos.z - this.center.z);
      if (dx > 0.0 && dx < 0.85 && dz < 1.05) {
        this.triggeredCooldown = 4.0;
        this.triggerPortal();
      }
    }
  }
}
