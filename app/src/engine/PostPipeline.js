import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';

/**
 * HDR Post-Processing Pipeline:
 * N8AOPass (with autoRenderBeauty=true and gammaCorrection=false so OutputPass handles AgX + sRGB once!)
 * -> Subtle Architectural Bloom -> OutputPass (AgXToneMapping + sRGB)
 */
export class PostPipeline {
  constructor(renderer, scene, camera, width, height) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.enabled = true;
    this.quality = 'balanced';
    this.useComposer = true;

    try {
      const target = new THREE.WebGLRenderTarget(this.width, this.height, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      this.composer = new EffectComposer(renderer, target);
      this.composer.setPixelRatio(renderer.getPixelRatio());
      this.composer.setSize(this.width, this.height);

      // N8AOPass renders the beauty scene internally (autoRenderBeauty = true by default)
      // Setting gammaCorrection = false prevents double-gamma washed-out blacks before OutputPass!
      this.n8aoPass = new N8AOPass(scene, camera, this.width, this.height);
      this.n8aoPass.configuration.gammaCorrection = false;
      this.n8aoPass.configuration.aoRadius = 0.85;
      this.n8aoPass.configuration.distanceFalloff = 1.25;
      this.n8aoPass.configuration.intensity = 2.6;
      this.n8aoPass.configuration.aoSamples = 8;
      this.n8aoPass.configuration.denoiseSamples = 4;
      this.n8aoPass.configuration.denoiseRadius = 6;
      this.n8aoPass.configuration.halfRes = true;
      this.n8aoPass.configuration.depthAwareUpsampling = true;
      this.n8aoPass.configuration.color = new THREE.Color(0x0c0907);
      this.composer.addPass(this.n8aoPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.22,
        0.55,
        1.15
      );
      this.composer.addPass(this.bloomPass);

      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
    } catch (err) {
      console.warn('[PostPipeline] Falling back to direct WebGL render:', err);
      this.enabled = false;
      this.useComposer = false;
    }
  }

  setQuality(tier) {
    this.quality = tier;
    if (!this.enabled) return;
    if (tier === 'performance') {
      this.useComposer = false;
      return;
    }
    this.useComposer = true;
    if (tier === 'ultra') {
      if (this.n8aoPass) {
        this.n8aoPass.configuration.aoSamples = 12;
        this.n8aoPass.configuration.denoiseSamples = 6;
        this.n8aoPass.configuration.halfRes = true;
      }
      if (this.bloomPass) this.bloomPass.enabled = true;
    } else {
      if (this.n8aoPass) {
        this.n8aoPass.configuration.aoSamples = 8;
        this.n8aoPass.configuration.denoiseSamples = 4;
        this.n8aoPass.configuration.halfRes = true;
      }
      if (this.bloomPass) this.bloomPass.enabled = true;
    }
  }

  setPixelRatio(dpr) {
    if (!this.enabled || !this.composer) return;
    this.composer.setPixelRatio(dpr);
    this.setSize(this.width, this.height);
  }

  setSize(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    if (!this.enabled || !this.composer) return;
    this.composer.setSize(this.width, this.height);
    if (this.n8aoPass) this.n8aoPass.setSize(this.width, this.height);
    if (this.bloomPass) this.bloomPass.setSize(this.width, this.height);
  }

  render() {
    if (this.enabled && this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
