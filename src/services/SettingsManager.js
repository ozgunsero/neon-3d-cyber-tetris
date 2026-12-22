/**
 * Persistent user settings manager for Neon 3D Cyber-Tetris.
 * Handles validation, localStorage persistence, reactive subscriptions, and haptics.
 */

export const SETTINGS_STORAGE_KEY = 'neon_tetris_settings_v1';

/** Ordered list of rebindable input actions. */
export const KEY_ACTIONS = Object.freeze([
  'moveLeft', 'moveRight', 'softDrop', 'hardDrop', 'rotateCW', 'rotateCCW', 'hold',
  'pause', 'mute', 'bomb', 'laser', 'chrono', 'gravity',
]);

/** Default KeyboardEvent.code bindings per action. */
export const DEFAULT_KEY_BINDINGS = Object.freeze({
  moveLeft: Object.freeze(['ArrowLeft', 'KeyA']),
  moveRight: Object.freeze(['ArrowRight', 'KeyD']),
  softDrop: Object.freeze(['ArrowDown', 'KeyS']),
  hardDrop: Object.freeze(['Space']),
  rotateCW: Object.freeze(['ArrowUp', 'KeyW', 'KeyX']),
  rotateCCW: Object.freeze(['KeyZ']),
  hold: Object.freeze(['KeyC', 'ShiftLeft', 'ShiftRight']),
  pause: Object.freeze(['Escape', 'KeyP']),
  mute: Object.freeze(['KeyM']),
  bomb: Object.freeze(['KeyB']),
  laser: Object.freeze(['KeyE']),
  chrono: Object.freeze(['KeyQ']),
  gravity: Object.freeze(['KeyF']),
});

/** @returns {Record<string, string[]>} Mutable deep copy of key bindings. */
function cloneBindings(bindings) {
  const out = {};
  for (const action of KEY_ACTIONS) {
    out[action] = [...(bindings[action] || [])];
  }
  return out;
}

export const DEFAULT_SETTINGS = Object.freeze({
  quality: 'auto',
  masterVolume: 80,
  bgmVolume: 65,
  sfxVolume: 85,
  muted: false,
  haptics: true,
  cameraShake: true,
  ghostPiece: true,
  theme: 'cyber-neon',
  language: 'tr',
  dasMs: 140,
  arrMs: 32,
  keyBindings: DEFAULT_KEY_BINDINGS,
  lastMode: 'overdrive',
  playerName: '',
});

const VALID_QUALITIES = new Set(['auto', 'low', 'medium', 'high']);
const VALID_MODES = new Set(['overdrive', 'classic', 'sprint']);
const MAX_PLAYER_NAME = 20;
const MAX_KEYS_PER_ACTION = 4;
const VALID_THEMES = new Set(['cyber-neon', 'emerald-matrix', 'solar-flare']);
const VALID_LANGUAGES = new Set(['tr', 'en']);

function clampVolume(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Validates a key-binding object. Each action falls back to its defaults when
 * missing or invalid; codes are deduplicated and capped per action.
 * @param {*} raw
 * @returns {Record<string, string[]>}
 */
function sanitizeKeyBindings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const action of KEY_ACTIONS) {
    const list = src[action];
    if (!Array.isArray(list)) {
      out[action] = [...DEFAULT_KEY_BINDINGS[action]];
      continue;
    }
    const codes = [];
    for (const code of list) {
      if (typeof code !== 'string') continue;
      const trimmed = code.trim();
      if (!trimmed || trimmed.length > 32 || codes.includes(trimmed)) continue;
      codes.push(trimmed);
      if (codes.length >= MAX_KEYS_PER_ACTION) break;
    }
    out[action] = codes.length > 0 ? codes : [...DEFAULT_KEY_BINDINGS[action]];
  }
  return out;
}

