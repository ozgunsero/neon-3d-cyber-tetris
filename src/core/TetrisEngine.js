/**
 * @fileoverview Core Tetris gameplay engine for Neon 3D Cyber-Tetris.
 * Implements Y-up coordinates (row 0 = bottom, row 19 = top visible, 20..23 = buffer),
 * 7-bag randomizer, full SRS rotation & wall kicks, lock delay with reset cap,
 * DAS/ARR horizontal auto-shift, hold queue, and Overdrive/Classic/Sprint modes.
 */

import { PowerUpManager, POWERUP_TYPES } from './PowerUpManager.js';

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;
export const BUFFER_ROWS = 4;
export const TOTAL_ROWS = BOARD_ROWS + BUFFER_ROWS;
export const SPRINT_TARGET = 40;

/** @typedef {'I'|'O'|'T'|'S'|'Z'|'J'|'L'} TetrominoType */
/** @typedef {'overdrive'|'classic'|'sprint'} GameMode */
/** @typedef {'idle'|'playing'|'paused'|'gameover'|'won'} GameStatus */

/** @type {readonly TetrominoType[]} */
export const TETROMINO_TYPES = Object.freeze(['I', 'O', 'T', 'S', 'Z', 'J', 'L']);

const DEFAULT_DAS_SEC = 0.14;
const DEFAULT_ARR_SEC = 0.032;
const LOCK_DELAY_SEC = 0.5;
const MAX_LOCK_RESETS = 15;
const SOFT_DROP_MULTIPLIER = 20;
const POWERUP_SPAWN_CHANCE = 0.2;
const MAX_UPDATE_SUBSTEP = 0.05;

const LINE_BASE_SCORES = Object.freeze([0, 100, 300, 500, 800]);
/** Guideline T-Spin scores indexed by lines cleared (0..3), before level multiplier. */
const TSPIN_BASE_SCORES = Object.freeze([400, 800, 1200, 1600]);
/** Guideline T-Spin Mini scores indexed by lines cleared (0..2). */
const TSPIN_MINI_BASE_SCORES = Object.freeze([100, 200, 400]);
/** Guideline Perfect Clear bonuses indexed by lines cleared (0..4). */
const PERFECT_CLEAR_BONUS = Object.freeze([0, 800, 1200, 1800, 2000]);
/** Maximum nesting depth of power-up chains (gravity -> cascade clear -> trigger ...). */
const MAX_TRIGGER_CHAIN_DEPTH = 8;
/** Hard safety cap on power-up triggers processed in one chain. */
const MAX_TRIGGERS_PER_CHAIN = 64;

/**
 * Front-corner offsets (relative to T center) for each rotation; the T "points" toward them.
 * @type {ReadonlyArray<ReadonlyArray<readonly [number, number]>>}
 */
const T_FRONT_CORNERS = Object.freeze([
  [[-1, 1], [1, 1]],   // 0: points up
  [[1, 1], [1, -1]],   // R: points right
  [[-1, -1], [1, -1]], // 2: points down
  [[-1, 1], [-1, -1]]  // L: points left
]);

/**
 * Tetromino cell offsets `[dx, dy]` in Y-up coordinates (`+dx` right, `+dy` up)
 * for all 4 SRS rotation states (0: spawn, 1: R, 2: 2, 3: L).
 * @type {Readonly<Record<TetrominoType, ReadonlyArray<ReadonlyArray<readonly [number, number]>>>>}
 */
const TETROMINO_SHAPES = Object.freeze({
  I: [
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[2, 3], [2, 2], [2, 1], [2, 0]],
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[1, 3], [1, 2], [1, 1], [1, 0]]
  ],
  O: [
    [[1, 2], [2, 2], [1, 1], [2, 1]],
    [[1, 2], [2, 2], [1, 1], [2, 1]],
    [[1, 2], [2, 2], [1, 1], [2, 1]],
    [[1, 2], [2, 2], [1, 1], [2, 1]]
  ],
  T: [
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 2], [1, 1], [2, 1], [1, 0]],
    [[0, 1], [1, 1], [2, 1], [1, 0]],
    [[1, 2], [0, 1], [1, 1], [1, 0]]
  ],
  S: [
    [[1, 2], [2, 2], [0, 1], [1, 1]],
    [[1, 2], [1, 1], [2, 1], [2, 0]],
    [[1, 1], [2, 1], [0, 0], [1, 0]],
    [[0, 2], [0, 1], [1, 1], [1, 0]]
  ],
  Z: [
    [[0, 2], [1, 2], [1, 1], [2, 1]],
    [[2, 2], [1, 1], [2, 1], [1, 0]],
    [[0, 1], [1, 1], [1, 0], [2, 0]],
    [[1, 2], [0, 1], [1, 1], [0, 0]]
  ],
  J: [
    [[0, 2], [0, 1], [1, 1], [2, 1]],
    [[1, 2], [2, 2], [1, 1], [1, 0]],
    [[0, 1], [1, 1], [2, 1], [2, 0]],
    [[1, 2], [1, 1], [0, 0], [1, 0]]
  ],
  L: [
    [[2, 2], [0, 1], [1, 1], [2, 1]],
    [[1, 2], [1, 1], [1, 0], [2, 0]],
    [[0, 1], [1, 1], [2, 1], [0, 0]],
    [[0, 2], [1, 2], [1, 1], [1, 0]]
  ]
});

