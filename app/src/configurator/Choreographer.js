import * as THREE from 'three';
import { MATERIALS, SLOT_OPTIONS, WHOLE_PRESETS } from '../configurator/Catalog.js';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutBack(t) {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * Coordinates all architectural transformation animations:
 *  - Organic 3D wave transitions on floors, walls, countertops & cabinetry
 *  - Architectural materialization + spring settle + contact shadow fade for furniture
 *  - Ceiling pendant vertical descent/retraction
 *  - Kinetic wood slat cascades & motorized curtain glides
 *  - 3-Mood Cycles lightmap + HDRI + sun crossfades
 *  - Whole-Villa 360° Master Wave triggered from Portal Mirror
 */
export class Choreographer {
  constructor({ state, loader, renderer, dynamics, audio }) {
    this.state = state;
    this.loader = loader;
    this.renderer = renderer;
    this.dynamics = dynamics;
    this.audio = audio;

    this.surfaceWaves = new Map(); // slot -> animState
    this.furnitureSwaps = new Map(); // anchorName -> animState

    // Mood crossfade weights
    const initMood = state.mood;
    this.moodWeights = {
      morning: initMood === 'morning' ? 1 : 0,
      golden: initMood === 'golden' ? 1 : 0,
      night: initMood === 'night' ? 1 : 0,
    };
    this.moodAnim = null;

    // Dollhouse roof cutaway state
    this.roofOpen = false;
    this.roofBlend = 0;

    // Scheduled triggers (used by 360° Master Wave)
    this.pendingActions = [];

    // Mirror pass snapshot stack (for zero-alloc temporary portal rendering)
    this._savedSnapshot = null;
  }

  _applyMatToUniforms(uniforms, spec, texSet, target = 'A') {
    const s = target;
    uniforms[`uMap${s}`].value = texSet.diff;
    uniforms[`uNor${s}`].value = texSet.nor;
    uniforms[`uArm${s}`].value = texSet.arm;
    uniforms[`uTint${s}`].value.set(spec.tint || '#ffffff');
    uniforms[`uRepeat${s}`].value = spec.repeat ?? 0.5;
    uniforms[`uRough${s}`].value = spec.roughness ?? 0.75;
    uniforms[`uMetal${s}`].value = spec.metalness ?? 0.0;
    uniforms[`uClearcoat${s}`].value = spec.clearcoat ?? 0.08;
    const t = spec.tile || [0, 0, 0, 0];
    const r = spec.relief || [0.12, 0.16, 0.5, 0.08];
    if (uniforms[`uTile${s}`]) uniforms[`uTile${s}`].value.set(t[0], t[1], t[2], t[3]);
    if (uniforms[`uRelief${s}`]) uniforms[`uRelief${s}`].value.set(r[0], r[1], r[2], r[3]);
  }

  async transitionSurface(slot, targetMatId, originVec3 = new THREE.Vector3(0, 0, 0), duration = 1.35) {
    const mats = this.loader.slotMaterials[slot];
    const spec = MATERIALS[targetMatId];
    if (!mats || !spec) return;

    const texSet = await this.loader.getTextureSet(spec.tex);

    // If an active wave was running on this slot, snap previous target B into A cleanly first
    if (this.surfaceWaves.has(slot)) {
      const prev = this.surfaceWaves.get(slot);
      for (const m of mats) {
        const u = m.userData.auraUniforms;
        this._applyMatToUniforms(u, prev.targetSpec, prev.targetTex, 'A');
        u.uWaveActive.value = 0.0;
      }
    }

    const waveMode = SLOT_OPTIONS[slot]?.waveMode ?? 0;
    const maxRadius = waveMode === 1 ? 6.5 : waveMode === 2 ? 10.5 : 29.0;

    for (const m of mats) {
      const u = m.userData.auraUniforms;
      this._applyMatToUniforms(u, spec, texSet, 'B');
      u.uWaveOrigin.value.copy(originVec3);
      u.uWaveMode.value = waveMode;
      u.uWaveProgress.value = 0.0;
      u.uWaveRadius.value = -0.6;
      u.uWaveActive.value = 1.0;
    }

    this.surfaceWaves.set(slot, {
      mats,
      targetSpec: spec,
      targetTex: texSet,
      t: 0,
      dur: duration,
      maxRadius,
    });
  }

  async transitionFurniture(slot, targetVarId) {
    const cfg = SLOT_OPTIONS[slot];
    if (!cfg) return;
    const anchors = cfg.anchors || [cfg.anchor];

    // Ensure target furniture variants are downloaded/loaded on demand
    await Promise.all(
      anchors.map((a) => this.loader.ensureFurnitureVariant(a, targetVarId, false))
    );

    for (const anchor of anchors) {
      const variants = this.loader.furniture[anchor];
      if (!variants) continue;
      const incoming = variants[targetVarId];
      if (!incoming) continue;

      // Cancel any prior active swap on this anchor cleanly
      if (this.furnitureSwaps.has(anchor)) {
        const oldSwap = this.furnitureSwaps.get(anchor);
        for (const v of Object.values(variants)) {
          v.visible = v === oldSwap.incoming;
          this._resetFurnitureVisual(v);
        }
      }

      const outgoing = Object.values(variants).find((v) => v.visible && v !== incoming) || null;
      if (!outgoing && incoming.visible) continue;

      incoming.visible = true;
      this._setFurnitureDissolve(incoming, 0.96, 0.0);
      this.furnitureSwaps.set(anchor, {
        outgoing,
        incoming,
        t: 0,
        dur: 0.95,
        isCeiling: Boolean(incoming.userData.isCeiling),
      });
    }
    this.renderer.markShadowsDirty();
  }

  _setFurnitureDissolve(group, dissolve, shadowAlpha) {
    const mats = group.userData.dissolveMats || [];
    for (const m of mats) {
      if (m.userData.dissolveUniforms) {
        m.userData.dissolveUniforms.uDissolve.value = dissolve;
      }
    }
    if (group.userData.shadowMesh) {
      group.userData.shadowMesh.material.opacity = shadowAlpha * 0.78;
    }
  }

  _resetFurnitureVisual(group) {
    group.position.y = group.userData.baseY;
    this._setFurnitureDissolve(group, 0.0, 1.0);
  }

  transitionMood(targetMood, duration = 1.85) {
    const target = {
      morning: targetMood === 'morning' ? 1 : 0,
      golden: targetMood === 'golden' ? 1 : 0,
      night: targetMood === 'night' ? 1 : 0,
    };
    this.moodAnim = {
      from: { ...this.moodWeights },
      to: target,
      t: 0,
      dur: duration,
    };
  }

  async selectOption(slot, value, originVec3) {
    const changed = this.state.setSlot(slot, value);
    if (!changed) return;

    const cfg = SLOT_OPTIONS[slot];
    if (!cfg) return;

    if (this.audio) this.audio.playTransitionSwell(cfg.type === 'surface' ? 'wave' : 'furniture');

    if (cfg.type === 'surface') {
      await this.transitionSurface(slot, value, originVec3, 1.35);
      if (slot === 'floor_main') {
        const rugHex = value === 'slate' ? '#524E48' : value === 'herringbone' || value === 'oak_planks' ? '#EAE3D6' : '#DFD5C6';
        this.loader.setRugTint(rugHex);
      }
    } else if (cfg.type === 'furniture' || cfg.type === 'furniture_group') {
      await this.transitionFurniture(slot, value);
    } else if (cfg.type === 'slats') {
      const opt = cfg.options.find((o) => o.id === value);
      if (opt) await this.dynamics.setSlatStyle(opt);
    } else if (cfg.type === 'curtains') {
      const opt = cfg.options.find((o) => o.id === value);
      if (opt) this.dynamics.setCurtainsTarget(opt.value);
    }
  }

  async selectMood(moodId) {
    if (!this.state.setMood(moodId)) return;
    if (this.audio) this.audio.playTransitionSwell('mood');
    await Promise.all([
      this.loader.loadMoodLightmaps(moodId),
      this.renderer.ensureHdriLoaded(moodId),
    ]);
    this.transitionMood(moodId, 1.85);
    this.renderer.markShadowsDirty();
  }

  async triggerWholePreset(presetId, originVec3 = new THREE.Vector3(-4.25, 1.48, -5.8), immediate = false) {
    const preset = WHOLE_PRESETS[presetId];
    if (!preset) return;
    if (!immediate && this.audio) this.audio.playTransitionSwell('master');

    const prevSlots = { ...this.state.slots };
    this.state.applyPreset(presetId);

    // Ensure mood lightmap & HDRI + textures + variants are ready
    const prepPromises = [
      this.loader.loadMoodLightmaps(preset.mood),
      this.renderer.ensureHdriLoaded(preset.mood),
    ];
    for (const [slot, cfg] of Object.entries(SLOT_OPTIONS)) {
      const val = preset.slots[slot];
      if (cfg.type === 'surface' && MATERIALS[val]?.tex) {
        prepPromises.push(this.loader.getTextureSet(MATERIALS[val].tex));
      } else if (cfg.type === 'furniture' || cfg.type === 'furniture_group') {
        const anchors = cfg.anchors || [cfg.anchor];
        for (const a of anchors) {
          prepPromises.push(this.loader.ensureFurnitureVariant(a, val, false));
        }
      }
    }
    if (immediate) {
      await Promise.all(prepPromises);
    } else {
      // Wait only for mood assets & surfaces while furniture continues loading cleanly
      await Promise.all(prepPromises.slice(0, 2));
    }

    if (preset.rugTint) {
      this.loader.setRugTint(preset.rugTint);
    }

    // 1. Unified 360° Master Wave across ALL architectural surfaces from originVec3!
    const masterDur = immediate ? 0.01 : 2.25;
    for (const [slot, cfg] of Object.entries(SLOT_OPTIONS)) {
      if (cfg.type === 'surface') {
        const val = preset.slots[slot];
        if (val !== prevSlots[slot]) {
          // Force uniform radial 360° wave across whole villa from origin!
          this.transitionSurface(slot, val, originVec3, masterDur);
        }
      }
    }

    // 2. Schedule furniture swaps & dynamic slats right as the 25m Master Wave crosses their 3D location!
    this.pendingActions = [];
    const anchors = this.loader.manifest.furniture_anchors;
    for (const [slot, cfg] of Object.entries(SLOT_OPTIONS)) {
      const val = preset.slots[slot];
      if (val === prevSlots[slot]) continue;

      if (cfg.type === 'furniture' || cfg.type === 'furniture_group') {
        if (immediate) {
          await this.transitionFurniture(slot, val);
          this.furnitureSwaps.clear();
          const aNames = cfg.anchors || [cfg.anchor];
          for (const an of aNames) {
            for (const [vid, grp] of Object.entries(this.loader.furniture[an] || {})) {
              grp.visible = vid === val;
              this._resetFurnitureVisual(grp);
            }
          }
        } else {
          const anchorName = cfg.anchors ? cfg.anchors[0] : cfg.anchor;
          const pos = anchors[anchorName]?.pos || [0, 0, 0];
          const dist = originVec3.distanceTo(new THREE.Vector3(...pos));
          const delay = THREE.MathUtils.clamp((dist / 22.0) * 1.45, 0.05, 1.55);
          this.pendingActions.push({ delay, fn: () => this.transitionFurniture(slot, val) });
        }
      } else if (cfg.type === 'slats') {
        const opt = cfg.options.find((o) => o.id === val);
        const delay = immediate ? 0 : 0.85;
        if (opt) {
          if (immediate) await this.dynamics.setSlatStyle(opt);
          else this.pendingActions.push({ delay, fn: () => this.dynamics.setSlatStyle(opt) });
        }
      } else if (cfg.type === 'curtains') {
        const opt = cfg.options.find((o) => o.id === val);
        if (opt) this.dynamics.setCurtainsTarget(opt.value);
      }
    }

    // 3. Crossfade lighting mood smoothly with the Master Wave
    this.transitionMood(preset.mood, immediate ? 0.01 : 2.1);
    if (immediate) {
      this.update(0.05, 0);
    }
    this.renderer.markShadowsDirty();
  }

  setDollhouseRoof(open) {
    this.roofOpen = open;
  }

  /**
   * Zero-allocation temporary state switch used strictly during Portal Mirror render pass!
   */
  beginMirrorPresetPass(presetId, time) {
    const preset = WHOLE_PRESETS[presetId];
    if (!preset) return;

    // Save current active surface A uniforms, furniture visibility, & mood weights
    const savedSurface = [];
    for (const [slot, mats] of Object.entries(this.loader.slotMaterials)) {
      const currId = this.state.slots[slot];
      const currSpec = MATERIALS[currId];
      const targetId = preset.slots[slot];
      const targetSpec = MATERIALS[targetId];
      const targetTex = this.loader.texResolved.get(targetSpec?.tex);
      if (!currSpec || !targetSpec || !targetTex) continue;
      for (const m of mats) {
        const u = m.userData.auraUniforms;
        savedSurface.push({
          u,
          map: u.uMapA.value,
          nor: u.uNorA.value,
          arm: u.uArmA.value,
          tint: u.uTintA.value.clone(),
          repeat: u.uRepeatA.value,
          rough: u.uRoughA.value,
          metal: u.uMetalA.value,
          coat: u.uClearcoatA.value,
          tile: u.uTileA.value.clone(),
          relief: u.uReliefA.value.clone(),
          wave: u.uWaveActive.value,
        });
        this._applyMatToUniforms(u, targetSpec, targetTex, 'A');
        u.uWaveActive.value = 0.0;
      }
    }

    const savedFurn = [];
    for (const [anchor, variants] of Object.entries(this.loader.furniture)) {
      const slotKey = anchor.startsWith('pendant_') ? 'pendants' : anchor;
      const targetVar = preset.slots[slotKey];
      if (!variants[targetVar]) continue;
      for (const [vid, grp] of Object.entries(variants)) {
        savedFurn.push({ grp, visible: grp.visible });
        grp.visible = vid === targetVar;
      }
    }

    const savedRugs = this.loader.rugMaterials.map((mat) => ({
      mat,
      tint: mat.userData.auraUniforms?.uTintA?.value?.getHex(),
    }));
    if (preset.rugTint) {
      this.loader.setRugTint(preset.rugTint);
    }

    const savedMood = { ...this.moodWeights };
    const portalMoodWeights = {
      morning: preset.mood === 'morning' ? 1 : 0,
      golden: preset.mood === 'golden' ? 1 : 0,
      night: preset.mood === 'night' ? 1 : 0,
    };
    this.renderer.applyMoodMix(portalMoodWeights, time);
    this.loader.setMoodUniforms(portalMoodWeights, time, this.renderer.sunLight.position);

    this._savedSnapshot = { savedSurface, savedFurn, savedRugs, savedMood, time };
  }

  endMirrorPresetPass() {
    const snap = this._savedSnapshot;
    if (!snap) return;
    this._savedSnapshot = null;

    for (const s of snap.savedSurface) {
      s.u.uMapA.value = s.map;
      s.u.uNorA.value = s.nor;
      s.u.uArmA.value = s.arm;
      s.u.uTintA.value.copy(s.tint);
      s.u.uRepeatA.value = s.repeat;
      s.u.uRoughA.value = s.rough;
      s.u.uMetalA.value = s.metal;
      s.u.uClearcoatA.value = s.coat;
      s.u.uTileA.value.copy(s.tile);
      s.u.uReliefA.value.copy(s.relief);
      s.u.uWaveActive.value = s.wave;
    }
    for (const f of snap.savedFurn) {
      f.grp.visible = f.visible;
    }
    for (const r of snap.savedRugs || []) {
      if (r.tint !== undefined && r.mat.userData.auraUniforms?.uTintA) {
        r.mat.userData.auraUniforms.uTintA.value.setHex(r.tint);
      }
    }
    this.renderer.applyMoodMix(snap.savedMood, snap.time);
    this.loader.setMoodUniforms(snap.savedMood, snap.time, this.renderer.sunLight.position);
  }

  update(dt, time) {
    // 1. Process Master Wave staggered queue
    for (let i = this.pendingActions.length - 1; i >= 0; i--) {
      this.pendingActions[i].delay -= dt;
      if (this.pendingActions[i].delay <= 0) {
        const fn = this.pendingActions[i].fn;
        this.pendingActions.splice(i, 1);
        fn();
      }
    }

    // 2. Surface wave shaders
    for (const [slot, anim] of this.surfaceWaves.entries()) {
      anim.t += dt;
      const raw = Math.min(1, anim.t / anim.dur);
      const ease = easeOutCubic(raw);
      const rad = THREE.MathUtils.lerp(-0.6, anim.maxRadius, ease);

      for (const m of anim.mats) {
        const u = m.userData.auraUniforms;
        u.uWaveProgress.value = raw;
        u.uWaveRadius.value = rad;
      }

      if (raw >= 1) {
        for (const m of anim.mats) {
          const u = m.userData.auraUniforms;
          this._applyMatToUniforms(u, anim.targetSpec, anim.targetTex, 'A');
          u.uWaveActive.value = 0.0;
          u.uWaveProgress.value = 0.0;
        }
        this.surfaceWaves.delete(slot);
      }
    }

    // 3. Furniture materialization + spring settle
    for (const [anchor, anim] of this.furnitureSwaps.entries()) {
      anim.t += dt;
      const raw = Math.min(1, anim.t / anim.dur);

      if (anim.outgoing) {
        const outT = THREE.MathUtils.clamp(raw / 0.48, 0, 1);
        const outEase = easeInOutCubic(outT);
        const lift = anim.isCeiling ? 0.38 * outEase : 0.16 * outEase;
        anim.outgoing.position.y = anim.outgoing.userData.baseY + lift;
        this._setFurnitureDissolve(anim.outgoing, outEase, 1.0 - outEase);
        if (outT >= 1) {
          anim.outgoing.visible = false;
          this._resetFurnitureVisual(anim.outgoing);
          anim.outgoing = null;
        }
      }

      if (anim.incoming) {
        const inT = THREE.MathUtils.clamp((raw - 0.16) / 0.84, 0, 1);
        const spring = inT > 0 ? easeOutBack(inT) : 0;
        const offset = anim.isCeiling ? (1 - spring) * 0.44 : -(1 - spring) * 0.18;
        anim.incoming.position.y = anim.incoming.userData.baseY + offset;
        const diss = 1.0 - easeOutCubic(inT);
        this._setFurnitureDissolve(anim.incoming, diss, easeOutCubic(inT));
      }

      if (raw >= 1) {
        this._resetFurnitureVisual(anim.incoming);
        this.furnitureSwaps.delete(anchor);
      }
    }

    // 4. Mood crossfade
    if (this.moodAnim) {
      this.moodAnim.t += dt;
      const raw = Math.min(1, this.moodAnim.t / this.moodAnim.dur);
      const e = easeInOutCubic(raw);
      this.moodWeights.morning = THREE.MathUtils.lerp(this.moodAnim.from.morning, this.moodAnim.to.morning, e);
      this.moodWeights.golden = THREE.MathUtils.lerp(this.moodAnim.from.golden, this.moodAnim.to.golden, e);
      this.moodWeights.night = THREE.MathUtils.lerp(this.moodAnim.from.night, this.moodAnim.to.night, e);
      if (raw >= 1) {
        this.moodWeights = { ...this.moodAnim.to };
        this.moodAnim = null;
      }
    }

    // 5. Roof AND dropped ceiling soffit cutaway lift & dissolve for Dollhouse mode!
    const roofTarget = this.roofOpen ? 1 : 0;
    const roofChanging = Math.abs(roofTarget - this.roofBlend) > 0.002;
    this.roofBlend += (roofTarget - this.roofBlend) * (1 - Math.exp(-5.0 * dt));
    if (this.loader.roofGroup) {
      this.loader.roofGroup.position.y = this.roofBlend * 2.8;
      this.loader.roofGroup.visible = this.roofBlend < 0.94;
      for (const m of this.loader.roofMaterials) {
        if (m.userData.dissolveUniforms) {
          m.userData.dissolveUniforms.uDissolve.value = Math.min(1.0, this.roofBlend * 1.15);
        }
      }
    }
    for (const cm of this.loader.ceilingMeshes) {
      cm.position.y = (cm.userData.baseY || 0) + this.roofBlend * 2.8;
      cm.visible = this.roofBlend < 0.35;
    }

    // 6. Push lighting mood weights to GPU & Renderer
    this.renderer.applyMoodMix(this.moodWeights, time);
    this.loader.setMoodUniforms(this.moodWeights, time, this.renderer.sunLight.position);
    this.dynamics.update(dt, time, this.moodWeights);

    // 7. Re-render directional shadow map ONLY when lights, furniture, roof, slats, or curtains move
    if (
      this.moodAnim !== null ||
      this.furnitureSwaps.size > 0 ||
      roofChanging ||
      this.dynamics.isAnimatingShadow()
    ) {
      this.renderer.markShadowsDirty();
    }
  }
}
