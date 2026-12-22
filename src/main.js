import './style.css';
import { TetrisEngine } from './core/TetrisEngine.js';
import { PowerUpManager } from './core/PowerUpManager.js';
import { SceneManager, THEMES } from './render/SceneManager.js';
import { ParticleSystem } from './render/ParticleSystem.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { SettingsManager, KEY_ACTIONS, DEFAULT_KEY_BINDINGS } from './services/SettingsManager.js';
import { LeaderboardService } from './services/LeaderboardService.js';
import { AchievementManager } from './services/AchievementManager.js';
import { UIManager } from './ui/UIManager.js';
import { t } from './i18n/translations.js';

const rootEl = document.getElementById('app');

const settingsManager = new SettingsManager();
const leaderboardService = new LeaderboardService();
const achievementManager = new AchievementManager();
const soundEngine = new SoundEngine();
const powerUpManager = new PowerUpManager();

let engine;
let sceneManager;
let particleSystem;
let uiManager;

let isAudioUnlocked = false;
let resultRevealTimer = null;

function unlockAudio() {
  if (!isAudioUnlocked) {
    soundEngine.init();
    isAudioUnlocked = true;
  }
  soundEngine.resume();
}

function getCurrentThemeObj() {
  const settings = settingsManager.get();
  return THEMES[settings.theme] || THEMES['cyber-neon'];
}

function enrichState(rawState) {
  const settings = settingsManager.get();
  const chronoRemaining = rawState.activeEffects?.chronoRemaining ?? 0;
  const chronoDuration = rawState.activeEffects?.chronoDuration ?? 8;
  return {
    ...rawState,
    chronoRemaining,
    chronoDuration,
    chronoActive: chronoRemaining > 0,
    gameOver: rawState.status === 'gameover',
    muted: settings.muted
  };
}

function clearResultTimer() {
  if (resultRevealTimer !== null) {
    window.clearTimeout(resultRevealTimer);
    resultRevealTimer = null;
  }
}

function getDefaultMode() {
  return settingsManager.get().lastMode || 'overdrive';
}

function playCountdownTick(num) {
  soundEngine.playSfx('countdown', { final: num === 1 });
  settingsManager.vibrate(15);
}

/**
 * Starts a fresh run. The engine is started then immediately paused so the board
 * and first piece are visible during the 3-2-1 countdown while gravity and the
 * sprint timer stay frozen; it resumes when the countdown completes.
 * @param {'overdrive'|'classic'|'sprint'} [mode]
 */
function startNewGame(mode) {
  clearResultTimer();
  unlockAudio();
  particleSystem.clear();
  releaseAllKeyInputs();
  engine.start(mode || getDefaultMode());
  engine.pause();
  uiManager.showAutoPausedHint?.(false);

  const state = enrichState(engine.getState());
  sceneManager.syncState(state, 0);
  uiManager.renderState(state);
  soundEngine.setBgmState({ playing: false, level: state.level, chronoActive: false });

  uiManager.startCountdown(playCountdownTick, () => {
    if (engine.status !== 'paused') return;
    uiManager.showScreen('playing');
    engine.resume();
    soundEngine.setBgmState({
      playing: true,
      level: engine.level,
      chronoActive: powerUpManager.chronoRemaining > 0
    });
  });
}

/**
 * Pauses the running match.
 * @param {boolean} [auto=false] True when triggered by focus/visibility loss.
 */
function pauseActiveGame(auto = false) {
  if (engine.status !== 'playing') return;
  releaseAllKeyInputs();
  engine.pause();
  uiManager.showScreen('paused');
  uiManager.showAutoPausedHint?.(auto);
  soundEngine.setBgmState({
    playing: false,
    level: engine.level,
    chronoActive: false
  });
}

/** Auto-pause on blur / tab hide; also interrupts a running countdown. */
function autoPause() {
  releaseAllKeyInputs();
  if (engine.status === 'playing') {
    pauseActiveGame(true);
  } else if (engine.status === 'paused' && uiManager.currentScreen === 'countdown') {
    uiManager.showScreen('paused');
    uiManager.showAutoPausedHint?.(true);
  }
}

