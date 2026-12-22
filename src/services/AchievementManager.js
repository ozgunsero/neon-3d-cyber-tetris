/**
 * Achievement definitions, progress evaluation, and persistence for Neon 3D Cyber-Tetris.
 */

export const ACHIEVEMENTS_STORAGE_KEY = 'neon_tetris_achievements_v1';

export const ACHIEVEMENTS = Object.freeze([
  {
    id: 'first_line',
    icon: '⚡',
    titleKey: 'achievements.first_line.title',
    descKey: 'achievements.first_line.desc',
    target: 1,
  },
  {
    id: 'tetris_master',
    icon: '💎',
    titleKey: 'achievements.tetris_master.title',
    descKey: 'achievements.tetris_master.desc',
    target: 4,
  },
  {
    id: 'demolition_expert',
    icon: '💣',
    titleKey: 'achievements.demolition_expert.title',
    descKey: 'achievements.demolition_expert.desc',
    target: 12,
  },
  {
    id: 'combo_king',
    icon: '🔥',
    titleKey: 'achievements.combo_king.title',
    descKey: 'achievements.combo_king.desc',
    target: 5,
  },
  {
    id: 'time_bender',
    icon: '⏳',
    titleKey: 'achievements.time_bender.title',
    descKey: 'achievements.time_bender.desc',
    target: 1,
  },
  {
    id: 'laser_surgeon',
    icon: '🔫',
    titleKey: 'achievements.laser_surgeon.title',
    descKey: 'achievements.laser_surgeon.desc',
    target: 1,
  },
  {
    id: 'sprint_runner',
    icon: '⏱️',
    titleKey: 'achievements.sprint_runner.title',
    descKey: 'achievements.sprint_runner.desc',
    target: 1,
  },
  {
    id: 'cyber_legend',
    icon: '👑',
    titleKey: 'achievements.cyber_legend.title',
    descKey: 'achievements.cyber_legend.desc',
    target: 15,
  },
]);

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

function createEmptyProgressMap() {
  const map = {};
  for (const def of ACHIEVEMENTS) {
    map[def.id] = {
      progress: 0,
      unlocked: false,
      unlockedAt: null,
    };
  }
  return map;
}

export class AchievementManager {
  constructor(storageKey = ACHIEVEMENTS_STORAGE_KEY) {
    this._storageKey = storageKey;
    this._unlockCallbacks = new Set();
    this._records = this._load();
  }

  _load() {
    const base = createEmptyProgressMap();
    const storage = getStorage();
    if (!storage) return base;
    try {
      const raw = storage.getItem(this._storageKey);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;

      for (const def of ACHIEVEMENTS) {
        const saved = parsed[def.id];
        if (saved && typeof saved === 'object') {
          const unlocked = Boolean(saved.unlocked);
          const progress = unlocked
            ? def.target
            : Math.max(0, Math.min(def.target, Number(saved.progress) || 0));
          base[def.id] = {
            progress,
            unlocked,
            unlockedAt: unlocked ? (saved.unlockedAt || Date.now()) : null,
          };
        }
      }
      return base;
    } catch {
      return base;
    }
  }

  _save() {
    const storage = getStorage();
    if (!storage) return;
    try {
      storage.setItem(this._storageKey, JSON.stringify(this._records));
    } catch {
      // Ignore storage write errors
    }
  }

  _updateProgress(id, candidateProgress, mode = 'max', newlyUnlocked = []) {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    const rec = this._records[id];
    if (!def || !rec || rec.unlocked) return false;

    const val = Math.max(0, Number(candidateProgress) || 0);
    const nextRaw = mode === 'increment' ? rec.progress + val : Math.max(rec.progress, val);
    const nextProgress = Math.min(def.target, nextRaw);

    if (nextProgress === rec.progress && nextProgress < def.target) {
      return false;
    }

    rec.progress = nextProgress;
    if (nextProgress >= def.target) {
      rec.unlocked = true;
      rec.unlockedAt = Date.now();
      newlyUnlocked.push({ ...def, ...rec });
    }
    return true;
  }

  /**
   * Registers a callback invoked whenever an achievement is newly unlocked.
   * @param {(achievement: object) => void} cb
   * @returns {() => void} Unsubscribe function.
   */
  onUnlock(cb) {
    if (typeof cb !== 'function') return () => {};
    this._unlockCallbacks.add(cb);
    return () => {
      this._unlockCallbacks.delete(cb);
    };
  }

  /**
   * Returns all achievements merged with current progress and unlock state.
   * @returns {Array<object>}
   */
  getAll() {
    return ACHIEVEMENTS.map((def) => ({
      ...def,
      ...this._records[def.id],
    }));
  }

  /**
   * Returns unlocked and total achievement counts.
   * @returns {{ unlockedCount: number, totalCount: number }}
   */
  getSummary() {
    let unlockedCount = 0;
    for (const def of ACHIEVEMENTS) {
      if (this._records[def.id]?.unlocked) {
        unlockedCount += 1;
      }
    }
    return {
      unlockedCount,
      totalCount: ACHIEVEMENTS.length,
    };
  }

  /**
   * Resets all achievement progress and unlocks.
   */
  reset() {
    this._records = createEmptyProgressMap();
    this._save();
  }

