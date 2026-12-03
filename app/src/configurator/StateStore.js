import { WHOLE_PRESETS } from './Catalog.js';

/**
 * Reactive store holding active material/furniture selections, active lighting mood,
 * and Portal Mirror preview preset state.
 */
export class StateStore {
  constructor() {
    const initial = WHOLE_PRESETS.mediterraneo;
    this.activePreset = initial.id;
    this.mood = initial.mood;
    this.slots = { ...initial.slots };
    this.portalPreset = 'penthouse_noir';
    this.pinsVisible = true;
    this.dollhouseMode = false;
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners) {
      fn(event, payload, this);
    }
  }

  getSlot(slot) {
    return this.slots[slot];
  }

  setSlot(slot, value) {
    if (this.slots[slot] === value) return false;
    const prev = this.slots[slot];
    this.slots[slot] = value;
    this.activePreset = null;
    this.emit('slot', { slot, prev, next: value });
    return true;
  }

  setMood(mood) {
    if (this.mood === mood) return false;
    const prev = this.mood;
    this.mood = mood;
    this.emit('mood', { prev, next: mood });
    return true;
  }

  setPortalPreset(presetId) {
    if (this.portalPreset === presetId) return;
    this.portalPreset = presetId;
    this.emit('portal', { presetId });
  }

  applyPreset(presetId) {
    const preset = WHOLE_PRESETS[presetId];
    if (!preset) return;
    this.activePreset = presetId;
    this.mood = preset.mood;
    Object.assign(this.slots, preset.slots);
    this.emit('preset', { preset });
  }
}
