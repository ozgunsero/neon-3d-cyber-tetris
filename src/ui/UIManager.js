import { t } from '../i18n/translations.js';
import { KEY_ACTIONS, DEFAULT_KEY_BINDINGS } from '../services/SettingsManager.js';

const THEME_META_COLORS = {
  'cyber-neon': '#050814',
  'emerald-matrix': '#030c08',
  'solar-flare': '#120608',
};

const DEFAULT_POWERUPS = [
  { type: 'bomb', key: 'B', cost: 35 },
  { type: 'laser', key: 'E', cost: 50 },
  { type: 'chrono', key: 'Q', cost: 30 },
  { type: 'gravity', key: 'F', cost: 25 },
];

const MODE_IDS = ['overdrive', 'classic', 'sprint'];
const THEME_IDS = ['cyber-neon', 'emerald-matrix', 'solar-flare'];
const QUALITY_IDS = ['auto', 'low', 'medium', 'high'];
const POWER_ACTIONS = ['bomb', 'laser', 'chrono', 'gravity'];
const TOGGLE_KEYS = ['sound', 'haptics', 'cameraShake', 'ghostPiece'];
const VOLUME_KEYS = ['masterVolume', 'bgmVolume', 'sfxVolume'];
const HANDLING_RANGES = {
  dasMs: { min: 50, max: 300, step: 5, fallback: 140 },
  arrMs: { min: 0, max: 100, step: 1, fallback: 32 },
};
const LONG_PRESS_MS = 450;

const FALLBACK_KEY_BINDINGS = {
  moveLeft: ['ArrowLeft', 'KeyA'],
  moveRight: ['ArrowRight', 'KeyD'],
  softDrop: ['ArrowDown', 'KeyS'],
  hardDrop: ['Space'],
  rotateCW: ['ArrowUp', 'KeyW', 'KeyX'],
  rotateCCW: ['KeyZ'],
  hold: ['KeyC', 'ShiftLeft', 'ShiftRight'],
  pause: ['Escape', 'KeyP'],
  mute: ['KeyM'],
  bomb: ['KeyB'],
  laser: ['KeyE'],
  chrono: ['KeyQ'],
  gravity: ['KeyF'],
};
const BASE_BINDINGS = DEFAULT_KEY_BINDINGS && typeof DEFAULT_KEY_BINDINGS === 'object'
  ? DEFAULT_KEY_BINDINGS
  : FALLBACK_KEY_BINDINGS;
const ACTION_IDS = Array.isArray(KEY_ACTIONS) && KEY_ACTIONS.length > 0
  ? KEY_ACTIONS
  : Object.keys(BASE_BINDINGS);

/** Menu legend rows: actions whose bindings are shown, and the label key. */
const LEGEND_ITEMS = [
  { actions: ['moveLeft', 'moveRight'], key: 'controls.moveLeftRight' },
  { actions: ['rotateCW'], key: 'controls.rotateCW' },
  { actions: ['rotateCCW'], key: 'controls.rotateCCW' },
  { actions: ['softDrop'], key: 'controls.softDrop' },
  { actions: ['hardDrop'], key: 'controls.hardDrop' },
  { actions: ['hold'], key: 'controls.hold' },
  { actions: POWER_ACTIONS, key: 'powerups.title', primaryOnly: true },
  { actions: ['pause'], key: 'controls.pause' },
  { actions: ['mute'], key: 'actions.mute' },
];

