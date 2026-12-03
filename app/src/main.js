import * as THREE from 'three';
import './style.css';
import { SLOT_OPTIONS, WHOLE_PRESETS } from './configurator/Catalog.js';
import { StateStore } from './configurator/StateStore.js';
import { Choreographer } from './configurator/Choreographer.js';
import { VillaRenderer } from './engine/Renderer.js';
import { PostPipeline } from './engine/PostPipeline.js';
import { CameraController } from './engine/CameraController.js';
import { VillaLoader } from './world/VillaLoader.js';
import { DynamicElements } from './world/DynamicElements.js';
import { PortalMirror } from './world/PortalMirror.js';
import { SpatialPins } from './diegetic/SpatialPins.js';
import { FloatingSwatchArc } from './diegetic/FloatingSwatchArc.js';
import { StyleTotems } from './diegetic/StyleTotems.js';
import { WallDimmer } from './diegetic/WallDimmer.js';
import { ScaleModelPedestal } from './diegetic/ScaleModelPedestal.js';
import { VillaAudio } from './audio/VillaAudio.js';

const MOOD_CYCLE = ['morning', 'golden', 'night'];

const QUALITY_PROFILES = {
  ultra: {
    dprCap: 2.0,
    mirrorPx: 768,
    bathMirrorPx: 512,
    anisotropy: 8,
  },
  balanced: {
    dprCap: 1.5,
    mirrorPx: 512,
    bathMirrorPx: 384,
    anisotropy: 4,
  },
  performance: {
    dprCap: 1.0,
    mirrorPx: 384,
    bathMirrorPx: 256,
    anisotropy: 2,
  },
};