/**
 * Official SRS clockwise kick offsets `[dx, dy]` in Y-up coordinates (`+dy` = up).
 * Counter-clockwise kicks are derived by negating the inverse CW transition.
 */
const SRS_CW_KICKS = Object.freeze({
  JLSTZ: [
    [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], // 0 -> 1
    [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],     // 1 -> 2
    [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],    // 2 -> 3
    [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]]   // 3 -> 0
  ],
  I: [
    [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],   // 0 -> 1
    [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],   // 1 -> 2
    [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],   // 2 -> 3
    [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]]    // 3 -> 0
  ]
});

/**
 * Core Tetris state machine and physics loop.
 */
export class TetrisEngine {
  /**
   * @param {Object} [options]
   * @param {(type: string, payload: any) => void} [options.onEvent] Event listener callback.
   * @param {PowerUpManager} [options.powerUpManager] Optional custom PowerUpManager instance.
   */
  constructor({ onEvent = null, powerUpManager = null } = {}) {
    /** @type {((type: string, payload: any) => void)|null} */
    this.onEvent = onEvent;
    /** @type {PowerUpManager} */
    this.powerUpManager = powerUpManager ?? new PowerUpManager();

    /** @type {GameMode} */
    this.mode = 'overdrive';
    /** @type {GameStatus} */
    this.status = 'idle';

    /** @type {Array<Array<{ type: TetrominoType, powerUp: string|null, id: number }|null>>} */
    this.board = this._createEmptyBoard();
    this._nextBlockId = 1;

    /** @type {TetrominoType[]} */
    this._bag = [];
    /** @type {TetrominoType[]} */
    this.nextQueue = [];
    /** @type {TetrominoType|null} */
    this.holdPiece = null;
    /** @type {{ index: number, type: string }|null} */
    this._holdPowerUp = null;
    this._holdUsed = false;

    this.activePiece = null;

    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this._comboCount = -1;
    this.maxCombo = 0;
    this.backToBack = false;
    this.sprintTimeMs = 0;
    this.stats = {
      tetrisCount: 0,
      maxBombBlast: 0,
      powerUpsUsed: 0
    };

    // Timers and input state
    this._gravityTimer = 0;
    this._lockTimer = 0;
    this._lockResets = 0;
    this._lowestRow = TOTAL_ROWS;
    this._lastMoveWasRotation = false;
    this._lastKickIndex = 0;

    this._heldLeft = false;
    this._heldRight = false;
    this._moveDir = 0;
    this._dasTimer = 0;
    this._arrTimer = 0;
    this._softDropping = false;

    // Handling (seconds); configurable via setHandling()
    this._dasSec = DEFAULT_DAS_SEC;
    this._arrSec = DEFAULT_ARR_SEC;

    /** @type {Array<{ type: string, col: number, row: number, depth: number }>} */
    this._pendingTriggers = [];
    this._processingTriggers = false;
    this._triggerDepth = 0;
  }

  /**
   * Updates DAS/ARR handling at runtime.
   * @param {{ dasMs?: number, arrMs?: number }} handling `arrMs` 0 = instant shift to wall.
   */
  setHandling({ dasMs, arrMs } = {}) {
    if (Number.isFinite(dasMs)) {
      this._dasSec = Math.max(0, dasMs) / 1000;
    }
    if (Number.isFinite(arrMs)) {
      this._arrSec = Math.max(0, arrMs) / 1000;
    }
  }

  /**
   * Returns current handling values in milliseconds.
   * @returns {{ dasMs: number, arrMs: number }}
   */
  getHandling() {
    return { dasMs: Math.round(this._dasSec * 1000), arrMs: Math.round(this._arrSec * 1000) };
  }

  /**
   * Starts a fresh game in the requested mode.
   * @param {GameMode} [mode='overdrive']
   */
  start(mode = 'overdrive') {
    this.mode = mode === 'classic' || mode === 'sprint' ? mode : 'overdrive';
    this.board = this._createEmptyBoard();
    this._nextBlockId = 1;

    this._bag = [];
    this.nextQueue = [];
    this.holdPiece = null;
    this._holdPowerUp = null;
    this._holdUsed = false;
    this.activePiece = null;

    this.score = 0;
    this.level = 1;
    this.lines = 0;
    this._comboCount = -1;
    this.maxCombo = 0;
    this.backToBack = false;
    this.sprintTimeMs = 0;
    this.stats = {
      tetrisCount: 0,
      maxBombBlast: 0,
      powerUpsUsed: 0
    };

    this.powerUpManager.reset();
    this._resetTimersAndInput();
    this._pendingTriggers = [];
    this._processingTriggers = false;
    this._triggerDepth = 0;

    for (let i = 0; i < 3; i++) {
      this.nextQueue.push(this._drawFromBag());
    }

    this.status = 'playing';
    this.emit('stateChange', { status: this.status, mode: this.mode });
    this._spawnNextPiece();
  }

