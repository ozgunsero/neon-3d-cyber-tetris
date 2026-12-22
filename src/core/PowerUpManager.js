/**
 * @fileoverview Overdrive power-up system for Neon 3D Cyber-Tetris.
 * Manages Overdrive energy charging, manual activation, block-triggered
 * execution, and Chrono Stasis time dilation.
 */

/** @typedef {'bomb'|'laser'|'chrono'|'gravity'} PowerUpType */

/** @type {readonly PowerUpType[]} */
export const POWERUP_TYPES = Object.freeze(['bomb', 'laser', 'chrono', 'gravity']);

/** @type {Readonly<Record<PowerUpType, number>>} */
export const POWERUP_COSTS = Object.freeze({
  bomb: 35,
  laser: 50,
  chrono: 30,
  gravity: 25
});

const MAX_ENERGY = 100;
const CHRONO_DURATION_SEC = 8.0;
const CHRONO_GRAVITY_MULTIPLIER = 0.4;
const BOMB_RADIUS = 2;
const BOMB_SCORE_PER_CELL = 35;
const LASER_ROWS = 3;
const LASER_BASE_SCORE = 100;
const LASER_SCORE_PER_CELL = 40;
const HARD_DROP_ENERGY = 2;

/**
 * Manages Overdrive energy and executes the four cybernetic power-ups:
 * Plasma Bomb, Orbital Laser, Chrono Stasis, and Gravity Crush.
 */
export class PowerUpManager {
  /**
   * @param {Object} [options]
   * @param {number} [options.maxEnergy=100] Maximum Overdrive energy capacity.
   * @param {number} [options.chronoDuration=8.0] Duration of Chrono Stasis in seconds.
   */
  constructor({ maxEnergy = MAX_ENERGY, chronoDuration = CHRONO_DURATION_SEC } = {}) {
    /** @type {number} */
    this.maxEnergy = maxEnergy;
    /** @type {number} */
    this.energy = 0;
    /** @type {number} */
    this.chronoDuration = chronoDuration;
    /** @type {number} */
    this.chronoRemaining = 0;
  }

  /**
   * Resets energy and active timed effects for a new match.
   */
  reset() {
    this.energy = 0;
    this.chronoRemaining = 0;
  }

  /**
   * Advances timed power-up effects (Chrono Stasis).
   * @param {number} dt Elapsed time in seconds.
   */
  update(dt) {
    if (dt <= 0) return;
    if (this.chronoRemaining > 0) {
      this.chronoRemaining = Math.max(0, this.chronoRemaining - dt);
    }
  }

  /**
   * Returns the active gravity multiplier (0.4 during Chrono Stasis, 1.0 normally).
   * @returns {number}
   */
  getGravityMultiplier() {
    return this.chronoRemaining > 0 ? CHRONO_GRAVITY_MULTIPLIER : 1.0;
  }

  /**
   * Adds Overdrive energy clamped to [0, maxEnergy].
   * @param {number} amount Energy delta.
   * @returns {number} Updated energy value.
   */
  addEnergy(amount) {
    if (amount <= 0) return this.energy;
    this.energy = Math.min(this.maxEnergy, this.energy + amount);
    return this.energy;
  }

  /**
   * Awards energy for clearing lines (`10 * lines + combo * 6`).
   * @param {number} lines Number of cleared lines.
   * @param {number} combo Current combo count (>= 0).
   */
  onLineClear(lines, combo = 0) {
    if (lines <= 0) return;
    this.addEnergy(10 * lines + Math.max(0, combo) * 6);
  }

  /**
   * Awards energy for performing a hard drop (`+2`).
   */
  onHardDrop() {
    this.addEnergy(HARD_DROP_ENERGY);
  }

  /**
   * Checks whether a power-up can be manually activated.
   * True only in `'overdrive'` mode when `energy >= POWERUP_COSTS[type]`.
   * @param {PowerUpType} type Power-up identifier.
   * @param {'overdrive'|'classic'|'sprint'} mode Current game mode.
   * @returns {boolean}
   */
  canActivate(type, mode) {
    if (mode !== 'overdrive') return false;
    const cost = POWERUP_COSTS[type];
    return typeof cost === 'number' && this.energy >= cost;
  }

