import { t } from '../i18n/translations.js';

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
const QUALITY_IDS = ['low', 'medium', 'high'];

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

    this.currentScreen = 'menu';
    this.activeSubModal = null;
    this.settingsReturnScreen = 'menu';
    this.selectedMode = 'overdrive';
    this.leaderboardMode = 'overdrive';

    this._lastState = {
      mode: 'overdrive',
      score: 0,
      level: 1,
      lines: 0,
      sprintTargetLines: 40,
      combo: 0,
      maxCombo: 0,
      elapsedMs: 0,
      energy: 0,
      maxEnergy: 100,
      chronoActive: false,
      chronoRemaining: 0,
      chronoDuration: 8,
      holdPiece: null,
      powerUps: null,
    };

    this._countdownTimers = [];
    this._toastTimers = new Set();
    this._heldMoveDir = 0;
    this._heldSoftDrop = false;
    this._activeTouchButtons = new Map();
    this._canvasGesture = null;
    this._scoreSubmitted = false;
    this._disposed = false;
    this._boundListeners = [];

    this._buildDom();
    this._applySettingsToDom(this._getSettings());
    this._bindEvents();

    if (this.settingsManager && typeof this.settingsManager.subscribe === 'function') {
      this._unsubSettings = this.settingsManager.subscribe((next) => {
        if (!this._disposed) {
          this._applySettingsToDom(next);
        }
      });
    }

    this.refreshTranslations();
    this.refreshAchievements();
    this.showScreen('menu');
  }

  _getSettings() {
    if (this.settingsManager && typeof this.settingsManager.get === 'function') {
      return this.settingsManager.get();
    }
    return {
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
    };
  }

  _getLang() {
    const lang = this._getSettings().language;
    return lang === 'en' ? 'en' : 'tr';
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
    if (key === 'language') {
      this.refreshTranslations();
    }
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
  }

  _buildDom() {
    this.rootEl.innerHTML = `
      <div class="canvas-layer"></div>

      <!-- Gameplay HUD -->
      <div class="hud-layer" hidden>
        <div class="hud-top">
          <div class="hud-top-left">
            <div class="mode-badge">
              <span class="mode-badge-dot"></span>
              <span data-hud="modeLabel">OVERDRIVE</span>
            </div>
            <div class="hud-hold-chip cyber-panel" hidden>
              <span data-i18n="hud.hold">TUTULAN</span>
              <span class="hud-hold-piece" data-hud="holdPiece">-</span>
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
            <button type="button" class="hud-icon-btn" data-action="mute" aria-label="Mute">
              <svg data-icon="sound-on" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
              <svg data-icon="sound-off" viewBox="0 0 24 24" hidden><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
            </button>
            <button type="button" class="hud-icon-btn" data-action="pause" aria-label="Pause">
              <svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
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
                <button type="button" class="power-btn" data-powerup="${p.type}">
                  <span class="power-btn-left">
                    <span class="power-key">[${p.key}]</span>
                    <span class="power-name" data-powerup-name="${p.type}">${p.type.toUpperCase()}</span>
                  </span>
                  <span class="power-cost" data-powerup-cost="${p.type}">${p.cost}</span>
                </button>`
              ).join('')}
            </div>
          </div>

          <div class="touch-controls" data-hud="touchControls">
            <div class="touch-cluster">
              <button type="button" class="touch-btn" data-touch="left" aria-label="Left">
                <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
                <span data-i18n="touch.left">SOL</span>
              </button>
              <button type="button" class="touch-btn" data-touch="down" aria-label="Soft Drop">
                <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>
                <span data-i18n="touch.down">İN</span>
              </button>
              <button type="button" class="touch-btn" data-touch="right" aria-label="Right">
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                <span data-i18n="touch.right">SAĞ</span>
              </button>
            </div>
            <div class="touch-cluster">
              <button type="button" class="touch-btn" data-touch="hold" aria-label="Hold">
                <svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                <span data-i18n="touch.hold">TUT</span>
              </button>
              <button type="button" class="touch-btn" data-touch="rotate" aria-label="Rotate">
                <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                <span data-i18n="touch.rotateCW">DÖNDÜR</span>
              </button>
              <button type="button" class="touch-btn touch-btn-accent" data-touch="harddrop" aria-label="Hard Drop">
                <svg viewBox="0 0 24 24"><line x1="12" y1="3" x2="12" y2="15"></line><polyline points="7 10 12 15 17 10"></polyline><line x1="5" y1="20" x2="19" y2="20"></line></svg>
                <span data-i18n="touch.drop">BIRAK</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Countdown Overlay -->
      <div class="countdown-overlay" hidden>
        <div class="countdown-num" data-countdown-num>3</div>
      </div>

      <!-- Main Menu Modal -->
      <div class="overlay-backdrop" data-overlay="menu" hidden>
        <div class="modal-panel">
          <div class="modal-scroll">
            <div class="menu-topbar">
              <div class="pill-group" data-theme-pills="menu">
                ${THEME_IDS.map(
                  (id) => `<button type="button" class="pill-btn" data-set-theme="${id}" data-theme-label="${id}">${id}</button>`
                ).join('')}
              </div>
              <div class="pill-group">
                <button type="button" class="pill-btn" data-set-lang="tr">TR</button>
                <button type="button" class="pill-btn" data-set-lang="en">EN</button>
              </div>
            </div>

            <div class="menu-brand">
              <h1 class="menu-title" data-i18n="app.title">NEON 3D CYBER-TETRIS</h1>
              <p class="menu-subtitle" data-i18n="app.subtitle">ULTIMATE OVERDRIVE EDITION</p>
            </div>

            <div class="mode-grid">
              ${MODE_IDS.map(
                (mode) => `
                <button type="button" class="mode-card ${mode === 'overdrive' ? 'is-selected' : ''}" data-select-mode="${mode}">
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

            <div class="controls-legend">
              <span class="legend-item"><span class="kbd-key">← / →</span> <span data-i18n="controls.moveLeftRight"></span></span>
              <span class="legend-item"><span class="kbd-key">↑ / X</span> <span data-i18n="controls.rotateCW"></span></span>
              <span class="legend-item"><span class="kbd-key">Z</span> <span data-i18n="controls.rotateCCW"></span></span>
              <span class="legend-item"><span class="kbd-key">↓</span> <span data-i18n="controls.softDrop"></span></span>
              <span class="legend-item"><span class="kbd-key">SPACE</span> <span data-i18n="controls.hardDrop"></span></span>
              <span class="legend-item"><span class="kbd-key">C</span> <span data-i18n="controls.hold"></span></span>
              <span class="legend-item"><span class="kbd-key">B E Q F</span> <span data-i18n="powerups.title"></span></span>
              <span class="legend-item"><span class="kbd-key">P / ESC</span> <span data-i18n="controls.pause"></span></span>
            </div>
          </div>
        </div>
      </div>

      <!-- Pause Modal -->
      <div class="overlay-backdrop" data-overlay="paused" hidden>
        <div class="modal-panel modal-panel-narrow">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" data-i18n="pause.paused">DURAKLATILDI</h2>
            </div>
            <div class="modal-stack">
              <button type="button" class="btn-primary" data-action="resume" data-i18n="pause.resume">DEVAM ET</button>
              <button type="button" class="btn-secondary" data-action="restart" data-i18n="pause.restart">YENİDEN BAŞLAT</button>
              <button type="button" class="btn-secondary" data-action="open-settings-from-pause" data-i18n="pause.settings">AYARLAR</button>
              <button type="button" class="btn-secondary btn-danger" data-action="main-menu" data-i18n="pause.mainMenu">ANA MENÜ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Settings Modal -->
      <div class="overlay-backdrop" data-overlay="settings" hidden>
        <div class="modal-panel">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" data-i18n="settings.title">AYARLAR</h2>
              <button type="button" class="modal-close-btn" data-action="close-settings" aria-label="Close">✕</button>
            </div>

            <div class="settings-grid">
              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.quality">Grafik Kalitesi</span>
                <div class="pill-group">
                  ${QUALITY_IDS.map(
                    (q) => `<button type="button" class="pill-btn" data-set-quality="${q}" data-i18n="settings.qualityOptions.${q}">${q}</button>`
                  ).join('')}
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.masterVolume">Ana Ses</span>
                <div class="setting-slider-wrap">
                  <input type="range" class="setting-slider" min="0" max="100" step="1" data-setting-range="masterVolume" />
                  <span class="setting-val" data-setting-val="masterVolume">80%</span>
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.bgmVolume">Müzik (BGM)</span>
                <div class="setting-slider-wrap">
                  <input type="range" class="setting-slider" min="0" max="100" step="1" data-setting-range="bgmVolume" />
                  <span class="setting-val" data-setting-val="bgmVolume">65%</span>
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.sfxVolume">Efektler (SFX)</span>
                <div class="setting-slider-wrap">
                  <input type="range" class="setting-slider" min="0" max="100" step="1" data-setting-range="sfxVolume" />
                  <span class="setting-val" data-setting-val="sfxVolume">85%</span>
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.mute">Sesi Kapat</span>
                <button type="button" class="toggle-chip" data-setting-toggle="muted">OFF</button>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.haptics">Titreşim</span>
                <button type="button" class="toggle-chip" data-setting-toggle="haptics">ON</button>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.cameraShake">Kamera Sarsıntısı</span>
                <button type="button" class="toggle-chip" data-setting-toggle="cameraShake">ON</button>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.ghostPiece">Hayalet Parça</span>
                <button type="button" class="toggle-chip" data-setting-toggle="ghostPiece">ON</button>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.theme">Görsel Tema</span>
                <div class="pill-group" data-theme-pills="settings">
                  ${THEME_IDS.map(
                    (id) => `<button type="button" class="pill-btn" data-set-theme="${id}" data-theme-label="${id}">${id}</button>`
                  ).join('')}
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label" data-i18n="settings.language">Dil</span>
                <div class="pill-group">
                  <button type="button" class="pill-btn" data-set-lang="tr">TR</button>
                  <button type="button" class="pill-btn" data-set-lang="en">EN</button>
                </div>
              </div>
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
        <div class="modal-panel">
          <div class="modal-scroll">
            <div class="modal-header">
              <div class="pill-group">
                <h2 class="modal-title" data-i18n="leaderboard.title">LİDERLİK TABLOSU</h2>
                <span class="count-badge" data-lb-source-badge>LOCAL</span>
              </div>
              <button type="button" class="modal-close-btn" data-action="close-submodal" aria-label="Close">✕</button>
            </div>

            <div class="tabs-bar">
              ${MODE_IDS.map(
                (m) => `<button type="button" class="tab-btn ${m === 'overdrive' ? 'is-active' : ''}" data-lb-tab="${m}" data-i18n="modes.${m}.name">${m}</button>`
              ).join('')}
            </div>

            <div class="lb-table-wrap">
              <table class="lb-table">
                <thead>
                  <tr>
                    <th data-i18n="leaderboard.rank">SIRA</th>
                    <th data-i18n="leaderboard.player">OYUNCU</th>
                    <th data-lb-metric-head data-i18n="leaderboard.score">SKOR</th>
                    <th data-i18n="leaderboard.level">SEVİYE</th>
                    <th data-i18n="leaderboard.lines">SATIR</th>
                    <th data-i18n="leaderboard.date">TARİH</th>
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
        <div class="modal-panel">
          <div class="modal-scroll">
            <div class="modal-header">
              <div class="pill-group">
                <h2 class="modal-title" data-i18n="achievements.title">BAŞARIMLAR</h2>
                <span class="count-badge" data-ach-modal-summary>0 / 8</span>
              </div>
              <button type="button" class="modal-close-btn" data-action="close-submodal" aria-label="Close">✕</button>
            </div>
            <div class="achievements-grid" data-achievements-grid></div>
          </div>
        </div>
      </div>

      <!-- Game Over / Victory Modal -->
      <div class="overlay-backdrop" data-overlay="result" hidden>
        <div class="modal-panel">
          <div class="modal-scroll">
            <div class="modal-header">
              <h2 class="modal-title" data-result-title>OYUN BİTTİ</h2>
              <span class="count-badge" data-result-mode>OVERDRIVE</span>
            </div>

            <div class="result-stats-grid">
              <div class="result-stat-box">
                <span class="result-stat-label" data-i18n="end.finalScore">Son Skor</span>
                <span class="result-stat-val" data-result="score">0</span>
              </div>
              <div class="result-stat-box">
                <span class="result-stat-label" data-i18n="end.finalTime">Süre</span>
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

            <form class="save-score-row" data-save-score-form>
              <input
                type="text"
                class="player-name-input"
                maxlength="20"
                autocapitalize="none"
                autocorrect="off"
                enterkeyhint="done"
                data-player-name
              />
              <button type="submit" class="btn-secondary" data-save-score-btn data-i18n="end.saveScore">Liderlik Tablosuna Kaydet</button>
            </form>

            <div class="menu-actions-row">
              <button type="button" class="btn-primary" data-action="play-again" data-i18n="end.playAgain">TEKRAR OYNA</button>
              <button type="button" class="btn-secondary" data-action="open-leaderboard-result" data-i18n="menu.leaderboard">LİDERLİK TABLOSU</button>
              <button type="button" class="btn-secondary" data-action="main-menu" data-i18n="pause.mainMenu">ANA MENÜ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Achievement Toast Queue -->
      <div class="toast-container" aria-live="polite"></div>
    `;

    this.canvasLayer = this.rootEl.querySelector('.canvas-layer');
    this.hudLayer = this.rootEl.querySelector('.hud-layer');
    this.countdownOverlay = this.rootEl.querySelector('.countdown-overlay');
    this.countdownNumEl = this.rootEl.querySelector('[data-countdown-num]');
    this.toastContainer = this.rootEl.querySelector('.toast-container');

    this.overlays = {
      menu: this.rootEl.querySelector('[data-overlay="menu"]'),
      paused: this.rootEl.querySelector('[data-overlay="paused"]'),
      settings: this.rootEl.querySelector('[data-overlay="settings"]'),
      leaderboard: this.rootEl.querySelector('[data-overlay="leaderboard"]'),
      achievements: this.rootEl.querySelector('[data-overlay="achievements"]'),
      result: this.rootEl.querySelector('[data-overlay="result"]'),
    };

    this.hudRefs = {
      modeLabel: this.rootEl.querySelector('[data-hud="modeLabel"]'),
      holdChip: this.rootEl.querySelector('.hud-hold-chip'),
      holdPiece: this.rootEl.querySelector('[data-hud="holdPiece"]'),
      stopwatch: this.rootEl.querySelector('[data-hud="stopwatch"]'),
      score: this.rootEl.querySelector('[data-hud="score"]'),
      level: this.rootEl.querySelector('[data-hud="level"]'),
      lines: this.rootEl.querySelector('[data-hud="lines"]'),
      comboPill: this.rootEl.querySelector('[data-hud="comboPill"]'),
      muteBtn: this.rootEl.querySelector('[data-action="mute"]'),
      soundOnIcon: this.rootEl.querySelector('[data-icon="sound-on"]'),
      soundOffIcon: this.rootEl.querySelector('[data-icon="sound-off"]'),
      overdriveDock: this.rootEl.querySelector('[data-hud="overdriveDock"]'),
      energyValue: this.rootEl.querySelector('[data-hud="energyValue"]'),
      energyFill: this.rootEl.querySelector('[data-hud="energyFill"]'),
      chronoWrap: this.rootEl.querySelector('[data-hud="chronoWrap"]'),
      chronoLabel: this.rootEl.querySelector('[data-hud="chronoLabel"]'),
      chronoFill: this.rootEl.querySelector('[data-hud="chronoFill"]'),
      touchControls: this.rootEl.querySelector('[data-hud="touchControls"]'),
    };
  }

  _listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    this._boundListeners.push({ target, event, handler, options });
  }

  _bindEvents() {
    this._listen(this.rootEl, 'click', (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      const modeCard = target.closest('[data-select-mode]');
      if (modeCard) {
        this._playUiClick();
        const mode = modeCard.getAttribute('data-select-mode');
        if (MODE_IDS.includes(mode)) {
          this.selectedMode = mode;
          this.rootEl.querySelectorAll('[data-select-mode]').forEach((el) => {
            el.classList.toggle('is-selected', el.getAttribute('data-select-mode') === mode);
          });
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
        const current = Boolean(this._getSettings()[key]);
        if (key === 'muted' && typeof this.callbacks.onToggleMute === 'function') {
          this.callbacks.onToggleMute();
          this._syncSettingsControls(this._getSettings());
        } else {
          this._updateSetting(key, !current);
        }
        return;
      }

      const lbTab = target.closest('[data-lb-tab]');
      if (lbTab) {
        this._playUiClick();
        this.leaderboardMode = lbTab.getAttribute('data-lb-tab') || 'overdrive';
        this.rootEl.querySelectorAll('[data-lb-tab]').forEach((el) => {
          el.classList.toggle('is-active', el.getAttribute('data-lb-tab') === this.leaderboardMode);
        });
        this.refreshLeaderboard();
        return;
      }

      const powerBtn = target.closest('[data-powerup]');
      if (powerBtn) {
        if (powerBtn.disabled) return;
        this._playUiClick();
        this._vibrate(14);
        const type = powerBtn.getAttribute('data-powerup');
        this.callbacks.onPowerUp?.(type);
        return;
      }

      const actionBtn = target.closest('[data-action]');
      if (actionBtn) {
        this._handleAction(actionBtn.getAttribute('data-action'));
      }
    });

    // Range sliders in Settings
    this._listen(this.rootEl, 'input', (e) => {
      const slider = e.target instanceof HTMLInputElement ? e.target : null;
      if (!slider) return;
      const key = slider.getAttribute('data-setting-range');
      if (!key) return;
      const val = Math.max(0, Math.min(100, Math.round(Number(slider.value) || 0)));
      const valEl = this.rootEl.querySelector(`[data-setting-val="${key}"]`);
      if (valEl) valEl.textContent = `${val}%`;
      this._updateSetting(key, val);
    });

    // Save score form on Game Over / Victory
    const scoreForm = this.rootEl.querySelector('[data-save-score-form]');
    if (scoreForm) {
      this._listen(scoreForm, 'submit', async (e) => {
        e.preventDefault();
        if (this._scoreSubmitted) return;
        this._playUiClick();
        const input = this.rootEl.querySelector('[data-player-name]');
        const saveBtn = this.rootEl.querySelector('[data-save-score-btn]');
        const rawName = input ? input.value.trim() : '';
        const name = rawName || 'CYBER_PILOT';

        if (this.leaderboardService && typeof this.leaderboardService.submitScore === 'function') {
          if (saveBtn) saveBtn.disabled = true;
          try {
            await this.leaderboardService.submitScore({
              mode: this._lastState.mode || this.selectedMode,
              name,
              score: this._lastState.score || 0,
              timeMs: this._lastState.elapsedMs || 0,
              level: this._lastState.level || 1,
              lines: this._lastState.lines || 0,
            });
            this._scoreSubmitted = true;
            if (saveBtn) saveBtn.textContent = this._t('leaderboard.submitted');
          } catch {
            if (saveBtn) saveBtn.disabled = false;
          }
        }
      });
    }

    // Touch controls (Pointer Events for 0ms latency and clean release)
    this._bindTouchButtons();
    this._bindCanvasGestures();

    // Release any held touch inputs if window loses focus or tab hides
    this._listen(window, 'blur', () => this._releaseAllTouchInputs());
    this._listen(document, 'visibilitychange', () => {
      if (document.hidden) this._releaseAllTouchInputs();
    });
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

  _handleAction(action) {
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
      case 'play-again':
        this._playUiClick();
        this.callbacks.onRestart?.();
        break;
      case 'main-menu':
        this._playUiClick();
        this.activeSubModal = null;
        this.callbacks.onMainMenu?.();
        break;
      case 'mute':
        if (typeof this.callbacks.onToggleMute === 'function') {
          this.callbacks.onToggleMute();
        } else {
          const muted = Boolean(this._getSettings().muted);
          this._updateSetting('muted', !muted);
        }
        this._updateMuteIcon(Boolean(this._getSettings().muted));
        break;
      case 'open-settings':
        this._playUiClick();
        this.settingsReturnScreen = 'menu';
        this._openSubModal('settings');
        break;
      case 'open-settings-from-pause':
        this._playUiClick();
        this.settingsReturnScreen = 'paused';
        this._openSubModal('settings');
        break;
      case 'close-settings':
        this._playUiClick();
        this.activeSubModal = null;
        this.showScreen(this.settingsReturnScreen === 'paused' ? 'paused' : 'menu');
        break;
      case 'open-leaderboard':
        this._playUiClick();
        this.leaderboardMode = this.selectedMode;
        this._openSubModal('leaderboard');
        this.refreshLeaderboard();
        break;
      case 'open-leaderboard-result':
        this._playUiClick();
        this.leaderboardMode = this._lastState.mode || this.selectedMode;
        this._openSubModal('leaderboard');
        this.refreshLeaderboard();
        break;
      case 'open-achievements':
        this._playUiClick();
        this._openSubModal('achievements');
        this.refreshAchievements();
        break;
      case 'close-submodal':
        this._playUiClick();
        this.activeSubModal = null;
        this.showScreen(this.currentScreen);
        break;
      case 'reset-settings':
        this._playUiClick();
        if (this.settingsManager && typeof this.settingsManager.reset === 'function') {
          const defaults = this.settingsManager.reset();
          this._applySettingsToDom(defaults);
          this.refreshTranslations();
        }
        break;
      default:
        break;
    }
  }

  _openSubModal(modalName) {
    this.activeSubModal = modalName;
    Object.entries(this.overlays).forEach(([key, el]) => {
      if (el) el.hidden = key !== modalName;
    });
    if (modalName === 'leaderboard') {
      this.rootEl.querySelectorAll('[data-lb-tab]').forEach((el) => {
        el.classList.toggle('is-active', el.getAttribute('data-lb-tab') === this.leaderboardMode);
      });
    }
    if (modalName === 'settings') {
      this._syncSettingsControls(this._getSettings());
    }
  }

  _playUiClick() {
    this.callbacks.onUiClick?.();
  }

  _vibrate(ms) {
    if (this.settingsManager && typeof this.settingsManager.vibrate === 'function') {
      this.settingsManager.vibrate(ms);
    }
  }

  _syncQuickThemeAndLang(theme, lang) {
    this.rootEl.querySelectorAll('[data-set-theme]').forEach((el) => {
      el.classList.toggle('is-active', el.getAttribute('data-set-theme') === theme);
    });
    this.rootEl.querySelectorAll('[data-set-lang]').forEach((el) => {
      el.classList.toggle('is-active', el.getAttribute('data-set-lang') === lang);
    });
  }

  _syncSettingsControls(settings) {
    this.rootEl.querySelectorAll('[data-set-quality]').forEach((el) => {
      el.classList.toggle('is-active', el.getAttribute('data-set-quality') === settings.quality);
    });

    ['masterVolume', 'bgmVolume', 'sfxVolume'].forEach((key) => {
      const val = Math.max(0, Math.min(100, Math.round(Number(settings[key]) || 0)));
      const input = this.rootEl.querySelector(`[data-setting-range="${key}"]`);
      const label = this.rootEl.querySelector(`[data-setting-val="${key}"]`);
      if (input && Number(input.value) !== val) input.value = String(val);
      if (label) label.textContent = `${val}%`;
    });

    ['muted', 'haptics', 'cameraShake', 'ghostPiece'].forEach((key) => {
      const btn = this.rootEl.querySelector(`[data-setting-toggle="${key}"]`);
      if (!btn) return;
      const isOn = Boolean(settings[key]);
      btn.classList.toggle('is-on', isOn);
      btn.textContent = this._t(isOn ? 'settings.on' : 'settings.off');
    });
  }

  _updateMuteIcon(muted) {
    if (!this.hudRefs.muteBtn) return;
    this.hudRefs.muteBtn.classList.toggle('is-muted', muted);
    if (this.hudRefs.soundOnIcon) this.hudRefs.soundOnIcon.hidden = muted;
    if (this.hudRefs.soundOffIcon) this.hudRefs.soundOffIcon.hidden = !muted;
    this.hudRefs.muteBtn.setAttribute('aria-label', this._t(muted ? 'settings.unmute' : 'settings.mute'));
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
      this._populateResultModal(nextScreen === 'victory', prevScreen !== nextScreen);
    }
    if (nextScreen === 'menu') {
      this.refreshAchievements();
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
   * @param {object} state
   */
  renderState(state) {
    if (!state || typeof state !== 'object') return;
    this._lastState = { ...this._lastState, ...state };

    const mode = MODE_IDS.includes(state.mode) ? state.mode : this._lastState.mode || 'overdrive';
    const score = Math.max(0, Math.round(Number(state.score) || 0));
    const level = Math.max(1, Math.round(Number(state.level) || 1));
    const lines = Math.max(0, Math.round(Number(state.lines) || 0));
    const targetLines = Math.max(1, Math.round(Number(state.sprintTargetLines ?? state.targetLines ?? 40) || 40));
    const combo = Math.max(0, Math.round(Number(state.combo) || 0));
    const elapsedMs = Math.max(0, Number(state.elapsedMs ?? state.timeMs ?? state.sprintTimeMs ?? 0) || 0);

    if (this.hudRefs.modeLabel) {
      this.hudRefs.modeLabel.textContent = this._t(`modes.${mode}.name`);
    }
    if (this.hudRefs.score) {
      this.hudRefs.score.textContent = score.toLocaleString(this._getLang() === 'tr' ? 'tr-TR' : 'en-US');
    }
    if (this.hudRefs.level) {
      this.hudRefs.level.textContent = String(level);
    }
    if (this.hudRefs.lines) {
      this.hudRefs.lines.textContent = mode === 'sprint' ? `${lines} / ${targetLines}` : String(lines);
    }

    if (this.hudRefs.stopwatch) {
      const isSprint = mode === 'sprint';
      this.hudRefs.stopwatch.hidden = !isSprint;
      if (isSprint) {
        this.hudRefs.stopwatch.textContent = formatTimeMs(elapsedMs);
      }
    }

    if (this.hudRefs.holdChip && this.hudRefs.holdPiece) {
      const hasHold = Boolean(state.holdPiece);
      this.hudRefs.holdChip.hidden = !hasHold;
      if (hasHold) {
        this.hudRefs.holdPiece.textContent = String(state.holdPiece).toUpperCase();
      }
    }

    if (this.hudRefs.comboPill) {
      if (combo >= 2) {
        this.hudRefs.comboPill.hidden = false;
        this.hudRefs.comboPill.textContent = this._t('hud.comboValue', { count: combo });
      } else {
        this.hudRefs.comboPill.hidden = true;
      }
    }

    // Overdrive energy & power-ups
    const maxEnergy = Math.max(1, Number(state.maxEnergy) || 100);
    const energy = Math.max(0, Math.min(maxEnergy, Number(state.energy ?? state.overdriveEnergy ?? 0) || 0));
    const energyRatio = energy / maxEnergy;
    const isClassic = mode === 'classic';
    const powerUpsAllowed = mode === 'overdrive' && state.powerUpsEnabled !== false;

    if (this.hudRefs.overdriveDock) {
      this.hudRefs.overdriveDock.classList.toggle('is-classic', isClassic);
    }
    if (this.hudRefs.energyValue) {
      this.hudRefs.energyValue.textContent = `${Math.round(energyRatio * 100)}%`;
    }
    if (this.hudRefs.energyFill) {
      this.hudRefs.energyFill.style.transform = `scaleX(${energyRatio.toFixed(4)})`;
    }

    // Chrono active bar
    const chronoRemaining = Number(state.chronoRemaining ?? state.powerUps?.chrono?.remaining ?? 0) || 0;
    const chronoDuration = Math.max(0.1, Number(state.chronoDuration ?? state.powerUps?.chrono?.duration ?? 8) || 8);
    const chronoActive = Boolean(state.chronoActive || chronoRemaining > 0);
    if (this.hudRefs.chronoWrap && this.hudRefs.chronoFill && this.hudRefs.chronoLabel) {
      this.hudRefs.chronoWrap.hidden = !chronoActive || isClassic;
      if (chronoActive) {
        const ratio = Math.max(0, Math.min(1, chronoRemaining / chronoDuration));
        this.hudRefs.chronoFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
        this.hudRefs.chronoLabel.textContent = this._t('hud.chronoRemaining', {
          seconds: chronoRemaining.toFixed(1),
        });
      }
    }

    DEFAULT_POWERUPS.forEach(({ type, cost }) => {
      const btn = this.rootEl.querySelector(`[data-powerup="${type}"]`);
      const costEl = this.rootEl.querySelector(`[data-powerup-cost="${type}"]`);
      const info = state.powerUps?.[type];
      const effectiveCost = typeof info?.cost === 'number' ? info.cost : cost;
      const canUse =
        powerUpsAllowed &&
        (typeof info?.ready === 'boolean' ? info.ready : energy >= effectiveCost);
      const isActive = type === 'chrono' && chronoActive;

      if (costEl) {
        costEl.textContent = this._t('powerups.cost', { cost: effectiveCost });
      }
      if (btn) {
        btn.disabled = !canUse;
        btn.classList.toggle('is-ready', canUse);
        btn.classList.toggle('is-disabled', !canUse);
        btn.classList.toggle('is-active', isActive);
      }
    });

    if (typeof state.muted === 'boolean') {
      this._updateMuteIcon(state.muted);
    }
  }

  _populateResultModal(isVictory, resetSubmission = true) {
    if (resetSubmission) {
      this._scoreSubmitted = false;
    }
    const mode = MODE_IDS.includes(this._lastState.mode) ? this._lastState.mode : this.selectedMode;
    const titleEl = this.rootEl.querySelector('[data-result-title]');
    const modeEl = this.rootEl.querySelector('[data-result-mode]');
    const scoreEl = this.rootEl.querySelector('[data-result="score"]');
    const timeEl = this.rootEl.querySelector('[data-result="time"]');
    const levelEl = this.rootEl.querySelector('[data-result="level"]');
    const linesEl = this.rootEl.querySelector('[data-result="lines"]');
    const comboEl = this.rootEl.querySelector('[data-result="maxCombo"]');
    const saveBtn = this.rootEl.querySelector('[data-save-score-btn]');
    const nameInput = this.rootEl.querySelector('[data-player-name]');

    if (titleEl) {
      titleEl.textContent = this._t(isVictory ? 'end.sprintWin' : 'end.gameOver');
    }
    if (modeEl) {
      modeEl.textContent = this._t(`modes.${mode}.name`);
    }
    if (scoreEl) {
      scoreEl.textContent = Math.max(0, Math.round(Number(this._lastState.score) || 0)).toLocaleString(
        this._getLang() === 'tr' ? 'tr-TR' : 'en-US'
      );
    }
    if (timeEl) {
      timeEl.textContent = formatTimeMs(this._lastState.elapsedMs || 0);
    }
    if (levelEl) {
      levelEl.textContent = String(this._lastState.level || 1);
    }
    if (linesEl) {
      linesEl.textContent = String(this._lastState.lines || 0);
    }
    if (comboEl) {
      const maxCombo = Math.max(0, Math.round(Number(this._lastState.maxCombo ?? this._lastState.combo ?? 0) || 0));
      comboEl.textContent = `${maxCombo}x`;
    }
    if (saveBtn) {
      saveBtn.disabled = this._scoreSubmitted;
      saveBtn.textContent = this._t(this._scoreSubmitted ? 'leaderboard.submitted' : 'end.saveScore');
    }
    if (nameInput) {
      nameInput.placeholder = this._t('leaderboard.namePlaceholder');
    }
  }

  /**
   * Displays a sliding achievement toast in the top-right queue with auto-dismiss.
   * @param {object} achievement
   */
  showAchievementToast(achievement) {
    if (!achievement || !this.toastContainer || this._disposed) return;

    const title = achievement.titleKey
      ? this._t(achievement.titleKey)
      : (achievement.title || achievement.name || 'Achievement');
    const icon = achievement.icon || '🏆';

    const toast = document.createElement('div');
    toast.className = 'achievement-toast';
    toast.innerHTML = `
      <div class="toast-icon">${escapeHtml(icon)}</div>
      <div>
        <div class="toast-kicker">${escapeHtml(this._t('achievements.toastHeader'))}</div>
        <div class="toast-title">${escapeHtml(title)}</div>
      </div>
    `;
    this.toastContainer.appendChild(toast);

    const dismissTimer = setTimeout(() => {
      this._toastTimers.delete(dismissTimer);
      if (this._disposed || !toast.parentNode) return;
      toast.classList.add('is-leaving');
      const removeTimer = setTimeout(() => {
        this._toastTimers.delete(removeTimer);
        toast.remove();
      }, 240);
      this._toastTimers.add(removeTimer);
    }, 3800);
    this._toastTimers.add(dismissTimer);
  }

  refreshTranslations() {
    const lang = this._getLang();

    this.rootEl.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(lang, key);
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

    const nameInput = this.rootEl.querySelector('[data-player-name]');
    if (nameInput) {
      nameInput.placeholder = t(lang, 'leaderboard.namePlaceholder');
    }

    this._syncSettingsControls(this._getSettings());
    this._updateMuteIcon(Boolean(this._getSettings().muted));
    this.renderState(this._lastState);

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

    const mode = MODE_IDS.includes(this.leaderboardMode) ? this.leaderboardMode : 'overdrive';
    const lang = this._getLang();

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

    if (this._disposed) return;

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
            : (Number(entry.score) || 0).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US');
        const level = Number(entry.level) || 1;
        const lines = Number(entry.lines) || 0;
        const dateStr = formatDate(entry.createdAt || entry.date, lang);
        return `
          <tr>
            <td class="lb-rank">#${idx + 1}</td>
            <td>${escapeHtml(name)}</td>
            <td>${escapeHtml(metric)}</td>
            <td>${level}</td>
            <td>${lines}</td>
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

    this._toastTimers.forEach((id) => clearTimeout(id));
    this._toastTimers.clear();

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
