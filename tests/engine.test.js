import { describe, it, expect, vi, afterEach } from 'vitest';
import { TetrisEngine, BOARD_COLS, TOTAL_ROWS } from '../src/core/TetrisEngine.js';
import { AchievementManager } from '../src/services/AchievementManager.js';

let nextId = 1;
const block = (type = 'J', powerUp = null) => ({ type, powerUp, id: nextId++ });

/** Creates an engine in `mode` with an empty board and an event recorder. */
function makeEngine(mode = 'classic', extraListener = null) {
  const events = [];
  const engine = new TetrisEngine({
    onEvent: (type, payload) => {
      events.push({ type, payload });
      if (extraListener) extraListener(type, payload, engine);
    }
  });
  // Keep spawns free of random power-up blocks unless a test wants otherwise.
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  engine.start(mode);
  engine.board = Array.from({ length: TOTAL_ROWS }, () => new Array(BOARD_COLS).fill(null));
  events.length = 0;
  return { engine, events };
}

/** Fills `row` with blocks in every column except those listed. */
function fillRow(engine, row, except = []) {
  for (let c = 0; c < BOARD_COLS; c++) {
    if (!except.includes(c)) engine.board[row][c] = block();
  }
}

function setPiece(engine, type, rotation, col, row, powerUps = [null, null, null, null]) {
  engine.activePiece = { type, rotation, col, row, powerUps };
  engine._lastMoveWasRotation = false;
  engine._lastKickIndex = 0;
}

const ofType = (events, type) => events.filter((e) => e.type === type).map((e) => e.payload);

function assertNoOverlap(engine) {
  const state = engine.getState();
  if (!state.activePiece) return;
  for (const cell of state.activePiece.cells) {
    expect(engine.board[cell.row][cell.col]).toBeNull();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SRS rotation', () => {
  it('kicks the I piece off the left wall (R -> 2 uses kick index 2)', () => {
    const { engine, events } = makeEngine();
    setPiece(engine, 'I', 1, -2, 5); // vertical I in column 0
    expect(engine.rotate(1)).toBe(true);
    expect(engine.activePiece).toMatchObject({ rotation: 2, col: 0, row: 5 });
    expect(ofType(events, 'pieceRotate')[0].kickIndex).toBe(2);
  });

  it('kicks the T piece off the left wall (R -> 2 uses kick index 1)', () => {
    const { engine, events } = makeEngine();
    setPiece(engine, 'T', 1, -1, 5);
    expect(engine.rotate(1)).toBe(true);
    expect(engine.activePiece).toMatchObject({ rotation: 2, col: 0, row: 5 });
    expect(ofType(events, 'pieceRotate')[0].kickIndex).toBe(1);
  });

  it('CCW rotation uses negated inverse CW kicks', () => {
    const { engine } = makeEngine();
    setPiece(engine, 'T', 0, 3, 5);
    expect(engine.rotate(-1)).toBe(true);
    expect(engine.activePiece.rotation).toBe(3);
  });
});

describe('line clear scoring', () => {
  it('scores a single (100 x level) without perfect clear', () => {
    const { engine, events } = makeEngine();
    fillRow(engine, 0, [9]);
    engine.board[1][0] = block();
    setPiece(engine, 'I', 1, 7, 0); // vertical I occupying column 9 rows 0..3
    engine.hardDrop();
    const [clear] = ofType(events, 'lineClear');
    expect(clear).toMatchObject({ count: 1, scoreDelta: 100, perfectClear: false, tSpin: 'none' });
    expect(engine.lines).toBe(1);
  });

  it('awards tetris + perfect clear bonus when the board empties', () => {
    const { engine, events } = makeEngine();
    for (let r = 0; r < 4; r++) fillRow(engine, r, [9]);
    setPiece(engine, 'I', 1, 7, 0);
    engine.hardDrop();
    const [clear] = ofType(events, 'lineClear');
    expect(clear.count).toBe(4);
    expect(clear.isTetris).toBe(true);
    expect(clear.perfectClear).toBe(true);
    expect(clear.scoreDelta).toBe(800 + 2000);
    expect(engine.stats.tetrisCount).toBe(1);
  });
});