function resumeFromPauseWithCountdown() {
  if (engine.status !== 'paused') return;
  unlockAudio();
  uiManager.showAutoPausedHint?.(false);
  uiManager.startCountdown(
    playCountdownTick,
    () => {
      if (engine.status !== 'paused') return;
      uiManager.showScreen('playing');
      engine.resume();
      soundEngine.setBgmState({
        playing: true,
        level: engine.level,
        chronoActive: powerUpManager.chronoRemaining > 0
      });
    }
  );
}

function handleEngineEvent(type, payload) {
  const settings = settingsManager.get();
  const theme = getCurrentThemeObj();
  const lang = settings.language || 'tr';
  achievementManager.checkEvent(type, payload, enrichState(engine.getState()));

  switch (type) {
    case 'pieceMove':
      soundEngine.playSfx('move');
      break;

    case 'pieceRotate':
      soundEngine.playSfx('rotate');
      settingsManager.vibrate(10);
      break;

    case 'pieceHold':
      soundEngine.playSfx('hold');
      settingsManager.vibrate(12);
      break;

    case 'pieceLock': {
      sceneManager.triggerLockPulse(payload.cells);
      if (payload.hardDrop) {
        soundEngine.playSfx('hardDrop');
        sceneManager.addShake(Math.min(0.42, 0.14 + (payload.dropDistance || 0) * 0.015));
        settingsManager.vibrate(22);
      } else {
        soundEngine.playSfx('softDrop');
        settingsManager.vibrate(8);
      }
      break;
    }

    case 'lineClear': {
      const positions = [];
      const colors = [];
      for (const c of payload.cells) {
        positions.push(sceneManager.cellToWorld(c.col, c.row));
        colors.push(theme.pieceColors[c.type] ?? theme.gridPrimary);
      }
      particleSystem.spawnLineClearEffect(positions, colors, payload.isTetris);

      const midRow = payload.rows.reduce((sum, r) => sum + r, 0) / payload.rows.length;
      const centerPos = sceneManager.cellToWorld(4.5, midRow);

      if (payload.isTetris) {
        soundEngine.playSfx('tetris');
        sceneManager.addShake(0.68);
        sceneManager.triggerHitStop(0.065);
        sceneManager.triggerChromaticFlash(1.25);
        settingsManager.vibrate([35, 30, 50]);
        particleSystem.spawnFloatingText(
          centerPos,
          `TETRIS! +${payload.scoreDelta}`,
          '#00f5ff',
          1.35
        );
      } else {
        soundEngine.playSfx('lineClear', { combo: payload.combo });
        sceneManager.addShake(0.18 + payload.count * 0.08);
        settingsManager.vibrate(18 + payload.count * 8);
        if (payload.count >= 2 || payload.scoreDelta > 0) {
          particleSystem.spawnFloatingText(
            centerPos,
            `+${payload.scoreDelta}`,
            '#ffffff',
            0.95
          );
        }
      }

      if (payload.tSpin === 'mini' || payload.tSpin === 'full') {
        const tsPos = sceneManager.cellToWorld(4.5, Math.min(19, midRow + 2.6));
        particleSystem.spawnFloatingText(
          tsPos,
          t(lang, payload.tSpin === 'full' ? 'tspin.full' : 'tspin.mini'),
          '#c428ff',
          payload.tSpin === 'full' ? 1.2 : 1.0
        );
        soundEngine.playSfx('rotate');
      }

      if (payload.perfectClear) {
        const pcPos = sceneManager.cellToWorld(4.5, 9);
        particleSystem.spawnShockwave(pcPos, theme.gridPrimary, 12);
        particleSystem.spawnFloatingText(pcPos, t(lang, 'tspin.perfectClear'), '#ffffff', 1.3);
        soundEngine.playSfx('achievement');
        sceneManager.triggerChromaticFlash(1.0);
        settingsManager.vibrate([30, 30, 60]);
      }

      if (payload.combo >= 2) {
        const comboPos = sceneManager.cellToWorld(4.5, Math.min(18, midRow + 1.4));
        particleSystem.spawnFloatingText(
          comboPos,
          `COMBO x${payload.combo}`,
          '#ffd500',
          1.12
        );
      }
      break;
    }

    case 'tSpin': {
      const piece = engine.getState().activePiece;
      const anchor = piece ? sceneManager.cellToWorld(piece.col, piece.row + 1.5) : sceneManager.cellToWorld(4.5, 12);
      const label = t(lang, payload.kind === 'full' ? 'tspin.full' : 'tspin.mini');
      particleSystem.spawnFloatingText(
        anchor,
        payload.scoreDelta > 0 ? `${label} +${payload.scoreDelta}` : label,
        '#c428ff',
        payload.kind === 'full' ? 1.1 : 0.95
      );
      soundEngine.playSfx('rotate');
      soundEngine.playSfx('hold');
      settingsManager.vibrate(20);
      break;
    }

    case 'levelUp': {
      const topPos = sceneManager.cellToWorld(4.5, 13);
      particleSystem.spawnFloatingText(
        topPos,
        t(lang, 'hud.levelUpFloating', { level: payload.level }),
        '#19ff8c',
        1.15
      );
      soundEngine.setBgmState({
        playing: engine.status === 'playing',
        level: payload.level,
        chronoActive: powerUpManager.chronoRemaining > 0
      });
      break;
    }

    case 'powerUpTriggered': {
      const center = payload.center || { col: 4.5, row: 10 };
      const worldCenter = sceneManager.cellToWorld(center.col, center.row);

      if (payload.type === 'bomb') {
        const affectedPos = (payload.affectedCells || []).map((c) =>
          sceneManager.cellToWorld(c.col, c.row)
        );
        particleSystem.spawnBombExplosion(worldCenter, affectedPos);
        particleSystem.spawnFloatingText(worldCenter, 'PLASMA BOMB!', '#ff551a', 1.25);
        soundEngine.playSfx('bomb');
        sceneManager.addShake(0.92);
        sceneManager.triggerHitStop(0.085);
        sceneManager.triggerChromaticFlash(1.55);
        settingsManager.vibrate([50, 30, 70]);
      } else if (payload.type === 'laser') {
        const rowYs = (payload.rows || [0, 1, 2]).map((r) => sceneManager.cellToWorld(4.5, r).y);
        particleSystem.spawnOrbitalLaser(rowYs, 0, 10);
        const affectedPos = (payload.affectedCells || []).map((c) =>
          sceneManager.cellToWorld(c.col, c.row)
        );
        const affectedColors = (payload.affectedCells || []).map(
          (c) => theme.pieceColors[c.type] ?? theme.powerUpColors.laser
        );
        if (affectedPos.length > 0) {
          particleSystem.spawnLineClearEffect(affectedPos, affectedColors, false);
        }
        particleSystem.spawnFloatingText(
          sceneManager.cellToWorld(4.5, 2.2),
          'ORBITAL LASER!',
          '#00e5ff',
          1.22
        );
        soundEngine.playSfx('laser');
        sceneManager.addShake(0.6);
        sceneManager.triggerHitStop(0.055);
        sceneManager.triggerChromaticFlash(1.0);
        settingsManager.vibrate([30, 20, 45]);
      } else if (payload.type === 'chrono') {
        particleSystem.spawnShockwave(worldCenter, theme.powerUpColors.chrono, 11);
        particleSystem.spawnFloatingText(worldCenter, 'CHRONO STASIS!', '#9d6bff', 1.2);
        soundEngine.playSfx('chrono');
        sceneManager.addShake(0.25);
        sceneManager.triggerChromaticFlash(0.65);
        settingsManager.vibrate([25, 25, 25]);
        soundEngine.setBgmState({
          playing: engine.status === 'playing',
          level: engine.level,
          chronoActive: true
        });
      } else if (payload.type === 'gravity') {
        particleSystem.spawnGravityCrushWave(0, 10, 20);
        particleSystem.spawnFloatingText(
          sceneManager.cellToWorld(4.5, 11),
          'GRAVITY CRUSH!',
          '#e066ff',
          1.22
        );
        soundEngine.playSfx('gravity');
        sceneManager.addShake(0.5);
        sceneManager.triggerChromaticFlash(0.75);
        settingsManager.vibrate([30, 20, 35]);
      }
      break;
    }

    case 'gameOver': {
      soundEngine.playSfx('gameOver');
      soundEngine.setBgmState({ playing: false, level: engine.level, chronoActive: false });
      sceneManager.addShake(0.95);
      sceneManager.triggerChromaticFlash(1.3);
      settingsManager.vibrate([80, 40, 80, 40, 120]);
      sceneManager.triggerGameOverCascade(engine.board, particleSystem);
      uiManager.renderState(enrichState(engine.getState()));

      clearResultTimer();
      resultRevealTimer = window.setTimeout(() => {
        if (engine.status === 'gameover') {
          uiManager.showScreen('gameover');
        }
      }, 1150);
      break;
    }

    case 'sprintWin': {
      soundEngine.playSfx('victory');
      soundEngine.setBgmState({ playing: false, level: engine.level, chronoActive: false });
      const winPos = sceneManager.cellToWorld(4.5, 11);
      particleSystem.spawnShockwave(winPos, 0x19ff8c, 13);
      particleSystem.spawnFloatingText(winPos, 'SPRINT CLEAR!', '#19ff8c', 1.35);
      sceneManager.triggerChromaticFlash(0.9);
      settingsManager.vibrate([40, 30, 40, 30, 80]);
      uiManager.renderState(enrichState(engine.getState()));
      uiManager.showScreen('victory');
      break;
    }

    default:
      break;
  }
}

