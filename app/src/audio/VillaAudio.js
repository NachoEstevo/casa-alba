import { MATERIALS } from '../configurator/Catalog.js';

/**
 * Pure Web Audio API spatial soundscape:
 *  - Material-aware footsteps (wood hollow thud vs stone crisp mineral tap)
 *  - Subtle harmonic acoustic swells for surface waves, furniture swaps & Master Wave
 *  - Gentle distance-attenuated Mediterranean breeze & pool water ambience near terrace
 */
export class VillaAudio {
  constructor(state, manifest) {
    this.state = state;
    this.manifest = manifest;
    this.ctx = null;
    this.masterGain = null;
    this.breezeGain = null;
    this.muted = false;
    this.unlocked = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Shared 2s white-noise buffer for footsteps & Mediterranean sea breeze
      const sr = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Continuous filtered breeze/water ambience bed
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;
      bp.Q.value = 0.7;

      this.breezeGain = this.ctx.createGain();
      this.breezeGain.gain.value = 0.02;

      src.connect(bp);
      bp.connect(this.breezeGain);
      this.breezeGain.connect(this.masterGain);
      src.start();

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  playFootstep(pos) {
    if (!this.unlocked || this.muted || !this.ctx) return;

    // Determine acoustic material under foot (bath vs main floor vs wood deck)
    let acoustic = MATERIALS[this.state.slots.floor_main]?.acoustic || 'stone';
    if (pos.z > 1.05) {
      acoustic = 'wood'; // Terrace timber deck (Three.js +Z = South)
    } else if (pos.x < -4.4 && pos.z < -4.0) {
      acoustic = 'stone'; // Bath stone
    }

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (acoustic === 'wood') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118 + Math.random() * 14, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    }
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playTransitionSwell(kind = 'wave') {
    if (!this.unlocked || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Delicate architectural glass-chime chord
    const freqs =
      kind === 'master'
        ? [293.66, 440.0, 587.33, 880.0]
        : kind === 'mood'
        ? [329.63, 493.88, 659.25]
        : [392.0, 587.33];

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.05);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.05);
      gain.gain.linearRampToValueAtTime(kind === 'master' ? 0.045 : 0.032, now + idx * 0.05 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + (kind === 'master' ? 1.5 : 0.75));
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 1.6);
    });
  }

  updateSpatialAmbience(camPos) {
    if (!this.unlocked || !this.breezeGain || !this.ctx) return;
    // Breeze & pool water become gently louder near South terrace (z > 0.5)
    const outdoorMix = Math.min(1, Math.max(0, (camPos.z + 2.0) / 5.5));
    const target = 0.012 + outdoorMix * 0.048;
    this.breezeGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }
}