function sanitizePlayerName(value) {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.playerName;
  let clean = '';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code > 0x1f && code !== 0x7f) clean += ch;
  }
  return clean.trim().slice(0, MAX_PLAYER_NAME).trim();
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    quality: VALID_QUALITIES.has(src.quality) ? src.quality : DEFAULT_SETTINGS.quality,
    masterVolume: clampVolume(src.masterVolume, DEFAULT_SETTINGS.masterVolume),
    bgmVolume: clampVolume(src.bgmVolume, DEFAULT_SETTINGS.bgmVolume),
    sfxVolume: clampVolume(src.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_SETTINGS.muted,
    haptics: typeof src.haptics === 'boolean' ? src.haptics : DEFAULT_SETTINGS.haptics,
    cameraShake: typeof src.cameraShake === 'boolean' ? src.cameraShake : DEFAULT_SETTINGS.cameraShake,
    ghostPiece: typeof src.ghostPiece === 'boolean' ? src.ghostPiece : DEFAULT_SETTINGS.ghostPiece,
    theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
    language: VALID_LANGUAGES.has(src.language) ? src.language : DEFAULT_SETTINGS.language,
    dasMs: clampNumber(src.dasMs, 50, 300, DEFAULT_SETTINGS.dasMs),
    arrMs: clampNumber(src.arrMs, 0, 100, DEFAULT_SETTINGS.arrMs),
    keyBindings: sanitizeKeyBindings(src.keyBindings),
    lastMode: VALID_MODES.has(src.lastMode) ? src.lastMode : DEFAULT_SETTINGS.lastMode,
    playerName: sanitizePlayerName(src.playerName),
  };
}

function defaultSettingsCopy() {
  return { ...DEFAULT_SETTINGS, keyBindings: cloneBindings(DEFAULT_KEY_BINDINGS) };
}

function valuesEqual(a, b) {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

export class SettingsManager {
  constructor(storageKey = SETTINGS_STORAGE_KEY) {
    this._storageKey = storageKey;
    this._listeners = new Set();
    this._settings = this._load();
  }

  _load() {
    const storage = getStorage();
    if (!storage) return defaultSettingsCopy();
    try {
      const raw = storage.getItem(this._storageKey);
      if (!raw) return defaultSettingsCopy();
      const parsed = JSON.parse(raw);
      return sanitizeSettings(parsed);
    } catch {
      return defaultSettingsCopy();
    }
  }

  _save() {
    const storage = getStorage();
    if (!storage) return;
    try {
      storage.setItem(this._storageKey, JSON.stringify(this._settings));
    } catch {
      // Ignore quota or privacy mode errors
    }
  }

  _notify(prevSettings) {
    const snapshot = this.get();
    this._listeners.forEach((listener) => {
      try {
        listener(snapshot, prevSettings);
      } catch (err) {
        console.error('[SettingsManager] Subscriber error:', err);
      }
    });
  }

  /**
   * Returns a shallow copy of the current settings object.
   * @returns {typeof DEFAULT_SETTINGS}
   */
  get() {
    return { ...this._settings, keyBindings: cloneBindings(this._settings.keyBindings) };
  }

  /**
   * Sets a single setting key, persists it, and notifies subscribers.
   * @param {keyof typeof DEFAULT_SETTINGS} key
   * @param {*} value
   * @returns {typeof DEFAULT_SETTINGS}
   */
  set(key, value) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
      return this.get();
    }
    return this.update({ [key]: value });
  }

  /**
   * Merges a partial settings object, validates values, persists, and notifies subscribers.
   * @param {Partial<typeof DEFAULT_SETTINGS>} partial
   * @returns {typeof DEFAULT_SETTINGS}
   */
  update(partial) {
    if (!partial || typeof partial !== 'object') {
      return this.get();
    }
    const prev = this.get();
    const next = sanitizeSettings({ ...this._settings, ...partial });

    let changed = false;
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (!valuesEqual(next[key], this._settings[key])) {
        changed = true;
        break;
      }
    }

    this._settings = next;
    if (changed) {
      this._save();
      this._notify(prev);
    }
    return this.get();
  }

  /**
   * Resets all settings to defaults, persists, and notifies subscribers.
   * @returns {typeof DEFAULT_SETTINGS}
   */
  reset() {
    const prev = this.get();
    this._settings = defaultSettingsCopy();
    this._save();
    this._notify(prev);
    return this.get();
  }

  /**
   * Subscribes to settings changes.
   * @param {(settings: typeof DEFAULT_SETTINGS, prevSettings: typeof DEFAULT_SETTINGS) => void} listener
   * @returns {() => void} Unsubscribe function.
   */
  subscribe(listener) {
    if (typeof listener !== 'function') {
      return () => {};
    }
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  /**
   * Triggers device haptic feedback when enabled and supported.
   * @param {number | number[]} pattern
   * @returns {boolean}
   */
  vibrate(pattern) {
    if (!this._settings.haptics) return false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        return Boolean(navigator.vibrate(pattern));
      }
    } catch {
      // Ignore unsupported or blocked vibration calls
    }
    return false;
  }
}

export default SettingsManager;