// Initialize modules
engine = new TetrisEngine({
  powerUpManager,
  onEvent: handleEngineEvent
});

uiManager = new UIManager(rootEl, {
  settingsManager,
  leaderboardService,
  achievementManager,
  callbacks: {
    onStartGame: (mode) => startNewGame(mode),
    onPause: () => pauseActiveGame(),
    onResume: () => {
      uiManager.showAutoPausedHint?.(false);
      engine.resume();
      soundEngine.setBgmState({
        playing: true,
        level: engine.level,
        chronoActive: powerUpManager.chronoRemaining > 0
      });
    },
    onCountdownTick: (n) => playCountdownTick(n),
    onRestart: () => startNewGame(engine.mode || getDefaultMode()),
    onMainMenu: () => {
      clearResultTimer();
      particleSystem.clear();
      releaseAllKeyInputs();
      uiManager.showAutoPausedHint?.(false);
      engine.setStatus('idle');
      soundEngine.setBgmState({ playing: false, level: 1, chronoActive: false });
      uiManager.showScreen('menu');
    },
    onPowerUp: (type) => {
      unlockAudio();
      engine.activatePowerUp(type);
    },
    onMove: (dir, active) => {
      unlockAudio();
      engine.setMoveInput(dir, active);
    },
    onStepMove: (dir) => {
      unlockAudio();
      engine.move(dir);
    },
    onRotate: (dir) => {
      unlockAudio();
      engine.rotate(dir);
    },
    onSoftDrop: (active) => {
      unlockAudio();
      engine.setSoftDrop(active);
    },
    onHardDrop: () => {
      unlockAudio();
      engine.hardDrop();
    },
    onHold: () => {
      unlockAudio();
      engine.hold();
    },
    onUiClick: () => {
      unlockAudio();
      soundEngine.playSfx('uiClick');
    },
    onToggleMute: () => {
      unlockAudio();
      const cur = settingsManager.get();
      settingsManager.set('muted', !cur.muted);
    }
  }
});