describe('T-Spin detection', () => {
  /** T pointing down into a 1-wide slot; both front corners filled; overhang at (3,2). */
  function setupFullTSpin(engine, extraHoleRow0 = false) {
    fillRow(engine, 0, extraHoleRow0 ? [4, 9] : [4]);
    fillRow(engine, 1, [3, 4, 5, 9]);
    engine.board[2][3] = block();
    setPiece(engine, 'T', 2, 3, 0);
    engine._lastMoveWasRotation = true;
    engine._lastKickIndex = 0;
  }

  /** T pointing up on the floor; back corners = floor, one front corner filled. */
  function setupMiniTSpin(engine, extraHoleRow0 = false) {
    fillRow(engine, 0, extraHoleRow0 ? [3, 4, 5, 9] : [3, 4, 5]);
    engine.board[1][3] = block();
    setPiece(engine, 'T', 0, 3, -1);
    engine._lastMoveWasRotation = true;
    engine._lastKickIndex = 0;
  }

  it('detects a full T-Spin single on the pre-clear board (800 x level)', () => {
    const { engine, events } = makeEngine();
    setupFullTSpin(engine);
    engine.hardDrop();
    const [clear] = ofType(events, 'lineClear');
    expect(clear).toMatchObject({ count: 1, tSpin: 'full', scoreDelta: 800, backToBack: true });
  });

  it('detects a T-Spin Mini single (200 x level)', () => {
    const { engine, events } = makeEngine();
    setupMiniTSpin(engine);
    engine.hardDrop();
    const [clear] = ofType(events, 'lineClear');
    expect(clear).toMatchObject({ count: 1, tSpin: 'mini', scoreDelta: 200 });
  });

  it('upgrades a mini to full when the last rotation used kick index 4', () => {
    const { engine, events } = makeEngine();
    setupMiniTSpin(engine);
    engine._lastKickIndex = 4;
    engine.hardDrop();
    expect(ofType(events, 'lineClear')[0]).toMatchObject({ tSpin: 'full', scoreDelta: 800 });
  });

  it('scores and emits zero-line T-Spins', () => {
    const { engine, events } = makeEngine();
    setupFullTSpin(engine, true);
    const before = engine.score;
    engine.hardDrop();
    expect(ofType(events, 'lineClear')).toHaveLength(0);
    expect(ofType(events, 'tSpin')).toEqual([{ kind: 'full', scoreDelta: 400 }]);
    expect(engine.score - before).toBe(400);

    const second = makeEngine();
    setupMiniTSpin(second.engine, true);
    second.engine.hardDrop();
    expect(ofType(second.events, 'tSpin')).toEqual([{ kind: 'mini', scoreDelta: 100 }]);
  });

  it('does not count a T-Spin when the last move was not a rotation', () => {
    const { engine, events } = makeEngine();
    setupFullTSpin(engine);
    engine._lastMoveWasRotation = false;
    engine.hardDrop();
    expect(ofType(events, 'lineClear')[0]).toMatchObject({ tSpin: 'none', scoreDelta: 100 });
  });

  it('applies back-to-back x1.5 to consecutive difficult clears', () => {
    const { engine, events } = makeEngine();
    engine.backToBack = true;
    setupFullTSpin(engine);
    engine.hardDrop();
    expect(ofType(events, 'lineClear')[0]).toMatchObject({ scoreDelta: 1200, backToBackBonus: true });
  });
});

