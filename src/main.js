import './style.css';
import { TetrisEngine } from './core/TetrisEngine.js';
import { PowerUpManager } from './core/PowerUpManager.js';
import { SceneManager, THEMES } from './render/SceneManager.js';
import { ParticleSystem } from './render/ParticleSystem.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { SettingsManager } from './services/SettingsManager.js';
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

function startNewGame(mode) {
  clearResultTimer();
  unlockAudio();
  particleSystem.clear();
  engine.start(mode);
  uiManager.showScreen('playing');
  const state = enrichState(engine.getState());
  sceneManager.syncState(state, 0);
  uiManager.renderState(state);
  soundEngine.setBgmState({
    playing: true,
    level: state.level,
    chronoActive: state.chronoActive
  });
}

function pauseActiveGame() {
  if (engine.status !== 'playing') return;
  engine.pause();
  uiManager.showScreen('paused');
  soundEngine.setBgmState({
    playing: false,
    level: engine.level,
    chronoActive: false
  });
}

function resumeFromPauseWithCountdown() {
  if (engine.status !== 'paused') return;
  unlockAudio();
  uiManager.startCountdown(
    (num) => {
      soundEngine.playSfx('countdown', { final: num === 1 });
      settingsManager.vibrate(15);
    },
    () => {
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
  const state = engine.getState();

  achievementManager.checkEvent(type, payload, state);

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
      engine.resume();
      soundEngine.setBgmState({
        playing: true,
        level: engine.level,
        chronoActive: powerUpManager.chronoRemaining > 0
      });
    },
    onCountdownTick: (n) => {
      soundEngine.playSfx('countdown', { final: n === 1 });
      settingsManager.vibrate(15);
    },
    onRestart: () => startNewGame(engine.mode || uiManager.selectedMode || 'overdrive'),
    onMainMenu: () => {
      clearResultTimer();
      particleSystem.clear();
      engine.setStatus('menu');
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
particleSystem = new ParticleSystem(sceneManager.scene, settingsManager.get().quality);
particleSystem.setCamera(sceneManager.camera);

// Apply initial settings & subscribe to changes
const initialSettings = settingsManager.get();
soundEngine.applySettings(initialSettings);
sceneManager.applySettings(initialSettings);
particleSystem.setQuality(initialSettings.quality);

settingsManager.subscribe((nextSettings, prevSettings) => {
  soundEngine.applySettings(nextSettings);
  sceneManager.applySettings(nextSettings);
  particleSystem.setQuality(nextSettings.quality);

  if (nextSettings.language !== prevSettings.language) {
    uiManager.refreshTranslations();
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

// Keyboard Controls
const activeMovementKeys = new Set();

function syncHorizontalFromKeys() {
  const left = activeMovementKeys.has('ArrowLeft') || activeMovementKeys.has('KeyA');
  const right = activeMovementKeys.has('ArrowRight') || activeMovementKeys.has('KeyD');
  if (left && !right) {
    engine.setMoveInput(-1, true);
  } else if (right && !left) {
    engine.setMoveInput(1, true);
  } else {
    engine.setMoveInput(0, false);
  }
}

window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  unlockAudio();

  if (e.code === 'KeyM') {
    const cur = settingsManager.get();
    settingsManager.set('muted', !cur.muted);
    return;
  }

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (uiManager.activeSubModal) {
      uiManager._handleAction(
        uiManager.activeSubModal === 'settings' ? 'close-settings' : 'close-submodal'
      );
      return;
    }
    if (engine.status === 'playing') {
      e.preventDefault();
      pauseActiveGame();
    } else if (engine.status === 'paused' && uiManager.currentScreen === 'paused') {
      e.preventDefault();
      resumeFromPauseWithCountdown();
    }
    return;
  }

  if (engine.status !== 'playing') return;

  switch (e.code) {
    case 'ArrowLeft':
    case 'KeyA':
      e.preventDefault();
      if (!e.repeat) {
        activeMovementKeys.add(e.code);
        syncHorizontalFromKeys();
      }
      break;
    case 'ArrowRight':
    case 'KeyD':
      e.preventDefault();
      if (!e.repeat) {
        activeMovementKeys.add(e.code);
        syncHorizontalFromKeys();
      }
      break;
    case 'ArrowDown':
    case 'KeyS':
      e.preventDefault();
      if (!e.repeat) engine.setSoftDrop(true);
      break;
    case 'ArrowUp':
    case 'KeyW':
    case 'KeyX':
      e.preventDefault();
      if (!e.repeat) engine.rotate(1);
      break;
    case 'KeyZ':
      e.preventDefault();
      if (!e.repeat) engine.rotate(-1);
      break;
    case 'Space':
      e.preventDefault();
      if (!e.repeat) engine.hardDrop();
      break;
    case 'KeyC':
    case 'ShiftLeft':
    case 'ShiftRight':
      e.preventDefault();
      if (!e.repeat) engine.hold();
      break;
    case 'KeyB':
      e.preventDefault();
      if (!e.repeat) engine.activatePowerUp('bomb');
      break;
    case 'KeyE':
      e.preventDefault();
      if (!e.repeat) engine.activatePowerUp('laser');
      break;
    case 'KeyQ':
      e.preventDefault();
      if (!e.repeat) engine.activatePowerUp('chrono');
      break;
    case 'KeyF':
      e.preventDefault();
      if (!e.repeat) engine.activatePowerUp('gravity');
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  if (
    e.code === 'ArrowLeft' ||
    e.code === 'KeyA' ||
    e.code === 'ArrowRight' ||
    e.code === 'KeyD'
  ) {
    activeMovementKeys.delete(e.code);
    syncHorizontalFromKeys();
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    engine.setSoftDrop(false);
  }
});

// Smart auto-pause when tab loses visibility or window blurs
document.addEventListener('visibilitychange', () => {
  if (document.hidden && engine.status === 'playing') {
    activeMovementKeys.clear();
    engine.setMoveInput(0, false);
    engine.setSoftDrop(false);
    pauseActiveGame();
  }
});

window.addEventListener('blur', () => {
  activeMovementKeys.clear();
  engine.setMoveInput(0, false);
  engine.setSoftDrop(false);
});

window.addEventListener('resize', () => {
  sceneManager.resize();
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