sceneManager = new SceneManager(uiManager.getCanvasContainer(), settingsManager.get());
particleSystem = new ParticleSystem(sceneManager.scene, sceneManager.getEffectiveQuality());
particleSystem.setCamera(sceneManager.camera);
particleSystem.setReducedMotion(sceneManager.reducedMotion);
sceneManager.onQualityChange = (quality) => particleSystem.setQuality(quality);
sceneManager.onReducedMotionChange = (reduced) => particleSystem.setReducedMotion(reduced);

function applyHandling(settings) {
  if (typeof engine.setHandling === 'function') {
    engine.setHandling({ dasMs: settings.dasMs, arrMs: settings.arrMs });
  }
}

function applyDiscLabels(lang) {
  sceneManager.setDiscLabels({
    hold: t(lang, 'hud.holdLabel'),
    next: t(lang, 'hud.nextLabel')
  });
}

// Apply initial settings & subscribe to changes
const initialSettings = settingsManager.get();
soundEngine.applySettings(initialSettings);
sceneManager.applySettings(initialSettings);
particleSystem.setQuality(sceneManager.getEffectiveQuality());
applyHandling(initialSettings);
applyDiscLabels(initialSettings.language || 'tr');

settingsManager.subscribe((nextSettings, prevSettings) => {
  soundEngine.applySettings(nextSettings);
  sceneManager.applySettings(nextSettings);
  particleSystem.setQuality(sceneManager.getEffectiveQuality());

  if (nextSettings.dasMs !== prevSettings.dasMs || nextSettings.arrMs !== prevSettings.arrMs) {
    applyHandling(nextSettings);
  }
  if (JSON.stringify(nextSettings.keyBindings) !== JSON.stringify(prevSettings.keyBindings)) {
    rebuildKeyMap(nextSettings.keyBindings);
  }
  if (nextSettings.language !== prevSettings.language) {
    uiManager.refreshTranslations();
    applyDiscLabels(nextSettings.language || 'tr');
  }
  if (nextSettings.muted !== prevSettings.muted) {
    uiManager.renderState(enrichState(engine.getState()));
  }
});