describe('modes and handling', () => {
  it('wins sprint at 40 lines with a positive sprintTimeMs', () => {
    const { engine, events } = makeEngine('sprint');
    engine.update(0.5);
    engine.lines = 36;
    engine.board = Array.from({ length: TOTAL_ROWS }, () => new Array(BOARD_COLS).fill(null));
    for (let r = 0; r < 4; r++) fillRow(engine, r, [9]);
    setPiece(engine, 'I', 1, 7, 0);
    engine.hardDrop();
    expect(engine.status).toBe('won');
    expect(engine.activePiece).toBeNull();
    const [win] = ofType(events, 'sprintWin');
    expect(win.lines).toBe(40);
    expect(win.sprintTimeMs).toBeGreaterThan(0);
    expect(engine.getState().sprintTimeMs).toBeGreaterThan(0);
  });

  it('allows hold only once per piece', () => {
    const { engine } = makeEngine();
    expect(engine.hold()).toBe(true);
    expect(engine.hold()).toBe(false);
    engine.hardDrop();
    expect(engine.hold()).toBe(true);
  });

  it('setHandling: DAS delay then ARR 0 shifts instantly to the wall', () => {
    const { engine } = makeEngine();
    engine.setHandling({ dasMs: 100, arrMs: 0 });
    expect(engine.getHandling()).toEqual({ dasMs: 100, arrMs: 0 });
    setPiece(engine, 'T', 0, 3, 15);
    engine.setMoveInput(1, true);
    expect(engine.activePiece.col).toBe(4);
    engine.update(0.05);
    expect(engine.activePiece.col).toBe(4);
    engine.update(0.06);
    expect(engine.activePiece.col).toBe(7);
  });

  it('setHandling: ARR interval controls repeat rate', () => {
    const { engine } = makeEngine();
    engine.setHandling({ dasMs: 100, arrMs: 50 });
    setPiece(engine, 'T', 0, 0, 15);
    engine.setMoveInput(1, true); // col 1
    engine.update(0.1); // DAS reached, no ARR tick yet
    expect(engine.activePiece.col).toBe(1);
    engine.update(0.05);
    expect(engine.activePiece.col).toBe(2);
    engine.update(0.1);
    expect(engine.activePiece.col).toBe(4);
  });

  it("setStatus('idle') clears the active piece and inputs", () => {
    const { engine } = makeEngine();
    engine.setMoveInput(1, true);
    engine.setSoftDrop(true);
    engine.setStatus('idle');
    expect(engine.activePiece).toBeNull();
    expect(engine.getState().activePiece).toBeNull();
    expect(engine._moveDir).toBe(0);
    expect(engine._softDropping).toBe(false);
  });
});

describe('power-ups', () => {
  it('Gravity Crush treats the active piece as an obstacle (no overlap)', () => {
    const { engine, events } = makeEngine('overdrive');
    // O piece tucked under an overhang: cells (4,8),(5,8),(4,9),(5,9)
    setPiece(engine, 'O', 0, 3, 7);
    engine.board[10][4] = block();
    engine.board[12][4] = block();
    engine.board[15][5] = block();
    engine.board[3][0] = block();
    engine.powerUpManager.energy = 100;
    expect(engine.activatePowerUp('gravity')).toBe(true);
    assertNoOverlap(engine);
    expect(engine.activePiece).toMatchObject({ col: 3, row: 7 });
    expect(engine.board[10][4]).not.toBeNull();
    expect(engine.board[11][4]).not.toBeNull();
    expect(engine.board[10][5]).not.toBeNull();
    expect(engine.board[0][0]).not.toBeNull();
    const [pu] = ofType(events, 'powerUpTriggered');
    expect(pu.type).toBe('gravity');
    expect(pu.count).toBe(pu.movedCount);
    expect(pu.count).toBe(3);
  });

  it('Orbital Laser shift never leaves the active piece overlapping', () => {
    const { engine } = makeEngine('overdrive');
    setPiece(engine, 'O', 0, 3, 7);
    engine.board[12][4] = block(); // shifts to (4,9) -> inside the piece
    fillRow(engine, 0, [9]);
    engine.powerUpManager.energy = 100;
    expect(engine.activatePowerUp('laser')).toBe(true);
    assertNoOverlap(engine);
    expect(engine.status).toBe('playing');
  });

  it('maps multiple block triggers to post-compaction / post-laser coordinates', () => {
    const { engine, events } = makeEngine('overdrive');
    fillRow(engine, 0, [1]);
    fillRow(engine, 1, [1]);
    fillRow(engine, 2, [9]);
    fillRow(engine, 3, [8, 9]);
    fillRow(engine, 4, [8, 9]);
    fillRow(engine, 5, [9]);
    engine.board[2][0] = block('J', 'laser');
    engine.board[5][5] = block('J', 'bomb');
    setPiece(engine, 'I', 1, 7, 2); // column 9 rows 2..5 -> clears rows 2 and 5
    engine.hardDrop();

    const [clear] = ofType(events, 'lineClear');
    expect(clear.rows).toEqual([2, 5]);
    const triggers = ofType(events, 'powerUpTriggered');
    expect(triggers.map((t) => t.type)).toEqual(['laser', 'bomb']);
    // bomb row 5 -> 4 after compaction (one full row below) -> 1 after the laser's 3-row shift
    expect(triggers[1].center).toEqual({ col: 5, row: 1 });
    expect(typeof triggers[0].count).toBe('number');
    expect(triggers[1].count).toBe(triggers[1].affectedCells.length);
  });

  it('caps power-up chains and never recurses unboundedly', () => {
    const { engine } = makeEngine('overdrive');
    // Every cell of a full row carries gravity; each cascade only enqueues.
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (c === 9 && r < 4) continue;
        engine.board[r][c] = block('J', 'gravity');
      }
    }
    setPiece(engine, 'I', 1, 7, 0);
    expect(() => engine.hardDrop()).not.toThrow();
    expect(engine._pendingTriggers).toHaveLength(0);
    expect(engine._processingTriggers).toBe(false);
  });

  it('manual gravity cascade never awards a T-Spin', () => {
    const { engine, events } = makeEngine('overdrive');
    setPiece(engine, 'T', 0, 3, 15);
    engine._lastMoveWasRotation = true;
    fillRow(engine, 0, [9]);
    engine.board[3][9] = block();
    engine.powerUpManager.energy = 100;
    engine.activatePowerUp('gravity');
    const [clear] = ofType(events, 'lineClear');
    expect(clear.tSpin).toBe('none');
    expect(clear.count).toBe(1);
  });
});

