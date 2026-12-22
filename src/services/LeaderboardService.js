/**
 * Remote leaderboard API endpoint URL.
 *
 * When set to a non-empty URL (e.g. `'https://api.example.com/leaderboard'`),
 * `LeaderboardService` automatically enables remote JSON sync via `fetch`:
 * - `getEntries(mode)` performs `GET ${API_ENDPOINT}?mode=${mode}`, caches the
 *   returned entries into `localStorage`, and seamlessly falls back to the
 *   cached `localStorage` entries if the network request fails or times out.
 * - `submitScore(payload)` persists locally first and then performs
 *   `POST ${API_ENDPOINT}` with `Content-Type: application/json`, updating the
 *   local cache if the server responds with an updated entry list.
 *
 * Leave empty (`''`) to operate purely offline using `localStorage`.
 */
export const API_ENDPOINT = '';

export const LEADERBOARD_STORAGE_KEY = 'neon_tetris_leaderboard_v1';

const VALID_MODES = new Set(['overdrive', 'classic', 'sprint']);
const MAX_ENTRIES_PER_MODE = 50;
const REQUEST_TIMEOUT_MS = 5000;

function createSeedEntries() {
  const now = Date.now();
  const hour = 3600 * 1000;
  return {
    overdrive: [
      { id: 'seed-od-1', mode: 'overdrive', name: 'ZERO_COOL', score: 48600, timeMs: 0, level: 14, lines: 132, createdAt: now - 72 * hour, seeded: true },
      { id: 'seed-od-2', mode: 'overdrive', name: 'NEON_VALKYRIE', score: 36450, timeMs: 0, level: 11, lines: 104, createdAt: now - 48 * hour, seeded: true },
      { id: 'seed-od-3', mode: 'overdrive', name: 'KAI_SYNTH', score: 25900, timeMs: 0, level: 9, lines: 78, createdAt: now - 30 * hour, seeded: true },
      { id: 'seed-od-4', mode: 'overdrive', name: 'CYBER_FOX', score: 17200, timeMs: 0, level: 7, lines: 56, createdAt: now - 16 * hour, seeded: true },
      { id: 'seed-od-5', mode: 'overdrive', name: 'VECTOR_09', score: 9800, timeMs: 0, level: 5, lines: 35, createdAt: now - 6 * hour, seeded: true },
    ],
    classic: [
      { id: 'seed-cl-1', mode: 'classic', name: 'GRID_MASTER', score: 38200, timeMs: 0, level: 12, lines: 116, createdAt: now - 80 * hour, seeded: true },
      { id: 'seed-cl-2', mode: 'classic', name: 'PULSE_RUNNER', score: 27500, timeMs: 0, level: 10, lines: 89, createdAt: now - 54 * hour, seeded: true },
      { id: 'seed-cl-3', mode: 'classic', name: 'CHROME_ECHO', score: 19400, timeMs: 0, level: 8, lines: 67, createdAt: now - 28 * hour, seeded: true },
      { id: 'seed-cl-4', mode: 'classic', name: 'BYTE_GHOST', score: 12600, timeMs: 0, level: 6, lines: 44, createdAt: now - 14 * hour, seeded: true },
      { id: 'seed-cl-5', mode: 'classic', name: 'NOVA_DRIFT', score: 7100, timeMs: 0, level: 4, lines: 27, createdAt: now - 5 * hour, seeded: true },
    ],
    sprint: [
      { id: 'seed-sp-1', mode: 'sprint', name: 'HYPER_BLITZ', score: 14200, timeMs: 68420, level: 4, lines: 40, createdAt: now - 64 * hour, seeded: true },
      { id: 'seed-sp-2', mode: 'sprint', name: 'LASER_MIND', score: 12900, timeMs: 81750, level: 4, lines: 40, createdAt: now - 42 * hour, seeded: true },
      { id: 'seed-sp-3', mode: 'sprint', name: 'SYNAPSE_X', score: 11400, timeMs: 96310, level: 4, lines: 40, createdAt: now - 24 * hour, seeded: true },
      { id: 'seed-sp-4', mode: 'sprint', name: 'PIXEL_SHADE', score: 10100, timeMs: 114890, level: 4, lines: 40, createdAt: now - 12 * hour, seeded: true },
      { id: 'seed-sp-5', mode: 'sprint', name: 'ARC_SPARK', score: 8900, timeMs: 138400, level: 4, lines: 40, createdAt: now - 3 * hour, seeded: true },
    ],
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

function normalizeMode(mode) {
  return VALID_MODES.has(mode) ? mode : 'overdrive';
}

function sanitizeName(name) {
  if (typeof name !== 'string') return 'CYBER_PILOT';
  // eslint-disable-next-line no-control-regex
  const trimmed = name.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().replace(/\s+/g, ' ').slice(0, 20);
  return trimmed.length > 0 ? trimmed : 'CYBER_PILOT';
}

function sortEntries(entries, mode) {
  const list = Array.isArray(entries) ? [...entries] : [];
  if (mode === 'sprint') {
    return list.sort((a, b) => {
      const aTime = Number(a.timeMs) > 0 ? Number(a.timeMs) : Number.MAX_SAFE_INTEGER;
      const bTime = Number(b.timeMs) > 0 ? Number(b.timeMs) : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      if ((b.lines || 0) !== (a.lines || 0)) return (b.lines || 0) - (a.lines || 0);
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
  }
  return list.sort((a, b) => {
    const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const linesDiff = (Number(b.lines) || 0) - (Number(a.lines) || 0);
    if (linesDiff !== 0) return linesDiff;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/**
 * Drops sprint entries that were stored with a non-positive time (saved by an
 * earlier bug). Seed entries are always kept.
 * @param {Array<object>} list
 * @returns {Array<object>}
 */
function repairSprintEntries(list) {
  return list.filter((entry) => entry && (entry.seeded === true || Number(entry.timeMs) > 0));
}

/**
 * Returns true if `a` ranks better than `b` for the given mode.
 * @returns {boolean}
 */
function isBetter(a, b, mode) {
  if (!b) return true;
  if (mode === 'sprint') return Number(a.timeMs) < Number(b.timeMs);
  return (Number(a.score) || 0) > (Number(b.score) || 0);
}

/**
 * Best non-seeded entry of a list (sprint: lowest timeMs > 0, others: highest score).
 * @returns {object | null}
 */
function findPersonalBest(list, mode, excludeId = null) {
  let best = null;
  for (const entry of Array.isArray(list) ? list : []) {
    if (!entry || entry.seeded === true || entry.id === excludeId) continue;
    if (mode === 'sprint' && !(Number(entry.timeMs) > 0)) continue;
    if (isBetter(entry, best, mode)) best = entry;
  }
  return best;
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is unavailable');
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class LeaderboardService {
  constructor({ storageKey = LEADERBOARD_STORAGE_KEY, endpoint = API_ENDPOINT } = {}) {
    this._storageKey = storageKey;
    this._endpoint = typeof endpoint === 'string' ? endpoint.trim() : '';
    this._memoryFallback = null;
    this._ensureInitialized();
  }

  /**
   * Returns true if a remote API endpoint is configured.
   * @returns {boolean}
   */
  isRemoteEnabled() {
    return this._endpoint.length > 0;
  }

  _ensureInitialized() {
    const storage = getStorage();
    if (!storage) {
      if (!this._memoryFallback) {
        this._memoryFallback = createSeedEntries();
      }
      return;
    }

    try {
      const existing = storage.getItem(this._storageKey);
      if (existing === null) {
        const seeded = createSeedEntries();
        storage.setItem(this._storageKey, JSON.stringify(seeded));
      }
    } catch {
      if (!this._memoryFallback) {
        this._memoryFallback = createSeedEntries();
      }
    }
  }

  _readAll() {
    const storage = getStorage();
    if (!storage) {
      if (!this._memoryFallback) {
        this._memoryFallback = createSeedEntries();
      }
      return this._memoryFallback;
    }

    try {
      const raw = storage.getItem(this._storageKey);
      if (raw === null) {
        const seeded = createSeedEntries();
        storage.setItem(this._storageKey, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw);
      const storedSprint = Array.isArray(parsed?.sprint) ? parsed.sprint : [];
      const data = {
        overdrive: Array.isArray(parsed?.overdrive) ? parsed.overdrive : [],
        classic: Array.isArray(parsed?.classic) ? parsed.classic : [],
        sprint: repairSprintEntries(storedSprint),
      };
      if (data.sprint.length !== storedSprint.length) {
        this._writeAll(data);
      }
      return data;
    } catch {
      const seeded = createSeedEntries();
      this._writeAll(seeded);
      return seeded;
    }
  }

  _writeAll(data) {
    this._memoryFallback = data;
    const storage = getStorage();
    if (!storage) return;
    try {
      storage.setItem(this._storageKey, JSON.stringify(data));
    } catch {
      // Ignore storage write errors
    }
  }

  /**
   * Fetches leaderboard entries for a mode (from remote API if configured,
   * otherwise from localStorage cache) sorted by mode rules.
   *
   * @param {'overdrive' | 'classic' | 'sprint'} [mode='overdrive']
   * @returns {Promise<Array<object>>}
   */
  async getEntries(mode = 'overdrive') {
    const safeMode = normalizeMode(mode);

    if (this.isRemoteEnabled()) {
      try {
        const separator = this._endpoint.includes('?') ? '&' : '?';
        const url = `${this._endpoint}${separator}mode=${encodeURIComponent(safeMode)}`;
        const response = await fetchWithTimeout(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (response.ok) {
          const payload = await response.json();
          const remoteList = Array.isArray(payload) ? payload : payload?.entries;
          if (Array.isArray(remoteList)) {
            const sortedRemote = sortEntries(remoteList, safeMode).slice(0, MAX_ENTRIES_PER_MODE);
            const all = this._readAll();
            all[safeMode] = sortedRemote;
            this._writeAll(all);
            return sortedRemote;
          }
        }
      } catch {
        // Network error or timeout: fall back to localStorage cache
      }
    }

    const all = this._readAll();
    return sortEntries(all[safeMode], safeMode);
  }

  /**
   * Returns the player's best (non-seeded) entry for a mode, or null.
   * Sprint: lowest timeMs > 0. Other modes: highest score.
   *
   * @param {'overdrive' | 'classic' | 'sprint'} [mode='overdrive']
   * @returns {object | null}
   */
  getPersonalBest(mode = 'overdrive') {
    const safeMode = normalizeMode(mode);
    return findPersonalBest(this._readAll()[safeMode], safeMode);
  }

  /**
   * Submits a new score to local storage (and remote API if configured).
   * Sprint submissions with `timeMs <= 0` are rejected with
   * `Error('invalid_sprint_time')` before anything is written.
   *
   * @param {{ mode?: string, name?: string, score?: number, timeMs?: number, level?: number, lines?: number }} payload
   * @returns {Promise<{ entries: Array<object>, id: string, entry: object, remote: boolean, rank: number | null, isPersonalBest: boolean }>}
   */
  async submitScore({ mode = 'overdrive', name, score = 0, timeMs = 0, level = 1, lines = 0 } = {}) {
    const safeMode = normalizeMode(mode);
    if (safeMode === 'sprint' && !(Math.round(Number(timeMs) || 0) > 0)) {
      throw new Error('invalid_sprint_time');
    }
    const id = generateId();
    const entry = {
      id,
      mode: safeMode,
      name: sanitizeName(name),
      score: Math.max(0, Math.round(Number(score) || 0)),
      timeMs: Math.max(0, Math.round(Number(timeMs) || 0)),
      level: Math.max(1, Math.round(Number(level) || 1)),
      lines: Math.max(0, Math.round(Number(lines) || 0)),
      createdAt: Date.now(),
    };

    const all = this._readAll();
    const previousBest = findPersonalBest(all[safeMode], safeMode);
    const isPersonalBest = isBetter(entry, previousBest, safeMode);
    const rankIn = (list, entryId) => {
      const index = list.findIndex((item) => item && item.id === entryId);
      return index >= 0 ? index + 1 : null;
    };
    const updatedList = sortEntries([...(all[safeMode] || []), entry], safeMode).slice(
      0,
      MAX_ENTRIES_PER_MODE
    );
    all[safeMode] = updatedList;
    this._writeAll(all);

    let remoteSynced = false;
    if (this.isRemoteEnabled()) {
      try {
        const response = await fetchWithTimeout(this._endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(entry),
        });
        if (response.ok) {
          remoteSynced = true;
          const payload = await response.json().catch(() => null);
          const remoteList = Array.isArray(payload) ? payload : payload?.entries;
          if (Array.isArray(remoteList)) {
            const sortedRemote = sortEntries(remoteList, safeMode).slice(0, MAX_ENTRIES_PER_MODE);
            all[safeMode] = sortedRemote;
            this._writeAll(all);
            const remoteId = payload?.id || id;
            return {
              entries: sortedRemote,
              id: remoteId,
              entry,
              remote: true,
              rank: rankIn(sortedRemote, remoteId),
              isPersonalBest,
            };
          }
        }
      } catch {
        // Keep local entry on network failure
      }
    }

    return {
      entries: updatedList,
      id,
      entry,
      remote: remoteSynced,
      rank: rankIn(updatedList, id),
      isPersonalBest,
    };
  }

  /**
   * Clears all locally cached leaderboard entries without re-seeding.
   */
  clearLocal() {
    const empty = { overdrive: [], classic: [], sprint: [] };
    this._writeAll(empty);
  }
}

export default LeaderboardService;