// Achievement unlock notification
achievementManager.onUnlock((achievement) => {
  soundEngine.playSfx('achievement');
  settingsManager.vibrate([20, 40, 25]);
  uiManager.showAchievementToast(achievement);
});

// Keyboard Controls (driven by settings.keyBindings)
/** @type {Map<string, string>} KeyboardEvent.code -> action */
let keyActionMap = new Map();
/** Codes currently held per continuous action. */
const heldKeys = {
  moveLeft: new Set(),
  moveRight: new Set(),
  softDrop: new Set()
};

function rebuildKeyMap(bindings) {
  const next = new Map();
  const src = bindings && typeof bindings === 'object' ? bindings : DEFAULT_KEY_BINDINGS;
  for (const action of KEY_ACTIONS) {
    const codes = Array.isArray(src[action]) ? src[action] : DEFAULT_KEY_BINDINGS[action];
    for (const code of codes) {
      // First action in KEY_ACTIONS order wins when a code is bound twice.
      if (typeof code === 'string' && !next.has(code)) next.set(code, action);
    }
  }
  keyActionMap = next;
  releaseAllKeyInputs();
}

function releaseAllKeyInputs() {
  const hadInput =
    heldKeys.moveLeft.size > 0 || heldKeys.moveRight.size > 0 || heldKeys.softDrop.size > 0;
  heldKeys.moveLeft.clear();
  heldKeys.moveRight.clear();
  heldKeys.softDrop.clear();
  if (engine && (hadInput || engine.status === 'playing')) {
    engine.setMoveInput(0, false);
    engine.setSoftDrop(false);
  }
}

function syncHorizontalFromKeys() {
  const left = heldKeys.moveLeft.size > 0;
  const right = heldKeys.moveRight.size > 0;
  if (left && !right) {
    engine.setMoveInput(-1, true);
  } else if (right && !left) {
    engine.setMoveInput(1, true);
  } else {
    engine.setMoveInput(0, false);
  }
}

function toggleMute() {
  const cur = settingsManager.get();
  settingsManager.set('muted', !cur.muted);
}

function handlePauseKey() {
  if (uiManager.closeActiveModal()) return;
  if (engine.status === 'playing') {
    pauseActiveGame(false);
  } else if (engine.status === 'paused' && uiManager.currentScreen === 'paused') {
    resumeFromPauseWithCountdown();
  }
}

rebuildKeyMap(settingsManager.get().keyBindings);