  /**
   * Pauses an active match.
   */
  pause() {
    if (this.status === 'playing') {
      this.setStatus('paused');
    }
  }

  /**
   * Resumes a paused match.
   */
  resume() {
    if (this.status === 'paused') {
      this.setStatus('playing');
    }
  }

  /**
   * Sets the engine status and emits `'stateChange'`.
   * @param {GameStatus} status
   */
  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    if (status !== 'playing') {
      this._heldLeft = false;
      this._heldRight = false;
      this._moveDir = 0;
      this._dasTimer = 0;
      this._arrTimer = 0;
      this._softDropping = false;
    }
    if (status === 'idle') {
      this.activePiece = null;
      this._pendingTriggers = [];
    }
    this.emit('stateChange', { status: this.status, mode: this.mode });
  }

  /**
   * Emits a gameplay event through the configured `onEvent` callback.
   * @param {string} type
   * @param {any} payload
   */
  emit(type, payload) {
    if (typeof this.onEvent === 'function') {
      this.onEvent(type, payload);
    }
  }

  /**
   * Advances simulation by `dt` seconds.
   * Sub-steps internally so DAS/ARR, gravity, and lock delay remain accurate for any `dt`.
   * @param {number} dt Elapsed seconds since previous frame.
   */
  update(dt) {
    if (this.status !== 'playing' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }

    let remaining = dt;
    while (remaining > 0 && this.status === 'playing') {
      const step = Math.min(remaining, MAX_UPDATE_SUBSTEP);
      this._step(step);
      remaining -= step;
    }
  }

  /**
   * Updates horizontal held-key state for DAS/ARR auto-shift.
   * @param {-1|0|1} dir Horizontal direction (`-1` left, `1` right).
   * @param {boolean} active Whether the direction input is currently pressed.
   */
  setMoveInput(dir, active) {
    if (dir === -1) this._heldLeft = Boolean(active);
    else if (dir === 1) this._heldRight = Boolean(active);
    else if (dir === 0 && !active) {
      this._heldLeft = false;
      this._heldRight = false;
    }

    let nextDir = 0;
    if (active && (dir === -1 || dir === 1)) {
      nextDir = dir;
    } else if (this._heldLeft && !this._heldRight) {
      nextDir = -1;
    } else if (this._heldRight && !this._heldLeft) {
      nextDir = 1;
    }

    if (nextDir !== this._moveDir) {
      this._moveDir = nextDir;
      this._dasTimer = 0;
      this._arrTimer = 0;
      if (this._moveDir !== 0 && this.status === 'playing') {
        this.move(this._moveDir);
      }
    }
  }

  /**
   * Attempts to move the active piece horizontally by `dir` (`-1` or `1`).
   * @param {-1|1} dir
   * @returns {boolean} True if moved.
   */
  move(dir) {
    if (this.status !== 'playing' || !this.activePiece || (dir !== -1 && dir !== 1)) {
      return false;
    }
    const { col, row, rotation } = this.activePiece;
    if (!this._canPlace(this.activePiece.type, col + dir, row, rotation)) {
      return false;
    }

    this.activePiece.col += dir;
    this._lastMoveWasRotation = false;
    this._registerLockResetIfGrounded();
    this.emit('pieceMove', {
      dir,
      col: this.activePiece.col,
      row: this.activePiece.row
    });
    return true;
  }

  /**
   * Rotates the active piece using official SRS rotation and wall-kick tables.
   * @param {-1|1} [dir=1] `1` for clockwise, `-1` for counter-clockwise.
   * @returns {boolean} True if rotation (with or without wall kick) succeeded.
   */
  rotate(dir = 1) {
    if (this.status !== 'playing' || !this.activePiece) {
      return false;
    }
    const stepDir = dir >= 0 ? 1 : -1;
    const piece = this.activePiece;
    const fromRot = piece.rotation;
    const toRot = (fromRot + (stepDir === 1 ? 1 : 3)) % 4;
    const kicks = this._getWallKickOffsets(piece.type, fromRot, toRot, stepDir);

    for (let i = 0; i < kicks.length; i++) {
      const [dx, dy] = kicks[i];
      const nextCol = piece.col + dx;
      const nextRow = piece.row + dy;
      if (this._canPlace(piece.type, nextCol, nextRow, toRot)) {
        piece.col = nextCol;
        piece.row = nextRow;
        piece.rotation = toRot;
        this._lastMoveWasRotation = true;
        this._lastKickIndex = i;
        if (piece.row < this._lowestRow) {
          this._lowestRow = piece.row;
          this._lockResets = 0;
        }
        this._registerLockResetIfGrounded();
        this.emit('pieceRotate', {
          dir: stepDir,
          from: fromRot,
          to: toRot,
          kickIndex: i,
          col: piece.col,
          row: piece.row
        });
        return true;
      }
    }
    return false;
  }

  /**
   * Enables or disables 20x soft drop speed.
   * @param {boolean} active
   */
  setSoftDrop(active) {
    this._softDropping = Boolean(active);
  }

  /**
   * Instantly drops the active piece to its ghost landing row and locks it.
   * @returns {number} Number of rows dropped, or `0` if inactive.
   */
  hardDrop() {
    if (this.status !== 'playing' || !this.activePiece) {
      return 0;
    }
    const ghostY = this.getGhostY();
    const dropDistance = Math.max(0, this.activePiece.row - ghostY);
    this.activePiece.row = ghostY;

    if (dropDistance > 0) {
      this.score += dropDistance * 2;
    }
    if (this.mode === 'overdrive') {
      this.powerUpManager.onHardDrop();
    }

    this._lockActivePiece(true, dropDistance);
    return dropDistance;
  }

  /**
   * Swaps the active piece with the hold slot (allowed once per piece lock).
   * @returns {boolean} True if hold succeeded.
   */
  hold() {
    if (this.status !== 'playing' || !this.activePiece || this._holdUsed) {
      return false;
    }

    const currentType = this.activePiece.type;
    const currentPowerUp = this._extractPiecePowerUp(this.activePiece);
    const prevHoldType = this.holdPiece;
    const prevHoldPowerUp = this._holdPowerUp;

    this.holdPiece = currentType;
    this._holdPowerUp = currentPowerUp;
    this._holdUsed = true;

    this.emit('pieceHold', {
      holdPiece: this.holdPiece,
      swappedFrom: currentType
    });

    if (prevHoldType === null) {
      this._spawnNextPiece();
    } else {
      this._spawnPiece(prevHoldType, prevHoldPowerUp);
    }
    return true;
  }

  /**
   * Computes the lowest valid `row` for the active piece without colliding.
   * @returns {number|null}
   */
  getGhostY() {
    if (!this.activePiece) return null;
    const { type, col, row, rotation } = this.activePiece;
    let y = row;
    while (this._canPlace(type, col, y - 1, rotation)) {
      y -= 1;
    }
    return y;
  }

  /**
   * Clears an array of board coordinates `{ col, row }` (or `[col, row]`).
   * @param {Array<{ col: number, row: number }|readonly [number, number]>} coords
   * @returns {Array<{ col: number, row: number, type: TetrominoType, powerUp: string|null }>} Cleared non-null cells.
   */
  clearCells(coords) {
    if (!Array.isArray(coords) || coords.length === 0) {
      return [];
    }

    const seen = new Set();
    const cleared = [];

    for (const coord of coords) {
      const col = Array.isArray(coord) ? coord[0] : coord.col;
      const row = Array.isArray(coord) ? coord[1] : coord.row;
      if (col < 0 || col >= BOARD_COLS || row < 0 || row >= TOTAL_ROWS) {
        continue;
      }
      const key = row * BOARD_COLS + col;
      if (seen.has(key)) continue;
      seen.add(key);

      const cell = this.board[row][col];
      if (cell !== null) {
        cleared.push({
          col,
          row,
          type: cell.type,
          powerUp: cell.powerUp
        });
        this.board[row][col] = null;
      }
    }

    return cleared;
  }

  /**
   * Scans the board for completed rows, removes them, updates score/combo/level/sprint,
   * emits `'lineClear'`, and triggers any cleared power-up blocks.
   * @param {Object} [options]
   * @param {'none'|'mini'|'full'} [options.tSpin='none'] T-Spin kind detected at lock time
   *   (evaluated on the board BEFORE rows are removed). Cascade clears pass nothing.
   * @returns {number} Number of lines cleared.
   */
  checkAndClearLines({ tSpin = 'none' } = {}) {
    const fullRows = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (this.board[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length === 0) {
      return 0;
    }

    const clearedCells = [];
    const triggeredPowerUps = [];
    for (let i = 0; i < fullRows.length; i++) {
      const r = fullRows[i];
      // Post-compaction row: the surviving row above slides into r - (full rows below r)
      const postRow = r - i;
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = this.board[r][c];
        clearedCells.push({
          col: c,
          row: r,
          type: cell.type,
          powerUp: cell.powerUp
        });
        if (this.mode === 'overdrive' && cell.powerUp) {
          triggeredPowerUps.push({ type: cell.powerUp, col: c, row: postRow, originalRow: r });
        }
      }
    }

    // Remove cleared rows and collapse remaining rows downward
    const fullSet = new Set(fullRows);
    const compacted = [];
    for (let r = 0; r < TOTAL_ROWS; r++) {
      if (!fullSet.has(r)) {
        compacted.push(this.board[r]);
      }
    }
    while (compacted.length < TOTAL_ROWS) {
      compacted.push(new Array(BOARD_COLS).fill(null));
    }
    this.board = compacted;
    this.notifyRowsRemoved(fullRows);

    const count = fullRows.length;
    const isTetris = count === 4;
    const tSpinKind = tSpin === 'mini' || tSpin === 'full' ? tSpin : 'none';
    const isTSpin = tSpinKind !== 'none';
    const isDifficult = isTetris || isTSpin;

    let baseScore;
    if (tSpinKind === 'mini' && count < TSPIN_MINI_BASE_SCORES.length) {
      baseScore = TSPIN_MINI_BASE_SCORES[count];
    } else if (isTSpin) {
      baseScore = TSPIN_BASE_SCORES[Math.min(count, 3)];
    } else {
      baseScore = LINE_BASE_SCORES[count] ?? 800;
    }

    const backToBackBonus = isDifficult && this.backToBack;
    if (backToBackBonus) {
      baseScore = Math.round(baseScore * 1.5);
    }
    this.backToBack = isDifficult;

    this._comboCount += 1;
    const combo = Math.max(0, this._comboCount);
    let scoreDelta = baseScore * this.level;
    if (combo > 0) {
      scoreDelta += 50 * combo * this.level;
      this.maxCombo = Math.max(this.maxCombo, combo);
    }

    const perfectClear = this._isBoardEmpty();
    if (perfectClear) {
      scoreDelta += (PERFECT_CLEAR_BONUS[Math.min(count, 4)] ?? 0) * this.level;
    }

    this.score += scoreDelta;
    if (isTetris) {
      this.stats.tetrisCount += 1;
    }
    this.lines += count;

    const prevLevel = this.level;
    const nextLevel = Math.floor(this.lines / 10) + 1;
    if (nextLevel > prevLevel) {
      this.level = nextLevel;
    }

    if (this.mode === 'overdrive') {
      this.powerUpManager.onLineClear(count, combo);
    }

    this.emit('lineClear', {
      rows: fullRows,
      count,
      isTetris,
      cells: clearedCells,
      scoreDelta,
      combo,
      backToBack: this.backToBack,
      backToBackBonus,
      tSpin: tSpinKind,
      perfectClear,
      triggeredPowerUps
    });

    if (combo > 0) {
      this.emit('combo', { combo });
    }
    if (this.level > prevLevel) {
      this.emit('levelUp', { level: this.level });
    }

    if (this.mode === 'sprint' && this.lines >= SPRINT_TARGET) {
      this.status = 'won';
      this.activePiece = null;
      this._pendingTriggers = [];
      this.emit('sprintWin', {
        sprintTimeMs: this.sprintTimeMs,
        score: this.score,
        level: this.level,
        lines: this.lines
      });
      this.emit('stateChange', { status: this.status, mode: this.mode });
      return count;
    }

    if (this.status === 'playing' && triggeredPowerUps.length > 0) {
      const depth = this._processingTriggers ? this._triggerDepth + 1 : 0;
      for (const pu of triggeredPowerUps) {
        this._pendingTriggers.push({ type: pu.type, col: pu.col, row: pu.row, depth });
      }
      this._processTriggerQueue();
    }

    return count;
  }

  /**
   * Re-maps queued power-up trigger rows after rows were removed from the board
   * (line clear compaction or Orbital Laser shift).
   * @param {number[]} removedRows Row indices (pre-removal coordinates) that were removed.
   */
  notifyRowsRemoved(removedRows) {
    if (this._pendingTriggers.length === 0 || !Array.isArray(removedRows) || removedRows.length === 0) {
      return;
    }
    for (const pu of this._pendingTriggers) {
      let below = 0;
      for (const r of removedRows) {
        if (r < pu.row) below += 1;
      }
      pu.row = Math.max(0, pu.row - below);
    }
  }

  /**
   * Drains the power-up trigger queue iteratively (no unbounded recursion).
   * Nested line clears caused by a trigger only enqueue; this outermost loop executes them.
   * @private
   */
  _processTriggerQueue() {
    if (this._processingTriggers) return;
    this._processingTriggers = true;
    let processed = 0;
    try {
      while (this._pendingTriggers.length > 0 && this.status === 'playing') {
        const pu = this._pendingTriggers.shift();
        if (pu.depth > MAX_TRIGGER_CHAIN_DEPTH || processed >= MAX_TRIGGERS_PER_CHAIN) {
          continue;
        }
        processed += 1;
        this._triggerDepth = pu.depth;
        this.powerUpManager.triggerFromCell(pu.type, pu.col, pu.row, this);
      }
    } finally {
      this._pendingTriggers = [];
      this._processingTriggers = false;
      this._triggerDepth = 0;
    }
    this._resolveActivePieceOverlap();
  }

  /**
   * Ensures the active piece never overlaps settled blocks after a board mutation
   * (power-up shifts, cascades). Lifts it upward until valid; Block Out if impossible.
   * @returns {boolean} True if the piece is valid (or absent) afterwards.
   */
  _resolveActivePieceOverlap() {
    const piece = this.activePiece;
    if (!piece || this.status !== 'playing') return true;
    if (this._canPlace(piece.type, piece.col, piece.row, piece.rotation)) return true;
    for (let lift = 1; piece.row + lift < TOTAL_ROWS; lift++) {
      if (this._canPlace(piece.type, piece.col, piece.row + lift, piece.rotation)) {
        piece.row += lift;
        this._lowestRow = Math.min(this._lowestRow, piece.row);
        return true;
      }
    }
    this.activePiece = null;
    this._triggerGameOver();
    return false;
  }

  /**
   * @returns {boolean} True if no settled block remains on the board.
   * @private
   */
  _isBoardEmpty() {
    for (let r = 0; r < TOTAL_ROWS; r++) {
      const row = this.board[r];
      for (let c = 0; c < BOARD_COLS; c++) {
        if (row[c] !== null) return false;
      }
    }
    return true;
  }

  /**
   * Manually activates an Overdrive power-up using accumulated energy.
   * @param {import('./PowerUpManager.js').PowerUpType} type
   * @returns {boolean} True if activation succeeded.
   */
  activatePowerUp(type) {
    if (this.status !== 'playing') {
      return false;
    }
    const ok = this.powerUpManager.activateManual(type, this);
    this._resolveActivePieceOverlap();
    return ok;
  }

  /**
   * Returns a complete read-only snapshot of the current game state for rendering and UI.
   */
  getState() {
    let activePiece = null;
    let ghostPiece = null;

    if (this.activePiece) {
      const { type, rotation, col, row, powerUps } = this.activePiece;
      const shape = TETROMINO_SHAPES[type][rotation];
      // Ghost computed once; grounded <=> ghost row equals current row.
      const ghostY = this.getGhostY();
      const grounded = ghostY === row;
      const lockRatio = grounded ? Math.min(1, this._lockTimer / LOCK_DELAY_SEC) : 0;

      const cells = new Array(shape.length);
      const ghostCells = new Array(shape.length);
      for (let i = 0; i < shape.length; i++) {
        const dx = shape[i][0];
        const dy = shape[i][1];
        cells[i] = { col: col + dx, row: row + dy, powerUp: powerUps[i] };
        ghostCells[i] = { col: col + dx, row: ghostY + dy };
      }

      activePiece = { type, rotation, col, row, cells, lockRatio };
      ghostPiece = { type, cells: ghostCells };
    }

    return {
      mode: this.mode,
      status: this.status,
      board: this.board,
      activePiece,
      ghostPiece,
      holdPiece: this.holdPiece,
      nextQueue: [...this.nextQueue],
      score: this.score,
      level: this.level,
      lines: this.lines,
      combo: Math.max(0, this._comboCount),
      maxCombo: this.maxCombo,
      backToBack: this.backToBack,
      sprintTarget: SPRINT_TARGET,
      sprintTimeMs: this.sprintTimeMs,
      energy: this.powerUpManager.energy,
      maxEnergy: this.powerUpManager.maxEnergy,
      activeEffects: {
        chronoRemaining: this.powerUpManager.chronoRemaining,
        chronoDuration: this.powerUpManager.chronoDuration
      },
      stats: { ...this.stats }
    };
  }

  /**
   * Executes one bounded simulation substep.
   * @param {number} dt
   * @private
   */
  _step(dt) {
    if (this.mode === 'sprint') {
      this.sprintTimeMs += dt * 1000;
    }

    this.powerUpManager.update(dt);

    if (!this.activePiece) return;

    // Horizontal DAS / ARR auto-shift
    if (this._moveDir !== 0) {
      if (this._dasTimer < this._dasSec) {
        this._dasTimer += dt;
        if (this._dasTimer >= this._dasSec) {
          this._arrTimer = this._dasTimer - this._dasSec;
          this._processArr();
        }
      } else {
        this._arrTimer += dt;
        this._processArr();
      }
    }

    if (!this.activePiece || this.status !== 'playing') return;

    const dropInterval = this._getEffectiveDropInterval();
    this._gravityTimer += dt;

    while (this._gravityTimer >= dropInterval && this.activePiece && this.status === 'playing') {
      const { type, col, row, rotation } = this.activePiece;
      if (this._canPlace(type, col, row - 1, rotation)) {
        this._gravityTimer -= dropInterval;
        this.activePiece.row -= 1;
        this._lastMoveWasRotation = false;
        if (this.activePiece.row < this._lowestRow) {
          this._lowestRow = this.activePiece.row;
          this._lockResets = 0;
        }
        if (this._softDropping) {
          this.score += 1;
        }
      } else {
        this._gravityTimer = 0;
        break;
      }
    }

    if (!this.activePiece || this.status !== 'playing') return;

    const grounded = !this._canPlace(
      this.activePiece.type,
      this.activePiece.col,
      this.activePiece.row - 1,
      this.activePiece.rotation
    );

    if (grounded) {
      this._lockTimer += dt;
      if (this._lockTimer >= LOCK_DELAY_SEC) {
        this._lockActivePiece(false, 0);
      }
    } else {
      this._lockTimer = 0;
    }
  }

  /**
   * Fires ARR ticks while `_arrTimer >= ARR interval`; ARR 0 shifts instantly to the wall.
   * @private
   */
  _processArr() {
    if (this._arrSec <= 0) {
      this._arrTimer = 0;
      let guard = BOARD_COLS;
      while (this._moveDir !== 0 && guard-- > 0 && this.move(this._moveDir)) {
        // shift until blocked
      }
      return;
    }
    while (this._arrTimer >= this._arrSec && this._moveDir !== 0) {
      this._arrTimer -= this._arrSec;
      if (!this.move(this._moveDir)) {
        break;
      }
    }
  }

  /**
   * Computes gravity interval (seconds per row) factoring in level, Chrono Stasis, and soft drop.
   * @returns {number}
   * @private
   */
  _getEffectiveDropInterval() {
    const levelIndex = Math.min(this.level - 1, 19);
    const baseInterval = Math.max(0.016, Math.pow(0.8 - levelIndex * 0.007, levelIndex));
    const chronoInterval = baseInterval / this.powerUpManager.getGravityMultiplier();
    if (this._softDropping) {
      return Math.min(chronoInterval, baseInterval / SOFT_DROP_MULTIPLIER);
    }
    return chronoInterval;
  }

  /**
   * Draws the next piece from the queue and spawns it.
   * @private
   */
  _spawnNextPiece() {
    const type = this.nextQueue.shift();
    this.nextQueue.push(this._drawFromBag());

    let powerUpMeta = null;
    if (this.mode === 'overdrive' && Math.random() < POWERUP_SPAWN_CHANCE) {
      const puIndex = Math.floor(Math.random() * 4);
      const puType = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
      powerUpMeta = { index: puIndex, type: puType };
    }

    this._spawnPiece(type, powerUpMeta);
  }

  /**
   * Places a piece at the top spawn position; triggers Game Over on Block Out.
   * @param {TetrominoType} type
   * @param {{ index: number, type: string }|null} powerUpMeta
   * @private
   */
  _spawnPiece(type, powerUpMeta = null) {
    const col = 3;
    let row = type === 'I' ? 18 : 19;

    if (!this._canPlace(type, col, row, 0)) {
      this.activePiece = null;
      this._triggerGameOver();
      return;
    }

    // Drop 1 row into top visible row if unobstructed so spawn is immediately visible
    if (this._canPlace(type, col, row - 1, 0)) {
      row -= 1;
    }

    const powerUps = [null, null, null, null];
    if (powerUpMeta && powerUpMeta.index >= 0 && powerUpMeta.index < 4) {
      powerUps[powerUpMeta.index] = powerUpMeta.type;
    }

    this.activePiece = {
      type,
      rotation: 0,
      col,
      row,
      powerUps
    };

    this._gravityTimer = 0;
    this._lockTimer = 0;
    this._lockResets = 0;
    this._lowestRow = row;
    this._lastMoveWasRotation = false;
    this._lastKickIndex = 0;
  }

  /**
   * Locks the active piece into the board, checks Lock Out, clears lines, and spawns next piece.
   * @param {boolean} hardDrop
   * @param {number} dropDistance
   * @private
   */
  _lockActivePiece(hardDrop, dropDistance) {
    const piece = this.activePiece;
    if (!piece) return;

    const shape = TETROMINO_SHAPES[piece.type][piece.rotation];
    const lockedCells = [];
    let allAboveVisible = true;

    for (let i = 0; i < shape.length; i++) {
      const [dx, dy] = shape[i];
      const c = piece.col + dx;
      const r = piece.row + dy;
      const powerUp = piece.powerUps[i];
      if (r < BOARD_ROWS) {
        allAboveVisible = false;
      }
      if (r >= 0 && r < TOTAL_ROWS && c >= 0 && c < BOARD_COLS) {
        this.board[r][c] = {
          type: piece.type,
          powerUp,
          id: this._nextBlockId++
        };
        lockedCells.push({ col: c, row: r, type: piece.type, powerUp });
      }
    }

    this.emit('pieceLock', {
      cells: lockedCells,
      hardDrop,
      dropDistance
    });

    if (allAboveVisible) {
      this.activePiece = null;
      this._triggerGameOver();
      return;
    }

    // Evaluate T-Spin on the board BEFORE any rows are removed.
    const tSpin = this._detectTSpin(piece);

    // The piece is now part of the board; power-ups triggered by this clear must not see it.
    this._holdUsed = false;
    this.activePiece = null;

    const cleared = this.checkAndClearLines({ tSpin });
    if (cleared === 0) {
      this._comboCount = -1;
      if (tSpin !== 'none' && this.status === 'playing') {
        const base = tSpin === 'full' ? TSPIN_BASE_SCORES[0] : TSPIN_MINI_BASE_SCORES[0];
        const scoreDelta = base * this.level;
        this.score += scoreDelta;
        this.emit('tSpin', { kind: tSpin, scoreDelta });
      }
    }

    if (this.status === 'playing') {
      this._spawnNextPiece();
    }
  }

  /**
   * Transitions to `'gameover'` and emits `'gameOver'` + `'stateChange'`.
   * @private
   */
  _triggerGameOver() {
    this.status = 'gameover';
    this.emit('gameOver', {
      score: this.score,
      level: this.level,
      lines: this.lines,
      mode: this.mode
    });
    this.emit('stateChange', { status: this.status, mode: this.mode });
  }

  /**
   * Checks if a tetromino placement is within bounds and does not overlap existing blocks.
   * @param {TetrominoType} type
   * @param {number} col
   * @param {number} row
   * @param {number} rotation
   * @returns {boolean}
   * @private
   */
  _canPlace(type, col, row, rotation) {
    const shape = TETROMINO_SHAPES[type][rotation];
    for (let i = 0; i < shape.length; i++) {
      const c = col + shape[i][0];
      const r = row + shape[i][1];
      if (c < 0 || c >= BOARD_COLS || r < 0 || r >= TOTAL_ROWS) {
        return false;
      }
      if (this.board[r][c] !== null) {
        return false;
      }
    }
    return true;
  }

  /**
   * Returns the SRS wall-kick offset list `[dx, dy]` for a rotation transition.
   * @param {TetrominoType} type
   * @param {number} fromRot
   * @param {number} toRot
   * @param {-1|1} dir
   * @returns {Array<readonly [number, number]>}
   * @private
   */
  _getWallKickOffsets(type, fromRot, toRot, dir) {
    if (type === 'O') {
      return [[0, 0]];
    }
    const table = type === 'I' ? SRS_CW_KICKS.I : SRS_CW_KICKS.JLSTZ;
    if (dir === 1) {
      return table[fromRot];
    }
    // CCW (fromRot -> toRot) is the negation of CW (toRot -> fromRot)
    return table[toRot].map(([dx, dy]) => [-dx, -dy]);
  }

  /**
   * Resets lock delay if the piece is grounded and within the 15-reset limit.
   * @private
   */
  _registerLockResetIfGrounded() {
    if (!this.activePiece) return;
    const grounded = !this._canPlace(
      this.activePiece.type,
      this.activePiece.col,
      this.activePiece.row - 1,
      this.activePiece.rotation
    );
    if (grounded && this._lockResets < MAX_LOCK_RESETS) {
      this._lockTimer = 0;
      this._lockResets += 1;
    }
  }

  /**
   * Guideline T-Spin detection (3-corner rule) for a piece whose cells are already on the board.
   * Full T-Spin when both front corners are occupied or the last rotation used the 5th kick
   * (index 4); otherwise T-Spin Mini.
   * @param {{ type: string, col: number, row: number, rotation: number }|null} piece
   * @returns {'none'|'mini'|'full'}
   * @private
   */
  _detectTSpin(piece) {
    if (!piece || piece.type !== 'T' || !this._lastMoveWasRotation) {
      return 'none';
    }
    const cx = piece.col + 1;
    const cy = piece.row + 1;
    const isBlocked = (c, r) =>
      c < 0 || c >= BOARD_COLS || r < 0 || r >= TOTAL_ROWS || this.board[r][c] !== null;

    let occupied = 0;
    for (const [dx, dy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      if (isBlocked(cx + dx, cy + dy)) occupied += 1;
    }
    if (occupied < 3) return 'none';

    const front = T_FRONT_CORNERS[piece.rotation];
    const frontBoth = front.every(([dx, dy]) => isBlocked(cx + dx, cy + dy));
    if (frontBoth || this._lastKickIndex === 4) return 'full';
    return 'mini';
  }

  /**
   * Draws one tetromino type from the 7-bag randomizer, refilling and shuffling when empty.
   * @returns {TetrominoType}
   * @private
   */
  _drawFromBag() {
    if (this._bag.length === 0) {
      this._bag = [...TETROMINO_TYPES];
      for (let i = this._bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = this._bag[i];
        this._bag[i] = this._bag[j];
        this._bag[j] = tmp;
      }
    }
    return this._bag.pop();
  }

  /**
   * Extracts power-up metadata from an active piece for preserving across Hold swaps.
   * @param {{ powerUps: Array<string|null> }} piece
   * @returns {{ index: number, type: string }|null}
   * @private
   */
  _extractPiecePowerUp(piece) {
    for (let i = 0; i < piece.powerUps.length; i++) {
      if (piece.powerUps[i] !== null) {
        return { index: i, type: piece.powerUps[i] };
      }
    }
    return null;
  }

  /**
   * Resets internal simulation timers and held-input flags.
   * @private
   */
  _resetTimersAndInput() {
    this._gravityTimer = 0;
    this._lockTimer = 0;
    this._lockResets = 0;
    this._lowestRow = TOTAL_ROWS;
    this._lastMoveWasRotation = false;
    this._lastKickIndex = 0;
    this._heldLeft = false;
    this._heldRight = false;
    this._moveDir = 0;
    this._dasTimer = 0;
    this._arrTimer = 0;
    this._softDropping = false;
  }

  /**
   * Allocates a fresh `TOTAL_ROWS x BOARD_COLS` board initialized to `null`.
   * @returns {Array<Array<null>>}
   * @private
   */
  _createEmptyBoard() {
    return Array.from({ length: TOTAL_ROWS }, () => new Array(BOARD_COLS).fill(null));
  }
}

export default TetrisEngine;