  /**
   * Spends Overdrive energy and executes a power-up manually.
   * @param {PowerUpType} type Power-up identifier.
   * @param {import('./TetrisEngine.js').TetrisEngine} engine Engine instance.
   * @returns {boolean} True if activation succeeded.
   */
  activateManual(type, engine) {
    if (!engine || !this.canActivate(type, engine.mode)) {
      return false;
    }
    this.energy -= POWERUP_COSTS[type];
    const target = this._resolveManualTarget(engine);
    return this._execute(type, target.col, target.row, 'manual', engine);
  }

  /**
   * Executes a power-up for free when an embedded power-up block is cleared in a line.
   * @param {PowerUpType} type Power-up identifier.
   * @param {number} col Column index of the cleared power-up block.
   * @param {number} row Row index of the cleared power-up block.
   * @param {import('./TetrisEngine.js').TetrisEngine} engine Engine instance.
   * @returns {boolean} True if execution succeeded.
   */
  triggerFromCell(type, col, row, engine) {
    if (!engine || !(type in POWERUP_COSTS)) {
      return false;
    }
    return this._execute(type, col, row, 'block', engine);
  }

  /**
   * Computes a manual blast center from the active ghost landing position (or active piece).
   * @param {import('./TetrisEngine.js').TetrisEngine} engine
   * @returns {{ col: number, row: number }}
   * @private
   */
  _resolveManualTarget(engine) {
    const state = engine.getState();
    const targetPiece = state.ghostPiece || state.activePiece;
    if (targetPiece && targetPiece.cells.length > 0) {
      let sumCol = 0;
      let sumRow = 0;
      for (const cell of targetPiece.cells) {
        sumCol += cell.col;
        sumRow += cell.row;
      }
      const cols = engine.board[0]?.length ?? 10;
      const rows = engine.board.length;
      return {
        col: Math.max(0, Math.min(cols - 1, Math.round(sumCol / targetPiece.cells.length))),
        row: Math.max(0, Math.min(rows - 1, Math.round(sumRow / targetPiece.cells.length)))
      };
    }
    return { col: 4, row: 2 };
  }

  /**
   * Dispatches a power-up effect and updates engine stats.
   * @param {PowerUpType} type
   * @param {number} col
   * @param {number} row
   * @param {'block'|'manual'} source
   * @param {import('./TetrisEngine.js').TetrisEngine} engine
   * @returns {boolean}
   * @private
   */
  _execute(type, col, row, source, engine) {
    engine.stats.powerUpsUsed += 1;

    switch (type) {
      case 'bomb':
        return this._executeBomb(col, row, source, engine);
      case 'laser':
        return this._executeLaser(source, engine);
      case 'chrono':
        return this._executeChrono(source, engine);
      case 'gravity':
        return this._executeGravity(source, engine);
      default:
        return false;
    }
  }

  /**
   * Plasma Bomb: 5x5 explosion around (col, row), leaving floating blocks intact.
   * @private
   */
  _executeBomb(centerCol, centerRow, source, engine) {
    const totalRows = engine.board.length;
    const totalCols = engine.board[0].length;
    const clampedCol = Math.max(0, Math.min(totalCols - 1, centerCol));
    const clampedRow = Math.max(0, Math.min(totalRows - 1, centerRow));

    const coords = [];
    for (let r = clampedRow - BOMB_RADIUS; r <= clampedRow + BOMB_RADIUS; r++) {
      if (r < 0 || r >= totalRows) continue;
      for (let c = clampedCol - BOMB_RADIUS; c <= clampedCol + BOMB_RADIUS; c++) {
        if (c < 0 || c >= totalCols) continue;
        coords.push({ col: c, row: r });
      }
    }

    const affectedCells = engine.clearCells(coords);
    const count = affectedCells.length;
    if (count > 0) {
      engine.score += BOMB_SCORE_PER_CELL * count;
      engine.stats.maxBombBlast = Math.max(engine.stats.maxBombBlast, count);
    }

    const rows = this._uniqueSortedRows(affectedCells);
    engine.emit('powerUpTriggered', {
      type: 'bomb',
      source,
      count,
      affectedCells,
      rows,
      center: { col: clampedCol, row: clampedRow }
    });
    return true;
  }

