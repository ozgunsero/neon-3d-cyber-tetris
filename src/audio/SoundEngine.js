/**
 * Procedural Web Audio synthesizer and dynamic Synthwave BGM engine
 * for Neon 3D Cyber-Tetris. Zero external audio assets required.
 */

const SCHEDULE_AHEAD_TIME = 0.15;
const STEPS_PER_BAR = 16;
const TOTAL_STEPS = 64;

// 4-bar cyber synthwave progression: Am -> Fmaj7 -> Cmaj7 -> G6
const BASS_ROOTS_HZ = [
  55.0,   // A1
  43.65,  // F1
  65.41,  // C2
  49.0,   // G1
];

const ARP_PATTERNS_HZ = [
  // Bar 0: Am9
  [220.0, 261.63, 329.63, 493.88, 329.63, 261.63, 440.0, 329.63, 220.0, 261.63, 329.63, 493.88, 523.25, 493.88, 329.63, 261.63],
  // Bar 1: Fmaj7
  [174.61, 220.0, 261.63, 329.63, 261.63, 220.0, 349.23, 261.63, 174.61, 220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 220.0],
  // Bar 2: Cmaj7
  [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 523.25, 392.0, 261.63, 329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 329.63],
  // Bar 3: G6
  [196.0, 246.94, 293.66, 329.63, 293.66, 246.94, 392.0, 293.66, 196.0, 246.94, 293.66, 329.63, 440.0, 392.0, 293.66, 246.94],
];

