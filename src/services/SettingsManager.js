/**
 * Persistent user settings manager for Neon 3D Cyber-Tetris.
 * Handles validation, localStorage persistence, reactive subscriptions, and haptics.
 */

export const SETTINGS_STORAGE_KEY = 'neon_tetris_settings_v1';

export const DEFAULT_SETTINGS = Object.freeze({
  quality: 'high',
  masterVolume: 80,
  bgmVolume: 65,
  sfxVolume: 85,
  muted: false,
  haptics: true,
  cameraShake: true,
  ghostPiece: true,
  theme: 'cyber-neon',
  language: 'tr',
});

const VALID_QUALITIES = new Set(['low', 'medium', 'high']);
const VALID_THEMES = new Set(['cyber-neon', 'emerald-matrix', 'solar-flare']);
const VALID_LANGUAGES = new Set(['tr', 'en']);

function clampVolume(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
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
  };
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
    if (!storage) return { ...DEFAULT_SETTINGS };
    try {
      const raw = storage.getItem(this._storageKey);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return sanitizeSettings(parsed);
    } catch {
      return { ...DEFAULT_SETTINGS };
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
    return { ...this._settings };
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
      if (next[key] !== this._settings[key]) {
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
    this._settings = { ...DEFAULT_SETTINGS };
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