  /**
   * Evaluates game events and state transitions against achievement criteria.
   *
   * @param {string} eventType - e.g. 'lineClear', 'powerUpTriggered', 'levelUp', 'sprintWin', 'gameOver', 'stateUpdate'
   * @param {object} [payload={}] - Event-specific metrics
   * @param {object} [state={}] - Current game state snapshot
   * @returns {Array<object>} Newly unlocked achievements in this evaluation.
   */
  checkEvent(eventType, payload = {}, state = {}) {
    const type = String(eventType || '').toLowerCase();
    const p = payload && typeof payload === 'object' ? payload : {};
    const s = state && typeof state === 'object' ? state : {};

    let dirty = false;
    const newlyUnlocked = [];

    // 1. Line clears: first_line, tetris_master, combo_king
    const isLineEvent =
      type === 'lineclear' ||
      type === 'linescleared' ||
      type === 'line_clear' ||
      type === 'tetris';

    // Engine 'lineClear' payload reports cleared rows as `count`; other names kept for compatibility.
    const clearedCount = isLineEvent
      ? Number(p.count ?? p.linesCleared ?? p.cleared ?? p.lines ?? (type === 'tetris' ? 4 : 0)) || 0
      : 0;
    const totalLines = Number(s.lines ?? s.totalLines ?? 0) || 0;

    if (isLineEvent || totalLines > 0) {
      const firstLineCandidate = Math.max(clearedCount, totalLines);
      if (firstLineCandidate > 0) {
        dirty = this._updateProgress('first_line', firstLineCandidate, 'max', newlyUnlocked) || dirty;
      }
    }

    if (isLineEvent && clearedCount > 0) {
      dirty = this._updateProgress('tetris_master', clearedCount, 'max', newlyUnlocked) || dirty;
    }

    // 2. Combo King (5x combo reached)
    const comboValue = Math.max(Number(p.combo) || 0, Number(s.combo) || 0);
    if (comboValue > 0) {
      dirty = this._updateProgress('combo_king', comboValue, 'max', newlyUnlocked) || dirty;
    }

    // 3. Power-ups: bomb (demolition_expert), chrono (time_bender), laser (laser_surgeon)
    // Engine emits 'powerUpTriggered' ({ type, count, affectedCells, ... }).
    const powerupType = String(p.type ?? p.powerup ?? p.powerupType ?? '').toLowerCase();
    const isPowerUpEvent =
      type === 'powerup' || type === 'powerupused' || type === 'poweruptriggered';
    const isBombEvent =
      type === 'bomb' ||
      type === 'bombexplode' ||
      (isPowerUpEvent && powerupType === 'bomb');
    if (isBombEvent) {
      const destroyed = Number(
        p.blocksDestroyed ??
          p.destroyed ??
          p.blocks ??
          p.count ??
          (Array.isArray(p.affectedCells) ? p.affectedCells.length : 0)
      ) || 0;
      if (destroyed > 0) {
        dirty = this._updateProgress('demolition_expert', destroyed, 'max', newlyUnlocked) || dirty;
      }
    }

    const isChronoEvent =
      type === 'chrono' ||
      type === 'chronoactivated' ||
      (isPowerUpEvent && powerupType === 'chrono') ||
      Boolean(s.chronoActive) ||
      Number(s.activeEffects?.chronoRemaining) > 0;
    if (isChronoEvent) {
      dirty = this._updateProgress('time_bender', 1, 'max', newlyUnlocked) || dirty;
    }

    const isLaserEvent =
      type === 'laser' ||
      type === 'laserfired' ||
      (isPowerUpEvent && powerupType === 'laser');
    if (isLaserEvent) {
      dirty = this._updateProgress('laser_surgeon', 1, 'max', newlyUnlocked) || dirty;
    }

    // 4. Sprint Runner: Sprint 40 lines finished under 120000 ms
    const mode = String(p.mode ?? s.mode ?? '').toLowerCase();
    const isSprintWinEvent =
      type === 'sprintwin' ||
      type === 'sprint_win' ||
      type === 'sprintcomplete' ||
      ((type === 'victory' || type === 'gameover') &&
        mode === 'sprint' &&
        p.won !== false &&
        p.victory !== false &&
        (Number(p.lines ?? s.lines ?? 0) >= 40 || p.won === true || p.victory === true));

    if (isSprintWinEvent) {
      const elapsedMs = Number(
        p.sprintTimeMs ?? p.timeMs ?? p.elapsedMs ?? s.sprintTimeMs ?? s.timeMs ?? Infinity
      );
      if (Number.isFinite(elapsedMs) && elapsedMs > 0 && elapsedMs < 120000) {
        dirty = this._updateProgress('sprint_runner', 1, 'max', newlyUnlocked) || dirty;
      }
    }

    // 5. Cyber Legend: Reach Level 15
    const currentLevel = Math.max(Number(p.level) || 0, Number(s.level) || 0);
    if (currentLevel > 0) {
      dirty = this._updateProgress('cyber_legend', currentLevel, 'max', newlyUnlocked) || dirty;
    }

    if (dirty) {
      this._save();
    }

    if (newlyUnlocked.length > 0) {
      for (const unlocked of newlyUnlocked) {
        this._unlockCallbacks.forEach((cb) => {
          try {
            cb(unlocked);
          } catch (err) {
            console.error('[AchievementManager] Unlock callback error:', err);
          }
        });
      }
    }

    return newlyUnlocked;
  }
}

export default AchievementManager;