const KEY_LABELS = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'SPACE',
  Escape: 'ESC',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  Backspace: '⌫',
  Tab: 'TAB',
  ShiftLeft: 'SHIFT',
  ShiftRight: 'SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL',
  AltLeft: 'ALT',
  AltRight: 'ALT',
  MetaLeft: 'META',
  MetaRight: 'META',
  CapsLock: 'CAPS',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function formatTimeMs(ms) {
  const safe = Math.max(0, Math.floor(Number(ms) || 0));
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function formatDate(timestamp, lang) {
  if (!timestamp) return '—';
  try {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts a KeyboardEvent.code into a short display label ('KeyA' → 'A', 'ArrowLeft' → '←').
 * @param {string} code
 * @returns {string}
 */
function prettyKeyCode(code) {
  if (!code) return '';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  let match = /^Key([A-Z])$/.exec(code);
  if (match) return match[1];
  match = /^Digit(\d)$/.exec(code);
  if (match) return match[1];
  match = /^Numpad(\d)$/.exec(code);
  if (match) return `NUM ${match[1]}`;
  return String(code).toUpperCase();
}

/**
 * Pretty-prints a list of codes, deduplicating labels (ShiftLeft + ShiftRight → SHIFT).
 * @param {string[]} codes
 * @returns {string}
 */
function formatBinding(codes) {
  const labels = [];
  (codes || []).forEach((code) => {
    const label = prettyKeyCode(code);
    if (label && !labels.includes(label)) labels.push(label);
  });
  return labels.length > 0 ? labels.join(' / ') : '—';
}

function isElementVisible(el) {
  return Boolean(el && el.isConnected && el.getClientRects().length > 0);
}

export class UIManager {
  /**
   * @param {HTMLElement} rootEl
   * @param {{
   *   settingsManager?: object,
   *   leaderboardService?: object,
   *   achievementManager?: object,
   *   callbacks?: Record<string, Function>
   * }} [deps]
   */
  constructor(rootEl, { settingsManager, leaderboardService, achievementManager, callbacks = {} } = {}) {
    if (!rootEl) {
      throw new Error('UIManager requires a valid root element.');
    }

    this.rootEl = rootEl;
    this.settingsManager = settingsManager || null;
    this.leaderboardService = leaderboardService || null;
    this.achievementManager = achievementManager || null;
    this.callbacks = callbacks || {};

    const initialSettings = this._getSettings();
    this.currentScreen = 'menu';
    this.activeSubModal = null;
    this.settingsReturnScreen = 'menu';
    this.selectedMode = MODE_IDS.includes(initialSettings.lastMode) ? initialSettings.lastMode : 'overdrive';
    this.leaderboardMode = this.selectedMode;

    /** True while the settings key-rebind UI waits for a key press (main.js ignores gameplay keys). */
    this.isCapturingKey = false;
    this._captureAction = null;

    this._lastState = {
      mode: this.selectedMode,
      score: 0,
      level: 1,
      lines: 0,
      sprintTargetLines: 40,
      combo: 0,
      maxCombo: 0,
      sprintTimeMs: 0,
      energy: 0,
      maxEnergy: 100,
      chronoActive: false,
      chronoRemaining: 0,
      chronoDuration: 8,
      holdPiece: null,
      powerUps: null,
    };

    /** Last values written to the HUD (renderState only touches the DOM on change). */
    this._rc = {};
    this._countdownTimers = [];
    this._toastTimers = new Set();
    this._miscTimers = new Set();
    this._heldMoveDir = 0;
    this._heldSoftDrop = false;
    this._activeTouchButtons = new Map();
    this._canvasGesture = null;
    this._scoreSubmitted = false;
    this._submitting = false;
    this._savedEntryIds = new Set();
    this._resultToken = 0;
    this._lbToken = 0;
    this._prevPersonalBest = null;
    this._isRecord = false;
    this._resultIsVictory = false;
    this._confirmAction = null;
    this._confirmOpener = null;
    this._subModalOpener = null;
    this._autoPausedHint = false;
    this._suppressPowerClick = null;
    this._renderedLang = null;
    this._initialized = false;
    this._disposed = false;
    this._boundListeners = [];

    this._buildDom();
    this._applySettingsToDom(initialSettings);
    this._bindEvents();

    if (this.settingsManager && typeof this.settingsManager.subscribe === 'function') {
      this._unsubSettings = this.settingsManager.subscribe((next) => {
        if (this._disposed) return;
        const settings = next && typeof next === 'object' ? next : this._getSettings();
        this._applySettingsToDom(settings);
        const lang = settings.language === 'en' ? 'en' : 'tr';
        if (lang !== this._renderedLang) {
          this.refreshTranslations();
        }
      });
    }

    this.refreshTranslations();
    this.refreshAchievements();
    this.showScreen('menu');
    this._initialized = true;
  }

  _getSettings() {
    if (this.settingsManager && typeof this.settingsManager.get === 'function') {
      return this.settingsManager.get();
    }
    return {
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
      keyBindings: BASE_BINDINGS,
      lastMode: 'overdrive',
      playerName: '',
    };
  }

  _getLang() {
    const lang = this._getSettings().language;
    return lang === 'en' ? 'en' : 'tr';
  }

  _getLocale() {
    return this._getLang() === 'tr' ? 'tr-TR' : 'en-US';
  }

  _t(key, vars) {
    return t(this._getLang(), key, vars);
  }

  _updateSetting(key, value) {
    if (this.settingsManager && typeof this.settingsManager.set === 'function') {
      this.settingsManager.set(key, value);
    } else if (this.settingsManager && typeof this.settingsManager.update === 'function') {
      this.settingsManager.update({ [key]: value });
    }
    if (key === 'theme' || key === 'language') {
      this._applySettingsToDom({ ...this._getSettings(), [key]: value });
    }
    if (key === 'language' && this._renderedLang !== value) {
      this.refreshTranslations();
    }
  }

  /**
   * Returns a complete, validated copy of the key bindings ({ action: codes[] }).
   * @returns {Record<string, string[]>}
   */
  _getKeyBindings() {
    const raw = this._getSettings().keyBindings;
    const out = {};
    ACTION_IDS.forEach((action) => {
      const list = raw && Array.isArray(raw[action]) ? raw[action] : BASE_BINDINGS[action];
      out[action] = Array.isArray(list) ? list.filter((c) => typeof c === 'string' && c) : [];
    });
    return out;
  }

  _applySettingsToDom(settings) {
    const theme = THEME_IDS.includes(settings.theme) ? settings.theme : 'cyber-neon';
    const lang = settings.language === 'en' ? 'en' : 'tr';
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.setAttribute('lang', lang);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', THEME_META_COLORS[theme] || '#050814');
    }

    this._syncSettingsControls(settings);
    this._syncQuickThemeAndLang(theme, lang);
    this._updateMuteIcon(Boolean(settings.muted));
    this._renderBindingViews();
  }

  _buildDom() {
    const closeBtn = (action) =>
      `<button type="button" class="modal-close-btn" data-action="${action}" data-i18n-aria="aria.close" aria-label="Kapat">✕</button>`;

    this.rootEl.innerHTML = `
      <div class="canvas-layer"></div>

      <!-- Gameplay HUD -->
      <div class="hud-layer" hidden>
        <div class="hud-top hud-topline">
          <div class="hud-top-left">
            <div class="mode-badge">
              <span class="mode-badge-dot"></span>
              <span data-hud="modeLabel">OVERDRIVE</span>
            </div>
            <div class="hud-stopwatch cyber-panel" data-hud="stopwatch" hidden>00:00.000</div>
          </div>

          <div class="hud-stats-bar cyber-panel">
            <div class="hud-stat hud-stat-score">
              <span class="hud-stat-label" data-i18n="hud.score">SKOR</span>
              <span class="hud-stat-value" data-hud="score">0</span>
            </div>
            <div class="hud-stat">
              <span class="hud-stat-label" data-i18n="hud.level">SEVİYE</span>
              <span class="hud-stat-value" data-hud="level">1</span>
            </div>
            <div class="hud-stat">
              <span class="hud-stat-label" data-i18n="hud.lines">SATIR</span>
              <span class="hud-stat-value" data-hud="lines">0</span>
            </div>
            <div class="combo-pill" data-hud="comboPill" hidden>2x KOMBO</div>
          </div>

          <div class="hud-top-right">
            <button type="button" class="hud-icon-btn" data-action="mute" aria-label="Sesi kapat">
              <svg data-icon="sound-on" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
              <svg data-icon="sound-off" viewBox="0 0 24 24" aria-hidden="true" hidden><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
            </button>
            <button type="button" class="hud-icon-btn" data-action="pause" data-i18n-aria="aria.pause" aria-label="Duraklat">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
            </button>
          </div>
        </div>

        <div class="hud-bottom">
          <div class="overdrive-dock cyber-panel" data-hud="overdriveDock">
            <div class="energy-header">
              <span class="energy-title" data-i18n="hud.energy">ENERJİ</span>
              <span class="energy-value" data-hud="energyValue">0%</span>
            </div>
            <div class="energy-track">
              <div class="energy-fill" data-hud="energyFill"></div>
            </div>
            <div class="chrono-bar-wrap" data-hud="chronoWrap" hidden>
              <span class="chrono-bar-label" data-hud="chronoLabel">KRONOS 8.0s</span>
              <div class="chrono-track">
                <div class="chrono-fill" data-hud="chronoFill"></div>
              </div>
            </div>
            <div class="powerups-row">
              ${DEFAULT_POWERUPS.map(
                (p) => `
                <button type="button" class="power-btn" data-powerup="${p.type}" aria-describedby="powerup-desc-${p.type}">
                  <span class="power-btn-left">
                    <span class="power-key" data-powerup-key="${p.type}">[${p.key}]</span>
                    <span class="power-name" data-powerup-name="${p.type}">${p.type.toUpperCase()}</span>
                  </span>
                  <span class="power-cost" data-powerup-cost="${p.type}">${p.cost}</span>
                  <span class="powerup-tooltip" role="tooltip" aria-hidden="true" id="powerup-desc-${p.type}" data-powerup-tooltip="${p.type}" data-i18n="powerups.${p.type}.desc"></span>
                </button>`
              ).join('')}
            </div>
          </div>

          <div class="touch-controls" data-hud="touchControls">
            <div class="touch-cluster">
              <button type="button" class="touch-btn" data-touch="left" data-i18n-aria="aria.moveLeft" aria-label="Sola">
                <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
                <span data-i18n="touch.left">SOL</span>
              </button>
              <button type="button" class="touch-btn" data-touch="down" data-i18n-aria="aria.softDrop" aria-label="Hızlı indir">
                <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
                <span data-i18n="touch.down">İN</span>
              </button>
              <button type="button" class="touch-btn" data-touch="right" data-i18n-aria="aria.moveRight" aria-label="Sağa">
                <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                <span data-i18n="touch.right">SAĞ</span>
              </button>
            </div>
            <div class="touch-cluster">
              <button type="button" class="touch-btn" data-touch="hold" data-i18n-aria="aria.hold" aria-label="Tut">
                <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                <span data-i18n="touch.hold">TUT</span>
              </button>
              <button type="button" class="touch-btn" data-touch="rotate" data-i18n-aria="aria.rotate" aria-label="Döndür">
                <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                <span data-i18n="touch.rotateCW">DÖNDÜR</span>
              </button>
              <button type="button" class="touch-btn touch-btn-accent" data-touch="harddrop" data-i18n-aria="aria.hardDrop" aria-label="Bırak">
                <svg viewBox="0 0 24 24" aria-hidden="true"><line x1="12" y1="3" x2="12" y2="15"></line><polyline points="7 10 12 15 17 10"></polyline><line x1="5" y1="20" x2="19" y2="20"></line></svg>
                <span data-i18n="touch.drop">BIRAK</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Countdown Overlay -->
      <div class="countdown-overlay" hidden>
        <div class="countdown-num" data-countdown-num aria-hidden="true">3</div>
      </div>

      <!-- Main Menu Modal -->
      <div class="overlay-backdrop" data-overlay="menu" hidden>
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="dlg-menu-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="menu-topbar">
              <div class="pill-group lang-toggle-corner" role="group" data-i18n-aria="aria.language" aria-label="Dil">
                <button type="button" class="pill-btn" data-set-lang="tr" aria-pressed="false">TR</button>
                <button type="button" class="pill-btn" data-set-lang="en" aria-pressed="false">EN</button>
              </div>
            </div>

            <div class="menu-brand">
              <h1 class="menu-title" id="dlg-menu-title" data-i18n="app.title">NEON 3D CYBER-TETRIS</h1>
              <p class="menu-subtitle" data-i18n="app.subtitle">ULTIMATE OVERDRIVE EDITION</p>
            </div>

            <div class="mode-grid">
              ${MODE_IDS.map(
                (mode) => `
                <button type="button" class="mode-card" data-select-mode="${mode}" aria-pressed="false">
                  <span class="mode-card-title" data-i18n="modes.${mode}.name">${mode.toUpperCase()}</span>
                  <span class="mode-card-desc" data-i18n="modes.${mode}.desc"></span>
                </button>`
              ).join('')}
            </div>

            <button type="button" class="btn-primary" data-action="start-game" data-i18n="menu.play">OYNA</button>

            <div class="menu-actions-row">
              <button type="button" class="btn-secondary" data-action="open-leaderboard" data-i18n="menu.leaderboard">LİDERLİK TABLOSU</button>
              <button type="button" class="btn-secondary" data-action="open-achievements">
                <span data-i18n="menu.achievements">BAŞARIMLAR</span>
                <span class="count-badge" data-achievements-badge>0/8</span>
              </button>
              <button type="button" class="btn-secondary" data-action="open-settings" data-i18n="menu.settings">AYARLAR</button>
            </div>

            <div class="controls-legend" data-controls-legend></div>
          </div>
        </div>
      </div>

      <!-- Pause Modal -->
      <div class="overlay-backdrop" data-overlay="paused" hidden>
        <div class="modal-panel modal-panel-narrow" role="dialog" aria-modal="true" aria-labelledby="dlg-pause-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" id="dlg-pause-title" data-i18n="pause.paused">DURAKLATILDI</h2>
            </div>
            <p class="auto-pause-hint" role="status" data-auto-pause-hint data-i18n="pause.autoPausedHint" hidden></p>
            <div class="modal-stack">
              <button type="button" class="btn-primary" data-action="resume" data-i18n="pause.resume">DEVAM ET</button>
              <button type="button" class="btn-secondary" data-action="restart" data-i18n="pause.restart">YENİDEN BAŞLAT</button>
              <button type="button" class="btn-secondary" data-action="open-settings-from-pause" data-i18n="pause.settings">AYARLAR</button>
              <button type="button" class="btn-secondary btn-danger" data-action="main-menu" data-i18n="pause.mainMenu">ANA MENÜ</button>
            </div>
            <section class="pause-controls" aria-labelledby="pause-controls-title">
              <h3 class="settings-group-title" id="pause-controls-title" data-i18n="pause.controlsTitle">KONTROLLER</h3>
              <ul class="pause-controls-list" data-pause-controls-list></ul>
            </section>
          </div>
        </div>
      </div>

      <!-- Settings Modal -->
      <div class="overlay-backdrop" data-overlay="settings" hidden>
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="dlg-settings-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" id="dlg-settings-title" data-i18n="settings.title">AYARLAR</h2>
              ${closeBtn('close-settings')}
            </div>

            <div class="settings-grid">
              <section class="settings-group" aria-labelledby="sg-graphics">
                <h3 class="settings-group-title" id="sg-graphics" data-i18n="settings.graphics">GRAFİK</h3>
                <div class="setting-row">
                  <span class="setting-label" id="sl-quality" data-i18n="settings.quality">Grafik Kalitesi</span>
                  <div class="pill-group" role="group" aria-labelledby="sl-quality">
                    ${QUALITY_IDS.map(
                      (q) => `<button type="button" class="pill-btn" data-set-quality="${q}" aria-pressed="false" data-i18n="settings.qualityOptions.${q}">${q}</button>`
                    ).join('')}
                  </div>
                </div>
              </section>

              <section class="settings-group" aria-labelledby="sg-audio">
                <h3 class="settings-group-title" id="sg-audio" data-i18n="settings.audio">SES</h3>
                ${VOLUME_KEYS.map(
                  (key) => `
                <div class="setting-row">
                  <span class="setting-label" data-i18n="settings.${key}">${key}</span>
                  <div class="setting-slider-wrap">
                    <input type="range" class="setting-slider" min="0" max="100" step="1" data-setting-range="${key}" data-i18n-aria="aria.${key}" aria-label="${key}" />
                    <span class="setting-val" data-setting-val="${key}" aria-hidden="true">0%</span>
                  </div>
                </div>`
                ).join('')}
                <div class="setting-row">
                  <span class="setting-label" id="sl-sound" data-i18n="settings.sound">Ses</span>
                  <button type="button" class="toggle-chip" data-setting-toggle="sound" aria-labelledby="sl-sound" aria-pressed="false">ON</button>
                </div>
              </section>

              <section class="settings-group" aria-labelledby="sg-gameplay">
                <h3 class="settings-group-title" id="sg-gameplay" data-i18n="settings.gameplay">OYNANIŞ</h3>
                ${['haptics', 'cameraShake', 'ghostPiece'].map(
                  (key) => `
                <div class="setting-row">
                  <span class="setting-label" id="sl-${key}" data-i18n="settings.${key}">${key}</span>
                  <button type="button" class="toggle-chip" data-setting-toggle="${key}" aria-labelledby="sl-${key}" aria-pressed="false">ON</button>
                </div>`
                ).join('')}
              </section>

              <section class="settings-group" aria-labelledby="sg-controls">
                <h3 class="settings-group-title" id="sg-controls" data-i18n="settings.controlsGroup">KONTROLLER</h3>
                <p class="setting-label" id="sl-rebind-hint" data-i18n="settings.rebindHint"></p>
                <div data-keybind-list></div>
                ${Object.entries(HANDLING_RANGES).map(
                  ([key, r]) => `
                <div class="setting-row">
                  <span class="setting-label" data-i18n="settings.${key === 'dasMs' ? 'das' : 'arr'}">${key}</span>
                  <div class="setting-slider-wrap">
                    <input type="range" class="setting-slider" min="${r.min}" max="${r.max}" step="${r.step}" data-setting-ms="${key}" data-i18n-aria="settings.${key === 'dasMs' ? 'das' : 'arr'}" aria-label="${key}" />
                    <span class="setting-val" data-setting-ms-val="${key}" aria-hidden="true">${r.fallback} ms</span>
                  </div>
                </div>`
                ).join('')}
                <div class="setting-row">
                  <span></span>
                  <button type="button" class="btn-secondary" data-action="reset-keys" data-i18n="settings.resetKeys">Tuşları Sıfırla</button>
                </div>
              </section>

              <section class="settings-group" aria-labelledby="sg-appearance">
                <h3 class="settings-group-title" id="sg-appearance" data-i18n="settings.appearance">GÖRÜNÜM &amp; DİL</h3>
                <div class="setting-row">
                  <span class="setting-label" id="sl-theme" data-i18n="settings.theme">Görsel Tema</span>
                  <div class="pill-group" role="group" aria-labelledby="sl-theme" data-theme-pills="settings">
                    ${THEME_IDS.map(
                      (id) => `<button type="button" class="pill-btn" data-set-theme="${id}" data-theme-label="${id}" aria-pressed="false">${id}</button>`
                    ).join('')}
                  </div>
                </div>

                <div class="setting-row">
                  <span class="setting-label" id="sl-language" data-i18n="settings.language">Dil</span>
                  <div class="pill-group" role="group" aria-labelledby="sl-language">
                    <button type="button" class="pill-btn" data-set-lang="tr" aria-pressed="false">TR</button>
                    <button type="button" class="pill-btn" data-set-lang="en" aria-pressed="false">EN</button>
                  </div>
                </div>
              </section>
            </div>

            <div class="menu-topbar">
              <button type="button" class="btn-secondary btn-danger" data-action="reset-settings" data-i18n="settings.reset">Varsayılana Sıfırla</button>
              <button type="button" class="btn-primary" data-action="close-settings" data-i18n="menu.close">KAPAT</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Leaderboard Modal -->
      <div class="overlay-backdrop" data-overlay="leaderboard" hidden>
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="dlg-lb-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <div class="pill-group">
                <h2 class="modal-title" id="dlg-lb-title" data-i18n="leaderboard.title">LİDERLİK TABLOSU</h2>
                <span class="count-badge" data-lb-source-badge>LOCAL</span>
              </div>
              ${closeBtn('close-submodal')}
            </div>

            <div class="tabs-bar" role="group">
              ${MODE_IDS.map(
                (m) => `<button type="button" class="tab-btn" data-lb-tab="${m}" aria-pressed="false" data-i18n="modes.${m}.name">${m}</button>`
              ).join('')}
            </div>

            <div class="lb-table-wrap">
              <table class="lb-table">
                <thead>
                  <tr>
                    <th scope="col" class="lb-num" data-i18n="leaderboard.rank">SIRA</th>
                    <th scope="col" data-i18n="leaderboard.player">OYUNCU</th>
                    <th scope="col" class="lb-num" data-lb-metric-head data-i18n="leaderboard.score">SKOR</th>
                    <th scope="col" class="lb-num" data-i18n="leaderboard.level">SEVİYE</th>
                    <th scope="col" class="lb-num" data-i18n="leaderboard.lines">SATIR</th>
                    <th scope="col" data-i18n="leaderboard.date">TARİH</th>
                  </tr>
                </thead>
                <tbody data-lb-tbody></tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- Achievements Modal -->
      <div class="overlay-backdrop" data-overlay="achievements" hidden>
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="dlg-ach-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <div class="pill-group">
                <h2 class="modal-title" id="dlg-ach-title" data-i18n="achievements.title">BAŞARIMLAR</h2>
                <span class="count-badge" data-ach-modal-summary>0 / 8</span>
              </div>
              ${closeBtn('close-submodal')}
            </div>
            <div class="achievements-grid" data-achievements-grid></div>
          </div>
        </div>
      </div>

      <!-- Game Over / Victory Modal -->
      <div class="overlay-backdrop" data-overlay="result" hidden>
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="dlg-result-title" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" id="dlg-result-title" data-result-title>OYUN BİTTİ</h2>
              <span class="result-record-badge" data-result-record data-i18n="end.newRecord" hidden>YENİ REKOR!</span>
              <span class="count-badge" data-result-mode>OVERDRIVE</span>
            </div>

            <div class="result-stats-grid">
              <div class="result-stat-box" data-result-score-box>
                <span class="result-stat-label" data-i18n="end.finalScore">Son Skor</span>
                <span class="result-stat-val" data-result="score">0</span>
              </div>
              <div class="result-stat-box" data-result-time-box>
                <span class="result-stat-label" data-result-time-label>Tamamlama Süresi</span>
                <span class="result-stat-val" data-result="time">00:00.000</span>
              </div>
              <div class="result-stat-box">
                <span class="result-stat-label" data-i18n="end.finalLevel">Seviye</span>
                <span class="result-stat-val" data-result="level">1</span>
              </div>
              <div class="result-stat-box">
                <span class="result-stat-label" data-i18n="end.finalLines">Satır</span>
                <span class="result-stat-val" data-result="lines">0</span>
              </div>
              <div class="result-stat-box">
                <span class="result-stat-label" data-i18n="hud.combo">Kombo</span>
                <span class="result-stat-val" data-result="maxCombo">0x</span>
              </div>
            </div>

            <p class="result-rank" data-result-rank hidden></p>

            <form class="save-score-row" data-save-score-form>
              <input
                type="text"
                class="player-name-input"
                maxlength="20"
                autocapitalize="none"
                autocorrect="off"
                autocomplete="nickname"
                enterkeyhint="done"
                data-player-name
                data-i18n-aria="aria.playerName"
                aria-label="Oyuncu adı"
              />
              <button type="submit" class="btn-secondary" data-save-score-btn>Liderlik Tablosuna Kaydet</button>
            </form>
            <div class="inline-error" role="alert" data-save-error hidden>
              <span data-save-error-text></span>
              <button type="button" class="btn-secondary" data-action="retry-save" data-save-retry data-i18n="end.retry">Tekrar dene</button>
            </div>

            <div class="menu-actions-row">
              <button type="button" class="btn-primary" data-action="play-again" data-i18n="end.playAgain">TEKRAR OYNA</button>
              <button type="button" class="btn-secondary" data-action="open-leaderboard-result" data-i18n="menu.leaderboard">LİDERLİK TABLOSU</button>
              <button type="button" class="btn-secondary" data-action="main-menu" data-i18n="pause.mainMenu">ANA MENÜ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Confirm Dialog (restart / main menu from pause) -->
      <div class="overlay-backdrop" data-confirm-overlay hidden>
        <div class="modal-panel modal-panel-narrow confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-confirm-title" aria-describedby="dlg-confirm-body" tabindex="-1">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" id="dlg-confirm-title" data-i18n="confirm.title">Emin misin?</h2>
            </div>
            <p class="confirm-body" id="dlg-confirm-body" data-confirm-body></p>
            <div class="confirm-actions">
              <button type="button" class="btn-secondary" data-confirm-cancel data-i18n="confirm.cancel">Vazgeç</button>
              <button type="button" class="btn-primary btn-danger" data-confirm-ok data-i18n="confirm.confirm">Onayla</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Achievement Toast Queue -->
      <div class="toast-container" aria-live="polite"></div>
      <div class="sr-only" aria-live="polite" aria-atomic="true" data-sr-live></div>
    `;

    const q = (sel) => this.rootEl.querySelector(sel);

    this.canvasLayer = q('.canvas-layer');
    this.hudLayer = q('.hud-layer');
    this.countdownOverlay = q('.countdown-overlay');
    this.countdownNumEl = q('[data-countdown-num]');
    this.toastContainer = q('.toast-container');
    this.srLive = q('[data-sr-live]');

    this.overlays = {
      menu: q('[data-overlay="menu"]'),
      paused: q('[data-overlay="paused"]'),
      settings: q('[data-overlay="settings"]'),
      leaderboard: q('[data-overlay="leaderboard"]'),
      achievements: q('[data-overlay="achievements"]'),
      result: q('[data-overlay="result"]'),
    };

    this.confirmRefs = {
      overlay: q('[data-confirm-overlay]'),
      panel: q('.confirm-dialog'),
      body: q('[data-confirm-body]'),
      cancel: q('[data-confirm-cancel]'),
      ok: q('[data-confirm-ok]'),
    };

    this.hudRefs = {
      modeLabel: q('[data-hud="modeLabel"]'),
      stopwatch: q('[data-hud="stopwatch"]'),
      score: q('[data-hud="score"]'),
      level: q('[data-hud="level"]'),
      lines: q('[data-hud="lines"]'),
      comboPill: q('[data-hud="comboPill"]'),
      muteBtn: q('[data-action="mute"]'),
      soundOnIcon: q('[data-icon="sound-on"]'),
      soundOffIcon: q('[data-icon="sound-off"]'),
      overdriveDock: q('[data-hud="overdriveDock"]'),
      energyValue: q('[data-hud="energyValue"]'),
      energyFill: q('[data-hud="energyFill"]'),
      chronoWrap: q('[data-hud="chronoWrap"]'),
      chronoLabel: q('[data-hud="chronoLabel"]'),
      chronoFill: q('[data-hud="chronoFill"]'),
      touchControls: q('[data-hud="touchControls"]'),
    };

    this._powerRefs = {};
    DEFAULT_POWERUPS.forEach(({ type }) => {
      this._powerRefs[type] = {
        btn: q(`[data-powerup="${type}"]`),
        costEl: q(`[data-powerup-cost="${type}"]`),
        keyEl: q(`[data-powerup-key="${type}"]`),
        tooltip: q(`[data-powerup-tooltip="${type}"]`),
        hideTimer: null,
      };
    });

    this.resultRefs = {
      title: q('[data-result-title]'),
      mode: q('[data-result-mode]'),
      record: q('[data-result-record]'),
      scoreBox: q('[data-result-score-box]'),
      score: q('[data-result="score"]'),
      timeBox: q('[data-result-time-box]'),
      timeLabel: q('[data-result-time-label]'),
      time: q('[data-result="time"]'),
      level: q('[data-result="level"]'),
      lines: q('[data-result="lines"]'),
      combo: q('[data-result="maxCombo"]'),
      rank: q('[data-result-rank]'),
      form: q('[data-save-score-form]'),
      nameInput: q('[data-player-name]'),
      saveBtn: q('[data-save-score-btn]'),
      error: q('[data-save-error]'),
      errorText: q('[data-save-error-text]'),
      retryBtn: q('[data-save-retry]'),
    };

    this.keybindList = q('[data-keybind-list]');
    this.pauseControlsList = q('[data-pause-controls-list]');
    this.controlsLegend = q('[data-controls-legend]');
    this.autoPauseHintEl = q('[data-auto-pause-hint]');
  }

  _listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    this._boundListeners.push({ target, event, handler, options });
  }

  _setTimer(fn, ms) {
    const id = setTimeout(() => {
      this._miscTimers.delete(id);
      if (!this._disposed) fn();
    }, ms);
    this._miscTimers.add(id);
    return id;
  }

  _clearTimer(id) {
    if (id == null) return;
    clearTimeout(id);
    this._miscTimers.delete(id);
  }

  _bindEvents() {
    this._listen(this.rootEl, 'click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      const rebindBtn = target.closest('[data-rebind]');
      if (this.isCapturingKey && rebindBtn?.getAttribute('data-rebind') !== this._captureAction) {
        this._cancelKeyCapture();
      }
      if (rebindBtn) {
        this._playUiClick();
        const action = rebindBtn.getAttribute('data-rebind');
        if (this.isCapturingKey && this._captureAction === action) {
          this._cancelKeyCapture();
        } else {
          this._startKeyCapture(action);
        }
        return;
      }

      if (target.closest('[data-confirm-cancel]')) {
        this._playUiClick();
        this._closeConfirm(false);
        return;
      }
      if (target.closest('[data-confirm-ok]')) {
        this._playUiClick();
        this._closeConfirm(true);
        return;
      }

      const toastAction = target.closest('[data-toast-undo]');
      if (toastAction) {
        this._playUiClick();
        this._undoSettingsReset(toastAction);
        return;
      }

      const modeCard = target.closest('[data-select-mode]');
      if (modeCard) {
        this._playUiClick();
        const mode = modeCard.getAttribute('data-select-mode');
        if (MODE_IDS.includes(mode)) {
          this.selectedMode = mode;
          this._syncModeCards();
          this._updateSetting('lastMode', mode);
        }
        return;
      }

      const themeBtn = target.closest('[data-set-theme]');
      if (themeBtn) {
        this._playUiClick();
        const theme = themeBtn.getAttribute('data-set-theme');
        if (THEME_IDS.includes(theme)) {
          this._updateSetting('theme', theme);
        }
        return;
      }

      const langBtn = target.closest('[data-set-lang]');
      if (langBtn) {
        this._playUiClick();
        const lang = langBtn.getAttribute('data-set-lang');
        if (lang === 'tr' || lang === 'en') {
          this._updateSetting('language', lang);
        }
        return;
      }

      const qualityBtn = target.closest('[data-set-quality]');
      if (qualityBtn) {
        this._playUiClick();
        const quality = qualityBtn.getAttribute('data-set-quality');
        if (QUALITY_IDS.includes(quality)) {
          this._updateSetting('quality', quality);
        }
        return;
      }

      const toggleChip = target.closest('[data-setting-toggle]');
      if (toggleChip) {
        this._playUiClick();
        const key = toggleChip.getAttribute('data-setting-toggle');
        if (key === 'sound') {
          this._toggleMute();
          this._syncSettingsControls(this._getSettings());
        } else {
          this._updateSetting(key, !this._getSettings()[key]);
        }
        return;
      }

      const lbTab = target.closest('[data-lb-tab]');
      if (lbTab) {
        this._playUiClick();
        const mode = lbTab.getAttribute('data-lb-tab');
        this.leaderboardMode = MODE_IDS.includes(mode) ? mode : 'overdrive';
        this._syncLeaderboardTabs();
        this.refreshLeaderboard();
        return;
      }

      const powerBtn = target.closest('[data-powerup]');
      if (powerBtn) {
        const type = powerBtn.getAttribute('data-powerup');
        if (this._suppressPowerClick === type) {
          // Click that ends a long-press only reveals the description.
          this._suppressPowerClick = null;
          return;
        }
        if (powerBtn.getAttribute('aria-disabled') === 'true') return;
        this._playUiClick();
        this._vibrate(14);
        this.callbacks.onPowerUp?.(type);
        if (this.currentScreen === 'playing') powerBtn.blur();
        return;
      }

      const actionBtn = target.closest('[data-action]');
      if (actionBtn) {
        this._handleAction(actionBtn.getAttribute('data-action'), actionBtn);
      }
    });

    // Range sliders in Settings (volume %, DAS/ARR ms)
    this._listen(this.rootEl, 'input', (e) => {
      const slider = e.target instanceof HTMLInputElement ? e.target : null;
      if (!slider) return;
      const volKey = slider.getAttribute('data-setting-range');
      if (volKey) {
        const val = Math.max(0, Math.min(100, Math.round(Number(slider.value) || 0)));
        const valEl = this.rootEl.querySelector(`[data-setting-val="${volKey}"]`);
        if (valEl) valEl.textContent = `${val}%`;
        slider.setAttribute('aria-valuetext', `${val}%`);
        this._updateSetting(volKey, val);
        return;
      }
      const msKey = slider.getAttribute('data-setting-ms');
      if (msKey && HANDLING_RANGES[msKey]) {
        const r = HANDLING_RANGES[msKey];
        const val = Math.max(r.min, Math.min(r.max, Math.round(Number(slider.value) || 0)));
        const text = this._t('settings.ms', { value: val });
        const valEl = this.rootEl.querySelector(`[data-setting-ms-val="${msKey}"]`);
        if (valEl) valEl.textContent = text;
        slider.setAttribute('aria-valuetext', text);
        this._updateSetting(msKey, val);
      }
    });

    // Save score form on Game Over / Victory
    if (this.resultRefs.form) {
      this._listen(this.resultRefs.form, 'submit', (e) => {
        e.preventDefault();
        this._playUiClick();
        this._submitScore();
      });
    }

    // Capture-phase keyboard: key rebinding, confirm dialog isolation, focus trap.
    this._listen(window, 'keydown', (e) => this._onGlobalKeyDown(e), true);

    this._bindTouchButtons();
    this._bindCanvasGestures();
    this._bindPowerTooltips();

    // Release any held touch inputs if window loses focus or tab hides
    this._listen(window, 'blur', () => {
      this._releaseAllTouchInputs();
      if (this.isCapturingKey) this._cancelKeyCapture();
    });
    this._listen(document, 'visibilitychange', () => {
      if (document.hidden) this._releaseAllTouchInputs();
    });
  }

  /**
   * Window keydown listener (capture phase) — runs before main.js gameplay handlers.
   * @param {KeyboardEvent} e
   */
  _onGlobalKeyDown(e) {
    if (this._disposed) return;

    if (this.isCapturingKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape' || !e.code) {
        this._cancelKeyCapture();
      } else {
        this._applyKeyCapture(e.code);
      }
      return;
    }

    const confirmOpen = this.confirmRefs.overlay && !this.confirmRefs.overlay.hidden;
    if (confirmOpen) {
      // Keep gameplay / pause shortcuts away from the game while the dialog is up.
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        e.preventDefault();
        this._closeConfirm(false);
        return;
      }
    }

    if (e.key === 'Tab') {
      this._trapFocus(e);
    }
  }

  _getTopDialog() {
    if (this.confirmRefs.overlay && !this.confirmRefs.overlay.hidden) {
      return this.confirmRefs.panel;
    }
    const key = this.activeSubModal
      || (this.currentScreen === 'gameover' || this.currentScreen === 'victory' ? 'result' : this.currentScreen);
    const overlay = this.overlays[key];
    if (!overlay || overlay.hidden) return null;
    return overlay.querySelector('[role="dialog"]');
  }

  _getFocusable(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementVisible);
  }

  _trapFocus(e) {
    const dialog = this._getTopDialog();
    if (!dialog) return;
    const items = this._getFocusable(dialog);
    if (items.length === 0) {
      e.preventDefault();
      this._focusEl(dialog);
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = active && dialog.contains(active);
    if (e.shiftKey) {
      if (!inside || active === first || active === dialog) {
        e.preventDefault();
        this._focusEl(last);
      }
    } else if (!inside || active === last) {
      e.preventDefault();
      this._focusEl(first);
    }
  }

  _focusEl(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }

  /** Moves focus into the dialog for the given screen. */
  _focusScreen(screen) {
    let target = null;
    if (screen === 'menu') {
      target = this.rootEl.querySelector('[data-action="start-game"]');
    } else if (screen === 'paused') {
      target = this.overlays.paused?.querySelector('[data-action="resume"]');
    } else if (screen === 'gameover' || screen === 'victory') {
      const { form, nameInput } = this.resultRefs;
      const finePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
      if (finePointer && form && !form.hidden && nameInput && !this._scoreSubmitted) {
        target = nameInput;
      } else {
        target = this.overlays.result?.querySelector('[data-action="play-again"]');
      }
    }
    if (target) this._focusEl(target);
  }

  _bindTouchButtons() {
    const touchBtns = this.rootEl.querySelectorAll('[data-touch]');
    touchBtns.forEach((btn) => {
      const action = btn.getAttribute('data-touch');

      this._listen(btn, 'pointerdown', (e) => {
        if (this.currentScreen !== 'playing') return;
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('is-pressed');
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if synthetic event
        }
        this._vibrate(10);

        if (action === 'left') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this._heldMoveDir = -1;
          this.callbacks.onMove?.(-1, true);
        } else if (action === 'right') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this._heldMoveDir = 1;
          this.callbacks.onMove?.(1, true);
        } else if (action === 'down') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this._heldSoftDrop = true;
          this.callbacks.onSoftDrop?.(true);
        } else if (action === 'rotate') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this.callbacks.onRotate?.(1);
        } else if (action === 'harddrop') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this.callbacks.onHardDrop?.();
        } else if (action === 'hold') {
          this._activeTouchButtons.set(e.pointerId, { action, btn });
          this.callbacks.onHold?.();
        }
      });

      const releasePointer = (e) => {
        btn.classList.remove('is-pressed');
        const tracked = this._activeTouchButtons.get(e.pointerId);
        if (!tracked) return;
        this._activeTouchButtons.delete(e.pointerId);
        if (tracked.action === 'left') {
          this._heldMoveDir = 0;
          this.callbacks.onMove?.(-1, false);
        } else if (tracked.action === 'right') {
          this._heldMoveDir = 0;
          this.callbacks.onMove?.(1, false);
        } else if (tracked.action === 'down') {
          this._heldSoftDrop = false;
          this.callbacks.onSoftDrop?.(false);
        }
      };

      this._listen(btn, 'pointerup', releasePointer);
      this._listen(btn, 'pointercancel', releasePointer);
      this._listen(btn, 'lostpointercapture', releasePointer);
    });
  }

  /** Power-up descriptions: long-press on touch, hover / keyboard focus on desktop. */
  _bindPowerTooltips() {
    Object.entries(this._powerRefs).forEach(([type, refs]) => {
      const { btn } = refs;
      if (!btn) return;
      let pressTimer = null;

      this._listen(btn, 'pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        this._clearTimer(pressTimer);
        pressTimer = this._setTimer(() => {
          pressTimer = null;
          this._suppressPowerClick = type;
          this._vibrate(8);
          this._showPowerTooltip(type, true);
          this._setTimer(() => {
            if (this._suppressPowerClick === type) this._suppressPowerClick = null;
          }, 1200);
        }, LONG_PRESS_MS);
      });

      const endPress = (e) => {
        if (e.pointerType === 'mouse') return;
        this._clearTimer(pressTimer);
        pressTimer = null;
        if (refs.tooltip?.classList.contains('is-visible')) {
          this._clearTimer(refs.hideTimer);
          refs.hideTimer = this._setTimer(() => this._showPowerTooltip(type, false), 1600);
        }
      };
      this._listen(btn, 'pointerup', endPress);
      this._listen(btn, 'pointercancel', endPress);
      this._listen(btn, 'pointerleave', (e) => {
        if (e.pointerType === 'mouse') {
          if (document.activeElement !== btn) this._showPowerTooltip(type, false);
          return;
        }
        endPress(e);
      });
      this._listen(btn, 'pointerenter', (e) => {
        if (e.pointerType === 'mouse') this._showPowerTooltip(type, true);
      });
      this._listen(btn, 'focus', () => {
        if (btn.matches(':focus-visible')) this._showPowerTooltip(type, true);
      });
      this._listen(btn, 'blur', () => this._showPowerTooltip(type, false));
      this._listen(btn, 'contextmenu', (e) => e.preventDefault());
    });
  }

  _showPowerTooltip(type, visible) {
    const refs = this._powerRefs[type];
    if (!refs?.tooltip) return;
    this._clearTimer(refs.hideTimer);
    refs.hideTimer = null;
    if (visible) {
      Object.entries(this._powerRefs).forEach(([other, r]) => {
        if (other !== type) r.tooltip?.classList.remove('is-visible');
      });
    }
    refs.tooltip.classList.toggle('is-visible', Boolean(visible));
  }

  _hideAllPowerTooltips() {
    Object.keys(this._powerRefs).forEach((type) => this._showPowerTooltip(type, false));
  }

  _bindCanvasGestures() {
    const STEP_PX = 28;

    this._listen(this.canvasLayer, 'pointerdown', (e) => {
      if (this.currentScreen !== 'playing' || e.pointerType !== 'touch') return;
      if (this._canvasGesture) return;
      this._canvasGesture = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastStepX: e.clientX,
        startTime: performance.now(),
        didStep: false,
        didHardDrop: false,
        softDropping: false,
      };
    });

    this._listen(this.canvasLayer, 'pointermove', (e) => {
      const g = this._canvasGesture;
      if (!g || g.pointerId !== e.pointerId || this.currentScreen !== 'playing') return;

      const dxTotal = e.clientX - g.startX;
      const dyTotal = e.clientY - g.startY;
      const dxStep = e.clientX - g.lastStepX;

      if (Math.abs(dxStep) >= STEP_PX && Math.abs(dxTotal) >= Math.abs(dyTotal) * 0.75) {
        const steps = Math.trunc(dxStep / STEP_PX);
        const dir = steps > 0 ? 1 : -1;
        for (let i = 0; i < Math.abs(steps); i += 1) {
          this.callbacks.onStepMove?.(dir);
        }
        g.lastStepX += steps * STEP_PX;
        g.didStep = true;
        this._vibrate(6);
        return;
      }

      if (!g.didStep && !g.didHardDrop) {
        const elapsed = Math.max(1, performance.now() - g.startTime);
        const velocityY = dyTotal / elapsed;
        if (dyTotal > 68 && velocityY > 0.55) {
          if (g.softDropping) {
            g.softDropping = false;
            this.callbacks.onSoftDrop?.(false);
          }
          g.didHardDrop = true;
          this._vibrate(14);
          this.callbacks.onHardDrop?.();
        } else if (dyTotal > 30 && !g.softDropping) {
          g.softDropping = true;
          this.callbacks.onSoftDrop?.(true);
        }
      }
    });

    const endGesture = (e) => {
      const g = this._canvasGesture;
      if (!g || g.pointerId !== e.pointerId) return;
      this._canvasGesture = null;

      if (g.softDropping) {
        this.callbacks.onSoftDrop?.(false);
      }

      if (
        e.type === 'pointerup' &&
        this.currentScreen === 'playing' &&
        !g.didStep &&
        !g.didHardDrop &&
        !g.softDropping
      ) {
        const dist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
        const dur = performance.now() - g.startTime;
        if (dist < 14 && dur < 280) {
          this._vibrate(8);
          this.callbacks.onRotate?.(1);
        }
      }
    };

    this._listen(this.canvasLayer, 'pointerup', endGesture);
    this._listen(this.canvasLayer, 'pointercancel', endGesture);
    this._listen(this.canvasLayer, 'lostpointercapture', endGesture);
  }

  _releaseAllTouchInputs() {
    if (this._heldMoveDir !== 0) {
      const dir = this._heldMoveDir;
      this._heldMoveDir = 0;
      this.callbacks.onMove?.(dir, false);
    }
    if (this._heldSoftDrop || this._canvasGesture?.softDropping) {
      this._heldSoftDrop = false;
      this.callbacks.onSoftDrop?.(false);
    }
    this._canvasGesture = null;
    this._activeTouchButtons.forEach(({ btn }) => btn.classList.remove('is-pressed'));
    this._activeTouchButtons.clear();
  }

  _toggleMute() {
    if (typeof this.callbacks.onToggleMute === 'function') {
      this.callbacks.onToggleMute();
    } else {
      this._updateSetting('muted', !this._getSettings().muted);
    }
    this._updateMuteIcon(Boolean(this._getSettings().muted));
  }

  /** True when leaving the current run would throw away progress. */
  _needsLeaveConfirm() {
    return this.currentScreen === 'paused' && (Number(this._lastState.score) || 0) > 0;
  }

  _handleAction(action, sourceEl = null) {
    switch (action) {
      case 'start-game':
        this._playUiClick();
        this.callbacks.onStartGame?.(this.selectedMode);
        break;
      case 'pause':
        this._playUiClick();
        this.callbacks.onPause?.();
        break;
      case 'resume':
        this._playUiClick();
        this.startCountdown(
          (n) => this.callbacks.onCountdownTick?.(n),
          () => {
            this.showScreen('playing');
            this.callbacks.onResume?.();
          }
        );
        break;
      case 'restart':
        this._playUiClick();
        if (this._needsLeaveConfirm()) {
          this._openConfirm('restart', sourceEl);
        } else {
          this.callbacks.onRestart?.();
        }
        break;
      case 'play-again':
        this._playUiClick();
        this.callbacks.onRestart?.();
        break;
      case 'main-menu':
        this._playUiClick();
        if (this._needsLeaveConfirm()) {
          this._openConfirm('menu', sourceEl);
        } else {
          this.activeSubModal = null;
          this.callbacks.onMainMenu?.();
        }
        break;
      case 'mute':
        this._toggleMute();
        if (this.currentScreen === 'playing' && sourceEl) sourceEl.blur();
        break;
      case 'open-settings':
        this._playUiClick();
        this.settingsReturnScreen = 'menu';
        this._openSubModal('settings', sourceEl);
        break;
      case 'open-settings-from-pause':
        this._playUiClick();
        this.settingsReturnScreen = 'paused';
        this._openSubModal('settings', sourceEl);
        break;
      case 'close-settings':
        this._playUiClick();
        this._cancelKeyCapture();
        this._closeSubModal(this.settingsReturnScreen === 'paused' ? 'paused' : 'menu');
        break;
      case 'open-leaderboard':
        this._playUiClick();
        this.leaderboardMode = this.selectedMode;
        this._openSubModal('leaderboard', sourceEl);
        this.refreshLeaderboard();
        break;
      case 'open-leaderboard-result':
        this._playUiClick();
        this.leaderboardMode = MODE_IDS.includes(this._lastState.mode) ? this._lastState.mode : this.selectedMode;
        this._openSubModal('leaderboard', sourceEl);
        this.refreshLeaderboard();
        break;
      case 'open-achievements':
        this._playUiClick();
        this._openSubModal('achievements', sourceEl);
        this.refreshAchievements();
        break;
      case 'close-submodal':
        this._playUiClick();
        this._closeSubModal(this.currentScreen);
        break;
      case 'reset-settings':
        this._playUiClick();
        this._resetSettingsWithUndo();
        break;
      case 'reset-keys':
        this._playUiClick();
        this._cancelKeyCapture();
        this._updateSetting('keyBindings', JSON.parse(JSON.stringify(BASE_BINDINGS)));
        break;
      case 'retry-save':
        this._playUiClick();
        this._submitScore();
        break;
      default:
        break;
    }
  }

  _openSubModal(modalName, opener = null) {
    this.activeSubModal = modalName;
    this._subModalOpener = opener || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    Object.entries(this.overlays).forEach(([key, el]) => {
      if (el) el.hidden = key !== modalName;
    });
    if (modalName === 'leaderboard') {
      this._syncLeaderboardTabs();
    }
    if (modalName === 'settings') {
      this._syncSettingsControls(this._getSettings());
      this._renderBindingViews(true);
    }
    const dialog = this.overlays[modalName]?.querySelector('[role="dialog"]');
    const first = this._getFocusable(dialog)[0];
    this._focusEl(first || dialog);
  }

  _closeSubModal(returnScreen) {
    const opener = this._subModalOpener;
    this._subModalOpener = null;
    this.activeSubModal = null;
    this.showScreen(returnScreen);
    if (opener && isElementVisible(opener)) {
      this._focusEl(opener);
    }
  }

  /**
   * Closes the top-most sub-modal / confirm dialog / key capture.
   * @returns {boolean} true if something was closed.
   */
  closeActiveModal() {
    if (this.isCapturingKey) {
      this._cancelKeyCapture();
      return true;
    }
    if (this.confirmRefs.overlay && !this.confirmRefs.overlay.hidden) {
      this._closeConfirm(false);
      return true;
    }
    if (this.activeSubModal) {
      this._handleAction(this.activeSubModal === 'settings' ? 'close-settings' : 'close-submodal');
      return true;
    }
    return false;
  }

  _openConfirm(kind, opener = null) {
    const { overlay, body, cancel } = this.confirmRefs;
    if (!overlay) return;
    this._confirmAction = kind;
    this._confirmOpener = opener || (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (body) body.textContent = this._t(kind === 'restart' ? 'confirm.restartBody' : 'confirm.menuBody');
    overlay.hidden = false;
    this._focusEl(cancel);
  }

  _closeConfirm(confirmed) {
    const { overlay } = this.confirmRefs;
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    const kind = this._confirmAction;
    const opener = this._confirmOpener;
    this._confirmAction = null;
    this._confirmOpener = null;
    if (!confirmed) {
      if (opener && isElementVisible(opener)) this._focusEl(opener);
      return;
    }
    if (kind === 'restart') {
      this.callbacks.onRestart?.();
    } else if (kind === 'menu') {
      this.activeSubModal = null;
      this.callbacks.onMainMenu?.();
    }
  }

  /* ---------------- Key rebinding ---------------- */

  _startKeyCapture(action) {
    if (!ACTION_IDS.includes(action)) return;
    this._cancelKeyCapture();
    this.isCapturingKey = true;
    this._captureAction = action;
    const btn = this.keybindList?.querySelector(`[data-rebind="${action}"]`);
    if (btn) {
      btn.classList.add('is-capturing');
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = this._t('settings.pressKey');
    }
  }

  _cancelKeyCapture() {
    if (!this.isCapturingKey) return;
    const action = this._captureAction;
    this.isCapturingKey = false;
    this._captureAction = null;
    this._renderKeybindRows();
    const btn = this.keybindList?.querySelector(`[data-rebind="${action}"]`);
    if (btn && isElementVisible(btn)) this._focusEl(btn);
  }

  _applyKeyCapture(code) {
    const action = this._captureAction;
    const bindings = this._getKeyBindings();
    ACTION_IDS.forEach((other) => {
      if (other !== action) bindings[other] = bindings[other].filter((c) => c !== code);
    });
    const current = bindings[action] || [];
    const next = [code, ...current.slice(1).filter((c) => c !== code)];
    if (action === 'pause' && !next.includes('Escape')) next.push('Escape');
    bindings[action] = next;

    this.isCapturingKey = false;
    this._captureAction = null;
    this._updateSetting('keyBindings', bindings);
    this._renderBindingViews(true);
    const btn = this.keybindList?.querySelector(`[data-rebind="${action}"]`);
    if (btn) this._focusEl(btn);
  }

  /** Re-renders every view that shows key bindings. */
  _renderBindingViews(force = false) {
    const mode = MODE_IDS.includes(this._lastState?.mode) ? this._lastState.mode : this.selectedMode;
    const sig = `${this._getLang()}|${mode}|${JSON.stringify(this._getKeyBindings())}`;
    if (!force && sig === this._bindingSig) return;
    this._bindingSig = sig;
    if (!this.isCapturingKey) this._renderKeybindRows();
    this._renderPauseControls();
    this._renderMenuLegend();
    this._renderPowerKeys();
  }

  _renderKeybindRows() {
    if (!this.keybindList) return;
    const bindings = this._getKeyBindings();
    this.keybindList.innerHTML = ACTION_IDS.map((action) => {
      const label = this._t(`actions.${action}`);
      const keys = formatBinding(bindings[action]);
      return `
        <div class="keybind-row">
          <span class="keybind-action" id="kb-label-${action}">${escapeHtml(label)}</span>
          <button type="button" class="keybind-btn" data-rebind="${action}" aria-pressed="false"
            aria-label="${escapeHtml(`${label}: ${keys}`)}" aria-describedby="sl-rebind-hint">${escapeHtml(keys)}</button>
        </div>`;
    }).join('');
  }

  _renderPauseControls() {
    if (!this.pauseControlsList) return;
    const bindings = this._getKeyBindings();
    const mode = MODE_IDS.includes(this._lastState.mode) ? this._lastState.mode : this.selectedMode;
    this.pauseControlsList.innerHTML = ACTION_IDS
      .filter((action) => mode === 'overdrive' || !POWER_ACTIONS.includes(action))
      .map(
        (action) => `
        <li><span class="kbd-key">${escapeHtml(formatBinding(bindings[action]))}</span> <span>${escapeHtml(this._t(`actions.${action}`))}</span></li>`
      )
      .join('');
  }

  _renderMenuLegend() {
    if (!this.controlsLegend) return;
    const bindings = this._getKeyBindings();
    this.controlsLegend.innerHTML = LEGEND_ITEMS.map(({ actions, key, primaryOnly }) => {
      const lists = actions.map((a) => bindings[a] || []);
      const depth = primaryOnly ? 1 : Math.max(0, ...lists.map((l) => l.length));
      const groups = [];
      for (let i = 0; i < depth; i += 1) {
        const labels = [];
        lists.forEach((l) => {
          const label = prettyKeyCode(l[i]);
          if (label && !labels.includes(label)) labels.push(label);
        });
        const group = labels.join(' ');
        if (group && !groups.includes(group)) groups.push(group);
      }
      return `<span class="legend-item"><span class="kbd-key">${escapeHtml(groups.join(' / ') || '—')}</span> <span>${escapeHtml(this._t(key))}</span></span>`;
    }).join('');
  }

  _renderPowerKeys() {
    const bindings = this._getKeyBindings();
    DEFAULT_POWERUPS.forEach(({ type }) => {
      const keyEl = this._powerRefs[type]?.keyEl;
      const label = prettyKeyCode((bindings[type] || [])[0]);
      if (keyEl) keyEl.textContent = label ? `[${label}]` : '';
    });
  }

  /* ---------------- Settings reset + undo ---------------- */

  _resetSettingsWithUndo() {
    if (!this.settingsManager || typeof this.settingsManager.reset !== 'function') return;
    this._cancelKeyCapture();
    const prev = JSON.parse(JSON.stringify(this._getSettings()));
    const defaults = this.settingsManager.reset();
    this._applySettingsToDom(defaults || this._getSettings());
    this.refreshTranslations();
    this._showToast({
      icon: '↺',
      title: this._t('settings.resetDone'),
      actionLabel: this._t('settings.undo'),
      payload: prev,
      duration: 6000,
    });
  }

  _undoSettingsReset(actionBtn) {
    const toast = actionBtn.closest('.achievement-toast');
    const prev = toast?._undoPayload;
    if (prev && this.settingsManager && typeof this.settingsManager.update === 'function') {
      this.settingsManager.update(prev);
      this._applySettingsToDom(this._getSettings());
      this.refreshTranslations();
    }
    if (toast) this._dismissToast(toast);
  }

  _playUiClick() {
    this.callbacks.onUiClick?.();
  }

  _vibrate(ms) {
    if (this.settingsManager && typeof this.settingsManager.vibrate === 'function') {
      this.settingsManager.vibrate(ms);
    }
  }

  _announce(text) {
    if (!this.srLive || !text) return;
    this.srLive.textContent = '';
    this._setTimer(() => {
      if (this.srLive) this.srLive.textContent = text;
    }, 30);
  }

  _syncModeCards() {
    this.rootEl.querySelectorAll('[data-select-mode]').forEach((el) => {
      const on = el.getAttribute('data-select-mode') === this.selectedMode;
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
  }

  _syncLeaderboardTabs() {
    this.rootEl.querySelectorAll('[data-lb-tab]').forEach((el) => {
      const on = el.getAttribute('data-lb-tab') === this.leaderboardMode;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });
  }

  _syncQuickThemeAndLang(theme, lang) {
    this.rootEl.querySelectorAll('[data-set-theme]').forEach((el) => {
      const on = el.getAttribute('data-set-theme') === theme;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });
    this.rootEl.querySelectorAll('[data-set-lang]').forEach((el) => {
      const on = el.getAttribute('data-set-lang') === lang;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });
  }

  _syncSettingsControls(settings) {
    const quality = QUALITY_IDS.includes(settings.quality) ? settings.quality : 'auto';
    this.rootEl.querySelectorAll('[data-set-quality]').forEach((el) => {
      const on = el.getAttribute('data-set-quality') === quality;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });

    VOLUME_KEYS.forEach((key) => {
      const val = Math.max(0, Math.min(100, Math.round(Number(settings[key]) || 0)));
      const input = this.rootEl.querySelector(`[data-setting-range="${key}"]`);
      const label = this.rootEl.querySelector(`[data-setting-val="${key}"]`);
      if (input && Number(input.value) !== val) input.value = String(val);
      if (input) input.setAttribute('aria-valuetext', `${val}%`);
      if (label) label.textContent = `${val}%`;
    });

    Object.entries(HANDLING_RANGES).forEach(([key, r]) => {
      const raw = Number(settings[key]);
      const val = Number.isFinite(raw) ? Math.max(r.min, Math.min(r.max, Math.round(raw))) : r.fallback;
      const input = this.rootEl.querySelector(`[data-setting-ms="${key}"]`);
      const label = this.rootEl.querySelector(`[data-setting-ms-val="${key}"]`);
      const text = this._t('settings.ms', { value: val });
      if (input && Number(input.value) !== val) input.value = String(val);
      if (input) input.setAttribute('aria-valuetext', text);
      if (label) label.textContent = text;
    });

    TOGGLE_KEYS.forEach((key) => {
      const btn = this.rootEl.querySelector(`[data-setting-toggle="${key}"]`);
      if (!btn) return;
      // "Ses" (sound) is the inverse of the persisted `muted` flag.
      const isOn = key === 'sound' ? !settings.muted : Boolean(settings[key]);
      btn.classList.toggle('is-on', isOn);
      btn.setAttribute('aria-pressed', String(isOn));
      btn.textContent = this._t(isOn ? 'settings.on' : 'settings.off');
    });

    this._syncModeCards();
  }

  _updateMuteIcon(muted) {
    if (!this.hudRefs.muteBtn) return;
    this.hudRefs.muteBtn.classList.toggle('is-muted', muted);
    if (this.hudRefs.soundOnIcon) this.hudRefs.soundOnIcon.hidden = muted;
    if (this.hudRefs.soundOffIcon) this.hudRefs.soundOffIcon.hidden = !muted;
    this.hudRefs.muteBtn.setAttribute('aria-label', this._t(muted ? 'aria.unmute' : 'aria.mute'));
    this.hudRefs.muteBtn.setAttribute('aria-pressed', String(muted));
  }

  _clearCountdownTimers() {
    while (this._countdownTimers.length > 0) {
      clearTimeout(this._countdownTimers.pop());
    }
  }

  /* ========================================================================
     Public API
     ======================================================================== */

  getCanvasContainer() {
    return this.canvasLayer;
  }

  /**
   * Shows / hides the "auto-paused because the tab was hidden" hint on the pause screen.
   * @param {boolean} visible
   */
  showAutoPausedHint(visible) {
    this._autoPausedHint = Boolean(visible);
    if (this.autoPauseHintEl) this.autoPauseHintEl.hidden = !this._autoPausedHint;
  }

  /**
   * Transitions visible UI layer to one of:
   * 'menu' | 'playing' | 'paused' | 'countdown' | 'gameover' | 'victory'
   * @param {'menu'|'playing'|'paused'|'countdown'|'gameover'|'victory'} screen
   */
  showScreen(screen) {
    const valid = ['menu', 'playing', 'paused', 'countdown', 'gameover', 'victory'];
    const nextScreen = valid.includes(screen) ? screen : 'menu';
    const prevScreen = this.currentScreen;

    if (nextScreen !== 'countdown') {
      this._clearCountdownTimers();
      this.countdownOverlay.hidden = true;
    }
    if (nextScreen !== 'playing') {
      this._releaseAllTouchInputs();
    }
    if (nextScreen !== 'paused') {
      this.showAutoPausedHint(false);
    }
    if (this.confirmRefs.overlay) this.confirmRefs.overlay.hidden = true;
    this._confirmAction = null;
    this._cancelKeyCapture();
    this._hideAllPowerTooltips();

    this.currentScreen = nextScreen;
    this.activeSubModal = null;

    this.canvasLayer.classList.toggle('is-playing', nextScreen === 'playing');
    const showHud = nextScreen !== 'menu';
    this.hudLayer.hidden = !showHud;
    if (this.hudRefs.touchControls) {
      this.hudRefs.touchControls.hidden = nextScreen !== 'playing';
    }

    this.countdownOverlay.hidden = nextScreen !== 'countdown';

    Object.entries(this.overlays).forEach(([key, el]) => {
      if (!el) return;
      if (key === 'result') {
        el.hidden = nextScreen !== 'gameover' && nextScreen !== 'victory';
      } else {
        el.hidden = key !== nextScreen;
      }
    });

    if (nextScreen === 'gameover' || nextScreen === 'victory') {
      const fresh = prevScreen !== nextScreen;
      this._populateResultModal(nextScreen === 'victory', fresh);
      if (fresh) this._announce(this._t(nextScreen === 'victory' ? 'end.sprintWin' : 'end.gameOver'));
    }
    if (nextScreen === 'paused') {
      this._renderBindingViews();
    }
    if (nextScreen === 'menu') {
      this.refreshAchievements();
    }

    if (nextScreen === 'playing' || nextScreen === 'countdown') {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.rootEl.contains(active)) active.blur();
    } else if (this._initialized) {
      this._focusScreen(nextScreen);
    }
  }

  /**
   * Runs animated 3 - 2 - 1 countdown (~650ms per step), invoking onTick(n) then onComplete().
   * @param {(n: number) => void} [onTick]
   * @param {() => void} [onComplete]
   */
  startCountdown(onTick, onComplete) {
    this._clearCountdownTimers();
    this.showScreen('countdown');

    const stepMs = 650;
    const triggerStep = (num) => {
      if (this._disposed) return;
      if (this.countdownNumEl) {
        this.countdownNumEl.textContent = String(num);
        this.countdownNumEl.style.animation = 'none';
        void this.countdownNumEl.offsetWidth;
        this.countdownNumEl.style.animation = '';
      }
      onTick?.(num);
    };

    triggerStep(3);

    this._countdownTimers.push(
      setTimeout(() => triggerStep(2), stepMs),
      setTimeout(() => triggerStep(1), stepMs * 2),
      setTimeout(() => {
        if (this._disposed) return;
        this.countdownOverlay.hidden = true;
        onComplete?.();
      }, stepMs * 3)
    );
  }

  /**
   * Updates live HUD readouts from game engine state snapshot.
   * Only writes to the DOM when a rendered value actually changes.
   * @param {object} state
   */
  renderState(state) {
    if (!state || typeof state !== 'object') return;
    if (state !== this._lastState) Object.assign(this._lastState, state);
    const s = this._lastState;
    const rc = this._rc;
    const h = this.hudRefs;

    const mode = MODE_IDS.includes(s.mode) ? s.mode : 'overdrive';
    const score = Math.max(0, Math.round(Number(s.score) || 0));
    const level = Math.max(1, Math.round(Number(s.level) || 1));
    const lines = Math.max(0, Math.round(Number(s.lines) || 0));
    const targetLines = Math.max(1, Math.round(Number(s.sprintTargetLines ?? s.targetLines ?? 40) || 40));
    const combo = Math.max(0, Math.round(Number(s.combo) || 0));
    const sprintTimeMs = Math.max(0, Math.floor(Number(s.sprintTimeMs) || 0));
    const isSprint = mode === 'sprint';
    const isOverdrive = mode === 'overdrive';

    if (rc.mode !== mode) {
      rc.mode = mode;
      if (h.modeLabel) h.modeLabel.textContent = this._t(`modes.${mode}.name`);
      if (h.stopwatch) h.stopwatch.hidden = !isSprint;
      // Energy dock + power-ups only exist in Overdrive.
      if (h.overdriveDock) h.overdriveDock.hidden = !isOverdrive;
    }
    if (rc.score !== score) {
      rc.score = score;
      if (h.score) h.score.textContent = score.toLocaleString(this._getLocale());
    }
    if (rc.level !== level) {
      if (rc.level !== undefined && level > rc.level && this.currentScreen === 'playing') {
        this._announce(`${this._t('hud.level')} ${level}`);
      }
      rc.level = level;
      if (h.level) h.level.textContent = String(level);
    }
    const linesText = isSprint ? `${lines} / ${targetLines}` : String(lines);
    if (rc.lines !== linesText) {
      rc.lines = linesText;
      if (h.lines) h.lines.textContent = linesText;
    }
    if (isSprint && rc.time !== sprintTimeMs) {
      rc.time = sprintTimeMs;
      if (h.stopwatch) h.stopwatch.textContent = formatTimeMs(sprintTimeMs);
    }

    const comboShown = combo >= 2 ? combo : 0;
    if (rc.combo !== comboShown) {
      rc.combo = comboShown;
      if (h.comboPill) {
        h.comboPill.hidden = comboShown === 0;
        if (comboShown) h.comboPill.textContent = this._t('hud.comboValue', { count: comboShown });
      }
    }

    if (isOverdrive) {
      const maxEnergy = Math.max(1, Number(s.maxEnergy) || 100);
      const energy = Math.max(0, Math.min(maxEnergy, Number(s.energy ?? s.overdriveEnergy ?? 0) || 0));
      const energyRatio = energy / maxEnergy;
      const pct = Math.round(energyRatio * 100);
      if (rc.energyPct !== pct) {
        rc.energyPct = pct;
        if (h.energyValue) h.energyValue.textContent = `${pct}%`;
      }
      const fill = energyRatio.toFixed(3);
      if (rc.energyFill !== fill) {
        rc.energyFill = fill;
        if (h.energyFill) h.energyFill.style.transform = `scaleX(${fill})`;
      }

      const chronoRemaining = Number(s.chronoRemaining ?? s.powerUps?.chrono?.remaining ?? 0) || 0;
      const chronoDuration = Math.max(0.1, Number(s.chronoDuration ?? s.powerUps?.chrono?.duration ?? 8) || 8);
      const chronoActive = Boolean(s.chronoActive || chronoRemaining > 0);
      if (rc.chronoActive !== chronoActive) {
        rc.chronoActive = chronoActive;
        if (h.chronoWrap) h.chronoWrap.hidden = !chronoActive;
      }
      if (chronoActive) {
        const ratio = Math.max(0, Math.min(1, chronoRemaining / chronoDuration)).toFixed(3);
        if (rc.chronoFill !== ratio) {
          rc.chronoFill = ratio;
          if (h.chronoFill) h.chronoFill.style.transform = `scaleX(${ratio})`;
        }
        const secs = chronoRemaining.toFixed(1);
        if (rc.chronoSecs !== secs) {
          rc.chronoSecs = secs;
          if (h.chronoLabel) h.chronoLabel.textContent = this._t('hud.chronoRemaining', { seconds: secs });
        }
      }

      const powerUpsAllowed = s.powerUpsEnabled !== false;
      if (!rc.power) rc.power = {};
      DEFAULT_POWERUPS.forEach(({ type, cost }) => {
        const refs = this._powerRefs[type];
        const info = s.powerUps?.[type];
        const effectiveCost = typeof info?.cost === 'number' ? info.cost : cost;
        const canUse =
          powerUpsAllowed && (typeof info?.ready === 'boolean' ? info.ready : energy >= effectiveCost);
        const isActive = type === 'chrono' && chronoActive;
        const key = `${canUse ? 1 : 0}|${isActive ? 1 : 0}|${effectiveCost}`;
        if (rc.power[type] === key) return;
        rc.power[type] = key;
        if (refs.costEl) refs.costEl.textContent = this._t('powerups.cost', { cost: effectiveCost });
        if (refs.btn) {
          refs.btn.setAttribute('aria-disabled', String(!canUse));
          refs.btn.classList.toggle('is-ready', canUse);
          refs.btn.classList.toggle('is-disabled', !canUse);
          refs.btn.classList.toggle('is-active', isActive);
        }
      });
    }

    if (typeof s.muted === 'boolean' && rc.muted !== s.muted) {
      rc.muted = s.muted;
      this._updateMuteIcon(s.muted);
    }
  }

  /* ---------------- Result modal + score saving ---------------- */

  _resultMode() {
    return MODE_IDS.includes(this._lastState.mode) ? this._lastState.mode : this.selectedMode;
  }

  _populateResultModal(isVictory, resetSubmission = true) {
    const r = this.resultRefs;
    const mode = this._resultMode();
    const isSprint = mode === 'sprint';
    const score = Math.max(0, Math.round(Number(this._lastState.score) || 0));
    this._resultIsVictory = isVictory;

    if (resetSubmission) {
      this._scoreSubmitted = false;
      this._submitting = false;
      this._isRecord = false;
      this._prevPersonalBest = null;
      this._lastRank = null;
      if (r.record) r.record.hidden = true;
      if (r.scoreBox) r.scoreBox.classList.remove('is-record');
      if (r.timeBox) r.timeBox.classList.remove('is-record');
      if (r.rank) r.rank.hidden = true;
      if (r.error) r.error.hidden = true;
      if (r.nameInput) {
        const saved = this._getSettings().playerName;
        r.nameInput.value = typeof saved === 'string' ? saved : '';
      }
      this._loadPersonalBest(mode, isVictory);
    }

    if (r.title) r.title.textContent = this._t(isVictory ? 'end.sprintWin' : 'end.gameOver');
    if (r.mode) r.mode.textContent = this._t(`modes.${mode}.name`);
    if (r.score) r.score.textContent = score.toLocaleString(this._getLocale());
    this._renderResultSecondary();
    if (r.level) r.level.textContent = String(this._lastState.level || 1);
    if (r.lines) r.lines.textContent = String(this._lastState.lines || 0);
    if (r.combo) {
      const maxCombo = Math.max(0, Math.round(Number(this._lastState.maxCombo ?? this._lastState.combo ?? 0) || 0));
      r.combo.textContent = `${maxCombo}x`;
    }
    // A failed sprint has no valid completion time, so it cannot be ranked.
    if (r.form) r.form.hidden = isSprint && !isVictory;
    if (r.nameInput) r.nameInput.placeholder = this._t('leaderboard.namePlaceholder');
    this._renderSaveButton();
    if (r.rank && this._lastRank) r.rank.textContent = this._t('end.rankLine', { rank: this._lastRank });
  }

  /** Second stat box: sprint completion time, or the previous personal best in other modes. */
  _renderResultSecondary() {
    const r = this.resultRefs;
    const mode = this._resultMode();
    if (mode === 'sprint') {
      r.timeBox?.classList.remove('result-pb');
      if (r.timeLabel) r.timeLabel.textContent = this._t('end.finalTime');
      if (r.time) r.time.textContent = formatTimeMs(this._lastState.sprintTimeMs || 0);
    } else {
      r.timeBox?.classList.add('result-pb');
      if (r.timeLabel) r.timeLabel.textContent = this._t('end.personalBest');
      const pb = this._prevPersonalBest;
      if (r.time) {
        r.time.textContent = pb && Number(pb.score) > 0
          ? Math.round(Number(pb.score)).toLocaleString(this._getLocale())
          : '—';
      }
    }
  }

  async _loadPersonalBest(mode, isVictory) {
    const token = ++this._resultToken;
    let pb = null;
    if (this.leaderboardService && typeof this.leaderboardService.getPersonalBest === 'function') {
      try {
        pb = await Promise.resolve(this.leaderboardService.getPersonalBest(mode));
      } catch {
        pb = null;
      }
    }
    if (this._disposed || token !== this._resultToken) return;
    this._prevPersonalBest = pb || null;

    const score = Math.max(0, Math.round(Number(this._lastState.score) || 0));
    let beats;
    if (mode === 'sprint') {
      const time = Number(this._lastState.sprintTimeMs) || 0;
      beats = isVictory && time > 0 && (!pb || !(Number(pb.timeMs) > 0) || time < Number(pb.timeMs));
    } else {
      beats = score > 0 && (!pb || score > (Number(pb.score) || 0));
    }
    if (beats) this._markRecord();
    this._renderResultSecondary();
  }

  _markRecord() {
    const r = this.resultRefs;
    this._isRecord = true;
    if (r.record) r.record.hidden = false;
    const box = this._resultMode() === 'sprint' ? r.timeBox : r.scoreBox;
    box?.classList.add('is-record');
  }

  _renderSaveButton() {
    const { saveBtn } = this.resultRefs;
    if (!saveBtn) return;
    saveBtn.disabled = this._scoreSubmitted || this._submitting;
    if (this._scoreSubmitted) {
      saveBtn.textContent = this._lastRank
        ? this._t('end.saved', { rank: this._lastRank })
        : this._t('end.savedNoRank');
    } else {
      saveBtn.textContent = this._t('end.saveScore');
    }
  }

  _showSaveError(allowRetry) {
    const r = this.resultRefs;
    if (r.errorText) r.errorText.textContent = this._t('end.saveError');
    if (r.retryBtn) r.retryBtn.hidden = !allowRetry;
    if (r.error) r.error.hidden = false;
  }

  async _submitScore() {
    if (this._scoreSubmitted || this._submitting) return;
    if (!this.leaderboardService || typeof this.leaderboardService.submitScore !== 'function') return;
    const r = this.resultRefs;
    const rawName = r.nameInput ? r.nameInput.value.trim().slice(0, 20) : '';
    const name = rawName || 'CYBER_PILOT';
    const mode = this._resultMode();

    this._submitting = true;
    if (r.error) r.error.hidden = true;
    this._renderSaveButton();

    let result;
    try {
      result = await this.leaderboardService.submitScore({
        mode,
        name,
        score: this._lastState.score || 0,
        timeMs: mode === 'sprint' ? Math.max(0, Math.floor(Number(this._lastState.sprintTimeMs) || 0)) : 0,
        level: this._lastState.level || 1,
        lines: this._lastState.lines || 0,
      });
    } catch (err) {
      if (this._disposed) return;
      this._submitting = false;
      this._renderSaveButton();
      this._showSaveError(!(err instanceof Error && err.message === 'invalid_sprint_time'));
      return;
    }
    if (this._disposed) return;

    this._submitting = false;
    this._scoreSubmitted = true;
    if (result?.id != null) this._savedEntryIds.add(result.id);
    else if (result?.entry?.id != null) this._savedEntryIds.add(result.entry.id);
    const rank = Number.isInteger(result?.rank) && result.rank > 0 ? result.rank : null;
    this._lastRank = rank;
    if (rank && r.rank) {
      r.rank.textContent = this._t('end.rankLine', { rank });
      r.rank.hidden = false;
    }
    if (result?.isPersonalBest && !this._isRecord) this._markRecord();
    if (rawName) this._updateSetting('playerName', rawName);
    this._renderSaveButton();
    this._announce(rank ? this._t('end.saved', { rank }) : this._t('end.savedNoRank'));
  }

  /* ---------------- Toasts ---------------- */

  _showToast({ icon, kicker, title, actionLabel, payload, duration = 3800 }) {
    if (!this.toastContainer || this._disposed) return null;
    const toast = document.createElement('div');
    toast.className = 'achievement-toast';
    toast.innerHTML = `
      <div class="toast-icon" aria-hidden="true">${escapeHtml(icon || '')}</div>
      <div>
        ${kicker ? `<div class="toast-kicker">${escapeHtml(kicker)}</div>` : ''}
        <div class="toast-title">${escapeHtml(title)}</div>
      </div>
      ${actionLabel ? `<button type="button" class="toast-action" data-toast-undo>${escapeHtml(actionLabel)}</button>` : ''}
    `;
    if (payload) toast._undoPayload = payload;
    this.toastContainer.appendChild(toast);

    const dismissTimer = setTimeout(() => {
      this._toastTimers.delete(dismissTimer);
      this._dismissToast(toast);
    }, duration);
    this._toastTimers.add(dismissTimer);
    return toast;
  }

  _dismissToast(toast) {
    if (this._disposed || !toast.parentNode || toast.classList.contains('is-leaving')) return;
    toast.classList.add('is-leaving');
    const removeTimer = setTimeout(() => {
      this._toastTimers.delete(removeTimer);
      toast.remove();
    }, 240);
    this._toastTimers.add(removeTimer);
  }

  /**
   * Displays a sliding achievement toast in the top-right queue with auto-dismiss.
   * @param {object} achievement
   */
  showAchievementToast(achievement) {
    if (!achievement) return;
    const title = achievement.titleKey
      ? this._t(achievement.titleKey)
      : (achievement.title || achievement.name || 'Achievement');
    this._showToast({
      icon: achievement.icon || '🏆',
      kicker: this._t('achievements.toastHeader'),
      title,
    });
  }

  refreshTranslations() {
    const lang = this._getLang();
    this._renderedLang = lang;

    this.rootEl.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(lang, key);
      }
    });

    this.rootEl.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria');
      if (key) {
        el.setAttribute('aria-label', t(lang, key));
      }
    });

    this.rootEl.querySelectorAll('[data-theme-label]').forEach((el) => {
      const themeId = el.getAttribute('data-theme-label');
      if (themeId) {
        el.textContent = t(lang, `settings.themes.${themeId}`);
      }
    });

    DEFAULT_POWERUPS.forEach(({ type }) => {
      const nameEl = this.rootEl.querySelector(`[data-powerup-name="${type}"]`);
      if (nameEl) {
        nameEl.textContent = t(lang, `powerups.${type}.short`);
      }
    });

    if (this.resultRefs.nameInput) {
      this.resultRefs.nameInput.placeholder = t(lang, 'leaderboard.namePlaceholder');
    }

    if (this.confirmRefs.body && this._confirmAction) {
      this.confirmRefs.body.textContent = t(
        lang,
        this._confirmAction === 'restart' ? 'confirm.restartBody' : 'confirm.menuBody'
      );
    }

    this._syncSettingsControls(this._getSettings());
    this._updateMuteIcon(Boolean(this._getSettings().muted));
    this._renderBindingViews(true);
    if (this.isCapturingKey) {
      const btn = this.keybindList?.querySelector(`[data-rebind="${this._captureAction}"]`);
      if (btn) btn.textContent = t(lang, 'settings.pressKey');
    }

    // Invalidate the HUD diff cache so localized strings are re-rendered.
    this._rc = {};
    this.renderState(this._lastState);

    if (this.currentScreen === 'gameover' || this.currentScreen === 'victory') {
      this._populateResultModal(this._resultIsVictory, false);
    }

    if (this.activeSubModal === 'leaderboard') {
      this.refreshLeaderboard();
    } else if (this.activeSubModal === 'achievements') {
      this.refreshAchievements();
    }
  }

  async refreshLeaderboard() {
    const tbody = this.rootEl.querySelector('[data-lb-tbody]');
    const metricHead = this.rootEl.querySelector('[data-lb-metric-head]');
    const sourceBadge = this.rootEl.querySelector('[data-lb-source-badge]');
    if (!tbody) return;

    const token = ++this._lbToken;
    const mode = MODE_IDS.includes(this.leaderboardMode) ? this.leaderboardMode : 'overdrive';
    const lang = this._getLang();
    const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

    if (metricHead) {
      metricHead.textContent = t(lang, mode === 'sprint' ? 'leaderboard.time' : 'leaderboard.score');
    }
    if (sourceBadge && this.leaderboardService && typeof this.leaderboardService.isRemoteEnabled === 'function') {
      const remote = this.leaderboardService.isRemoteEnabled();
      sourceBadge.textContent = t(lang, remote ? 'leaderboard.remoteBadge' : 'leaderboard.localBadge');
    }

    tbody.innerHTML = `<tr><td colspan="6" class="lb-empty">${escapeHtml(t(lang, 'leaderboard.loading'))}</td></tr>`;

    let entries = [];
    if (this.leaderboardService && typeof this.leaderboardService.getEntries === 'function') {
      try {
        entries = await Promise.resolve(this.leaderboardService.getEntries(mode));
      } catch {
        entries = [];
      }
    }

    if (this._disposed || token !== this._lbToken) return;

    if (!Array.isArray(entries) || entries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="lb-empty">${escapeHtml(t(lang, 'leaderboard.empty'))}</td></tr>`;
      return;
    }

    tbody.innerHTML = entries
      .slice(0, 15)
      .map((entry, idx) => {
        const name = entry.name ?? entry.playerName ?? 'CYBER_PILOT';
        const metric =
          mode === 'sprint'
            ? formatTimeMs(entry.timeMs || 0)
            : (Number(entry.score) || 0).toLocaleString(locale);
        const level = Number(entry.level) || 1;
        const lines = Number(entry.lines) || 0;
        const dateStr = formatDate(entry.createdAt || entry.date, lang);
        const isSelf = entry.id != null && this._savedEntryIds.has(entry.id);
        const ghostTag = entry.seeded
          ? ` <span class="lb-ghost-tag">${escapeHtml(t(lang, 'leaderboard.ghostTag'))}</span>`
          : '';
        const selfTag = isSelf
          ? ` <span class="count-badge">${escapeHtml(t(lang, 'leaderboard.you'))}</span>`
          : '';
        return `
          <tr${isSelf ? ' class="lb-row-self"' : ''}>
            <td class="lb-rank lb-num">#${idx + 1}</td>
            <td>${escapeHtml(name)}${ghostTag}${selfTag}</td>
            <td class="lb-num">${escapeHtml(metric)}</td>
            <td class="lb-num">${level}</td>
            <td class="lb-num">${lines}</td>
            <td>${escapeHtml(dateStr)}</td>
          </tr>`;
      })
      .join('');
  }

  refreshAchievements() {
    const lang = this._getLang();
    const list =
      this.achievementManager && typeof this.achievementManager.getAll === 'function'
        ? this.achievementManager.getAll()
        : [];
    const summary =
      this.achievementManager && typeof this.achievementManager.getSummary === 'function'
        ? this.achievementManager.getSummary()
        : {
            unlockedCount: list.filter((a) => a.unlocked).length,
            totalCount: list.length || 8,
          };

    const menuBadge = this.rootEl.querySelector('[data-achievements-badge]');
    if (menuBadge) {
      menuBadge.textContent = `${summary.unlockedCount}/${summary.totalCount}`;
    }

    const modalSummary = this.rootEl.querySelector('[data-ach-modal-summary]');
    if (modalSummary) {
      modalSummary.textContent = t(lang, 'achievements.summary', {
        unlocked: summary.unlockedCount,
        total: summary.totalCount,
      });
    }

    const grid = this.rootEl.querySelector('[data-achievements-grid]');
    if (!grid) return;

    grid.innerHTML = list
      .map((ach) => {
        const title = ach.titleKey ? t(lang, ach.titleKey) : (ach.title || ach.id);
        const desc = ach.descKey ? t(lang, ach.descKey) : (ach.description || '');
        const target = Math.max(1, Number(ach.target) || 1);
        const progress = Math.max(0, Math.min(target, Number(ach.progress) || 0));
        const ratio = ach.unlocked ? 1 : progress / target;
        const statusText = t(lang, ach.unlocked ? 'achievements.unlocked' : 'achievements.locked');

        return `
          <div class="ach-card ${ach.unlocked ? 'is-unlocked' : ''}">
            <div class="ach-icon">${escapeHtml(ach.icon || '🏆')}</div>
            <div class="ach-body">
              <div class="ach-top">
                <span class="ach-title">${escapeHtml(title)}</span>
                <span class="ach-badge">${escapeHtml(statusText)}</span>
              </div>
              <div class="ach-desc">${escapeHtml(desc)}</div>
              <div class="ach-progress-track">
                <div class="ach-progress-fill" style="transform: scaleX(${ratio.toFixed(4)})"></div>
              </div>
              <div class="ach-progress-label">${progress} / ${target}</div>
            </div>
          </div>`;
      })
      .join('');
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._clearCountdownTimers();
    this._releaseAllTouchInputs();
    this.isCapturingKey = false;

    this._toastTimers.forEach((id) => clearTimeout(id));
    this._toastTimers.clear();
    this._miscTimers.forEach((id) => clearTimeout(id));
    this._miscTimers.clear();

    if (typeof this._unsubSettings === 'function') {
      this._unsubSettings();
      this._unsubSettings = null;
    }

    this._boundListeners.forEach(({ target, event, handler, options }) => {
      target.removeEventListener(event, handler, options);
    });
    this._boundListeners = [];
    this.rootEl.innerHTML = '';
  }
}

export default UIManager;