  /**
   * Orbital Laser: vaporizes the bottom 3 rows (row = 0, 1, 2) and shifts remaining rows down.
   * @private
   */
  _executeLaser(source, engine) {
    const totalCols = engine.board[0].length;
    const coords = [];
    for (let r = 0; r < LASER_ROWS; r++) {
      for (let c = 0; c < totalCols; c++) {
        coords.push({ col: c, row: r });
      }
    }

    const affectedCells = engine.clearCells(coords);
    const totalRows = engine.board.length;
    for (let r = 0; r < totalRows - LASER_ROWS; r++) {
      engine.board[r] = engine.board[r + LASER_ROWS];
    }
    for (let r = totalRows - LASER_ROWS; r < totalRows; r++) {
      engine.board[r] = new Array(totalCols).fill(null);
    }
    // Keep queued block-trigger coordinates aligned with the shifted board
    if (typeof engine.notifyRowsRemoved === 'function') {
      const removed = [];
      for (let r = 0; r < LASER_ROWS; r++) removed.push(r);
      engine.notifyRowsRemoved(removed);
    }

    engine.score += LASER_BASE_SCORE + LASER_SCORE_PER_CELL * affectedCells.length;

    engine.emit('powerUpTriggered', {
      type: 'laser',
      source,
      count: affectedCells.length,
      affectedCells,
      rows: [0, 1, 2],
      center: { col: (totalCols - 1) / 2, row: 1 }
    });
    return true;
  }

  /**
   * Chrono Stasis: slows natural gravity by 60% for 8.0 seconds.
   * @private
   */
  _executeChrono(source, engine) {
    this.chronoRemaining = this.chronoDuration;
    const totalCols = engine.board[0].length;

    engine.emit('powerUpTriggered', {
      type: 'chrono',
      source,
      count: 0,
      affectedCells: [],
      rows: [],
      center: { col: (totalCols - 1) / 2, row: 10 },
      duration: this.chronoDuration,
      gravityMultiplier: CHRONO_GRAVITY_MULTIPLIER
    });
    return true;
  }

  /**
   * Gravity Crush: collapses every floating cell in each column down to the lowest empty space,
   * then checks for cascade line clears and combos. Cells of the falling active piece act as
   * solid obstacles: blocks above it come to rest on top of it and never overlap it.
   * @private
   */
  _executeGravity(source, engine) {
    const totalRows = engine.board.length;
    const totalCols = engine.board[0].length;
    const affectedCells = [];
    let movedCount = 0;

    const obstacles = new Set();
    const active = engine.getState().activePiece;
    if (active) {
      for (const cell of active.cells) {
        obstacles.add(cell.row * totalCols + cell.col);
      }
    }

    for (let c = 0; c < totalCols; c++) {
      let writeRow = 0;
      for (let r = 0; r < totalRows; r++) {
        if (obstacles.has(r * totalCols + c)) {
          writeRow = r + 1;
          continue;
        }
        const cell = engine.board[r][c];
        if (cell !== null) {
          if (r !== writeRow) {
            engine.board[writeRow][c] = cell;
            engine.board[r][c] = null;
            movedCount += 1;
            affectedCells.push({
              col: c,
              row: writeRow,
              fromRow: r,
              type: cell.type,
              powerUp: cell.powerUp
            });
          }
          writeRow += 1;
        }
      }
    }

    const rows = this._uniqueSortedRows(affectedCells);
    engine.emit('powerUpTriggered', {
      type: 'gravity',
      source,
      count: movedCount,
      movedCount,
      affectedCells,
      rows,
      center: { col: (totalCols - 1) / 2, row: 10 }
    });

    engine.checkAndClearLines();
    return true;
  }

  /**
   * Extracts sorted unique row indices from cell descriptors.
   * @param {Array<{ row: number }>} cells
   * @returns {number[]}
   * @private
   */
  _uniqueSortedRows(cells) {
    const set = new Set();
    for (const cell of cells) {
      set.add(cell.row);
    }
    return Array.from(set).sort((a, b) => a - b);
  }
}

export default PowerUpManager;