describe('achievements from real engine events', () => {
  function wire(mode) {
    const am = new AchievementManager('test_ach');
    const unlocked = [];
    am.onUnlock((a) => unlocked.push(a.id));
    const ctx = makeEngine(mode, (type, payload, engine) => {
      am.checkEvent(type, payload, engine.getState());
    });
    return { ...ctx, am, unlocked };
  }

  it('unlocks tetris_master on a tetris lineClear', () => {
    const { engine, unlocked } = wire('classic');
    for (let r = 0; r < 4; r++) fillRow(engine, r, [9]);
    engine.board[4][0] = block();
    setPiece(engine, 'I', 1, 7, 0);
    engine.hardDrop();
    expect(unlocked).toContain('tetris_master');
    expect(unlocked).toContain('first_line');
  });

  it('unlocks demolition_expert, laser_surgeon and time_bender from powerUpTriggered', () => {
    const { engine, unlocked } = wire('overdrive');
    for (let r = 0; r < 5; r++) fillRow(engine, r, [9]);
    engine.powerUpManager.triggerFromCell('bomb', 4, 2, engine);
    expect(unlocked).toContain('demolition_expert');
    engine.powerUpManager.triggerFromCell('laser', 0, 0, engine);
    expect(unlocked).toContain('laser_surgeon');
    engine.powerUpManager.triggerFromCell('chrono', 0, 0, engine);
    expect(unlocked).toContain('time_bender');
  });

  it('does not write storage for events that change nothing', () => {
    const setItem = vi.fn();
    const store = { getItem: () => null, setItem };
    vi.stubGlobal('localStorage', store);
    try {
      const am = new AchievementManager('test_ach_storage');
      am.checkEvent('pieceMove', { dir: 1 }, { lines: 0, level: 0, combo: 0 });
      expect(setItem).not.toHaveBeenCalled();
      am.checkEvent('lineClear', { count: 1 }, { lines: 1, level: 1, combo: 0 });
      expect(setItem).toHaveBeenCalled();
      setItem.mockClear();
      am.checkEvent('pieceMove', { dir: 1 }, { lines: 1, level: 1, combo: 0 });
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