window.addEventListener('keydown', (e) => {
  if (uiManager.isCapturingKey) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

  unlockAudio();

  const action = keyActionMap.get(e.code);
  if (!action) return;

  if (action === 'mute') {
    if (!e.repeat) toggleMute();
    return;
  }

  if (action === 'pause') {
    e.preventDefault();
    if (!e.repeat) handlePauseKey();
    return;
  }

  if (engine.status !== 'playing') return;
  e.preventDefault();
  if (e.repeat) return;

  switch (action) {
    case 'moveLeft':
    case 'moveRight':
      heldKeys[action].add(e.code);
      syncHorizontalFromKeys();
      break;
    case 'softDrop':
      heldKeys.softDrop.add(e.code);
      engine.setSoftDrop(true);
      break;
    case 'hardDrop':
      engine.hardDrop();
      break;
    case 'rotateCW':
      engine.rotate(1);
      break;
    case 'rotateCCW':
      engine.rotate(-1);
      break;
    case 'hold':
      engine.hold();
      break;
    case 'bomb':
    case 'laser':
    case 'chrono':
    case 'gravity':
      engine.activatePowerUp(action);
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  const action = keyActionMap.get(e.code);
  if (action === 'moveLeft' || action === 'moveRight') {
    if (heldKeys[action].delete(e.code)) syncHorizontalFromKeys();
  } else if (action === 'softDrop') {
    if (heldKeys.softDrop.delete(e.code) && heldKeys.softDrop.size === 0) {
      engine.setSoftDrop(false);
    }
  }
});

// Smart auto-pause when the tab is hidden or the window loses focus
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
});

window.addEventListener('blur', () => {
  autoPause();
});

// Measure how much of the screen the HUD covers so the camera can frame the
// board in the space that is actually free.
function updateViewportInsets() {
  const top = document.querySelector('.hud-topline');
  const bottom = document.querySelector('.hud-bottom');
  const layer = document.querySelector('.hud-layer');
  if (!top || !bottom || !layer || layer.hidden || layer.offsetParent === null) {
    sceneManager.setViewportInsets(null);
    return;
  }
  // .hud-topline is `display: contents` on desktop, so measure its visible parts.
  const topParts = [...top.querySelectorAll('.hud-top-left > *, .hud-stats-bar, .hud-top-right')].filter(
    (el) => el.offsetParent !== null,
  );
  const topBottom = topParts.length ? Math.max(...topParts.map((el) => el.getBoundingClientRect().bottom)) : 0;
  const bottomRect = bottom.getBoundingClientRect();
  const visibleBottom = [...bottom.children].filter((el) => el.offsetParent !== null);
  const bottomTop = visibleBottom.length
    ? Math.min(...visibleBottom.map((el) => el.getBoundingClientRect().top))
    : window.innerHeight;
  sceneManager.setViewportInsets({
    top: topBottom,
    bottom: Math.max(0, window.innerHeight - (visibleBottom.length ? bottomTop : bottomRect.bottom)),
  });
}

if (typeof ResizeObserver === 'function') {
  const hudObserver = new ResizeObserver(() => updateViewportInsets());
  for (const sel of ['.hud-layer', '.hud-topline', '.hud-bottom', '.overdrive-dock', '.touch-controls']) {
    const el = document.querySelector(sel);
    if (el) hudObserver.observe(el);
  }
}

window.addEventListener('resize', () => {
  sceneManager.resize();
  updateViewportInsets();
});

// Show initial main menu & sync idle backdrop
uiManager.showScreen('menu');

let lastTimestamp = performance.now();
let prevChronoActive = false;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.0001, (now - lastTimestamp) / 1000));
  lastTimestamp = now;

  if (!sceneManager.isHitStopped()) {
    if (engine.status === 'playing') {
      engine.update(dt);
    }
    particleSystem.update(dt, sceneManager.camera);
  }

  const state = enrichState(engine.getState());
  if (prevChronoActive && !state.chronoActive && engine.status === 'playing') {
    soundEngine.setBgmState({
      playing: true,
      level: state.level,
      chronoActive: false
    });
  }
  prevChronoActive = state.chronoActive;

  soundEngine.update(dt);
  sceneManager.syncState(state, dt);
  sceneManager.update(dt);

  if (engine.status === 'playing') {
    uiManager.renderState(state);
  }
}

requestAnimationFrame(animate);
