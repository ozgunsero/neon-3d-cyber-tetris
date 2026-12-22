import * as THREE from 'three';

const QUALITY_PRESETS = {
  low: {
    debrisPerBlock: 3,
    sparksPerBlock: 4,
    extraLineSparks: 6,
    maxDebris: 180,
    maxSparks: 240,
    maxShockwaves: 8,
    maxFireballs: 4,
    maxLasers: 8,
    maxGravityWaves: 3,
    maxFloatingTexts: 8,
  },
  medium: {
    debrisPerBlock: 5,
    sparksPerBlock: 8,
    extraLineSparks: 12,
    maxDebris: 380,
    maxSparks: 540,
    maxShockwaves: 14,
    maxFireballs: 6,
    maxLasers: 14,
    maxGravityWaves: 4,
    maxFloatingTexts: 12,
  },
  high: {
    debrisPerBlock: 8,
    sparksPerBlock: 14,
    extraLineSparks: 20,
    maxDebris: 720,
    maxSparks: 1024,
    maxShockwaves: 24,
    maxFireballs: 10,
    maxLasers: 20,
    maxGravityWaves: 6,
    maxFloatingTexts: 16,
  },
};

const POOL_LIMITS = {
  debris: QUALITY_PRESETS.high.maxDebris,
  sparks: QUALITY_PRESETS.high.maxSparks,
  shockwaves: QUALITY_PRESETS.high.maxShockwaves,
  fireballs: QUALITY_PRESETS.high.maxFireballs,
  lasers: QUALITY_PRESETS.high.maxLasers,
  gravityWaves: QUALITY_PRESETS.high.maxGravityWaves,
  floatingTexts: QUALITY_PRESETS.high.maxFloatingTexts,
};

const GRAVITY = -22.0;
const TEXT_CACHE_MAX = 64;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const WHITE_COLOR = new THREE.Color(0xffffff);

/**
 * High-performance, zero-allocation-per-frame 3D VFX & debris particle system
 * tailored for selective HDR bloom in Neon 3D Cyber-Tetris.
 */