async function boot() {
  const bootT0 = performance.now();
  const qp = new URLSearchParams(window.location.search);
  const qPreset = qp.get('preset');
  const initialPresetId = qPreset && WHOLE_PRESETS[qPreset] ? qPreset : 'mediterraneo';
  const qQuality = qp.get('quality');
  let activeQuality = QUALITY_PROFILES[qQuality] ? qQuality : 'balanced';

  const appEl = document.getElementById('app');
  const canvas = document.getElementById('villa-canvas');
  const aimDot = document.getElementById('aim-dot');
  const veil = document.getElementById('loading-veil');
  const progressBar = document.getElementById('loading-progress');
  const statusEl = document.getElementById('loading-status');
  const hintsEl = document.getElementById('micro-hints');
  const audioBtn = document.getElementById('audio-toggle');
  const entryMenuEl = document.getElementById('entry-menu');
  const menuReopenBtn = document.getElementById('menu-reopen-btn');
  const btnEnterVilla = document.getElementById('btn-enter-villa');
  const btnEnterDollhouse = document.getElementById('btn-enter-dollhouse');
  const btnExitDollhouse = document.getElementById('btn-exit-dollhouse');
  const hudKeysEl = document.getElementById('hud-keys');
  const keyMoodBtn = document.getElementById('key-mood');
  const keyPinsBtn = document.getElementById('key-pins');
  const keyPinsLabel = document.getElementById('key-pins-label');
  const hudButtons = [menuReopenBtn, audioBtn, hudKeysEl].filter(Boolean);

  const setProgress = (pct, text) => {
    if (progressBar) progressBar.style.width = `${Math.round(pct * 100)}%`;
    if (statusEl && text) statusEl.textContent = text;
  };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 350);

  const state = new StateStore();
  if (initialPresetId !== 'mediterraneo') {
    state.applyPreset(initialPresetId);
    state.setPortalPreset('mediterraneo');
  }

  const loader = new VillaLoader(scene, null);

  setProgress(0.05, 'Cargando plano arquitectónico…');
  const manifest = await loader.loadManifest();

  const villaRenderer = new VillaRenderer(canvas, scene, manifest);
  villaRenderer.setCamera(camera);
  loader.renderer = villaRenderer.renderer;

  setProgress(0.14, 'Preparando iluminación mediterránea HDRI…');
  await villaRenderer.loadInitialHDRI(WHOLE_PRESETS[initialPresetId].mood, (p) => {
    setProgress(0.14 + p * 0.10, 'Preparando iluminación mediterránea HDRI…');
  });

  await loader.loadVilla(
    (p, msg) => {
      setProgress(0.24 + p * 0.72, msg);
    },
    initialPresetId
  );

  const dynamics = new DynamicElements(scene, manifest, loader);
  await dynamics.init();
  const initSlatOpt = SLOT_OPTIONS.feature_slats?.options?.find(
    (o) => o.id === state.getSlot('feature_slats')
  );
  if (initSlatOpt && initSlatOpt.id !== 'oak') {
    await dynamics.setSlatStyle(initSlatOpt);
  }
  const initCurtainOpt = SLOT_OPTIONS.curtains?.options?.find(
    (o) => o.id === state.getSlot('curtains')
  );
  if (initCurtainOpt && initCurtainOpt.value > 0) {
    dynamics.setCurtainsTarget(initCurtainOpt.value);
    dynamics.curtainClosed = initCurtainOpt.value;
  }

  const audio = new VillaAudio(state, manifest);
  const choreographer = new Choreographer({
    state,
    loader,
    renderer: villaRenderer,
    dynamics,
    audio,
  });

  // Apply initial mood immediately before first render
  choreographer.update(0.016, 0);
  villaRenderer.markShadowsDirty();

  const camCtrl = new CameraController(camera, canvas, manifest, {
    aimDot,
    onFootstep: (pos) => audio.playFootstep(pos),
    onWalkStart: () => {
      audio.unlock();
      hideHint();
    },
    onFreeLookChange: () => {
      // Con pointer lock el cursor desaparece: el HUD se atenúa y muestra "Esc"
      const locked = document.pointerLockElement === canvas;
      for (const btn of hudButtons) btn.classList.toggle('locked', locked);
    },
  });
  camCtrl.setFloorMeshes(loader.floorMeshes);
  scene.add(camCtrl.reticleGroup);

  // Diegetic 3D Systems
  const spatialPins = new SpatialPins(scene, manifest);
  const swatchArc = new FloatingSwatchArc(scene, loader);
  const styleTotems = new StyleTotems(scene, manifest, loader, state);
  await styleTotems.init();
  const wallDimmer = new WallDimmer(scene, manifest, state);
  const scaleModel = new ScaleModelPedestal(scene, manifest, state);

  const portalMirror = new PortalMirror(scene, manifest, {
    onBeforeMirrorPass: () => {
      choreographer.beginMirrorPresetPass(state.portalPreset, clockElapsed);
    },
    onAfterMirrorPass: () => {
      choreographer.endMirrorPresetPass();
    },
    onActivatePortal: (origin) => {
      choreographer.triggerWholePreset(state.portalPreset, origin);
    },
  });

  loader.onAssetsStreamed = () => {
    portalMirror.invalidate();
    villaRenderer.markShadowsDirty();
  };

  const pipeline = new PostPipeline(
    villaRenderer.renderer,
    scene,
    camera,
    window.innerWidth,
    window.innerHeight
  );

  function applyQualityTier(tier) {
    const profile = QUALITY_PROFILES[tier] || QUALITY_PROFILES.balanced;
    activeQuality = QUALITY_PROFILES[tier] ? tier : 'balanced';
    const dpr = villaRenderer.setDprCap(profile.dprCap);
    pipeline.setPixelRatio(dpr);
    pipeline.setQuality(activeQuality);
    portalMirror.setResolution?.(profile.mirrorPx);
    loader.setBathMirrorResolution?.(profile.bathMirrorPx);
    loader.setAnisotropy?.(profile.anisotropy);
  }
  applyQualityTier(activeQuality);

  // Commercial Pre-Entry Menu state & controls
  let isMenuOpen = false;
  let hasEnteredOnce = false;
  let selectedMenuRoom = qp.get('room') || 'living';

  let hintTimer = null;
  function showHint() {
    if (!hintsEl) return;
    hintsEl.classList.remove('hidden');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideHint, 7000);
  }
  function hideHint() {
    clearTimeout(hintTimer);
    if (hintsEl) hintsEl.classList.add('hidden');
  }
  function setHudVisible(visible) {
    for (const btn of hudButtons) btn.classList.toggle('hidden', !visible);
  }

  function cycleMood() {
    const idx = MOOD_CYCLE.indexOf(state.mood);
    choreographer.selectMood(MOOD_CYCLE[(idx + 1) % MOOD_CYCLE.length]);
  }

  function togglePins() {
    state.pinsVisible = !state.pinsVisible;
    spatialPins.setVisible(state.pinsVisible && !state.dollhouseMode);
    syncKeyHints();
  }

  function syncKeyHints() {
    if (keyMoodBtn) {
      for (const el of keyMoodBtn.querySelectorAll('[data-mood]')) {
        el.classList.toggle('active', el.dataset.mood === state.mood);
      }
    }
    if (keyPinsLabel) keyPinsLabel.textContent = state.pinsVisible ? 'Ocultar opciones' : 'Mostrar opciones';
  }
  syncKeyHints();
  state.onChange(syncKeyHints);

  for (const [btn, action] of [[keyMoodBtn, cycleMood], [keyPinsBtn, togglePins]]) {
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      action();
      btn.blur();
    });
  }

  function openMenu() {
    isMenuOpen = true;
    swatchArc.close();
    spatialPins.setActivePin(null);
    toggleDollhouse(false);
    camCtrl.setAttractMode(true, selectedMenuRoom);
    spatialPins.setVisible(false);
    if (entryMenuEl) entryMenuEl.classList.remove('hidden');
    setHudVisible(false);
    hideHint();
  }

  function enterVilla(roomId = null, dollhouse = false) {
    audio.unlock();
    const targetRoom = roomId || selectedMenuRoom || 'living';
    selectedMenuRoom = targetRoom;
    const isInitialEntry = !hasEnteredOnce;
    hasEnteredOnce = true;
    isMenuOpen = false;
    if (entryMenuEl) entryMenuEl.classList.add('hidden');
    setHudVisible(true);

    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) {
      document.activeElement.blur();
    }

    if (dollhouse) {
      camCtrl.setAttractMode(false);
      toggleDollhouse(true);
      return;
    }

    spatialPins.setVisible(state.pinsVisible);
    if (isInitialEntry) showHint();
    if (isInitialEntry || roomId) {
      camCtrl.setAttractMode(false);
      const r = manifest.rooms.find((x) => x.id === targetRoom);
      if (r) camCtrl.setPoseImmediate(r.camera_eye, r.camera_look);
    } else {
      camCtrl.setAttractMode(false);
    }
    camCtrl.enableFreeLook({ requestLock: true });
  }

  if (btnEnterVilla) {
    btnEnterVilla.addEventListener('click', () => enterVilla(selectedMenuRoom, false));
  }
  if (btnEnterDollhouse) {
    btnEnterDollhouse.addEventListener('click', () => enterVilla(selectedMenuRoom, true));
  }
  if (menuReopenBtn) {
    menuReopenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openMenu();
    });
  }
  if (btnExitDollhouse) {
    btnExitDollhouse.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      toggleDollhouse(false);
      camCtrl.enableFreeLook({ requestLock: true });
    });
  }

  // Raycasting for 100% Diegetic 3D Interactions
  const raycaster = new THREE.Raycaster();
  let lastHoverCheckTime = -1;
  let lastHoverKey = '';
  let lastHoverResult = false;

  function pickDiegeticTarget() {
    raycaster.setFromCamera(camCtrl.pointerNDC, camera);
    if (swatchArc.isOpen()) {
      const slabHits = raycaster.intersectObjects(swatchArc.getHitMeshes(), false);
      if (slabHits.length > 0) return slabHits[0];
    }

    const targets = [];
    if (state.dollhouseMode) {
      targets.push(...scaleModel.getDollhouseHitMeshes());
    } else {
      targets.push(
        ...spatialPins.getHitMeshes(),
        ...styleTotems.getHitMeshes(),
        ...wallDimmer.getHitMeshes(),
        ...scaleModel.getPedestalHitMeshes(),
        portalMirror.getMesh()
      );
    }
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length > 0 ? hits[0] : null;
  }

  function updateHoverState(time) {
    if (isMenuOpen) {
      canvas.classList.remove('pointer-interactive');
      if (aimDot) aimDot.classList.remove('hovering');
      return false;
    }

    const hoverKey = `${camCtrl.pointerNDC.x.toFixed(3)}|${camCtrl.pointerNDC.y.toFixed(3)}|${camera.position.x.toFixed(2)}|${camera.position.z.toFixed(2)}|${camCtrl.yaw.toFixed(2)}|${camCtrl.pitch.toFixed(2)}|${swatchArc.isOpen() ? 1 : 0}|${state.dollhouseMode ? 1 : 0}`;
    if (hoverKey === lastHoverKey && time - lastHoverCheckTime < 0.08) {
      return lastHoverResult;
    }
    if (time - lastHoverCheckTime < 0.045) {
      return lastHoverResult;
    }
    lastHoverCheckTime = time;
    lastHoverKey = hoverKey;

    spatialPins.setHover(null);
    swatchArc.setHover(null);
    styleTotems.setHover(null);
    wallDimmer.setHover(null);
    scaleModel.hoveredPedestal = false;
    scaleModel.hoveredRoom = null;

    const hit = pickDiegeticTarget();
    if (!hit) {
      canvas.classList.remove('pointer-interactive');
      if (aimDot) aimDot.classList.remove('hovering');
      lastHoverResult = false;
      return false;
    }

    const ud = hit.object.userData;
    let isInteractive = false;
    if (ud.swatchOptionId) {
      swatchArc.setHover(ud.swatchOptionId);
      isInteractive = true;
    } else if (ud.dollhouseRoomId) {
      scaleModel.hoveredRoom = ud.dollhouseRoomId;
      isInteractive = true;
    } else if (ud.pinId) {
      spatialPins.setHover(ud.pinId);
      isInteractive = true;
    } else if (ud.totemPresetId) {
      styleTotems.setHover(ud.totemPresetId);
      isInteractive = true;
    } else if (ud.dimmerMood) {
      wallDimmer.setHover(ud.dimmerMood);
      isInteractive = true;
    } else if (ud.isScalePedestal) {
      scaleModel.hoveredPedestal = true;
      isInteractive = true;
    } else if (hit.object === portalMirror.getMesh()) {
      isInteractive = true;
    }

    canvas.classList.toggle('pointer-interactive', isInteractive);
    if (aimDot) aimDot.classList.toggle('hovering', isInteractive);
    lastHoverResult = isInteractive;
    return isInteractive;
  }

  function toggleDollhouse(forceVal = null) {
    const next = forceVal !== null ? forceVal : !state.dollhouseMode;
    state.dollhouseMode = next;
    swatchArc.close();
    spatialPins.setActivePin(null);
    spatialPins.setVisible(!next && state.pinsVisible && !isMenuOpen);
    camCtrl.setDollhouse(next);
    choreographer.setDollhouseRoof(next);
    if (btnExitDollhouse) btnExitDollhouse.classList.toggle('hidden', !next || isMenuOpen);
    if (next) hideHint();
  }

  canvas.addEventListener('pointerup', async (e) => {
    if (e.button !== 0 || isMenuOpen) return;
    audio.unlock();
    camCtrl.updatePointerFromEvent(e);
    if (!camCtrl.wasClick()) return;

    const hit = pickDiegeticTarget();
    if (hit) {
      const ud = hit.object.userData;
      if (ud.swatchOptionId) {
        const slot = ud.swatchSlot;
        const optId = ud.swatchOptionId;
        swatchArc.fireSelectionPulse(optId);
        swatchArc.markActive(optId);
        const origin = swatchArc.targetPinPos.clone();
        await choreographer.selectOption(slot, optId, origin);
        return;
      }

      if (ud.dollhouseRoomId) {
        toggleDollhouse(false);
        camCtrl.flyToRoom(ud.dollhouseRoomId);
        camCtrl.enableFreeLook({ requestLock: true });
        return;
      }

      if (ud.pinId) {
        const pin = spatialPins.getPinById(ud.pinId);
        if (pin) {
          camCtrl.disableFreeLook({ releaseLock: true });
          spatialPins.setActivePin(pin.cfg.id);
          await swatchArc.open(
            pin.cfg.slot,
            pin.basePos,
            camera,
            state.getSlot(pin.cfg.slot)
          );
          lastHoverKey = '';
        }
        return;
      }

      if (ud.totemPresetId) {
        const pid = ud.totemPresetId;
        if (state.portalPreset === pid && state.activePreset !== pid) {
          portalMirror.triggerPortal();
        } else {
          state.setPortalPreset(pid);
          portalMirror.invalidate();
          audio.playTransitionSwell('wave');
        }
        return;
      }

      if (ud.dimmerMood) {
        choreographer.selectMood(ud.dimmerMood);
        return;
      }

      if (ud.isScalePedestal) {
        toggleDollhouse(true);
        return;
      }

      if (hit.object === portalMirror.getMesh()) {
        portalMirror.triggerPortal();
        return;
      }
    }

    // 1 single click outside open FloatingSwatchArc closes it AND immediately restores Free-Look + walk!
    if (swatchArc.isOpen()) {
      swatchArc.close();
      spatialPins.setActivePin(null);
      if (!state.dollhouseMode) {
        camCtrl.enableFreeLook({ requestLock: true });
      }
      lastHoverKey = '';
      return;
    }

    // Empty space click in walk mode: activate Free-Look (or click-to-walk if already free-looking & targeting floor)
    if (!state.dollhouseMode) {
      if (!camCtrl.isPointerLocked) {
        const alreadyFree = camCtrl.isFreeLooking();
        camCtrl.enableFreeLook({ requestLock: true });
        if (alreadyFree && camCtrl.reticleValid) {
          camCtrl.tryFloorWalkClick();
        }
      } else {
        camCtrl.tryFloorWalkClick();
      }
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    audio.unlock();
    if (e.code === 'KeyP') {
      if (isMenuOpen) enterVilla(selectedMenuRoom, false);
      else openMenu();
      return;
    }
    if (isMenuOpen) {
      if (e.code === 'Enter') enterVilla(selectedMenuRoom, false);
      return;
    }
    if (e.code === 'KeyM') {
      toggleDollhouse();
    } else if (e.code === 'KeyT') {
      cycleMood();
    } else if (e.code === 'KeyH') {
      togglePins();
    } else if (e.code === 'KeyV') {
      const muted = audio.toggleMute();
      if (audioBtn) audioBtn.classList.toggle('muted', muted);
    } else if (e.code === 'Escape') {
      if (swatchArc.isOpen()) {
        swatchArc.close();
        spatialPins.setActivePin(null);
        if (!state.dollhouseMode) camCtrl.enableFreeLook({ requestLock: false });
      } else if (state.dollhouseMode) {
        toggleDollhouse(false);
      } else if (camCtrl.isFreeLooking()) {
        camCtrl.disableFreeLook({ releaseLock: true });
      }
    } else if (/^Digit[1-8]$/.test(e.code)) {
      const rooms = ['living', 'kitchen', 'dining', 'hall', 'suite', 'bath', 'terrace', 'office'];
      const roomId = rooms[Number(e.code.slice(5)) - 1];
      if (roomId) {
        swatchArc.close();
        spatialPins.setActivePin(null);
        window.__villa.goRoom(roomId);
      }
    }
  });

  if (audioBtn) {
    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      const muted = audio.toggleMute();
      audioBtn.classList.toggle('muted', muted);
    });
  }

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    villaRenderer.resize(w, h);
    pipeline.setSize(w, h);
  });

  let bootMs = Math.round(performance.now() - bootT0);
  let fpsAvg = 60;

  // Inspection & Commercial Showroom API
  window.__villa = {
    manifest,
    state,
    camera: camCtrl,
    choreographer,
    swatchArc,
    spatialPins,
    portalMirror,
    openMenu,
    enterVilla,
    setQuality: applyQualityTier,
    getPerfStats: () => ({
      bootMs,
      fps: Math.round(fpsAvg),
      quality: activeQuality,
      drawCalls: villaRenderer.renderer.info.render.calls,
      triangles: villaRenderer.renderer.info.render.triangles,
      loadedFurnitureCount: loader.loadedFurnitureCount,
      totalFurnitureCount: loader.totalFurnitureCount,
      loadedMoods: [...loader.loadedMoods],
    }),
    goRoom: (id) => {
      const r = manifest.rooms.find((x) => x.id === id);
      if (!r) return false;
      selectedMenuRoom = id;
      hasEnteredOnce = true;
      toggleDollhouse(false);
      camCtrl.setPoseImmediate(r.camera_eye, r.camera_look);
      return true;
    },
    lookAt: (eye, look) => {
      hasEnteredOnce = true;
      toggleDollhouse(false);
      camCtrl.setPoseImmediate(eye, look);
    },
    openPin: async (pinId) => {
      const pin = spatialPins.getPinById(pinId);
      if (!pin) return false;
      camCtrl.disableFreeLook({ releaseLock: true });
      spatialPins.setActivePin(pinId);
      await swatchArc.open(pin.cfg.slot, pin.basePos, camera, state.getSlot(pin.cfg.slot));
      lastHoverKey = '';
      return true;
    },
    setDollhouse: (v) => toggleDollhouse(Boolean(v)),
    setMood: (m) => choreographer.selectMood(m),
    setPreset: (p) => choreographer.triggerWholePreset(p),
  };

  // Optional URL parameters for direct room / preset / mood / swatch deep-linking
  const skipMenu =
    qp.get('menu') !== '1' &&
    (qp.get('enter') === '1' ||
      qp.get('dollhouse') === '1' ||
      Boolean(qp.get('pin')) ||
      Boolean(qp.get('slot')));

  const qMood = qp.get('mood');
  if (qMood && MOOD_CYCLE.includes(qMood)) {
    state.setMood(qMood);
    await Promise.all([loader.loadMoodLightmaps(qMood), villaRenderer.ensureHdriLoaded(qMood)]);
    choreographer.transitionMood(qMood, 0.01);
    choreographer.update(0.05, 0);
  }
  const qRoom = qp.get('room');
  if (qRoom && skipMenu) {
    window.__villa.goRoom(qRoom);
  }
  const qSlot = qp.get('slot');
  if (qSlot && qSlot.includes(':')) {
    const [slotKey, optVal] = qSlot.split(':');
    const pin = spatialPins.getPinById(slotKey);
    const origin = pin ? pin.basePos.clone() : new THREE.Vector3(0, 0, 0);
    await choreographer.selectOption(slotKey, optVal, origin);
  }
  const qPin = qp.get('pin');
  if (qPin) {
    setTimeout(() => window.__villa.openPin(qPin), 250);
  }
  if (qp.get('dollhouse') === '1') {
    hasEnteredOnce = true;
    setTimeout(() => toggleDollhouse(true), 200);
  }

  // Fade loading veil out cleanly and present Pre-Entry Showroom Menu (unless bypassed via deep-link)
  setProgress(1.0, 'Bienvenido a Casa Alba');
  bootMs = Math.round(performance.now() - bootT0);
  setTimeout(() => {
    if (veil) veil.classList.add('hidden');
    if (skipMenu) {
      hasEnteredOnce = true;
      setHudVisible(true);
    } else {
      openMenu();
    }
  }, 240);

  // Stream non-active furniture, moods & HDRIs in quiet background batches after initial paint
  loader.startBackgroundStreaming(state.portalPreset, villaRenderer);

  let lastTime = performance.now();
  let clockElapsed = 0;

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastTime = performance.now();
    }
  });

  let lastTelemetryTime = -1;
  function syncTelemetryAttributes(time) {
    if (!appEl || time - lastTelemetryTime < 0.08) return;
    lastTelemetryTime = time;
    appEl.dataset.preset = state.activePreset || 'custom';
    appEl.dataset.mood = state.mood;
    appEl.dataset.quality = activeQuality;
    appEl.dataset.menuOpen = isMenuOpen ? 'true' : 'false';
    appEl.dataset.freeLook = camCtrl.isFreeLooking() ? 'true' : 'false';
    appEl.dataset.swatchOpen = swatchArc.isOpen() ? 'true' : 'false';
    appEl.dataset.yaw = camCtrl.yaw.toFixed(4);
    appEl.dataset.posX = camCtrl.pos.x.toFixed(3);
    appEl.dataset.posZ = camCtrl.pos.z.toFixed(3);
    appEl.dataset.fps = String(Math.round(fpsAvg));
    appEl.dataset.drawCalls = String(villaRenderer.renderer.info.render.calls);
    appEl.dataset.bootMs = String(bootMs);
    appEl.dataset.loadedFurn = `${loader.loadedFurnitureCount}/${loader.totalFurnitureCount}`;
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    const rawMs = Math.max(1, now - lastTime);
    const dt = Math.min(rawMs * 0.001, 0.05);
    lastTime = now;
    clockElapsed += dt;
    fpsAvg += (Math.min(120, 1000 / rawMs) - fpsAvg) * 0.08;

    const overDiegetic = updateHoverState(clockElapsed);
    camCtrl.update(dt, clockElapsed, isMenuOpen || overDiegetic || swatchArc.isOpen());

    // Auto-close swatch arc & restore mouse-look if visitor walks > 3.5m away from the arc
    if (swatchArc.isOpen() && camera.position.distanceToSquared(swatchArc.group.position) > 12.25) {
      swatchArc.close();
      spatialPins.setActivePin(null);
      if (!state.dollhouseMode && !isMenuOpen) {
        camCtrl.enableFreeLook({ requestLock: false });
      }
    }

    choreographer.update(dt, clockElapsed);
    spatialPins.update(dt, clockElapsed, camera);
    swatchArc.update(dt, clockElapsed);
    styleTotems.update(dt, clockElapsed, camera);
    wallDimmer.update(dt);
    scaleModel.update(dt, clockElapsed, camera);
    portalMirror.update(dt, clockElapsed, camera.position, !state.dollhouseMode && !isMenuOpen);
    audio.updateSpatialAmbience(camera.position);

    pipeline.render();
    syncTelemetryAttributes(clockElapsed);
  }

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  console.error('[Casa Alba] Boot error:', err);
  const statusEl = document.getElementById('loading-status');
  if (statusEl) {
    statusEl.textContent = `No se pudo cargar la casa. Recargá la página. (${err.message})`;
    statusEl.classList.add('error');
  }
});
