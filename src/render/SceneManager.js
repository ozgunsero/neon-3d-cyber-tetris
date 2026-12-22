import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const BOARD_COLS = 10;
export const BOARD_ROWS = 20;
/** Hidden spawn buffer rows above the visible field (matches engine BUFFER_ROWS). */
export const BUFFER_ROWS = 4;
const RENDER_ROWS = BOARD_ROWS + BUFFER_ROWS;

export const THEMES = {
  'cyber-neon': {
    name: 'Cyber Neon',
    bgColor: 0x050814,
    fogColor: 0x050814,
    gridPrimary: 0x00f0ff,
    gridSecondary: 0x7b2cbf,
    frameColor: 0x102442,
    ambientColor: 0x263859,
    keyLightColor: 0x99e6ff,
    rimLightColor: 0xff2a85,
    pieceColors: {
      I: 0x00f5ff,
      O: 0xffd500,
      T: 0xc428ff,
      S: 0x19ff8c,
      Z: 0xff2a6d,
      J: 0x2e6bff,
      L: 0xff7b1c,
    },
    powerUpColors: {
      bomb: 0xff451a,
      laser: 0x00d9ff,
      chrono: 0x8c52ff,
      gravity: 0xd946ef,
    },
  },
  'emerald-matrix': {
    name: 'Emerald Matrix',
    bgColor: 0x030c08,
    fogColor: 0x030c08,
    gridPrimary: 0x00ff88,
    gridSecondary: 0x0a5c36,
    frameColor: 0x0b291a,
    ambientColor: 0x18402c,
    keyLightColor: 0xaaffdd,
    rimLightColor: 0x00e5ff,
    pieceColors: {
      I: 0x00ffd5,
      O: 0xd4ff00,
      T: 0x7bff00,
      S: 0x00ff66,
      Z: 0xff3b5c,
      J: 0x00aaff,
      L: 0xff9d00,
    },
    powerUpColors: {
      bomb: 0xff4d1f,
      laser: 0x00ffcc,
      chrono: 0x55aaff,
      gravity: 0xb4ff00,
    },
  },
  'solar-flare': {
    name: 'Solar Flare',
    bgColor: 0x120608,
    fogColor: 0x120608,
    gridPrimary: 0xff6b1a,
    gridSecondary: 0x6b1236,
    frameColor: 0x38121b,
    ambientColor: 0x4d2028,
    keyLightColor: 0xffd2a6,
    rimLightColor: 0xff1f5a,
    pieceColors: {
      I: 0x00e5ff,
      O: 0xffe600,
      T: 0xff2e93,
      S: 0x52ff7a,
      Z: 0xff2626,
      J: 0x4d79ff,
      L: 0xff7700,
    },
    powerUpColors: {
      bomb: 0xff3300,
      laser: 0x33d6ff,
      chrono: 0xc066ff,
      gravity: 0xffaa00,
    },
  },
};

const PIECE_TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const POWERUP_TYPES = ['bomb', 'laser', 'chrono', 'gravity'];

const PREVIEW_SHAPES = {
  I: [
    [-1.5, 0],
    [-0.5, 0],
    [0.5, 0],
    [1.5, 0],
  ],
  O: [
    [-0.5, 0.5],
    [0.5, 0.5],
    [-0.5, -0.5],
    [0.5, -0.5],
  ],
  T: [
    [-1, -0.25],
    [0, -0.25],
    [1, -0.25],
    [0, 0.75],
  ],
  S: [
    [-1, -0.5],
    [0, -0.5],
    [0, 0.5],
    [1, 0.5],
  ],
  Z: [
    [-1, 0.5],
    [0, 0.5],
    [0, -0.5],
    [1, -0.5],
  ],
  J: [
    [-1, 0.5],
    [-1, -0.5],
    [0, -0.5],
    [1, -0.5],
  ],
  L: [
    [1, 0.5],
    [-1, -0.5],
    [0, -0.5],
    [1, -0.5],
  ],
};

const QUALITY_PRESETS = {
  low: { bloomStrength: 0, bloomEnabled: false, maxDpr: 1.25, particleCount: 120, msaa: 0 },
  medium: { bloomStrength: 0.28, bloomEnabled: true, maxDpr: 1.5, particleCount: 320, msaa: 2 },
  high: { bloomStrength: 0.42, bloomEnabled: true, maxDpr: 2.0, particleCount: 650, msaa: 4 },
};
const QUALITY_ORDER = ['low', 'medium', 'high'];

// Adaptive 'auto' quality: sample FPS over windows and step down (never up) when slow.
const AUTO_FPS_THRESHOLD = 45;
const AUTO_SAMPLE_WINDOW_SEC = 3;
const AUTO_WARMUP_SEC = 2.5;

/**
 * Picks an initial preset for quality 'auto' from coarse device heuristics.
 * @returns {'low'|'medium'|'high'}
 */
function detectAutoQuality() {
  if (typeof window === 'undefined') return 'high';
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const smallScreen = Math.min(window.innerWidth || 1280, window.innerHeight || 720) < 600;
  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  const fewCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
  const veryLowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2;
  if (veryLowMemory || (coarse && (lowMemory || fewCores))) return 'low';
  if (coarse || smallScreen || lowMemory || fewCores) return 'medium';
  return 'high';
}

// Active (falling) piece uses dimmer emissive so bloom keeps its hue readable.
const ACTIVE_SHELL_EMISSIVE = 0.12;
const ACTIVE_CORE_EMISSIVE = 0.85;
const LABEL_CANVAS_W = 512;
const LABEL_CANVAS_H = 96;

const ImpactPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uChromatic: { value: 0.0 },
    uFlash: { value: 0.0 },
    uChrono: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uChromatic;
    uniform float uFlash;
    uniform float uChrono;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 delta = vUv - vec2(0.5);
      float dist = length(delta);
      vec2 dir = delta / max(0.0001, dist);

      float radialFalloff = pow(max(0.0001, dist * 1.4142), 1.35);
      vec2 caOffset = dir * (uChromatic * 0.011 * radialFalloff);

      vec2 uvR = clamp(vUv + caOffset, vec2(0.001), vec2(0.999));
      vec2 uvG = clamp(vUv, vec2(0.001), vec2(0.999));
      vec2 uvB = clamp(vUv - caOffset, vec2(0.001), vec2(0.999));

      float r = texture2D(tDiffuse, uvR).r;
      float g = texture2D(tDiffuse, uvG).g;
      float b = texture2D(tDiffuse, uvB).b;
      vec3 col = max(vec3(0.0), vec3(r, g, b));

      // Brief HDR impact flash
      col += vec3(0.85, 0.96, 1.0) * max(0.0, uFlash) * 0.65;

      // Chrono Stasis cool cyan/violet tint & subtle vignette
      float chrono = clamp(uChrono, 0.0, 1.0);
      if (chrono > 0.001) {
        float vig = smoothstep(0.28, 0.92, dist);
        float scan = 0.5 + 0.5 * sin(vUv.y * 220.0 - uTime * 8.0);
        vec3 chronoTint = mix(vec3(0.78, 0.95, 1.16), vec3(0.50, 0.62, 1.28), vig);
        vec3 shifted = col * chronoTint + vec3(0.015, 0.06, 0.14) * vig * (0.85 + 0.15 * scan);
        col = mix(col, shifted, chrono * 0.68);
        col *= mix(1.0, 1.0 - vig * 0.22, chrono);
      } else {
        float baseVig = smoothstep(0.45, 1.05, dist);
        col *= 1.0 - baseVig * 0.10;
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

const MAX_PARTICLES = 650;
const MAX_ACTIVE_CELLS = 8;
const MAX_POWERUP_MARKERS = 36;
const LOCK_PULSE_POOL_SIZE = 24;
const LOCK_PULSE_DURATION = 0.28;

export class SceneManager {
  constructor(container, settings = {}) {
    this.container = container;
    this.settings = {
      theme: 'cyber-neon',
      quality: 'high',
      ghostPiece: true,
      cameraShake: true,
      ...settings,
    };

    this.elapsed = 0;
    this.level = 1;
    this.hitStopTimer = 0;
    this.trauma = 0;
    this.chromaticPulse = 0;
    this.flashPulse = 0;
    this.chronoTarget = 0;
    this.chronoBlend = 0;
    this.isDisposed = false;

    this._cascadeState = null;
    this._tempVec3 = new THREE.Vector3();
    this._tempColor = new THREE.Color();
    this._whiteColor = new THREE.Color(0xffffff);
    this._baseCameraPos = new THREE.Vector3(0, 0.35, 29.5);
    this._cameraTarget = new THREE.Vector3(0, -0.25, 0);

    // Track disposable resources created internally
    this._geometries = [];
    this._materials = [];
    this._sharedPieceMats = {};
    this._sharedPowerUpMats = {};
    this._lockPulses = new Map(); // cellIdx -> { timer, duration, matIdx }
    this._activePieceMats = {};
    this._discLabels = { hold: 'HOLD', next: 'NEXT' };
    this._discLayout = { x: 7.6, scale: 1, halfHoriz: 10.2 };

    // Quality 'auto' state (resolved preset + adaptive FPS sampling)
    this._autoQuality = detectAutoQuality();
    this._fpsWindowTime = 0;
    this._fpsWindowFrames = 0;
    this._fpsWarmup = AUTO_WARMUP_SEC;
    this._appliedMsaa = null;
    /** @type {((quality: 'low'|'medium'|'high') => void) | null} */
    this.onQualityChange = null;

    // prefers-reduced-motion (live)
    this.reducedMotion = false;
    /** @type {((reduced: boolean) => void) | null} */
    this.onReducedMotionChange = null;
    this._setupReducedMotionQuery();

    const { width, height } = this._getContainerSize();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this._applyPixelRatio();
    this.renderer.setSize(width, height);
    if (this.container) {
      this.container.appendChild(this.renderer.domElement);
    }

    // Scene & Fog
    const theme = this._getTheme();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.bgColor);
    this.scene.fog = new THREE.FogExp2(theme.fogColor, 0.0145);

    // IBL Environment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this._envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this._envRT.texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(44, width / Math.max(1, height), 0.1, 200);
    this._updateCameraFraming(width, height);

    // Post-processing
    this._setupPostProcessing(width, height);

    // Lighting
    this._setupLights(theme);

    // Shared geometries & materials
    this._createSharedResources(theme);

    // Environment & Stage
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);
    this._buildPlayfieldEnclosure(theme);
    this._buildFloorGrid(theme);
    this._buildBackgroundParticles(theme);
    this._buildPedestals(theme);
    this._buildDiscLabels();

    // Pooled Meshes
    this._buildPools();
    this._layoutDiscs(width, height);
    this._updateCameraFraming(width, height);

    // Apply initial settings cleanly
    this.applySettings(this.settings);
  }

  _getTheme() {
    return THEMES[this.settings.theme] || THEMES['cyber-neon'];
  }

  /**
   * Resolves the effective preset key ('auto' maps to the detected/adapted preset).
   * @returns {'low'|'medium'|'high'}
   */
  getEffectiveQuality() {
    const q = this.settings.quality;
    if (q === 'auto') return this._autoQuality;
    return QUALITY_PRESETS[q] ? q : 'high';
  }

  _getQualityPreset() {
    return QUALITY_PRESETS[this.getEffectiveQuality()];
  }

  _setupReducedMotionQuery() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    try {
      this._reducedMotionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = Boolean(this._reducedMotionMql.matches);
      this._onReducedMotionMql = (e) => {
        this.reducedMotion = Boolean(e.matches);
        if (this.reducedMotion) {
          this.trauma = 0;
          this.hitStopTimer = 0;
          this.chromaticPulse = 0;
          this.flashPulse = 0;
        }
        this.onReducedMotionChange?.(this.reducedMotion);
      };
      if (typeof this._reducedMotionMql.addEventListener === 'function') {
        this._reducedMotionMql.addEventListener('change', this._onReducedMotionMql);
      } else if (typeof this._reducedMotionMql.addListener === 'function') {
        this._reducedMotionMql.addListener(this._onReducedMotionMql);
      }
    } catch {
      this._reducedMotionMql = null;
    }
  }

  /** Applies MSAA sample count for the current preset (reallocates targets only on change). */
  _applyMsaa() {
    if (!this._renderTarget || !this.composer) return;
    const samples = this.renderer.capabilities.isWebGL2 ? this._getQualityPreset().msaa : 0;
    if (samples === this._appliedMsaa) return;
    this._appliedMsaa = samples;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (!rt || rt.samples === samples) continue;
      rt.samples = samples;
      rt.dispose();
    }
  }

  /** Pushes the current quality preset to renderer, composer and background particles. */
  _applyQualityPreset() {
    const preset = this._getQualityPreset();
    this._applyPixelRatio();
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this._applyMsaa();
    this.bloomPass.enabled = preset.bloomEnabled;
    this.bloomPass.strength = preset.bloomStrength;
    if (this._bgParticles) {
      this._bgParticles.geometry.setDrawRange(0, preset.particleCount);
    }
  }

  _resetFpsSampling() {
    this._fpsWindowTime = 0;
    this._fpsWindowFrames = 0;
    this._fpsWarmup = AUTO_WARMUP_SEC;
  }

  /**
   * Adaptive downgrade for quality 'auto'. Uses raw (unclamped) frame time.
   * @param {number} rawDt
   */
  _sampleAutoQuality(rawDt) {
    if (this.settings.quality !== 'auto' || this._autoQuality === 'low') return;
    // Ignore stalls (tab switches, breakpoints) so they don't count as slowness.
    if (!(rawDt > 0) || rawDt > 0.25) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this._fpsWarmup > 0) {
      this._fpsWarmup -= rawDt;
      return;
    }
    this._fpsWindowTime += rawDt;
    this._fpsWindowFrames += 1;
    if (this._fpsWindowTime < AUTO_SAMPLE_WINDOW_SEC) return;

    const fps = this._fpsWindowFrames / this._fpsWindowTime;
    this._fpsWindowTime = 0;
    this._fpsWindowFrames = 0;
    if (fps >= AUTO_FPS_THRESHOLD) return;

    const idx = QUALITY_ORDER.indexOf(this._autoQuality);
    if (idx <= 0) return;
    this._autoQuality = QUALITY_ORDER[idx - 1];
    this._applyQualityPreset();
    this._fpsWarmup = AUTO_WARMUP_SEC;
    this.onQualityChange?.(this._autoQuality);
  }

  _getContainerSize() {
    if (!this.container) {
      return { width: window.innerWidth || 1280, height: window.innerHeight || 720 };
    }
    const w = this.container.clientWidth || window.innerWidth || 1280;
    const h = this.container.clientHeight || window.innerHeight || 720;
    return { width: Math.max(1, w), height: Math.max(1, h) };
  }

  _applyPixelRatio() {
    const preset = this._getQualityPreset();
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.renderer.setPixelRatio(Math.min(dpr, preset.maxDpr));
  }

  _setupPostProcessing(width, height) {
    const samples = this.renderer.capabilities.isWebGL2 ? this._getQualityPreset().msaa : 0;
    this._appliedMsaa = samples;
    this._renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
    });

    this.composer = new EffectComposer(this.renderer, this._renderTarget);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    const preset = this._getQualityPreset();
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      preset.bloomStrength,
      0.32,
      1.08
    );
    this.bloomPass.enabled = preset.bloomEnabled;
    this.composer.addPass(this.bloomPass);

    this.afterimagePass = new AfterimagePass(0.84);
    this.afterimagePass.enabled = false;
    this.composer.addPass(this.afterimagePass);

    this.impactPass = new ShaderPass(ImpactPostShader);
    this.composer.addPass(this.impactPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  _setupLights(theme) {
    this.ambientLight = new THREE.HemisphereLight(theme.keyLightColor, theme.bgColor, 0.42);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(theme.keyLightColor, 0.95);
    this.keyLight.position.set(10, 10, 16);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(theme.rimLightColor, 1.15);
    this.rimLight.position.set(-11, -4, -10);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.PointLight(theme.gridPrimary, 0.95, 45, 1.4);
    this.fillLight.position.set(0, -10.5, 6);
    this.scene.add(this.fillLight);
  }

  _createBeveledBlockGeometry() {
    const size = 0.88;
    const half = size * 0.5;
    const r = 0.085;
    const bevel = 0.055;
    const inner = half - bevel;

    const shape = new THREE.Shape();
    shape.moveTo(-inner + r, -inner);
    shape.lineTo(inner - r, -inner);
    shape.quadraticCurveTo(inner, -inner, inner, -inner + r);
    shape.lineTo(inner, inner - r);
    shape.quadraticCurveTo(inner, inner, inner - r, inner);
    shape.lineTo(-inner + r, inner);
    shape.quadraticCurveTo(-inner, inner, -inner, inner - r);
    shape.lineTo(-inner, -inner + r);
    shape.quadraticCurveTo(-inner, -inner, -inner + r, -inner);

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 4,
    });
    extrude.center();
    const merged = mergeVertices(extrude, 1e-4);
    extrude.dispose();
    merged.computeVertexNormals();
    this._geometries.push(merged);
    return merged;
  }

  _createSharedResources(theme) {
    this._blockShellGeo = this._createBeveledBlockGeometry();

    this._blockCoreGeo = new THREE.BoxGeometry(0.44, 0.44, 0.42);
    this._geometries.push(this._blockCoreGeo);

    this._ghostBoxGeo = new THREE.BoxGeometry(0.88, 0.88, 0.82);
    this._ghostEdgesGeo = new THREE.EdgesGeometry(this._ghostBoxGeo);
    this._geometries.push(this._ghostBoxGeo, this._ghostEdgesGeo);

    // Power-up marker shared geometries
    this._puGeos = {
      bomb: new THREE.OctahedronGeometry(0.24, 0),
      laser: new THREE.TorusGeometry(0.29, 0.045, 8, 24),
      chrono: new THREE.OctahedronGeometry(0.22, 0),
      gravity: new THREE.ConeGeometry(0.21, 0.34, 4),
    };
    this._puGeos.chrono.scale(0.78, 1.32, 0.78);
    this._puGeos.gravity.rotateX(Math.PI);
    Object.values(this._puGeos).forEach((g) => this._geometries.push(g));

    // Piece materials
    for (const type of PIECE_TYPES) {
      const hex = theme.pieceColors[type];
      const shellMat = new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.28,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.74,
        envMapIntensity: 1.35,
      });
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x101018,
        emissive: hex,
        emissiveIntensity: 2.1,
        roughness: 0.25,
        metalness: 0.1,
      });
      this._sharedPieceMats[type] = { shellMat, coreMat };
      this._materials.push(shellMat, coreMat);

      // Dimmer variant for the falling piece: under bloom the full-intensity
      // core washes to white; this keeps the piece hue recognizable.
      const activeShell = shellMat.clone();
      activeShell.emissiveIntensity = ACTIVE_SHELL_EMISSIVE;
      activeShell.opacity = 0.86;
      const activeCore = coreMat.clone();
      activeCore.emissiveIntensity = ACTIVE_CORE_EMISSIVE;
      this._activePieceMats[type] = { shellMat: activeShell, coreMat: activeCore };
      this._materials.push(activeShell, activeCore);
    }

    // Fallback garbage/unknown material
    const garbageShell = new THREE.MeshPhysicalMaterial({
      color: 0x6b7b8c,
      emissive: 0x263240,
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 1.0,
    });
    const garbageCore = new THREE.MeshStandardMaterial({
      color: 0x10141c,
      emissive: 0x607890,
      emissiveIntensity: 1.15,
      roughness: 0.35,
    });
    this._sharedPieceMats.GARBAGE = { shellMat: garbageShell, coreMat: garbageCore };
    this._materials.push(garbageShell, garbageCore);

    // Power-up marker materials
    for (const pu of POWERUP_TYPES) {
      const hex = theme.powerUpColors[pu];
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: hex,
        emissiveIntensity: 3.1,
        roughness: 0.15,
        metalness: 0.2,
      });
      this._sharedPowerUpMats[pu] = mat;
      this._materials.push(mat);
    }

    // Lock-pulse transient material pool (zero runtime allocations)
    this._lockPulseMats = [];
    for (let i = 0; i < LOCK_PULSE_POOL_SIZE; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 3.5,
        roughness: 0.2,
        metalness: 0.1,
      });
      this._lockPulseMats.push(m);
      this._materials.push(m);
    }

    // Ghost materials
    this._ghostEdgeMat = new THREE.LineBasicMaterial({
      color: theme.gridPrimary,
      transparent: true,
      opacity: 0.85,
    });
    this._ghostFillMat = new THREE.MeshBasicMaterial({
      color: theme.gridPrimary,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    this._materials.push(this._ghostEdgeMat, this._ghostFillMat);
  }

  _buildPlayfieldEnclosure(theme) {
    this._frameMat = new THREE.MeshStandardMaterial({
      color: theme.frameColor,
      roughness: 0.32,
      metalness: 0.85,
      envMapIntensity: 1.25,
    });
    this._frameTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0e1420,
      emissive: theme.gridPrimary,
      emissiveIntensity: 1.85,
      roughness: 0.2,
      metalness: 0.5,
    });
    this._frameAccentMat = new THREE.MeshStandardMaterial({
      color: 0x101018,
      emissive: theme.rimLightColor,
      emissiveIntensity: 1.75,
      roughness: 0.2,
      metalness: 0.5,
    });
    this._backplateMat = new THREE.MeshStandardMaterial({
      color: theme.bgColor,
      roughness: 0.88,
      metalness: 0.05,
      transparent: true,
      opacity: 0.74,
      envMapIntensity: 0.12,
    });
    this._materials.push(
      this._frameMat,
      this._frameTrimMat,
      this._frameAccentMat,
      this._backplateMat
    );

    const railGeo = new THREE.BoxGeometry(0.32, 20.5, 1.05);
    const trimGeo = new THREE.BoxGeometry(0.06, 20.2, 0.08);
    const topBarGeo = new THREE.BoxGeometry(10.8, 0.3, 1.05);
    const bottomPedestalGeo = new THREE.BoxGeometry(11.4, 0.55, 1.7);
    const bottomTrimGeo = new THREE.BoxGeometry(10.6, 0.08, 0.12);
    const cornerGeo = new THREE.BoxGeometry(0.55, 0.55, 1.2);
    const backplateGeo = new THREE.PlaneGeometry(10.05, 20.05);
    this._geometries.push(
      railGeo,
      trimGeo,
      topBarGeo,
      bottomPedestalGeo,
      bottomTrimGeo,
      cornerGeo,
      backplateGeo
    );

    // Side rails + glowing neon strips
    for (const sign of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, this._frameMat);
      rail.position.set(sign * 5.2, 0, 0);
      this.boardGroup.add(rail);

      const trim = new THREE.Mesh(trimGeo, this._frameTrimMat);
      trim.position.set(sign * 5.02, 0, 0.49);
      this.boardGroup.add(trim);
    }

    // Top bar
    const topBar = new THREE.Mesh(topBarGeo, this._frameMat);
    topBar.position.set(0, 10.22, 0);
    this.boardGroup.add(topBar);

    // Bottom pedestal
    const pedestal = new THREE.Mesh(bottomPedestalGeo, this._frameMat);
    pedestal.position.set(0, -10.35, 0.05);
    this.boardGroup.add(pedestal);

    const bottomTrim = new THREE.Mesh(bottomTrimGeo, this._frameAccentMat);
    bottomTrim.position.set(0, -10.06, 0.84);
    this.boardGroup.add(bottomTrim);

    // Corner brackets
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const bracket = new THREE.Mesh(cornerGeo, this._frameMat);
        bracket.position.set(sx * 5.25, sy * 10.22, 0.02);
        this.boardGroup.add(bracket);
      }
    }

    // Translucent backplate
    const backplate = new THREE.Mesh(backplateGeo, this._backplateMat);
    backplate.position.set(0, 0, -0.58);
    this.boardGroup.add(backplate);

    // 10x20 Backplate Grid Lines
    const lineVerts = [];
    for (let c = 0; c <= BOARD_COLS; c++) {
      const x = c - 5;
      lineVerts.push(x, -10, -0.52, x, 10, -0.52);
    }
    for (let r = 0; r <= BOARD_ROWS; r++) {
      const y = r - 10;
      lineVerts.push(-5, y, -0.52, 5, y, -0.52);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
    this._boardGridMat = new THREE.LineBasicMaterial({
      color: theme.gridPrimary,
      transparent: true,
      opacity: 0.22,
    });
    this._geometries.push(gridGeo);
    this._materials.push(this._boardGridMat);
    const gridLines = new THREE.LineSegments(gridGeo, this._boardGridMat);
    this.boardGroup.add(gridLines);
  }

  _buildFloorGrid(theme) {
    const floorGeo = new THREE.PlaneGeometry(110, 110, 1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    this._geometries.push(floorGeo);

    this._floorUniforms = {
      uTime: { value: 0 },
      uLevel: { value: 1 },
      uGridPrimary: { value: new THREE.Color(theme.gridPrimary) },
      uGridSecondary: { value: new THREE.Color(theme.gridSecondary) },
      uBgColor: { value: new THREE.Color(theme.bgColor) },
    };

    this._floorMat = new THREE.ShaderMaterial({
      uniforms: this._floorUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uLevel;
        uniform vec3 uGridPrimary;
        uniform vec3 uGridSecondary;
        uniform vec3 uBgColor;
        varying vec3 vWorldPos;

        void main() {
          float speed = 1.4 + min(uLevel, 20.0) * 0.28;
          vec2 coord = vec2(vWorldPos.x * 0.65, vWorldPos.z * 0.65 + uTime * speed);
          vec2 grid = abs(fract(coord - 0.5) - 0.5) / max(vec2(0.0001), fwidth(coord));
          float line = 1.0 - min(min(grid.x, grid.y), 1.0);

          // Level-reactive hue pulse wave radiating outward
          float dist = length(vWorldPos.xz);
          float pulse = 0.5 + 0.5 * sin(dist * 0.35 - uTime * (1.8 + uLevel * 0.15));
          float levelShift = clamp((uLevel - 1.0) / 14.0, 0.0, 1.0);
          vec3 lineCol = mix(uGridPrimary, uGridSecondary, pulse * 0.55 + levelShift * 0.35);

          float fade = exp(-dist * 0.042);
          float alpha = clamp(line * fade * 0.72, 0.0, 1.0);
          vec3 col = mix(uBgColor, lineCol * 1.4, line);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this._materials.push(this._floorMat);

    const floorMesh = new THREE.Mesh(floorGeo, this._floorMat);
    floorMesh.position.set(0, -10.65, -2);
    this.scene.add(floorMesh);
  }

  _buildBackgroundParticles(theme) {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_PARTICLES * 3);
    const seeds = new Float32Array(MAX_PARTICLES);
    const scales = new Float32Array(MAX_PARTICLES);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      // Spread in a wide ring/volume around and behind the playfield
      const angle = (i * 2.399963) % (Math.PI * 2);
      const radius = 8 + ((i * 17.31) % 26);
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = ((i * 7.13) % 28) - 14;
      positions[i * 3 + 2] = -3 - ((i * 11.7) % 22);
      seeds[i] = (i * 0.6180339) % 1.0;
      scales[i] = 0.65 + ((i * 0.37) % 1.2);
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geo.setDrawRange(0, this._getQualityPreset().particleCount);
    this._geometries.push(geo);

    this._particleUniforms = {
      uTime: { value: 0 },
      uLevel: { value: 1 },
      uColorA: { value: new THREE.Color(theme.gridPrimary) },
      uColorB: { value: new THREE.Color(theme.rimLightColor) },
    };

    this._particleMat = new THREE.ShaderMaterial({
      uniforms: this._particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aScale;
        uniform float uTime;
        uniform float uLevel;
        varying float vSeed;
        varying float vAlpha;

        void main() {
          vSeed = aSeed;
          vec3 pos = position;
          float speed = 0.65 + min(uLevel, 20.0) * 0.09;
          pos.y = mod(pos.y + 14.0 + uTime * speed * (0.6 + aSeed * 0.8), 28.0) - 14.0;
          pos.x += sin(uTime * 0.7 + aSeed * 12.0) * 0.45;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp((42.0 * aScale) / max(1.0, -mvPosition.z), 2.0, 22.0);
          float edgeFade = smoothstep(-14.0, -10.0, pos.y) * smoothstep(14.0, 10.0, pos.y);
          vAlpha = edgeFade * (0.45 + 0.55 * sin(uTime * 2.1 + aSeed * 18.0) * 0.5 + 0.25);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vSeed;
        varying float vAlpha;

        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d) * 2.0;
          float glow = pow(max(0.0001, 1.0 - clamp(r, 0.0, 1.0)), 2.2);
          if (glow < 0.01) discard;
          vec3 col = mix(uColorA, uColorB, vSeed) * 1.45;
          gl_FragColor = vec4(col, glow * vAlpha * 0.75);
        }
      `,
    });
    this._materials.push(this._particleMat);

    this._bgParticles = new THREE.Points(geo, this._particleMat);
    this._bgParticles.frustumCulled = false;
    this.scene.add(this._bgParticles);
  }

  _buildPedestals(theme) {
    const padGeo = new THREE.CylinderGeometry(1.45, 1.65, 0.22, 6);
    const ringGeo = new THREE.TorusGeometry(1.48, 0.045, 8, 32);
    ringGeo.rotateX(Math.PI / 2);
    this._geometries.push(padGeo, ringGeo);

    this._pedestalRingMat = new THREE.MeshStandardMaterial({
      color: 0x101824,
      emissive: theme.gridPrimary,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    this._materials.push(this._pedestalRingMat);

    // Hold Pedestal (left)
    this._holdAnchor = new THREE.Group();
    this._holdAnchor.position.set(-7.6, 6.2, 0);
    this.boardGroup.add(this._holdAnchor);

    const holdPad = new THREE.Mesh(padGeo, this._frameMat);
    holdPad.position.set(0, -1.05, 0);
    this._holdAnchor.add(holdPad);

    const holdRing = new THREE.Mesh(ringGeo, this._pedestalRingMat);
    holdRing.position.set(0, -0.92, 0);
    this._holdAnchor.add(holdRing);

    this._holdPieceGroup = new THREE.Group();
    this._holdPieceGroup.scale.setScalar(0.58);
    this._holdAnchor.add(this._holdPieceGroup);

    // Next 3 Pedestals (right)
    this._nextAnchors = [];
    this._nextPieceGroups = [];
    const nextYs = [6.4, 2.9, -0.4];
    this._nextBaseYs = nextYs;
    const nextScales = [0.58, 0.48, 0.48];

    for (let i = 0; i < 3; i++) {
      const anchor = new THREE.Group();
      anchor.position.set(7.6, nextYs[i], 0);
      this.boardGroup.add(anchor);

      const scaleFactor = i === 0 ? 1.0 : 0.85;
      const pad = new THREE.Mesh(padGeo, this._frameMat);
      pad.position.set(0, -0.95, 0);
      pad.scale.set(scaleFactor, 1, scaleFactor);
      anchor.add(pad);

      const ring = new THREE.Mesh(ringGeo, this._pedestalRingMat);
      ring.position.set(0, -0.82, 0);
      ring.scale.setScalar(scaleFactor);
      anchor.add(ring);

      const pieceGroup = new THREE.Group();
      pieceGroup.scale.setScalar(nextScales[i]);
      anchor.add(pieceGroup);

      this._nextAnchors.push(anchor);
      this._nextPieceGroups.push(pieceGroup);
    }
  }

  _buildDiscLabels() {
    this._labelSprites = {};
    for (const key of ['hold', 'next']) {
      const canvas = document.createElement('canvas');
      canvas.width = LABEL_CANVAS_W;
      canvas.height = LABEL_CANVAS_H;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      this._materials.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(3.2, 3.2 * (LABEL_CANVAS_H / LABEL_CANVAS_W), 1);
      sprite.renderOrder = 5;
      const anchor = key === 'hold' ? this._holdAnchor : this._nextAnchors[0];
      sprite.position.set(0, 1.55, 0.2);
      anchor.add(sprite);
      this._labelSprites[key] = { canvas, texture, sprite };
    }
    this._drawDiscLabels();

    // Redraw once web fonts are available so labels use the UI typeface.
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!this.isDisposed) this._drawDiscLabels();
      }).catch(() => {});
    }
  }

  _drawDiscLabels() {
    if (!this._labelSprites) return;
    const theme = this._getTheme();
    this._tempColor.setHex(theme.gridPrimary);
    const css = `#${this._tempColor.getHexString()}`;
    for (const key of ['hold', 'next']) {
      const entry = this._labelSprites[key];
      const text = String(this._discLabels[key] ?? '').toLocaleUpperCase('tr-TR');
      const ctx = entry.canvas.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, LABEL_CANVAS_W, LABEL_CANVAS_H);
      let px = 54;
      const fontFor = (size) =>
        `600 ${size}px "Chakra Petch", "Rajdhani", "Segoe UI", system-ui, sans-serif`;
      ctx.font = fontFor(px);
      const maxW = LABEL_CANVAS_W - 40;
      const measured = ctx.measureText(text).width;
      if (measured > maxW && measured > 0) {
        px = Math.max(24, Math.floor(px * (maxW / measured)));
        ctx.font = fontFor(px);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = css;
      ctx.shadowBlur = 10;
      ctx.fillStyle = css;
      ctx.globalAlpha = 0.92;
      ctx.fillText(text, LABEL_CANVAS_W / 2, LABEL_CANVAS_H / 2);
      ctx.globalAlpha = 1;
      entry.texture.needsUpdate = true;
    }
  }

  /**
   * Sets localized captions for the hold / next display discs.
   * @param {{ hold?: string, next?: string }} labels
   */
  setDiscLabels(labels = {}) {
    let changed = false;
    for (const key of ['hold', 'next']) {
      if (typeof labels[key] === 'string' && labels[key] !== this._discLabels[key]) {
        this._discLabels[key] = labels[key];
        changed = true;
      }
    }
    if (changed) this._drawDiscLabels();
  }

  /**
   * Pulls hold/next discs toward the board and shrinks them on narrow aspect ratios
   * so they stay inside the visible frame on phones.
   */
  _layoutDiscs(width, height) {
    const aspect = Math.max(1, width) / Math.max(1, height);
    let layout;
    if (aspect < 0.75) {
      layout = { x: 6.45, scale: 0.63, halfHoriz: 7.55 };
    } else if (aspect < 0.95) {
      layout = { x: 7.05, scale: 0.86, halfHoriz: 8.9 };
    } else {
      layout = { x: 7.6, scale: 1, halfHoriz: 10.2 };
    }
    this._discLayout = layout;
    if (!this._holdAnchor || !this._nextAnchors) return;
    this._holdAnchor.position.x = -layout.x;
    this._holdAnchor.scale.setScalar(layout.scale);
    for (let i = 0; i < this._nextAnchors.length; i++) {
      const anchor = this._nextAnchors[i];
      anchor.position.x = layout.x;
      anchor.scale.setScalar(layout.scale);
      // Compress vertical spacing proportionally around the first disc.
      const baseY = this._nextBaseYs[i];
      anchor.position.y = this._nextBaseYs[0] + (baseY - this._nextBaseYs[0]) * layout.scale;
    }
  }

  _createBlockAssembly() {
    const group = new THREE.Group();
    const fallback = this._sharedPieceMats.I;
    const shell = new THREE.Mesh(this._blockShellGeo, fallback.shellMat);
    const core = new THREE.Mesh(this._blockCoreGeo, fallback.coreMat);
    group.add(shell);
    group.add(core);
    group.visible = false;
    return { group, shell, core, type: 'I' };
  }

  _buildPools() {
    // 1. Board cell pool (visible 20 rows + 4 buffer rows above the frame)
    this._boardPool = [];
    for (let row = 0; row < RENDER_ROWS; row++) {
      for (let col = 0; col < BOARD_COLS; col++) {
        const slot = this._createBlockAssembly();
        this.cellToWorld(col, row, slot.group.position);
        this.boardGroup.add(slot.group);
        this._boardPool.push(slot);
      }
    }

    // 2. Active piece pool
    this._activePool = [];
    for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
      const slot = this._createBlockAssembly();
      this.boardGroup.add(slot.group);
      this._activePool.push(slot);
    }

    // 3. Ghost piece pool
    this._ghostPool = [];
    for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
      const group = new THREE.Group();
      const edges = new THREE.LineSegments(this._ghostEdgesGeo, this._ghostEdgeMat);
      const fill = new THREE.Mesh(this._ghostBoxGeo, this._ghostFillMat);
      group.add(fill);
      group.add(edges);
      group.visible = false;
      this.boardGroup.add(group);
      this._ghostPool.push(group);
    }

    // 4. Power-up marker pool
    this._powerUpPool = [];
    for (let i = 0; i < MAX_POWERUP_MARKERS; i++) {
      const group = new THREE.Group();
      const meshes = {};
      for (const pu of POWERUP_TYPES) {
        const m = new THREE.Mesh(this._puGeos[pu], this._sharedPowerUpMats[pu]);
        m.visible = false;
        group.add(m);
        meshes[pu] = m;
      }
      group.visible = false;
      this.boardGroup.add(group);
      this._powerUpPool.push({ group, meshes, activeType: null });
    }

    // 5. Hold & Next preview pools (4 mini blocks each)
    this._holdPool = [];
    for (let i = 0; i < 4; i++) {
      const slot = this._createBlockAssembly();
      this._holdPieceGroup.add(slot.group);
      this._holdPool.push(slot);
    }

    this._nextPools = [];
    for (let q = 0; q < 3; q++) {
      const pool = [];
      for (let i = 0; i < 4; i++) {
        const slot = this._createBlockAssembly();
        this._nextPieceGroups[q].add(slot.group);
        pool.push(slot);
      }
      this._nextPools.push(pool);
    }
  }

  /**
   * Converts board cell coordinates to world space.
   * @param {number} col
   * @param {number} row
   * @param {THREE.Vector3} [target] Optional vector to write into (avoids allocation).
   * @returns {THREE.Vector3}
   */
  cellToWorld(col, row, target) {
    const out = target || new THREE.Vector3();
    return out.set(col - 4.5, row - 9.5, 0);
  }

  getBoardBounds() {
    return {
      minX: -5,
      maxX: 5,
      minY: -10,
      maxY: 10,
      width: BOARD_COLS,
      height: BOARD_ROWS,
    };
  }

  addShake(trauma) {
    if (!this.settings.cameraShake || this.reducedMotion) {
      this.trauma = 0;
      return;
    }
    this.trauma = Math.min(1, Math.max(0, this.trauma + trauma));
  }

  triggerHitStop(seconds) {
    if (this.reducedMotion) return;
    this.hitStopTimer = Math.max(this.hitStopTimer, Math.max(0, seconds || 0));
  }

  isHitStopped() {
    return this.hitStopTimer > 0;
  }

  triggerChromaticFlash(strength = 1.0) {
    if (this.reducedMotion) return;
    const s = Math.max(0, strength);
    this.chromaticPulse = Math.max(this.chromaticPulse, Math.min(2.2, s));
    this.flashPulse = Math.max(this.flashPulse, Math.min(1.4, s * 0.85));
  }

  triggerLockPulse(cells) {
    if (!Array.isArray(cells)) return;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!c) continue;
      const col = c.col !== undefined ? c.col : c.x;
      const row = c.row !== undefined ? c.row : c.y;
      if (col < 0 || col >= BOARD_COLS || row < 0 || row >= RENDER_ROWS) continue;
      const idx = row * BOARD_COLS + col;
      const matIdx = idx % LOCK_PULSE_POOL_SIZE;
      this._lockPulses.set(idx, {
        timer: 0,
        duration: LOCK_PULSE_DURATION,
        matIdx,
      });
    }
  }

  triggerGameOverCascade(board, particleSystem) {
    this._cascadeState = {
      active: true,
      board: board || null,
      particleSystem: particleSystem || null,
      nextRow: RENDER_ROWS - 1,
      timer: 0,
      rowInterval: 1.4 / RENDER_ROWS,
      clearedRows: new Set(),
    };
  }

  _assignSlotMaterial(slot, type, overrideCoreMat = null, matSet = this._sharedPieceMats) {
    const matPair = matSet[type] || this._sharedPieceMats[type] || this._sharedPieceMats.GARBAGE;
    slot.type = type;
    if (slot.shell.material !== matPair.shellMat) {
      slot.shell.material = matPair.shellMat;
    }
    const targetCore = overrideCoreMat || matPair.coreMat;
    if (slot.core.material !== targetCore) {
      slot.core.material = targetCore;
    }
  }

  _extractCells(piece) {
    if (!piece) return null;
    if (Array.isArray(piece)) return piece;
    if (Array.isArray(piece.cells)) return piece.cells;
    if (Array.isArray(piece.matrix)) {
      const out = [];
      const baseCol = piece.col !== undefined ? piece.col : piece.x || 0;
      const baseRow = piece.row !== undefined ? piece.row : piece.y || 0;
      for (let r = 0; r < piece.matrix.length; r++) {
        const rowArr = piece.matrix[r];
        for (let c = 0; c < rowArr.length; c++) {
          if (rowArr[c]) {
            out.push({ col: baseCol + c, row: baseRow - r });
          }
        }
      }
      return out;
    }
    return null;
  }

  _syncPreviewPool(pool, pieceData) {
    const type = typeof pieceData === 'string' ? pieceData : pieceData?.type;
    const shape = type ? PREVIEW_SHAPES[type] : null;
    if (!shape) {
      for (let i = 0; i < pool.length; i++) {
        pool[i].group.visible = false;
      }
      return;
    }
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (i < shape.length) {
        slot.group.visible = true;
        slot.group.position.set(shape[i][0], shape[i][1], 0);
        this._assignSlotMaterial(slot, type);
      } else {
        slot.group.visible = false;
      }
    }
  }

  syncState(state) {
    if (!state) return;

    if (state.level !== undefined) {
      this.level = Math.max(1, state.level);
    }

    // Chrono Stasis state
    const isChrono = Boolean(
      state.isChrono ||
        state.chronoActive ||
        (state.chronoRemaining && state.chronoRemaining > 0) ||
        (state.chronoTimer && state.chronoTimer > 0)
    );
    this.chronoTarget = isChrono ? 1.0 : 0.0;

    // Reset cascade if game restarted
    if (state.gameOver === false && this._cascadeState) {
      this._cascadeState = null;
    }

    let puIndex = 0;
    const placePowerUpMarker = (col, row, puType, zOffset = 0) => {
      if (!puType || puIndex >= MAX_POWERUP_MARKERS || !this._puGeos[puType]) return;
      const entry = this._powerUpPool[puIndex++];
      entry.group.visible = true;
      entry.group.position.set(col - 4.5, row - 9.5, zOffset);
      if (entry.activeType !== puType) {
        for (const key of POWERUP_TYPES) {
          entry.meshes[key].visible = key === puType;
        }
        entry.activeType = puType;
      }
    };

    // 1. Sync Board Grid
    const board = state.board || state.grid;
    const clearedRows = this._cascadeState?.clearedRows;
    if (Array.isArray(board)) {
      for (let row = 0; row < RENDER_ROWS; row++) {
        const rowData = board[row];
        const rowCleared = clearedRows ? clearedRows.has(row) : false;
        for (let col = 0; col < BOARD_COLS; col++) {
          const idx = row * BOARD_COLS + col;
          const slot = this._boardPool[idx];
          const cell = !rowCleared && rowData ? rowData[col] : null;
          if (!cell) {
            slot.group.visible = false;
            continue;
          }
          const type = typeof cell === 'string' ? cell : cell.type || 'GARBAGE';
          const puType = typeof cell === 'object' ? cell.powerUp || cell.powerup || null : null;
          slot.group.visible = true;
          this._assignSlotMaterial(slot, type);

          if (puType) {
            placePowerUpMarker(col, row, puType, 0.02);
          }
        }
      }
    }

    // 2. Sync Active Piece
    const activePiece = state.activePiece || state.currentPiece;
    const activeCells = this._extractCells(activePiece);
    const activeType = activePiece?.type || 'I';
    if (activeCells && activeCells.length > 0 && !this._cascadeState?.active) {
      for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
        const slot = this._activePool[i];
        if (i < activeCells.length) {
          const c = activeCells[i];
          const col = c.col !== undefined ? c.col : c.x;
          const row = c.row !== undefined ? c.row : c.y;
          if (row >= 0 && row < RENDER_ROWS) {
            slot.group.visible = true;
            slot.group.position.set(col - 4.5, row - 9.5, 0);
            const cellType = c.type || activeType;
            this._assignSlotMaterial(slot, cellType, null, this._activePieceMats);
            const puType = c.powerUp || c.powerup || activePiece?.powerUp || null;
            if (puType && i === 0) {
              placePowerUpMarker(col, row, puType, 0.02);
            } else if (c.powerUp || c.powerup) {
              placePowerUpMarker(col, row, c.powerUp || c.powerup, 0.02);
            }
          } else {
            slot.group.visible = false;
          }
        } else {
          slot.group.visible = false;
        }
      }
    } else {
      for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
        this._activePool[i].group.visible = false;
      }
    }

    // Hide unused power-up markers
    for (let i = puIndex; i < MAX_POWERUP_MARKERS; i++) {
      this._powerUpPool[i].group.visible = false;
    }

    // 3. Sync Ghost Piece
    const ghostSource = state.ghostCells || state.ghostPiece;
    const ghostCells = this._extractCells(ghostSource);
    const showGhost = Boolean(this.settings.ghostPiece && ghostCells && ghostCells.length > 0 && !this._cascadeState?.active);
    if (showGhost) {
      const theme = this._getTheme();
      const ghostHex = theme.pieceColors[activeType] || theme.gridPrimary;
      this._ghostEdgeMat.color.setHex(ghostHex);
      this._ghostFillMat.color.setHex(ghostHex);
      for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
        const gSlot = this._ghostPool[i];
        if (i < ghostCells.length) {
          const c = ghostCells[i];
          const col = c.col !== undefined ? c.col : c.x;
          const row = c.row !== undefined ? c.row : c.y;
          gSlot.visible = row >= 0 && row < RENDER_ROWS;
          gSlot.position.set(col - 4.5, row - 9.5, 0);
        } else {
          gSlot.visible = false;
        }
      }
    } else {
      for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
        this._ghostPool[i].visible = false;
      }
    }

    // 4. Sync Hold & Next 3 Previews
    const holdPiece = state.holdPiece !== undefined ? state.holdPiece : state.hold;
    this._syncPreviewPool(this._holdPool, holdPiece);

    const nextQueue = state.nextPieces || state.nextQueue || state.next || [];
    for (let q = 0; q < 3; q++) {
      this._syncPreviewPool(this._nextPools[q], nextQueue[q] || null);
    }
  }

  applySettings(settings = {}) {
    const prevTheme = this.settings.theme;
    const prevQuality = this.settings.quality;
    Object.assign(this.settings, settings);

    if (!this.settings.cameraShake) {
      this.trauma = 0;
    }

    if (!this.settings.ghostPiece) {
      for (let i = 0; i < MAX_ACTIVE_CELLS; i++) {
        if (this._ghostPool[i]) this._ghostPool[i].visible = false;
      }
    }

    // Update quality preset
    if (settings.quality !== undefined || prevQuality === this.settings.quality) {
      if (this.settings.quality === 'auto' && prevQuality !== 'auto') {
        this._resetFpsSampling();
      }
      this._applyQualityPreset();
    }

    // Update theme colors in-place (zero allocations)
    if (settings.theme !== undefined || prevTheme === this.settings.theme) {
      const theme = this._getTheme();
      this.scene.background.setHex(theme.bgColor);
      this.scene.fog.color.setHex(theme.fogColor);

      this.ambientLight.color.setHex(theme.keyLightColor);
      this.ambientLight.groundColor.setHex(theme.bgColor);
      this.keyLight.color.setHex(theme.keyLightColor);
      this.rimLight.color.setHex(theme.rimLightColor);
      this.fillLight.color.setHex(theme.gridPrimary);

      this._frameMat.color.setHex(theme.frameColor);
      this._frameTrimMat.emissive.setHex(theme.gridPrimary);
      this._frameAccentMat.emissive.setHex(theme.rimLightColor);
      this._backplateMat.color.setHex(theme.bgColor);
      this._boardGridMat.color.setHex(theme.gridPrimary);
      this._pedestalRingMat.emissive.setHex(theme.gridPrimary);

      this._floorUniforms.uGridPrimary.value.setHex(theme.gridPrimary);
      this._floorUniforms.uGridSecondary.value.setHex(theme.gridSecondary);
      this._floorUniforms.uBgColor.value.setHex(theme.bgColor);

      this._particleUniforms.uColorA.value.setHex(theme.gridPrimary);
      this._particleUniforms.uColorB.value.setHex(theme.rimLightColor);

      for (const type of PIECE_TYPES) {
        const hex = theme.pieceColors[type];
        const pair = this._sharedPieceMats[type];
        pair.shellMat.color.setHex(hex);
        pair.shellMat.emissive.setHex(hex);
        pair.coreMat.emissive.setHex(hex);
        const activePair = this._activePieceMats[type];
        activePair.shellMat.color.setHex(hex);
        activePair.shellMat.emissive.setHex(hex);
        activePair.coreMat.emissive.setHex(hex);
      }

      this._drawDiscLabels();

      for (const pu of POWERUP_TYPES) {
        this._sharedPowerUpMats[pu].emissive.setHex(theme.powerUpColors[pu]);
      }
    }
  }

  _updateCameraFraming(width, height) {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(320, height);
    const aspect = safeWidth / Math.max(1, height);

    const isCoarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const isCompact = safeWidth <= 900 || isCoarse;

    // Reserve screen space for the top HUD and bottom Overdrive / Touch Controls.
    // Prefer the measured HUD insets (see setViewportInsets); fall back to estimates.
    const insets = this._viewportInsets;
    const margin = 10;
    const topPx = insets ? insets.top + margin : safeWidth <= 640 ? 118 : 78;
    const bottomPx = insets ? insets.bottom + margin : isCompact ? 196 : 118;
    const topFrac = Math.min(0.24, topPx / safeHeight);
    const bottomFrac = Math.min(0.36, bottomPx / safeHeight);
    const safeVertFrac = Math.max(0.42, 1 - topFrac - bottomFrac);

    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfTan = Math.tan(vFovRad * 0.5);

    // Total board height including top bar, bottom pedestal and one buffer
    // row above the frame (~22.8 units) so spawn/top-out stays visible
    const halfVert = (22.8 / safeVertFrac) * 0.5;
    const distForHeight = halfVert / halfTan;

    // Board + Hold/Next spans roughly [-9.6, 9.6] horizontally
    const hFovHalfTan = halfTan * aspect;
    const halfHoriz = this._discLayout ? this._discLayout.halfHoriz : 10.2;
    const distForWidth = halfHoriz / Math.max(0.18, hFovHalfTan);

    const zDist = Math.max(28.5, distForHeight, distForWidth);

    // Shift camera target so the board center (Y = -0.1) sits at the midpoint of the HUD safe zone
    const visibleH = 2 * zDist * halfTan;
    const safeCenterFrac = topFrac + safeVertFrac * 0.5;
    const targetY = 0.4 - (0.5 - safeCenterFrac) * visibleH;

    this._cameraTarget.set(0, targetY, 0);
    this._baseCameraPos.set(0, targetY + (isCompact ? 0.15 : 0.4), zDist);
  }

  _updateCascade(dt) {
    const c = this._cascadeState;
    if (!c || !c.active) return;

    c.timer += dt;
    while (c.timer >= c.rowInterval && c.nextRow >= 0) {
      c.timer -= c.rowInterval;
      const row = c.nextRow--;
      c.clearedRows.add(row);

      const theme = this._getTheme();
      let rowHadBlocks = false;
      for (let col = 0; col < BOARD_COLS; col++) {
        const idx = row * BOARD_COLS + col;
        const slot = this._boardPool[idx];
        const cell = c.board && c.board[row] ? c.board[row][col] : null;
        if (cell || slot.group.visible) {
          rowHadBlocks = true;
          slot.group.visible = false;
          if (c.particleSystem && typeof c.particleSystem.spawnBlockShatter === 'function') {
            const type = typeof cell === 'string' ? cell : cell?.type || slot.type || 'I';
            const hex = theme.pieceColors[type] || theme.gridPrimary;
            c.particleSystem.spawnBlockShatter(this.cellToWorld(col, row, this._tempVec3), hex);
          }
        }
      }

      if (rowHadBlocks) {
        this.addShake(0.16);
      }
    }

    if (c.nextRow < 0) {
      c.active = false;
    }
  }

  _updateLockPulses(dt) {
    if (this._lockPulses.size === 0) return;
    const theme = this._getTheme();

    for (const [idx, pulse] of this._lockPulses.entries()) {
      pulse.timer += dt;
      const slot = this._boardPool[idx];
      if (!slot) {
        this._lockPulses.delete(idx);
        continue;
      }

      const t = Math.min(1, pulse.timer / pulse.duration);
      if (t >= 1) {
        slot.group.scale.set(1, 1, 1);
        this._assignSlotMaterial(slot, slot.type);
        this._lockPulses.delete(idx);
        continue;
      }

      // Squash-and-stretch spring curve
      const spring = Math.sin(t * Math.PI * 2.0) * Math.exp(-t * 4.5);
      const sx = 1.0 + spring * 0.22;
      const sy = 1.0 - spring * 0.22;
      slot.group.scale.set(sx, sy, sx);

      // Flash core emissive white -> piece color
      const pMat = this._lockPulseMats[pulse.matIdx];
      const baseHex = theme.pieceColors[slot.type] || theme.gridPrimary;
      this._tempColor.setHex(baseHex).lerp(this._whiteColor, Math.max(0, 1 - t * 1.4));
      pMat.emissive.copy(this._tempColor);
      pMat.emissiveIntensity = 2.1 + (1 - t) * 2.6;
      slot.core.material = pMat;
    }
  }

  update(dt) {
    if (this.isDisposed) return;

    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);
    this.elapsed += safeDt;
    this._sampleAutoQuality(dt);

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - safeDt);
    }

    // Update shaders & ambient motion
    this._floorUniforms.uTime.value = this.elapsed;
    this._floorUniforms.uLevel.value = this.level;
    this._particleUniforms.uTime.value = this.elapsed;
    this._particleUniforms.uLevel.value = this.level;

    // Gentle pedestal rotations (idle sway disabled under reduced motion)
    if (this.reducedMotion) {
      this._holdPieceGroup.rotation.y = 0;
      this._holdPieceGroup.position.y = 0;
      for (let i = 0; i < this._nextPieceGroups.length; i++) {
        this._nextPieceGroups[i].rotation.y = 0;
        this._nextPieceGroups[i].position.y = 0;
      }
    } else {
      const previewSpin = this.elapsed * 0.85;
      this._holdPieceGroup.rotation.y = Math.sin(previewSpin * 0.7) * 0.35;
      this._holdPieceGroup.position.y = Math.sin(this.elapsed * 2.1) * 0.08;
      for (let i = 0; i < this._nextPieceGroups.length; i++) {
        const g = this._nextPieceGroups[i];
        g.rotation.y = Math.sin(previewSpin * 0.7 + i * 0.9) * 0.32;
        g.position.y = Math.sin(this.elapsed * 2.1 + i * 1.1) * 0.07;
      }
    }

    // Animate visible power-up markers
    for (let i = 0; i < MAX_POWERUP_MARKERS; i++) {
      const entry = this._powerUpPool[i];
      if (!entry.group.visible) continue;
      const t = this.elapsed;
      if (entry.activeType === 'bomb') {
        entry.group.rotation.y = t * 2.4;
        entry.group.rotation.x = t * 1.5;
        const s = 1.0 + Math.sin(t * 7.5) * 0.16;
        entry.group.scale.setScalar(s);
      } else if (entry.activeType === 'laser') {
        entry.group.rotation.x = Math.PI * 0.35 + Math.sin(t * 2.2) * 0.4;
        entry.group.rotation.y = t * 3.4;
        entry.group.scale.setScalar(1.0);
      } else if (entry.activeType === 'chrono') {
        entry.group.rotation.y = t * 2.8;
        entry.group.rotation.z = Math.sin(t * 1.8) * 0.25;
        entry.group.scale.setScalar(1.0 + Math.sin(t * 4.5) * 0.08);
      } else if (entry.activeType === 'gravity') {
        entry.group.rotation.y = t * 2.2;
        const bounce = Math.sin(t * 6.0) * 0.07;
        entry.group.scale.set(1.0 + bounce, 1.0 - bounce, 1.0 + bounce);
      }
    }

    // Ghost pulse
    if (this.settings.ghostPiece) {
      this._ghostEdgeMat.opacity = 0.65 + 0.25 * Math.sin(this.elapsed * 4.2);
    }

    // Lock pulses & Game Over cascade
    this._updateLockPulses(safeDt);
    this._updateCascade(safeDt);

    // Chrono Stasis & PostFX pulses
    const chronoRate = this.chronoTarget > this.chronoBlend ? 5.5 : 3.5;
    this.chronoBlend += (this.chronoTarget - this.chronoBlend) * Math.min(1, safeDt * chronoRate);

    this.chromaticPulse = Math.max(0, this.chromaticPulse - safeDt * 3.2);
    this.flashPulse = Math.max(0, this.flashPulse - safeDt * 5.2);

    this.afterimagePass.enabled = this.chronoBlend > 0.08;
    if (this.afterimagePass.uniforms?.damp) {
      this.afterimagePass.uniforms.damp.value = 0.84;
    }

    this.impactPass.uniforms.uChromatic.value = this.chromaticPulse;
    this.impactPass.uniforms.uFlash.value = this.flashPulse;
    this.impactPass.uniforms.uChrono.value = this.chronoBlend;
    this.impactPass.uniforms.uTime.value = this.elapsed;

    // Camera Shake (quadratic trauma decay)
    this.camera.position.copy(this._baseCameraPos);
    if (this.settings.cameraShake && !this.reducedMotion && this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      const t = this.elapsed * 42.0;
      const ox = (Math.sin(t * 1.13) + Math.cos(t * 2.71)) * 0.28 * shake;
      const oy = (Math.cos(t * 1.47) + Math.sin(t * 2.19)) * 0.28 * shake;
      const oz = Math.sin(t * 1.83) * 0.16 * shake;
      this.camera.position.x += ox;
      this.camera.position.y += oy;
      this.camera.position.z += oz;
      this.camera.lookAt(this._cameraTarget);
      this.camera.rotation.z += Math.sin(t * 1.9) * 0.018 * shake;
      this.trauma = Math.max(0, this.trauma - safeDt * 1.9);
    } else {
      this.camera.lookAt(this._cameraTarget);
    }

    // Render via EffectComposer
    this.composer.render();
  }

  /**
   * Sets the measured screen space (CSS px) covered by the HUD at the top and
   * bottom, so the board fills the remaining area. Pass null to use estimates.
   * @param {{top:number,bottom:number}|null} insets
   */
  setViewportInsets(insets) {
    const next =
      insets && insets.top + insets.bottom > 0
        ? { top: Math.max(0, Math.round(insets.top)), bottom: Math.max(0, Math.round(insets.bottom)) }
        : null;
    const prev = this._viewportInsets;
    if ((prev && next && prev.top === next.top && prev.bottom === next.bottom) || (!prev && !next)) return;
    this._viewportInsets = next;
    if (this.isDisposed) return;
    const { width, height } = this._getContainerSize();
    this._updateCameraFraming(width, height);
  }

  resize() {
    if (this.isDisposed) return;
    const { width, height } = this._getContainerSize();
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this._layoutDiscs(width, height);
    this._updateCameraFraming(width, height);
    this._applyPixelRatio();
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this._cascadeState = null;
    this._lockPulses.clear();

    if (this._reducedMotionMql && this._onReducedMotionMql) {
      if (typeof this._reducedMotionMql.removeEventListener === 'function') {
        this._reducedMotionMql.removeEventListener('change', this._onReducedMotionMql);
      } else if (typeof this._reducedMotionMql.removeListener === 'function') {
        this._reducedMotionMql.removeListener(this._onReducedMotionMql);
      }
    }
    if (this._labelSprites) {
      for (const key of Object.keys(this._labelSprites)) {
        this._labelSprites[key].texture.dispose();
      }
      this._labelSprites = null;
    }

    for (const g of this._geometries) {
      g.dispose();
    }
    for (const m of this._materials) {
      m.dispose();
    }
    this._geometries.length = 0;
    this._materials.length = 0;

    if (this._envRT) this._envRT.dispose();
    if (this._renderTarget) this._renderTarget.dispose();
    if (this.bloomPass) this.bloomPass.dispose();
    if (this.afterimagePass) this.afterimagePass.dispose();
    if (this.impactPass) this.impactPass.dispose();
    if (this.outputPass) this.outputPass.dispose();
    if (this.composer) this.composer.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

export default SceneManager;