export class ParticleSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {'low' | 'medium' | 'high'} [quality='high']
   */
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.camera = null;
    this.boardCenterY = 0;

    this.root = new THREE.Group();
    this.root.name = 'TetrisVFXRoot';
    if (this.scene) {
      this.scene.add(this.root);
    }

    // Pre-allocated scratch math objects (zero per-frame allocations)
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._q1 = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._e1 = new THREE.Euler();
    this._m1 = new THREE.Matrix4();
    this._c1 = new THREE.Color();
    this._c2 = new THREE.Color();

    // Shared pre-allocated geometries (all 6 core primitives)
    this._geometries = {
      box: new THREE.BoxGeometry(1, 1, 1),
      octahedron: new THREE.OctahedronGeometry(1, 0),
      ring: new THREE.RingGeometry(0.78, 1.0, 48, 1),
      innerRing: new THREE.RingGeometry(0.91, 1.0, 48, 1),
      cylinder: new THREE.CylinderGeometry(1, 1, 1, 16, 1, true),
      sphere: new THREE.SphereGeometry(1, 24, 18),
      plane: new THREE.PlaneGeometry(1, 1),
    };

    // Shared procedural textures
    this._textures = {
      blockEdge: this._createBlockEdgeTexture(),
      radialGlow: this._createRadialGlowTexture(),
      beamStreak: this._createBeamStreakTexture(),
    };

    // Track disposable materials and cached text textures
    this._materials = [];
    this._textCache = new Map();

    // Quality state
    this.quality = 'high';
    this.debrisPerBlock = QUALITY_PRESETS.high.debrisPerBlock;
    this.sparksPerBlock = QUALITY_PRESETS.high.sparksPerBlock;
    this._limits = { ...QUALITY_PRESETS.high };
    this.reducedMotion = false;
    this.setQuality(quality);

    // Initialize GPU-backed instanced pools and pooled composite effect groups
    this._initDebrisPool();
    this._initSparkPool();
    this._initShockwavePool();
    this._initFireballPool();
    this._initLaserPool();
    this._initGravityWavePool();
    this._initFloatingTextPool();
  }

  /**
   * Optional camera reference so billboarded shockwaves track the active camera.
   * @param {THREE.Camera | null} camera
   */
  setCamera(camera) {
    this.camera = camera;
  }

  /**
   * Adjusts particle density and active particle caps at runtime with zero allocation.
   * @param {'low' | 'medium' | 'high'} quality
   */
  setQuality(quality) {
    const key = QUALITY_PRESETS[quality] ? quality : 'high';
    const preset = QUALITY_PRESETS[key];
    this.quality = key;
    // Reduced motion keeps functional feedback but roughly halves particle density.
    const factor = this.reducedMotion ? 0.5 : 1;
    this.debrisPerBlock = Math.max(1, Math.round(preset.debrisPerBlock * factor));
    this.sparksPerBlock = Math.max(1, Math.round(preset.sparksPerBlock * factor));
    this._limits = {
      ...preset,
      extraLineSparks: Math.round(preset.extraLineSparks * factor),
      maxDebris: Math.round(preset.maxDebris * factor),
      maxSparks: Math.round(preset.maxSparks * factor),
    };
  }

  /**
   * Honors prefers-reduced-motion by lowering particle density.
   * @param {boolean} reduced
   */
  setReducedMotion(reduced) {
    const next = Boolean(reduced);
    if (next === this.reducedMotion) return;
    this.reducedMotion = next;
    this.setQuality(this.quality);
  }

  /**
   * @param {THREE.Texture} texture
   * @returns {boolean} True when an active floating-text sprite still displays this texture.
   * @private
   */
  _isTextTextureInUse(texture) {
    for (let i = 0; i < this._floatingTexts.length; i++) {
      const ft = this._floatingTexts[i];
      if (ft.active && ft.mat.map === texture) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Procedural Textures (baked once)
  // ---------------------------------------------------------------------------

  _createBlockEdgeTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#222633';
    ctx.fillRect(0, 0, size, size);

    // Subtle inner bevel gradient
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.65);
    grad.addColorStop(0, '#555d75');
    grad.addColorStop(0.75, '#2b3042');
    grad.addColorStop(1, '#ffffff');
    ctx.fillStyle = grad;
    ctx.fillRect(3, 3, size - 6, size - 6);

    // Crisp bright neon rim
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, size - 5, size - 5);

    // Cyber diagonal glint
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, size - 10);
    ctx.lineTo(size - 10, 10);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _createRadialGlowTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.24)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _createBeamStreakTexture() {
    const w = 128;
    const h = 64;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    vGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
    vGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
    vGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.55)');
    vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);

    // Taper horizontal ends softly
    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, w, 0);
    hGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    hGrad.addColorStop(0.15, 'rgba(255, 255, 255, 1.0)');
    hGrad.addColorStop(0.85, 'rgba(255, 255, 255, 1.0)');
    hGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // ---------------------------------------------------------------------------
  // Pool Initialization
  // ---------------------------------------------------------------------------

  _registerMaterial(mat) {
    this._materials.push(mat);
    return mat;
  }

  _initInstancedBuffers(mesh, count) {
    this._m1.makeScale(0, 0, 0);
    this._c1.setRGB(1, 1, 1);
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, this._m1);
      mesh.setColorAt(i, this._c1);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.count = 0;
    mesh.frustumCulled = false;
  }

  _initDebrisPool() {
    const cap = POOL_LIMITS.debris;
    const mat = this._registerMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this._textures.blockEdge,
        transparent: true,
        opacity: 0.96,
        toneMapped: false,
      })
    );

    this._debrisMesh = new THREE.InstancedMesh(this._geometries.box, mat, cap);
    this._initInstancedBuffers(this._debrisMesh, cap);
    this.root.add(this._debrisMesh);

    this._debrisData = new Array(cap);
    this._debrisActive = new Int32Array(cap);
    this._debrisFree = new Int32Array(cap);
    this._debrisActiveCount = 0;
    this._debrisFreeCount = cap;

    for (let i = 0; i < cap; i++) {
      this._debrisData[i] = {
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        vrx: 0, vry: 0, vrz: 0,
        baseScale: 0.25,
        age: 0,
        life: 0.9,
        r: 1, g: 1, b: 1,
        hdr: 2.0,
      };
      this._debrisFree[i] = cap - 1 - i;
    }
  }

  _initSparkPool() {
    const cap = POOL_LIMITS.sparks;
    const mat = this._registerMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );

    this._sparkMesh = new THREE.InstancedMesh(this._geometries.octahedron, mat, cap);
    this._initInstancedBuffers(this._sparkMesh, cap);
    this.root.add(this._sparkMesh);

    this._sparkData = new Array(cap);
    this._sparkActive = new Int32Array(cap);
    this._sparkFree = new Int32Array(cap);
    this._sparkActiveCount = 0;
    this._sparkFreeCount = cap;

    for (let i = 0; i < cap; i++) {
      this._sparkData[i] = {
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        drag: 2.2,
        gravityScale: 0.35,
        thickness: 0.05,
        length: 0.45,
        age: 0,
        life: 0.5,
        r: 1, g: 1, b: 1,
        hdr: 2.8,
      };
      this._sparkFree[i] = cap - 1 - i;
    }
  }

  _initShockwavePool() {
    const cap = POOL_LIMITS.shockwaves;
    this._shockwaves = new Array(cap);

    for (let i = 0; i < cap; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const outerMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x00f3ff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const innerMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );

      const outerMesh = new THREE.Mesh(this._geometries.ring, outerMat);
      const innerMesh = new THREE.Mesh(this._geometries.innerRing, innerMat);
      outerMesh.frustumCulled = false;
      innerMesh.frustumCulled = false;

      group.add(outerMesh, innerMesh);
      this.root.add(group);

      this._shockwaves[i] = {
        active: false,
        group,
        outerMesh,
        innerMesh,
        outerMat,
        innerMat,
        age: 0,
        life: 0.55,
        maxRadius: 8.0,
        baseColor: new THREE.Color(0x00f3ff),
        flatHorizontal: false,
      };
    }
  }

  _initFireballPool() {
    const cap = POOL_LIMITS.fireballs;
    this._fireballs = new Array(cap);

    for (let i = 0; i < cap; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const coreMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xfff3b0,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const outerMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xff4500,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const haloMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xff6a00,
          map: this._textures.radialGlow,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );

      const coreMesh = new THREE.Mesh(this._geometries.sphere, coreMat);
      const outerMesh = new THREE.Mesh(this._geometries.sphere, outerMat);
      const haloMesh = new THREE.Mesh(this._geometries.plane, haloMat);
      coreMesh.frustumCulled = false;
      outerMesh.frustumCulled = false;
      haloMesh.frustumCulled = false;

      group.add(outerMesh, coreMesh, haloMesh);
      this.root.add(group);

      this._fireballs[i] = {
        active: false,
        group,
        coreMesh,
        outerMesh,
        haloMesh,
        coreMat,
        outerMat,
        haloMat,
        age: 0,
        life: 0.65,
        maxRadius: 3.4,
      };
    }
  }

  _initLaserPool() {
    const cap = POOL_LIMITS.lasers;
    this._lasers = new Array(cap);

    for (let i = 0; i < cap; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const coreMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xe6ffff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const outerMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x00aaff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const streakMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x00f3ff,
          map: this._textures.beamStreak,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const flareMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x7df9ff,
          map: this._textures.radialGlow,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );

      const coreCyl = new THREE.Mesh(this._geometries.cylinder, coreMat);
      coreCyl.rotation.z = Math.PI * 0.5;
      coreCyl.frustumCulled = false;

      const outerCyl = new THREE.Mesh(this._geometries.cylinder, outerMat);
      outerCyl.rotation.z = Math.PI * 0.5;
      outerCyl.frustumCulled = false;

      const streakPlane = new THREE.Mesh(this._geometries.plane, streakMat);
      streakPlane.frustumCulled = false;

      const leftFlare = new THREE.Mesh(this._geometries.plane, flareMat);
      const rightFlare = new THREE.Mesh(this._geometries.plane, flareMat);
      leftFlare.frustumCulled = false;
      rightFlare.frustumCulled = false;

      group.add(outerCyl, coreCyl, streakPlane, leftFlare, rightFlare);
      this.root.add(group);

      this._lasers[i] = {
        active: false,
        group,
        coreCyl,
        outerCyl,
        streakPlane,
        leftFlare,
        rightFlare,
        coreMat,
        outerMat,
        streakMat,
        flareMat,
        age: 0,
        life: 0.52,
        boardWidth: 10,
        sparkTimer: 0,
      };
    }
  }

  _initGravityWavePool() {
    const cap = POOL_LIMITS.gravityWaves;
    this._gravityWaves = new Array(cap);

    for (let i = 0; i < cap; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const barMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x9d4edd,
          map: this._textures.beamStreak,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const coreMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0x00f3ff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );
      const ringMat = this._registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xb5179e,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        })
      );

      const wavePlane = new THREE.Mesh(this._geometries.plane, barMat);
      wavePlane.frustumCulled = false;

      const coreCyl = new THREE.Mesh(this._geometries.cylinder, coreMat);
      coreCyl.rotation.z = Math.PI * 0.5;
      coreCyl.frustumCulled = false;

      const waveRing = new THREE.Mesh(this._geometries.ring, ringMat);
      waveRing.rotation.x = Math.PI * 0.5;
      waveRing.frustumCulled = false;

      group.add(wavePlane, coreCyl, waveRing);
      this.root.add(group);

      this._gravityWaves[i] = {
        active: false,
        group,
        wavePlane,
        coreCyl,
        waveRing,
        barMat,
        coreMat,
        ringMat,
        age: 0,
        life: 0.72,
        startY: 10,
        endY: -10,
        boardCenterX: 0,
        boardWidth: 10,
        sparkAccum: 0,
        impacted: false,
      };
    }
  }

  _initFloatingTextPool() {
    const cap = POOL_LIMITS.floatingTexts;
    this._floatingTexts = new Array(cap);

    for (let i = 0; i < cap; i++) {
      const mat = this._registerMaterial(
        new THREE.SpriteMaterial({
          map: null,
          color: 0xffffff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        })
      );
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 20;
      sprite.frustumCulled = false;
      this.root.add(sprite);

      this._floatingTexts[i] = {
        active: false,
        sprite,
        mat,
        age: 0,
        life: 1.15,
        startX: 0,
        startY: 0,
        startZ: 0,
        floatDist: 2.2,
        baseScale: 1.0,
        aspect: 3.5,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Internal Spawn Helpers
  // ---------------------------------------------------------------------------

  _spawnDebris(x, y, z, vx, vy, vz, color, baseScale, life, hdr) {
    if (this._debrisActiveCount >= this._limits.maxDebris || this._debrisFreeCount <= 0) {
      return;
    }
    const idx = this._debrisFree[--this._debrisFreeCount];
    this._debrisActive[this._debrisActiveCount++] = idx;

    const d = this._debrisData[idx];
    d.x = x;
    d.y = y;
    d.z = z;
    d.vx = vx;
    d.vy = vy;
    d.vz = vz;
    d.rx = Math.random() * Math.PI * 2;
    d.ry = Math.random() * Math.PI * 2;
    d.rz = Math.random() * Math.PI * 2;
    d.vrx = (Math.random() - 0.5) * 22;
    d.vry = (Math.random() - 0.5) * 22;
    d.vrz = (Math.random() - 0.5) * 22;
    d.baseScale = baseScale;
    d.age = 0;
    d.life = life;
    d.r = color.r;
    d.g = color.g;
    d.b = color.b;
    d.hdr = hdr;
  }

  _spawnSpark(x, y, z, vx, vy, vz, color, thickness, length, life, hdr, drag = 2.4, gravityScale = 0.35) {
    if (this._sparkActiveCount >= this._limits.maxSparks || this._sparkFreeCount <= 0) {
      return;
    }
    const idx = this._sparkFree[--this._sparkFreeCount];
    this._sparkActive[this._sparkActiveCount++] = idx;

    const s = this._sparkData[idx];
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.drag = drag;
    s.gravityScale = gravityScale;
    s.thickness = thickness;
    s.length = length;
    s.age = 0;
    s.life = life;
    s.r = color.r;
    s.g = color.g;
    s.b = color.b;
    s.hdr = hdr;
  }

  _acquireSlot(pool, maxCap) {
    let oldestIdx = -1;
    let oldestAge = -1;
    const limit = Math.min(pool.length, maxCap);
    for (let i = 0; i < limit; i++) {
      if (!pool[i].active) return pool[i];
      if (pool[i].age > oldestAge) {
        oldestAge = pool[i].age;
        oldestIdx = i;
      }
    }
    return oldestIdx >= 0 ? pool[oldestIdx] : null;
  }

  _getCachedTextEntry(text, cssColor) {
    const key = `${text}|${cssColor}`;
    const existing = this._textCache.get(key);
    if (existing) {
      // Refresh insertion order for LRU eviction
      this._textCache.delete(key);
      this._textCache.set(key, existing);
      return existing;
    }

    let canvas;
    let texture;
    let recycleKey = null;
    if (this._textCache.size >= TEXT_CACHE_MAX) {
      // Recycle the least-recently-used entry that no live sprite is still showing.
      for (const [cacheKey, cached] of this._textCache) {
        if (!this._isTextTextureInUse(cached.texture)) {
          recycleKey = cacheKey;
          break;
        }
      }
    }
    if (recycleKey !== null) {
      const recycled = this._textCache.get(recycleKey);
      this._textCache.delete(recycleKey);
      canvas = recycled.canvas;
      texture = recycled.texture;
    } else if (this._textCache.size >= TEXT_CACHE_MAX + POOL_LIMITS.floatingTexts) {
      // Hard cap (unreachable in practice): reuse the oldest entry regardless.
      const oldestKey = this._textCache.keys().next().value;
      const recycled = this._textCache.get(oldestKey);
      this._textCache.delete(oldestKey);
      canvas = recycled.canvas;
      texture = recycled.texture;
    } else {
      canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 160;
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const font = '900 italic 62px "Orbitron", "Rajdhani", "Segoe UI", system-ui, sans-serif';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Shrink font cleanly if text is very long
    const measured = ctx.measureText(text).width;
    const maxTextWidth = canvas.width - 72;
    if (measured > maxTextWidth && measured > 0) {
      const px = Math.max(26, Math.floor(62 * (maxTextWidth / measured)));
      ctx.font = `900 italic ${px}px "Orbitron", "Rajdhani", "Segoe UI", system-ui, sans-serif`;
    }

    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.5;

    // Outer neon bloom halo
    ctx.save();
    ctx.shadowColor = cssColor;
    ctx.shadowBlur = 24;
    ctx.lineWidth = 8;
    ctx.strokeStyle = cssColor;
    ctx.strokeText(text, cx, cy);

    // Crisp bright fill with subtle vertical cyber gradient
    const grad = ctx.createLinearGradient(0, cy - 34, 0, cy + 34);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.55, '#ffffff');
    grad.addColorStop(1.0, cssColor);
    ctx.shadowBlur = 12;
    ctx.fillStyle = grad;
    ctx.fillText(text, cx, cy);
    ctx.restore();

    texture.needsUpdate = true;
    const aspect = canvas.width / canvas.height;
    const entry = { canvas, texture, aspect };
    this._textCache.set(key, entry);
    return entry;
  }

  // ---------------------------------------------------------------------------
  // Public VFX Spawners
  // ---------------------------------------------------------------------------

  /**
   * Breaks a block into tumbling 3D sub-cubes with outward explosion velocity,
   * gravity (-22 m/s^2), random spin, HDR emissive glow, and bright spark streaks.
   * @param {{x:number, y:number, z:number}} worldPos
   * @param {number|string|THREE.Color} colorHex
   * @param {number} [intensity=1.0]
   */
  spawnBlockShatter(worldPos, colorHex, intensity = 1.0) {
    if (!worldPos) return;
    const bx = worldPos.x ?? 0;
    const by = worldPos.y ?? 0;
    const bz = worldPos.z ?? 0;
    const scaleFactor = Math.max(0.4, intensity);

    this._c1.set(colorHex ?? 0x00f3ff);

    const debrisCount = this.debrisPerBlock;
    for (let i = 0; i < debrisCount; i++) {
      const jx = (Math.random() - 0.5) * 0.62;
      const jy = (Math.random() - 0.5) * 0.62;
      const jz = (Math.random() - 0.5) * 0.62;

      // Outward direction biased away from block center + forward Z pop
      let dx = jx + (Math.random() - 0.5) * 0.35;
      let dy = jy + (Math.random() - 0.5) * 0.35;
      let dz = jz + (Math.random() - 0.25) * 0.55;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len;
      dy /= len;
      dz /= len;

      const speed = (3.6 + Math.random() * 5.4) * scaleFactor;
      const vx = dx * speed;
      const vy = dy * speed + (3.2 + Math.random() * 4.4) * scaleFactor;
      const vz = dz * speed;

      const subScale = 0.2 + Math.random() * 0.17;
      const life = 0.7 + Math.random() * 0.4;
      const hdr = (1.75 + Math.random() * 0.85) * Math.min(1.6, scaleFactor);

      this._spawnDebris(bx + jx, by + jy, bz + jz, vx, vy, vz, this._c1, subScale, life, hdr);
    }

    const sparkCount = this.sparksPerBlock;
    for (let i = 0; i < sparkCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (6.5 + Math.random() * 10.5) * scaleFactor;

      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      const vy = Math.cos(phi) * speed + 2.2 * scaleFactor;
      const vz = Math.sin(phi) * Math.sin(theta) * speed;

      // Mix tinted core and hot white-tinted spark
      this._c2.copy(this._c1);
      if (i % 3 === 0) {
        this._c2.lerp(WHITE_COLOR, 0.55);
      }

      this._spawnSpark(
        bx + (Math.random() - 0.5) * 0.35,
        by + (Math.random() - 0.5) * 0.35,
        bz + (Math.random() - 0.5) * 0.35,
        vx,
        vy,
        vz,
        this._c2,
        0.032 + Math.random() * 0.025,
        0.28 + Math.random() * 0.36,
        0.32 + Math.random() * 0.32,
        2.6 * Math.min(1.5, scaleFactor),
        2.6,
        0.45
      );
    }
  }

  /**
   * Triggers shatter across all cleared cells, adds horizontal plasma streaks,
   * and spawns an intense expanding shockwave ring when `isTetris` is true.
   * @param {Array<{x:number, y:number, z:number}>} worldPositions
   * @param {Array<number|string|THREE.Color>} colorHexList
   * @param {boolean} [isTetris=false]
   */
  spawnLineClearEffect(worldPositions, colorHexList, isTetris = false) {
    if (!worldPositions || worldPositions.length === 0) return;

    const count = worldPositions.length;
    const shatterIntensity = isTetris ? 1.38 : 1.08;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let minX = Infinity;
    let maxX = -Infinity;

    for (let i = 0; i < count; i++) {
      const pos = worldPositions[i];
      if (!pos) continue;
      const color = Array.isArray(colorHexList)
        ? (colorHexList[i] ?? colorHexList[0] ?? 0x00f3ff)
        : (colorHexList ?? 0x00f3ff);

      this.spawnBlockShatter(pos, color, shatterIntensity);

      sumX += pos.x;
      sumY += pos.y;
      sumZ += pos.z;
      if (pos.x < minX) minX = pos.x;
      if (pos.x > maxX) maxX = pos.x;
    }

    const cx = sumX / count;
    const cy = sumY / count;
    const cz = sumZ / count;
    const spanHalf = Math.max(4.5, (maxX - minX) * 0.5 + 0.8);

    // Extra horizontal plasma streaks sweeping outward along the cleared rows
    const streakCount = this._limits.extraLineSparks * (isTetris ? 2 : 1);
    const streakColor = isTetris ? 0x00f3ff : (Array.isArray(colorHexList) ? (colorHexList[0] ?? 0x00f3ff) : 0x00f3ff);
    this._c1.set(streakColor);

    for (let i = 0; i < streakCount; i++) {
      const sample = worldPositions[i % count];
      const dir = i % 2 === 0 ? 1 : -1;
      const speedX = dir * (13 + Math.random() * 14) * (isTetris ? 1.25 : 1.0);
      const speedY = (Math.random() - 0.5) * 1.8;
      const speedZ = (Math.random() - 0.3) * 3.5;

      this._c2.copy(this._c1);
      if (i % 4 === 0) this._c2.setHex(0xffffff);

      this._spawnSpark(
        cx + (Math.random() - 0.5) * spanHalf * 1.4,
        sample.y + (Math.random() - 0.5) * 0.35,
        sample.z + (Math.random() - 0.5) * 0.4,
        speedX,
        speedY,
        speedZ,
        this._c2,
        0.045,
        0.75 + Math.random() * 0.65,
        0.38 + Math.random() * 0.24,
        3.1,
        1.6,
        0.0
      );
    }

    if (isTetris) {
      this._v4.set(cx, cy, cz + 0.25);
      this.spawnShockwave(this._v4, 0x00f3ff, 11.5);
      this.spawnShockwave(this._v4, 0xff2a85, 7.2);
    }
  }

  /**
   * Spawns an expanding/fading orange-red plasma fireball, large shockwave ring,
   * and high-intensity radial block shatters at all affected positions.
   * @param {{x:number, y:number, z:number}} worldCenter
   * @param {Array<{x:number, y:number, z:number, color?: number|string}>} [affectedPositions=[]]
   */
  spawnBombExplosion(worldCenter, affectedPositions = []) {
    if (!worldCenter) return;
    const cx = worldCenter.x ?? 0;
    const cy = worldCenter.y ?? 0;
    const cz = worldCenter.z ?? 0;

    // Fiery plasma fireball
    const slot = this._acquireSlot(this._fireballs, this._limits.maxFireballs);
    if (slot) {
      slot.active = true;
      slot.age = 0;
      slot.life = 0.68;
      slot.maxRadius = 3.6;
      slot.group.position.set(cx, cy, cz + 0.15);
      slot.coreMesh.scale.setScalar(0.2);
      slot.outerMesh.scale.setScalar(0.35);
      slot.haloMesh.scale.setScalar(1.0);
      slot.coreMat.opacity = 1;
      slot.outerMat.opacity = 0.95;
      slot.haloMat.opacity = 1;
      slot.group.visible = true;
    }

    // Large shockwave + inner hot ring
    this._v4.set(cx, cy, cz + 0.2);
    this.spawnShockwave(this._v4, 0xff5500, 10.5);
    this.spawnShockwave(this._v4, 0xffbe0b, 6.2);

    // High-intensity radial shatters and sparks at affected positions
    if (affectedPositions && affectedPositions.length > 0) {
      for (let i = 0; i < affectedPositions.length; i++) {
        const pos = affectedPositions[i];
        if (!pos) continue;
        const color = pos.color ?? (i % 2 === 0 ? 0xff5500 : 0xff9e00);
        this.spawnBlockShatter(pos, color, 1.6);

        // Extra radial blast impulse away from bomb center
        let dx = pos.x - cx;
        let dy = pos.y - cy;
        let dz = (pos.z - cz) + 0.35;
        const len = Math.hypot(dx, dy, dz) || 1;
        dx /= len;
        dy /= len;
        dz /= len;

        this._c1.set(0xff6a00);
        for (let s = 0; s < 3; s++) {
          const spd = 10 + Math.random() * 12;
          this._spawnSpark(
            pos.x, pos.y, pos.z,
            dx * spd + (Math.random() - 0.5) * 3,
            dy * spd + (Math.random() - 0.5) * 3,
            dz * spd + (Math.random() - 0.5) * 3,
            this._c1,
            0.05,
            0.55 + Math.random() * 0.45,
            0.4 + Math.random() * 0.25,
            3.2,
            2.1,
            0.25
          );
        }
      }
    }
  }

  /**
   * Fires high-energy electric-blue 3D laser beams horizontally from both side walls
   * across each Y in `rowWorldYs`.
   * @param {number[]|number} rowWorldYs
   * @param {number} [boardCenterX=0]
   * @param {number} [boardWidth=10]
   */
  spawnOrbitalLaser(rowWorldYs, boardCenterX = 0, boardWidth = 10) {
    const ys = Array.isArray(rowWorldYs) ? rowWorldYs : [rowWorldYs];
    if (!ys || ys.length === 0) return;

    const halfW = boardWidth * 0.5;
    this._c1.setHex(0x00e5ff);
    this._c2.setHex(0xffffff);

    for (let i = 0; i < ys.length; i++) {
      const y = ys[i];
      if (typeof y !== 'number') continue;

      const slot = this._acquireSlot(this._lasers, this._limits.maxLasers);
      if (slot) {
        slot.active = true;
        slot.age = 0;
        slot.life = 0.52;
        slot.boardWidth = boardWidth;
        slot.sparkTimer = 0;

        slot.group.position.set(boardCenterX, y, 0.08);
        slot.coreCyl.scale.set(0.16, boardWidth, 0.16);
        slot.outerCyl.scale.set(0.42, boardWidth, 0.42);
        slot.streakPlane.scale.set(boardWidth * 1.12, 1.35, 1);
        slot.leftFlare.position.set(-halfW, 0, 0.12);
        slot.rightFlare.position.set(halfW, 0, 0.12);
        slot.leftFlare.scale.setScalar(2.4);
        slot.rightFlare.scale.setScalar(2.4);

        slot.coreMat.opacity = 1;
        slot.outerMat.opacity = 0.85;
        slot.streakMat.opacity = 0.9;
        slot.flareMat.opacity = 1;
        slot.group.visible = true;
      }

      // Plasma spark bursts firing inward from both side walls
      const wallSparks = this.quality === 'low' ? 6 : this.quality === 'medium' ? 12 : 18;
      for (let s = 0; s < wallSparks; s++) {
        const fromLeft = s % 2 === 0;
        const startX = boardCenterX + (fromLeft ? -halfW : halfW);
        const dirX = fromLeft ? 1 : -1;
        const vx = dirX * (16 + Math.random() * 16);
        const vy = (Math.random() - 0.5) * 3.8;
        const vz = (Math.random() - 0.5) * 4.2;

        this._spawnSpark(
          startX,
          y + (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 0.3,
          vx, vy, vz,
          s % 3 === 0 ? this._c2 : this._c1,
          0.048,
          0.9 + Math.random() * 0.7,
          0.32 + Math.random() * 0.22,
          3.4,
          1.4,
          0.0
        );
      }
    }
  }

  /**
   * Sweeps a glowing violet/cyan horizontal energy wave & ring downward across the board height
   * with trailing vertical speed-sparks.
   * @param {number} [boardCenterX=0]
   * @param {number} [boardWidth=10]
   * @param {number} [boardHeight=20]
   * @param {number} [boardCenterY=this.boardCenterY]
   */
  spawnGravityCrushWave(boardCenterX = 0, boardWidth = 10, boardHeight = 20, boardCenterY = this.boardCenterY) {
    const slot = this._acquireSlot(this._gravityWaves, this._limits.maxGravityWaves);
    if (!slot) return;

    const halfH = boardHeight * 0.5;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.74;
    slot.startY = boardCenterY + halfH + 0.6;
    slot.endY = boardCenterY - halfH - 0.6;
    slot.boardCenterX = boardCenterX;
    slot.boardWidth = boardWidth;
    slot.sparkAccum = 0;
    slot.impacted = false;

    slot.group.position.set(boardCenterX, slot.startY, 0.2);
    slot.wavePlane.scale.set(boardWidth * 1.18, 2.2, 1);
    slot.coreCyl.scale.set(0.14, boardWidth * 1.06, 0.14);
    slot.waveRing.scale.set(boardWidth * 0.56, boardWidth * 0.56, 1);
    slot.barMat.opacity = 0.9;
    slot.coreMat.opacity = 1;
    slot.ringMat.opacity = 0.85;
    slot.group.visible = true;
  }

  /**
   * Spawns an expanding, thinning, additive glowing 3D ring shockwave oriented facing the camera.
   * @param {{x:number, y:number, z:number}} worldPos
   * @param {number|string|THREE.Color} [colorHex=0x00f3ff]
   * @param {number} [maxRadius=8.0]
   */
  spawnShockwave(worldPos, colorHex = 0x00f3ff, maxRadius = 8.0) {
    if (!worldPos) return;
    const slot = this._acquireSlot(this._shockwaves, this._limits.maxShockwaves);
    if (!slot) return;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.52;
    slot.maxRadius = maxRadius;
    slot.flatHorizontal = false;
    slot.baseColor.set(colorHex ?? 0x00f3ff);

    slot.group.position.set(worldPos.x ?? 0, worldPos.y ?? 0, worldPos.z ?? 0);
    slot.group.scale.setScalar(0.25);
    slot.outerMat.color.copy(slot.baseColor).multiplyScalar(2.4);
    slot.innerMat.color.setRGB(2.6, 2.6, 2.6);
    slot.outerMat.opacity = 1;
    slot.innerMat.opacity = 0.9;
    slot.group.visible = true;
  }

  /**
   * Renders crisp glowing text onto a cached/pooled HTMLCanvasElement texture on a THREE.Sprite
   * with additive blending that pops in with overshoot, floats upward, and fades out cleanly.
   * @param {{x:number, y:number, z:number}} worldPos
   * @param {string} text
   * @param {string|number|THREE.Color} [colorHex='#00f3ff']
   * @param {number} [scale=1.0]
   */
  spawnFloatingText(worldPos, text, colorHex = '#00f3ff', scale = 1.0) {
    if (!worldPos || !text) return;
    const slot = this._acquireSlot(this._floatingTexts, this._limits.maxFloatingTexts);
    if (!slot) return;

    this._c1.set(colorHex ?? '#00f3ff');
    const cssColor = `#${this._c1.getHexString()}`;
    const entry = this._getCachedTextEntry(String(text), cssColor);

    slot.active = true;
    slot.age = 0;
    slot.life = 1.15;
    slot.startX = worldPos.x ?? 0;
    slot.startY = worldPos.y ?? 0;
    slot.startZ = (worldPos.z ?? 0) + 0.6;
    slot.floatDist = 2.1 * Math.max(0.7, scale);
    slot.baseScale = scale;
    slot.aspect = entry.aspect;

    if (slot.mat.map !== entry.texture) {
      // Program defines depend on map presence; recompile only on null <-> texture changes.
      if (!slot.mat.map) slot.mat.needsUpdate = true;
      slot.mat.map = entry.texture;
    }
    slot.mat.opacity = 1;

    slot.sprite.position.set(slot.startX, slot.startY, slot.startZ);
    slot.sprite.scale.set(0.01, 0.01, 1);
    slot.sprite.visible = true;
  }

  // ---------------------------------------------------------------------------
  // Zero-Allocation Update Loop
  // ---------------------------------------------------------------------------

  /**
   * Advances all active VFX simulations and recycles expired instances cleanly.
   * @param {number} dt Delta time in seconds
   * @param {THREE.Camera | null} [camera=null] Optional active camera for ring billboarding
   */
  update(dt, camera = null) {
    if (!dt || dt <= 0) return;
    const clampedDt = dt > 0.05 ? 0.05 : dt;
    const activeCamera = camera || this.camera || (this.scene && this.scene.userData ? this.scene.userData.camera : null);

    this._updateDebris(clampedDt);
    this._updateSparks(clampedDt);
    this._updateShockwaves(clampedDt, activeCamera);
    this._updateFireballs(clampedDt, activeCamera);
    this._updateLasers(clampedDt, activeCamera);
    this._updateGravityWaves(clampedDt);
    this._updateFloatingTexts(clampedDt);
  }

  _updateDebris(dt) {
    let activeCount = this._debrisActiveCount;
    if (activeCount === 0) {
      if (this._debrisMesh.count !== 0) this._debrisMesh.count = 0;
      return;
    }

    for (let i = 0; i < activeCount; i++) {
      const idx = this._debrisActive[i];
      const d = this._debrisData[idx];
      d.age += dt;

      if (d.age >= d.life) {
        this._debrisActive[i] = this._debrisActive[--activeCount];
        this._debrisFree[this._debrisFreeCount++] = idx;
        i--;
        continue;
      }

      d.vy += GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.rz += d.vrz * dt;

      const t = d.age / d.life;
      const fade = 1 - t * t;
      const scale = d.baseScale * (1 - 0.85 * t * t);

      this._v1.set(d.x, d.y, d.z);
      this._e1.set(d.rx, d.ry, d.rz);
      this._q1.setFromEuler(this._e1);
      this._v2.set(scale, scale, scale);
      this._m1.compose(this._v1, this._q1, this._v2);
      this._debrisMesh.setMatrixAt(i, this._m1);

      const glow = d.hdr * fade;
      this._c1.setRGB(d.r * glow, d.g * glow, d.b * glow);
      this._debrisMesh.setColorAt(i, this._c1);
    }

    this._debrisActiveCount = activeCount;
    this._debrisMesh.count = activeCount;
    this._debrisMesh.instanceMatrix.needsUpdate = true;
    if (this._debrisMesh.instanceColor) {
      this._debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  _updateSparks(dt) {
    let activeCount = this._sparkActiveCount;
    if (activeCount === 0) {
      if (this._sparkMesh.count !== 0) this._sparkMesh.count = 0;
      return;
    }

    for (let i = 0; i < activeCount; i++) {
      const idx = this._sparkActive[i];
      const s = this._sparkData[idx];
      s.age += dt;

      if (s.age >= s.life) {
        this._sparkActive[i] = this._sparkActive[--activeCount];
        this._sparkFree[this._sparkFreeCount++] = idx;
        i--;
        continue;
      }

      const damp = Math.max(0, 1 - s.drag * dt);
      s.vx *= damp;
      s.vy = s.vy * damp + GRAVITY * s.gravityScale * dt;
      s.vz *= damp;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const t = s.age / s.life;
      const fade = 1 - t;

      // Orient octahedron streak along instantaneous velocity vector
      this._v3.set(s.vx, s.vy, s.vz);
      const speed = this._v3.length();
      if (speed > 0.001) {
        this._v3.multiplyScalar(1 / speed);
        this._q1.setFromUnitVectors(UP_AXIS, this._v3);
      } else {
        this._q1.identity();
      }

      const stretch = Math.max(s.thickness, s.length * (0.35 + 0.65 * fade));
      const thick = s.thickness * (0.25 + 0.75 * fade);
      this._v1.set(s.x, s.y, s.z);
      this._v2.set(thick, stretch, thick);
      this._m1.compose(this._v1, this._q1, this._v2);
      this._sparkMesh.setMatrixAt(i, this._m1);

      const glow = s.hdr * fade * fade;
      this._c1.setRGB(s.r * glow, s.g * glow, s.b * glow);
      this._sparkMesh.setColorAt(i, this._c1);
    }

    this._sparkActiveCount = activeCount;
    this._sparkMesh.count = activeCount;
    this._sparkMesh.instanceMatrix.needsUpdate = true;
    if (this._sparkMesh.instanceColor) {
      this._sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  _updateShockwaves(dt, camera) {
    for (let i = 0; i < this._shockwaves.length; i++) {
      const sw = this._shockwaves[i];
      if (!sw.active) continue;

      sw.age += dt;
      if (sw.age >= sw.life) {
        sw.active = false;
        sw.group.visible = false;
        continue;
      }

      const t = sw.age / sw.life;
      const easeOut = 1 - (1 - t) * (1 - t) * (1 - t);
      const fade = (1 - t) * (1 - t);

      const radius = 0.35 + sw.maxRadius * easeOut;
      // Outer band fades faster than the razor-sharp inner rim so the wave visually thins
      sw.group.scale.set(radius, radius, 1);
      sw.outerMesh.scale.setScalar(1.0);
      sw.innerMesh.scale.setScalar(0.96 + 0.03 * t);

      if (camera) {
        sw.group.quaternion.copy(camera.quaternion);
      } else {
        sw.group.quaternion.identity();
      }

      const hdr = 2.5 * fade;
      const outerFade = fade * (1 - 0.55 * t);
      sw.outerMat.color.copy(sw.baseColor).multiplyScalar(hdr * (1 - 0.35 * t));
      sw.outerMat.opacity = outerFade;
      sw.innerMat.color.setRGB(2.8 * fade, 2.8 * fade, 2.8 * fade);
      sw.innerMat.opacity = fade * 0.95;
    }
  }

  _updateFireballs(dt, camera) {
    for (let i = 0; i < this._fireballs.length; i++) {
      const fb = this._fireballs[i];
      if (!fb.active) continue;

      fb.age += dt;
      if (fb.age >= fb.life) {
        fb.active = false;
        fb.group.visible = false;
        continue;
      }

      const t = fb.age / fb.life;
      const expand = 1 - Math.pow(1 - t, 3);
      const outerRadius = 0.4 + fb.maxRadius * expand;
      const coreRadius = outerRadius * (0.62 * (1 - 0.55 * t));

      fb.outerMesh.scale.setScalar(outerRadius);
      fb.coreMesh.scale.setScalar(Math.max(0.05, coreRadius));
      fb.haloMesh.scale.setScalar(outerRadius * 3.1);

      if (camera) {
        fb.haloMesh.quaternion.copy(camera.quaternion);
      } else {
        fb.haloMesh.quaternion.identity();
      }

      const fade = Math.pow(1 - t, 1.6);
      const coreFade = Math.max(0, 1 - t * 1.45);
      // Shift outer fireball from bright orange-gold to deep ember red
      fb.outerMat.color.setRGB(2.6 * fade, (1.15 - 0.85 * t) * fade, 0.1 * fade);
      fb.outerMat.opacity = fade * 0.92;
      fb.coreMat.color.setRGB(3.2 * coreFade, 2.7 * coreFade, 1.4 * coreFade);
      fb.coreMat.opacity = coreFade;
      fb.haloMat.color.setRGB(2.2 * fade, 0.75 * fade, 0.12 * fade);
      fb.haloMat.opacity = fade * 0.85;
    }
  }

  _updateLasers(dt, camera) {
    for (let i = 0; i < this._lasers.length; i++) {
      const l = this._lasers[i];
      if (!l.active) continue;

      l.age += dt;
      if (l.age >= l.life) {
        l.active = false;
        l.group.visible = false;
        continue;
      }

      const t = l.age / l.life;
      // Fast snap-in pulse -> razor-thin cool-off
      let beamGain;
      if (t < 0.16) {
        beamGain = 0.5 + 0.85 * (t / 0.16);
      } else {
        const cool = (t - 0.16) / 0.84;
        beamGain = 1.35 * (1 - cool * cool);
      }
      const fade = Math.max(0, 1 - t * t);

      const coreRad = Math.max(0.02, 0.22 * beamGain);
      const outerRad = Math.max(0.05, 0.56 * beamGain);
      l.coreCyl.scale.set(coreRad, l.boardWidth, coreRad);
      l.outerCyl.scale.set(outerRad, l.boardWidth, outerRad);
      l.streakPlane.scale.set(l.boardWidth * 1.12, 1.6 * beamGain, 1);

      const flareScale = 2.6 * beamGain;
      l.leftFlare.scale.setScalar(flareScale);
      l.rightFlare.scale.setScalar(flareScale);
      if (camera) {
        l.leftFlare.quaternion.copy(camera.quaternion);
        l.rightFlare.quaternion.copy(camera.quaternion);
      } else {
        l.leftFlare.quaternion.identity();
        l.rightFlare.quaternion.identity();
      }

      l.coreMat.color.setRGB(3.0 * fade, 3.2 * fade, 3.4 * fade);
      l.coreMat.opacity = fade;
      l.outerMat.color.setRGB(0.25 * fade, 1.85 * fade, 3.2 * fade);
      l.outerMat.opacity = fade * 0.82;
      l.streakMat.color.setRGB(0.2 * fade, 2.1 * fade, 3.0 * fade);
      l.streakMat.opacity = fade * 0.85;
      l.flareMat.color.setRGB(1.4 * fade, 2.8 * fade, 3.4 * fade);
      l.flareMat.opacity = fade;

      // Emit trailing plasma sparks along beam during peak energy window
      if (t < 0.55) {
        l.sparkTimer += dt;
        if (l.sparkTimer >= 0.035) {
          l.sparkTimer = 0;
          this._c1.setHex(0x00f3ff);
          const rx = l.group.position.x + (Math.random() - 0.5) * l.boardWidth;
          const ry = l.group.position.y + (Math.random() - 0.5) * 0.25;
          this._spawnSpark(
            rx, ry, 0.1,
            (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 6,
            (Math.random() - 0.3) * 4,
            this._c1,
            0.035,
            0.48,
            0.28,
            2.9,
            2.5,
            0.15
          );
        }
      }
    }
  }

  _updateGravityWaves(dt) {
    for (let i = 0; i < this._gravityWaves.length; i++) {
      const gw = this._gravityWaves[i];
      if (!gw.active) continue;

      gw.age += dt;
      if (gw.age >= gw.life) {
        gw.active = false;
        gw.group.visible = false;
        continue;
      }

      const t = gw.age / gw.life;
      // Accelerating crush sweep downward
      const sweep = t * t * (1.6 - 0.6 * t);
      const y = gw.startY + (gw.endY - gw.startY) * Math.min(1, sweep);
      const fade = t < 0.8 ? 1.0 : (1.0 - t) / 0.2;

      gw.group.position.y = y;
      gw.barMat.color.setRGB(1.7 * fade, 0.45 * fade, 2.6 * fade);
      gw.barMat.opacity = 0.9 * fade;
      gw.coreMat.color.setRGB(0.35 * fade, 2.6 * fade, 3.0 * fade);
      gw.coreMat.opacity = fade;
      gw.ringMat.color.setRGB(2.0 * fade, 0.3 * fade, 2.4 * fade);
      gw.ringMat.opacity = 0.85 * fade;

      // Trailing vertical speed-sparks streaming upward behind the wave
      gw.sparkAccum += dt * (this.quality === 'low' ? 36 : this.quality === 'medium' ? 68 : 110);
      while (gw.sparkAccum >= 1) {
        gw.sparkAccum -= 1;
        const isCyan = Math.random() > 0.45;
        this._c1.setHex(isCyan ? 0x00f3ff : 0xb5179e);
        const sx = gw.boardCenterX + (Math.random() - 0.5) * gw.boardWidth;
        const sz = (Math.random() - 0.5) * 0.9;
        this._spawnSpark(
          sx,
          y + 0.15,
          sz,
          (Math.random() - 0.5) * 1.2,
          7.0 + Math.random() * 9.0,
          (Math.random() - 0.5) * 1.5,
          this._c1,
          0.036,
          0.75 + Math.random() * 0.55,
          0.34 + Math.random() * 0.2,
          2.8,
          1.4,
          0.0
        );
      }

      // Impact ring pulse at the floor
      if (!gw.impacted && sweep >= 0.96) {
        gw.impacted = true;
        this._v4.set(gw.boardCenterX, gw.endY + 0.6, 0.2);
        this.spawnShockwave(this._v4, 0x9d4edd, gw.boardWidth * 0.85);
      }
    }
  }

  _updateFloatingTexts(dt) {
    for (let i = 0; i < this._floatingTexts.length; i++) {
      const ft = this._floatingTexts[i];
      if (!ft.active) continue;

      ft.age += dt;
      if (ft.age >= ft.life) {
        ft.active = false;
        ft.sprite.visible = false;
        continue;
      }

      const t = ft.age / ft.life;

      // Pop-in with overshoot during first 18% of lifetime
      let pop;
      if (t < 0.18) {
        const u = t / 0.18;
        // Back-out overshoot curve peaking around ~1.28
        const s = 1.70158 * 1.6;
        const m = u - 1;
        pop = 1 + m * m * ((s + 1) * m + s);
      } else {
        const settle = Math.min(1, (t - 0.18) / 0.16);
        pop = 1.0 + 0.08 * (1 - settle);
      }

      // Smooth upward float (ease-out)
      const rise = 1 - Math.pow(1 - t, 2.2);
      ft.sprite.position.set(ft.startX, ft.startY + ft.floatDist * rise, ft.startZ);

      const heightScale = 1.15 * ft.baseScale * pop;
      ft.sprite.scale.set(heightScale * ft.aspect, heightScale, 1);

      // Clean fade-out in final 35%
      let alpha = 1.0;
      if (t < 0.08) {
        alpha = t / 0.08;
      } else if (t > 0.65) {
        alpha = Math.max(0, 1 - (t - 0.65) / 0.35);
      }
      ft.mat.opacity = alpha;
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle: clear() & dispose()
  // ---------------------------------------------------------------------------

  /**
   * Immediately clears all active particles, effects, and floating text sprites.
   */
  clear() {
    this._debrisActiveCount = 0;
    this._debrisFreeCount = POOL_LIMITS.debris;
    for (let i = 0; i < POOL_LIMITS.debris; i++) {
      this._debrisFree[i] = POOL_LIMITS.debris - 1 - i;
    }
    this._debrisMesh.count = 0;

    this._sparkActiveCount = 0;
    this._sparkFreeCount = POOL_LIMITS.sparks;
    for (let i = 0; i < POOL_LIMITS.sparks; i++) {
      this._sparkFree[i] = POOL_LIMITS.sparks - 1 - i;
    }
    this._sparkMesh.count = 0;

    for (let i = 0; i < this._shockwaves.length; i++) {
      this._shockwaves[i].active = false;
      this._shockwaves[i].group.visible = false;
    }
    for (let i = 0; i < this._fireballs.length; i++) {
      this._fireballs[i].active = false;
      this._fireballs[i].group.visible = false;
    }
    for (let i = 0; i < this._lasers.length; i++) {
      this._lasers[i].active = false;
      this._lasers[i].group.visible = false;
    }
    for (let i = 0; i < this._gravityWaves.length; i++) {
      this._gravityWaves[i].active = false;
      this._gravityWaves[i].group.visible = false;
    }
    for (let i = 0; i < this._floatingTexts.length; i++) {
      this._floatingTexts[i].active = false;
      this._floatingTexts[i].sprite.visible = false;
      this._floatingTexts[i].mat.map = null;
    }
  }

  /**
   * Disposes all GPU geometries, materials, textures, and detaches from the scene.
   */
  dispose() {
    this.clear();

    if (this.root.parent) {
      this.root.parent.remove(this.root);
    }

    if (this._debrisMesh) this._debrisMesh.dispose();
    if (this._sparkMesh) this._sparkMesh.dispose();

    const geomKeys = Object.keys(this._geometries);
    for (let i = 0; i < geomKeys.length; i++) {
      this._geometries[geomKeys[i]].dispose();
    }

    const texKeys = Object.keys(this._textures);
    for (let i = 0; i < texKeys.length; i++) {
      this._textures[texKeys[i]].dispose();
    }

    for (let i = 0; i < this._materials.length; i++) {
      this._materials[i].dispose();
    }
    this._materials.length = 0;

    for (const entry of this._textCache.values()) {
      entry.texture.dispose();
    }
    this._textCache.clear();
  }
}

export default ParticleSystem;