function normalizeVolume(pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
  // Mild perceptual curve
  return Math.pow(clamped, 1.5);
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.bgmFilter = null;
    this._noiseBuffer = null;

    this._settings = {
      masterVolume: 80,
      bgmVolume: 65,
      sfxVolume: 85,
      muted: false,
    };

    this._bgmState = {
      playing: false,
      level: 1,
      chronoActive: false,
    };

    this._currentBpm = 112;
    this._targetBpm = 112;
    this._nextNoteTime = 0;
    this._currentStep = 0;
    this._disposed = false;
  }

  /**
   * Lazily creates the AudioContext and core audio routing graph.
   * Safe to call multiple times or inside a user gesture handler.
   * @returns {AudioContext | null}
   */
  init() {
    if (this._disposed) return null;
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || window.webkitAudioContext
        : typeof globalThis !== 'undefined'
          ? globalThis.AudioContext || globalThis.webkitAudioContext
          : null;

    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.masterGain = ctx.createGain();
      this.bgmGain = ctx.createGain();
      this.sfxGain = ctx.createGain();

      this.bgmFilter = ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.frequency.setValueAtTime(
        this._bgmState.chronoActive ? 360 : 18000,
        ctx.currentTime
      );
      this.bgmFilter.Q.setValueAtTime(this._bgmState.chronoActive ? 3.2 : 0.8, ctx.currentTime);

      // Node graph:
      // bgmGain -> bgmFilter (BiquadFilterNode lowpass) -> masterGain -> destination
      // sfxGain -> masterGain -> destination
      this.bgmGain.connect(this.bgmFilter);
      this.bgmFilter.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this._noiseBuffer = this._createNoiseBuffer(ctx, 2.0);
      this._applyVolumesNow();

      this._nextNoteTime = ctx.currentTime + 0.05;
      return ctx;
    } catch {
      return null;
    }
  }

  /**
   * Initializes (if needed) and resumes a suspended AudioContext.
   * @returns {Promise<boolean>}
   */
  async resume() {
    const ctx = this.init();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  _createNoiseBuffer(ctx, durationSec = 2.0) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _applyVolumesNow() {
    if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = this._settings.muted ? 0 : normalizeVolume(this._settings.masterVolume);
    const bgm = normalizeVolume(this._settings.bgmVolume) * 0.42;
    const sfx = normalizeVolume(this._settings.sfxVolume) * 0.85;

    this.masterGain.gain.setTargetAtTime(master, now, 0.02);
    this.bgmGain.gain.setTargetAtTime(bgm, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(sfx, now, 0.02);
  }

  /**
   * Updates volume levels and mute flag from SettingsManager.
   * @param {{ masterVolume?: number, bgmVolume?: number, sfxVolume?: number, muted?: boolean }} settings
   */
  applySettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    if (settings.masterVolume !== undefined) this._settings.masterVolume = settings.masterVolume;
    if (settings.bgmVolume !== undefined) this._settings.bgmVolume = settings.bgmVolume;
    if (settings.sfxVolume !== undefined) this._settings.sfxVolume = settings.sfxVolume;
    if (settings.muted !== undefined) this._settings.muted = Boolean(settings.muted);
    this._applyVolumesNow();
  }

  /**
   * Updates dynamic synthwave BGM playback, tempo scaling, and Chrono filter sweep.
   * @param {{ playing?: boolean, level?: number, chronoActive?: boolean }} state
   */
  setBgmState({ playing, level, chronoActive } = {}) {
    const wasPlaying = this._bgmState.playing;
    if (typeof playing === 'boolean') this._bgmState.playing = playing;
    if (level !== undefined) this._bgmState.level = Math.max(1, Number(level) || 1);
    if (typeof chronoActive === 'boolean') this._bgmState.chronoActive = chronoActive;

    const baseBpm = 112 + Math.min(Math.max(this._bgmState.level - 1, 0), 15) * 4;
    this._targetBpm = this._bgmState.chronoActive ? baseBpm * 0.55 : baseBpm;

    if (this.ctx && this.bgmFilter) {
      const now = this.ctx.currentTime;
      const targetFreq = this._bgmState.chronoActive ? 360 : 18000;
      const targetQ = this._bgmState.chronoActive ? 3.2 : 0.8;
      this.bgmFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
      this.bgmFilter.Q.setTargetAtTime(targetQ, now, 0.08);

      if (!wasPlaying && this._bgmState.playing) {
        this._currentBpm = this._targetBpm;
        this._nextNoteTime = now + 0.05;
        this._currentStep = 0;
      }
    } else if (!wasPlaying && this._bgmState.playing) {
      this._currentBpm = this._targetBpm;
    }
  }

  /**
   * Lookahead Web Audio scheduler driven by the game loop.
   * @param {number} [dt=0.016] - Frame delta time in seconds.
   */
  update(dt = 0.016) {
    if (this._disposed || !this.ctx || !this._bgmState.playing) return;
    if (this.ctx.state !== 'running') return;

    const safeDt = Math.max(0, Math.min(0.25, Number(dt) || 0.016));
    const lerpFactor = 1 - Math.exp(-6 * safeDt);
    this._currentBpm += (this._targetBpm - this._currentBpm) * lerpFactor;

    const now = this.ctx.currentTime;
    if (this._nextNoteTime < now - 0.25) {
      this._nextNoteTime = now + 0.02;
    }

    while (this._nextNoteTime < now + SCHEDULE_AHEAD_TIME) {
      this._scheduleBgmStep(this._currentStep, this._nextNoteTime);
      const stepDuration = 60 / Math.max(40, this._currentBpm) / 4;
      this._nextNoteTime += stepDuration;
      this._currentStep = (this._currentStep + 1) % TOTAL_STEPS;
    }
  }

  _scheduleBgmStep(step, time) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const stepInBar = step % STEPS_PER_BAR;
    const level = this._bgmState.level;

    // 1. Punchy 4-on-the-floor kick
    if (stepInBar % 4 === 0) {
      this._trigKick(time);
    }

    // 2. Crisp synthwave snare on 2 and 4 (+ fill on bar 3 step 15)
    if (stepInBar === 4 || stepInBar === 12 || (bar === 3 && stepInBar === 15)) {
      this._trigSnare(time, stepInBar === 15 ? 0.55 : 1.0);
    }

    // 3. Crisp hi-hats (off-beats + subtle 16ths from level 3+)
    if (stepInBar % 4 === 2) {
      this._trigHiHat(time, 0.16, 0.055);
    } else if (level >= 3 && stepInBar % 2 === 1) {
      this._trigHiHat(time, 0.07, 0.028);
    }

    // 4. Driving sawtooth synthwave bassline (16th-note pulse)
    const rootHz = BASS_ROOTS_HZ[bar] || 55.0;
    const isOctaveJump = stepInBar % 4 === 2 || stepInBar === 15;
    const bassFreq = isOctaveJump ? rootHz * 2 : rootHz;
    const bassAccent = stepInBar % 4 === 0 ? 1.0 : 0.72;
    this._trigBass(time, bassFreq, bassAccent);

    // 5. Moody cyberpunk arpeggio
    const arpPattern = ARP_PATTERNS_HZ[bar] || ARP_PATTERNS_HZ[0];
    const arpFreq = arpPattern[stepInBar];
    if (arpFreq) {
      const playEveryStep = level >= 2 || stepInBar % 2 === 0;
      if (playEveryStep) {
        const arpOctave = level >= 6 && stepInBar % 4 === 3 ? 2 : 1;
        this._trigArp(time, arpFreq * arpOctave, stepInBar % 4 === 0 ? 0.16 : 0.11);
      }
    }
  }

  _trigKick(time) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    gain.gain.setValueAtTime(0.45, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc.connect(gain);
    gain.connect(this.bgmGain);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  _trigSnare(time, intensity = 1.0) {
    const ctx = this.ctx;
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1750, time);
      filter.Q.setValueAtTime(1.1, time);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.24 * intensity, time);
      nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.bgmGain);
      noise.start(time);
      noise.stop(time + 0.15);
    }

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(92, time + 0.07);

    bGain.gain.setValueAtTime(0.18 * intensity, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);

    body.connect(bGain);
    bGain.connect(this.bgmGain);
    body.start(time);
    body.stop(time + 0.09);
  }

  _trigHiHat(time, volume = 0.14, decay = 0.045) {
    if (!this._noiseBuffer) return;
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7800, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.bgmGain);
    noise.start(time);
    noise.stop(time + decay + 0.01);
  }

  _trigBass(time, freq, accent = 1.0) {
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-5, time);
    osc2.detune.setValueAtTime(5, time);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.6, time);
    filter.frequency.setValueAtTime(980 * accent, time);
    filter.frequency.exponentialRampToValueAtTime(210, time + 0.13);

    gain.gain.setValueAtTime(0.15 * accent, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.15);
    osc2.stop(time + 0.15);
  }

  _trigArp(time, freq, volume = 0.12) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 2.5), time);
    filter.Q.setValueAtTime(1.5, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);

    osc.start(time);
    osc.stop(time + 0.17);
  }

  /**
   * Plays a procedural Web Audio sound effect.
   * @param {string} name
   * @param {object} [opts={}]
   */
  playSfx(name, opts = {}) {
    const ctx = this.init();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    switch (name) {
      case 'move':
        this._sfxTone(now, 'triangle', 420, 540, 0.035, 0.12);
        break;
      case 'rotate':
        this._sfxTone(now, 'sine', 520, 820, 0.055, 0.16);
        this._sfxTone(now, 'triangle', 780, 1080, 0.045, 0.08);
        break;
      case 'softDrop':
        this._sfxTone(now, 'sine', 190, 115, 0.032, 0.11);
        break;
      case 'hardDrop':
        this._sfxHardDrop(now);
        break;
      case 'hold':
        this._sfxHold(now);
        break;
      case 'lineClear':
        this._sfxLineClear(now, Math.max(1, Number(opts.combo) || 1));
        break;
      case 'tetris':
        this._sfxTetris(now);
        break;
      case 'bomb':
        this._sfxBomb(now);
        break;
      case 'laser':
        this._sfxLaser(now);
        break;
      case 'chrono':
        this._sfxChrono(now);
        break;
      case 'gravity':
        this._sfxGravity(now);
        break;
      case 'countdown':
        this._sfxCountdown(now, Boolean(opts.final));
        break;
      case 'achievement':
        this._sfxAchievement(now);
        break;
      case 'gameOver':
        this._sfxGameOver(now);
        break;
      case 'victory':
        this._sfxVictory(now);
        break;
      case 'uiClick':
        this._sfxTone(now, 'sine', 920, 620, 0.028, 0.14);
        break;
      default:
        break;
    }
  }

  _sfxTone(time, type, startFreq, endFreq, duration, peakGain = 0.2) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  _sfxHardDrop(time) {
    this._sfxTone(time, 'sine', 170, 42, 0.12, 0.36);
    this._sfxTone(time, 'triangle', 320, 75, 0.07, 0.16);
    if (this._noiseBuffer) {
      const ctx = this.ctx;
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(950, time);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
      noise.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      noise.start(time);
      noise.stop(time + 0.09);
    }
  }

  _sfxHold(time) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, time);
    osc.frequency.exponentialRampToValueAtTime(680, time + 0.055);
    osc.frequency.exponentialRampToValueAtTime(480, time + 0.11);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.2, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  _sfxLineClear(time, combo) {
    const semitoneFactor = Math.pow(1.059463, Math.min(combo - 1, 14));
    const base = 440 * semitoneFactor;
    this._sfxTone(time, 'triangle', base, base * 1.25, 0.14, 0.24);
    this._sfxTone(time + 0.05, 'sine', base * 1.5, base * 2, 0.18, 0.22);
  }

  _sfxTetris(time) {
    // Sub-drop + rich rising 4-note synth chord
    this._sfxTone(time, 'sine', 120, 38, 0.26, 0.35);
    const notes = [440, 523.25, 659.25, 880];
    notes.forEach((freq, idx) => {
      const start = time + idx * 0.045;
      this._sfxTone(start, 'sawtooth', freq, freq * 1.02, 0.28, 0.11);
      this._sfxTone(start, 'triangle', freq * 2, freq * 2, 0.24, 0.08);
    });
  }

  _sfxBomb(time) {
    // Sub-bass boom
    this._sfxTone(time, 'sine', 110, 26, 0.5, 0.48);
    this._sfxTone(time, 'triangle', 160, 36, 0.32, 0.25);

    // Deep filtered noise explosion burst
    if (this._noiseBuffer) {
      const ctx = this.ctx;
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.8, time);
      filter.frequency.setValueAtTime(1600, time);
      filter.frequency.exponentialRampToValueAtTime(110, time + 0.52);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.42, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.55);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      noise.start(time);
      noise.stop(time + 0.56);
    }
  }

  _sfxLaser(time) {
    // High-energy frequency-swept dual sawtooth beam
    const ctx = this.ctx;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(1950, time);
    osc1.frequency.exponentialRampToValueAtTime(175, time + 0.36);
    osc2.frequency.setValueAtTime(1980, time);
    osc2.frequency.exponentialRampToValueAtTime(182, time + 0.36);

    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.0, time);
    filter.frequency.setValueAtTime(2400, time);
    filter.frequency.exponentialRampToValueAtTime(320, time + 0.36);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.28, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.38);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.39);
    osc2.stop(time + 0.39);
  }

  _sfxChrono(time) {
    // Time-warp downward pitch sweep
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, time);
    osc.frequency.exponentialRampToValueAtTime(130, time + 0.48);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(18, time);
    lfo.frequency.linearRampToValueAtTime(6, time + 0.48);
    lfoGain.gain.setValueAtTime(45, time);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(4.0, time);
    filter.frequency.setValueAtTime(3200, time);
    filter.frequency.exponentialRampToValueAtTime(280, time + 0.48);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.25, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.5);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    lfo.start(time);
    osc.start(time);
    lfo.stop(time + 0.51);
    osc.stop(time + 0.51);
  }

  _sfxGravity(time) {
    // Heavy sub-thud + ascending shimmer
    this._sfxTone(time, 'sine', 135, 34, 0.34, 0.44);
    this._sfxTone(time + 0.04, 'triangle', 440, 1320, 0.28, 0.16);
    this._sfxTone(time + 0.09, 'sine', 660, 1760, 0.28, 0.14);
  }

  _sfxCountdown(time, isFinal) {
    if (isFinal) {
      this._sfxTone(time, 'triangle', 880, 880, 0.24, 0.28);
      this._sfxTone(time, 'sine', 1318.5, 1318.5, 0.26, 0.18);
    } else {
      this._sfxTone(time, 'triangle', 440, 440, 0.14, 0.22);
    }
  }

  _sfxAchievement(time) {
    // Bright triumphant 3-note arpeggio + octave sparkle
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = time + idx * 0.07;
      this._sfxTone(start, 'triangle', freq, freq, 0.22, 0.22);
      this._sfxTone(start, 'sine', freq * 2, freq * 2, 0.18, 0.09);
    });
  }

  _sfxGameOver(time) {
    // Descending glitch/power-down sweep
    const steps = [392, 349.23, 293.66, 220, 146.83, 82.41];
    steps.forEach((freq, idx) => {
      const start = time + idx * 0.09;
      this._sfxTone(start, 'sawtooth', freq, freq * 0.85, 0.12, 0.16);
    });
    this._sfxTone(time + 0.15, 'sine', 180, 40, 0.65, 0.3);
  }

  _sfxVictory(time) {
    // Euphoric synth fanfare
    const fanfare = [
      { freq: 523.25, offset: 0.0, dur: 0.14 },
      { freq: 659.25, offset: 0.1, dur: 0.14 },
      { freq: 783.99, offset: 0.2, dur: 0.16 },
      { freq: 1046.5, offset: 0.34, dur: 0.5 },
    ];
    fanfare.forEach(({ freq, offset, dur }) => {
      this._sfxTone(time + offset, 'sawtooth', freq, freq, dur, 0.13);
      this._sfxTone(time + offset, 'triangle', freq * 0.5, freq * 0.5, dur, 0.16);
    });
  }

  /**
   * Cleanly shuts down the Web Audio context and stops scheduled playback.
   */
  dispose() {
    this._disposed = true;
    this._bgmState.playing = false;
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.sfxGain = null;
      this.bgmFilter = null;
      this._noiseBuffer = null;
      if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
    }
  }
}

export default SoundEngine;
