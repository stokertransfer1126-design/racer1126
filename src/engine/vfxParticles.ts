import * as THREE from 'three';

export interface DirtyRange {
  offset: number;
  count: number;
}

/**
 * Pure helper that computes 0, 1, or 2 contiguous ring-buffer ranges
 * for partial GPU vertex buffer uploads (zero over-upload when emitting a few particles).
 */
export function computeDirtyRanges(
  startIndex: number,
  dirtyCount: number,
  capacity: number,
): DirtyRange[] {
  if (capacity <= 0 || dirtyCount <= 0) return [];
  if (dirtyCount >= capacity) {
    return [{ offset: 0, count: capacity }];
  }
  const start = ((startIndex % capacity) + capacity) % capacity;
  const end = start + dirtyCount;
  if (end <= capacity) {
    return [{ offset: start, count: dirtyCount }];
  }
  const firstCount = capacity - start;
  const secondCount = end - capacity;
  return [
    { offset: start, count: firstCount },
    { offset: 0, count: secondCount },
  ];
}

const SPARK_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute vec3 aVelocity;
  attribute vec4 aParams; // x: spawnTime, y: life, z: baseSize, w: kind (0=spark, 1=turboPlasma, 2=streak, 3=nitroVortexEmber)
  attribute vec3 aColor;
  attribute float aGroundY;

  varying vec3 vColor;
  varying float vLifeRatio;
  varying float vKind;

  void main() {
    float age = uTime - aParams.x;
    float life = max(aParams.y, 0.0001);
    float t = age / life;

    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLifeRatio = 1.0;
      vColor = vec3(0.0);
      vKind = 0.0;
      return;
    }

    vColor = aColor;
    vLifeRatio = t;
    vKind = aParams.w;

    // Kind 0: ballistic spark with gravity & road-surface skitter bounce
    // Kind 1/2: aerodynamic drag-damped turbo plasma & flank speed glints
    // Kind 3: helical vortex nitro ember spiraling dynamically in exhaust wake turbulence
    float isBallistic = 1.0 - step(0.5, aParams.w);
    float isVortex = step(2.5, aParams.w);
    float dragFactor = (1.0 - exp(-2.9 * age)) / 2.9;

    vec3 ballisticPos = position + aVelocity * age;
    ballisticPos.y -= 10.5 * age * age;
    float floorY = aGroundY + 0.05;
    if (ballisticPos.y < floorY) {
      float under = floorY - ballisticPos.y;
      ballisticPos.y = floorY + under * 0.22;
    }

    vec3 plasmaPos = position + aVelocity * dragFactor;
    plasmaPos.y += 0.35 * age * (1.0 - step(1.5, aParams.w));

    // GPU helical wake swirl + gentle thermal buoyancy for kind=3 nitro embers
    float seed = fract(sin(dot(position.xz + aParams.x, vec2(12.9898, 78.233))) * 43758.5453);
    float swirlDir = seed > 0.5 ? 1.0 : -1.0;
    float swirlAngle = age * 20.0 * swirlDir + seed * 6.28318;
    float swirlAmp = (0.16 + 0.64 * t) * isVortex;
    vec3 vortexOffset = vec3(
      cos(swirlAngle) * swirlAmp,
      sin(swirlAngle) * swirlAmp * 0.42 + age * 0.35 * isVortex,
      sin(swirlAngle * 0.7) * swirlAmp * 0.48
    );
    vec3 vortexPos = position + aVelocity * ((1.0 - exp(-1.85 * age)) / 1.85) + vortexOffset;
    if (vortexPos.y < floorY) {
      vortexPos.y = floorY + (floorY - vortexPos.y) * 0.35;
    }

    vec3 nonBallistic = mix(plasmaPos, vortexPos, isVortex);
    vec3 worldPos = mix(nonBallistic, ballisticPos, isBallistic);

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(1.0, -mvPos.z);
    float shrink = mix(1.0 - t * 0.64, 1.0 - t * 0.32, 1.0 - isBallistic);
    float vortexPulse = 1.0 + 0.28 * sin(age * 34.0 + seed * 6.28318) * isVortex;
    float sizePx = aParams.z * shrink * vortexPulse * (380.0 / depth) * uPixelRatio;
    gl_PointSize = clamp(sizePx, 3.0, 68.0);
  }
`;

const SPARK_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vLifeRatio;
  varying float vKind;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    float r = sqrt(r2);
    float fade = smoothstep(0.0, 0.04, vLifeRatio) * pow(clamp(1.0 - vLifeRatio, 0.0, 1.0), 0.92);

    // Kind 0 (sparks): vibrant glowing 4-point star flare + white-hot core + colored aura
    float starCore = exp(-r2 * 6.2);
    float starCross =
      exp(-(abs(p.x) * 6.5 + abs(p.y) * 1.8)) +
      exp(-(abs(p.y) * 6.5 + abs(p.x) * 1.8));
    float sparkShape = clamp(starCore * 1.25 + starCross * 0.55, 0.0, 1.65) * smoothstep(1.0, 0.35, r);

    // Kind 1 (turbo plasma): intense luminous plasma orb with vivid colored corona
    float plasmaOrb = (exp(-r2 * 3.4) * 1.22 + exp(-r2 * 11.0) * 0.85) * smoothstep(1.0, 0.22, r);

    // Kind 2 (flank speed glint): crisp elongated streak
    float streakShape = exp(-(p.x * p.x * 2.0 + p.y * p.y * 18.0)) * smoothstep(1.0, 0.25, r);

    // Kind 3 (nitro vortex ember): blazing filament spark with hot star flare & thermal cooling glow
    float rotX = p.x * 0.78 - p.y * 0.62;
    float rotY = p.x * 0.62 + p.y * 0.78;
    float emberCore =
      exp(-(rotX * rotX * 2.6 + rotY * rotY * 8.5)) * 1.55 +
      exp(-r2 * 3.4) * 0.85;
    float emberShape = clamp(emberCore, 0.0, 1.9) * smoothstep(1.0, 0.16, r);

    float wSpark = 1.0 - step(0.5, vKind);
    float wPlasma = step(0.5, vKind) * (1.0 - step(1.5, vKind));
    float wStreak = step(1.5, vKind) * (1.0 - step(2.5, vKind));
    float wEmber = step(2.5, vKind);

    float intensity = (
      sparkShape * wSpark +
      plasmaOrb * wPlasma +
      streakShape * wStreak +
      emberShape * wEmber
    ) * fade;

    // Dynamic thermal blackbody cooling for nitro vortex embers: white-hot -> nitro cyan -> glowing fiery orange cinder
    vec3 coolCinder = vec3(1.0, 0.44, 0.10);
    vec3 cooledBase = mix(vColor * 1.5, coolCinder, smoothstep(0.28, 0.82, vLifeRatio) * wEmber);
    vec3 hotColor = mix(cooledBase, vec3(1.0), clamp(exp(-r2 * 8.0) * (0.82 + 0.16 * wEmber), 0.0, 0.92));

    gl_FragColor = vec4(hotColor * intensity * 1.62, intensity);
  }
`;

const SMOKE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute vec3 aVelocity;
  attribute vec4 aParams; // x: spawnTime, y: life, z: baseSize, w: randomSeed
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vLifeRatio;
  varying float vSeed;

  void main() {
    float age = uTime - aParams.x;
    float life = max(aParams.y, 0.0001);
    float t = age / life;

    if (age < 0.0 || t >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vLifeRatio = 1.0;
      vColor = vec3(0.0);
      vSeed = 0.0;
      return;
    }

    vColor = aColor;
    vLifeRatio = t;
    vSeed = aParams.w;

    // Aerodynamic velocity damping + gentle warm tire-smoke lift
    float drag = (1.0 - exp(-3.4 * age)) / 3.4;
    vec3 worldPos = position + aVelocity * drag;
    worldPos.y += 0.68 * age + 0.16 * sin(age * 4.5 + aParams.w * 6.28318);

    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(1.2, -mvPos.z);
    float expand = mix(0.75, 2.55, pow(t, 0.72));
    float sizePx = aParams.z * expand * (290.0 / depth) * uPixelRatio;
    gl_PointSize = clamp(sizePx, 5.0, 82.0);
  }
`;

const SMOKE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vLifeRatio;
  varying float vSeed;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    // Rotate puff lobes uniquely per particle so billowing drift smoke feels organic
    float ang = vSeed * 6.28318 + vLifeRatio * 1.4;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

    // 3 soft overlapping radial lobes for a lightweight procedural volumetric cloud (zero textures)
    float l1 = exp(-dot(rp - vec2(0.18, 0.12), rp - vec2(0.18, 0.12)) * 3.5);
    float l2 = exp(-dot(rp - vec2(-0.20, 0.08), rp - vec2(-0.20, 0.08)) * 3.8);
    float l3 = exp(-dot(rp - vec2(0.02, -0.18), rp - vec2(0.02, -0.18)) * 3.4);
    float puff = clamp((l1 + l2 + l3) * 0.52, 0.0, 1.0) * smoothstep(1.0, 0.28, sqrt(r2));

    // Detect dark collision/engine soot via color luminance so billowing black smoke
    // stays dense & ominous over bright daylight sky/asphalt without altering white tire smoke
    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    float isDark = 1.0 - smoothstep(0.18, 0.36, luma);

    // Gentle top-down sunlit shading across the puff for 3D depth over asphalt
    float shade = 0.86 + 0.20 * clamp(-p.y * 0.5 + 0.5, 0.0, 1.0);
    float sootShade = 0.42 + 0.58 * clamp(-p.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 finalCol = mix(vColor * shade, vColor * sootShade, isDark);

    float env = smoothstep(0.0, 0.12, vLifeRatio) * pow(clamp(1.0 - vLifeRatio, 0.0, 1.0), mix(1.35, 1.08, isDark));
    float puffSolid = mix(puff, clamp(puff * 1.38, 0.0, 1.0), isDark);
    float alpha = puffSolid * env * mix(0.58, 0.92, isDark);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

interface GpuPoolBuffers {
  capacity: number;
  cursor: number;
  dirtyStart: number;
  dirtyCount: number;
  posArr: Float32Array;
  velArr: Float32Array;
  paramArr: Float32Array;
  colorArr: Float32Array;
  groundYArr?: Float32Array;
  posAttr: THREE.BufferAttribute;
  velAttr: THREE.BufferAttribute;
  paramAttr: THREE.BufferAttribute;
  colorAttr: THREE.BufferAttribute;
  groundYAttr?: THREE.BufferAttribute;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  points: THREE.Points;
}

function applyDirtyRangesToAttr(
  attr: THREE.BufferAttribute,
  ranges: DirtyRange[],
): void {
  attr.clearUpdateRanges();
  const stride = attr.itemSize;
  for (let i = 0; i < ranges.length; i++) {
    attr.addUpdateRange(ranges[i].offset * stride, ranges[i].count * stride);
  }
  attr.needsUpdate = true;
}

/**
 * Zero-GC, GPU-simulated particle engine for Apex Burnout Kart.
 * Replaces CPU per-frame InstancedMesh loops with two lightweight WebGL Point pools:
 *  1) Additive Sparks & Turbo Plasma (drift sparks, twin-exhaust embers, speed streaks, impacts)
 *  2) Alpha-blended Volumetric Drift Tire Smoke (soft sunlit billowing clouds)
 */
export class RacingVfxParticleSystem {
  public readonly maxSparks: number;
  public readonly maxSmoke: number;

  private readonly sparkPool: GpuPoolBuffers;
  private readonly smokePool: GpuPoolBuffers;
  private readonly scene: THREE.Scene | null;
  private readonly _color = new THREE.Color();
  private currentTime = 0;
  private smokeSeedCounter = 0;

  constructor(
    scene: THREE.Scene | null,
    initialPixelRatio = 1,
    maxSparks = 840,
    maxSmoke = 300,
  ) {
    this.scene = scene;
    this.maxSparks = maxSparks;
    this.maxSmoke = maxSmoke;

    this.sparkPool = this.createPool(maxSparks, true, initialPixelRatio);
    this.smokePool = this.createPool(maxSmoke, false, initialPixelRatio);

    if (this.scene) {
      this.scene.add(this.smokePool.points);
      this.scene.add(this.sparkPool.points);
    }
  }

  private createPool(
    capacity: number,
    isSparkPool: boolean,
    pixelRatio: number,
  ): GpuPoolBuffers {
    const posArr = new Float32Array(capacity * 3);
    const velArr = new Float32Array(capacity * 3);
    const paramArr = new Float32Array(capacity * 4);
    const colorArr = new Float32Array(capacity * 3);
    const groundYArr = isSparkPool ? new Float32Array(capacity) : undefined;

    // Mark all slots expired at boot (spawnTime = -999, life = 0.001)
    for (let i = 0; i < capacity; i++) {
      paramArr[i * 4] = -999;
      paramArr[i * 4 + 1] = 0.001;
    }

    const posAttr = new THREE.BufferAttribute(posArr, 3);
    const velAttr = new THREE.BufferAttribute(velArr, 3);
    const paramAttr = new THREE.BufferAttribute(paramArr, 4);
    const colorAttr = new THREE.BufferAttribute(colorArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    velAttr.setUsage(THREE.DynamicDrawUsage);
    paramAttr.setUsage(THREE.DynamicDrawUsage);
    colorAttr.setUsage(THREE.DynamicDrawUsage);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('aVelocity', velAttr);
    geometry.setAttribute('aParams', paramAttr);
    geometry.setAttribute('aColor', colorAttr);

    let groundYAttr: THREE.BufferAttribute | undefined;
    if (groundYArr) {
      groundYAttr = new THREE.BufferAttribute(groundYArr, 1);
      groundYAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aGroundY', groundYAttr);
    }

    const material = new THREE.ShaderMaterial({
      vertexShader: isSparkPool ? SPARK_VERT : SMOKE_VERT,
      fragmentShader: isSparkPool ? SPARK_FRAG : SMOKE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
      },
      transparent: true,
      depthWrite: false,
      blending: isSparkPool ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = isSparkPool ? 12 : 10;

    return {
      capacity,
      cursor: 0,
      dirtyStart: 0,
      dirtyCount: 0,
      posArr,
      velArr,
      paramArr,
      colorArr,
      groundYArr,
      posAttr,
      velAttr,
      paramAttr,
      colorAttr,
      groundYAttr,
      geometry,
      material,
      points,
    };
  }

  private markDirty(pool: GpuPoolBuffers, index: number): void {
    if (pool.dirtyCount === 0) {
      pool.dirtyStart = index;
      pool.dirtyCount = 1;
    } else if (pool.dirtyCount < pool.capacity) {
      pool.dirtyCount += 1;
    }
  }

  /**
   * Emits a single GPU-simulated spark, turbo plasma orb, flank speed streak, or nitro vortex ember.
   * kind: 0 = ballistic spark, 1 = turbo exhaust plasma, 2 = high-speed flank glint, 3 = helical vortex nitro ember.
   */
  public emitSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    size = 1.0,
    life = 0.4,
    groundY = y - 0.2,
    kind: 0 | 1 | 2 | 3 = 0,
  ): void {
    const pool = this.sparkPool;
    const idx = pool.cursor;
    pool.cursor = (idx + 1) % pool.capacity;

    const i3 = idx * 3;
    const i4 = idx * 4;
    pool.posArr[i3] = x;
    pool.posArr[i3 + 1] = y;
    pool.posArr[i3 + 2] = z;

    pool.velArr[i3] = vx;
    pool.velArr[i3 + 1] = vy;
    pool.velArr[i3 + 2] = vz;

    pool.paramArr[i4] = this.currentTime;
    pool.paramArr[i4 + 1] = Math.max(0.05, life);
    pool.paramArr[i4 + 2] = size;
    pool.paramArr[i4 + 3] = kind;

    this._color.setHex(colorHex);
    pool.colorArr[i3] = this._color.r;
    pool.colorArr[i3 + 1] = this._color.g;
    pool.colorArr[i3 + 2] = this._color.b;

    if (pool.groundYArr) {
      pool.groundYArr[idx] = groundY;
    }

    this.markDirty(pool, idx);
  }

  /**
   * Emits a single soft volumetric drift/braking tire smoke puff.
   */
  public emitSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex = 0xdbe2ea,
    size = 1.45,
    life = 0.62,
  ): void {
    const pool = this.smokePool;
    const idx = pool.cursor;
    pool.cursor = (idx + 1) % pool.capacity;

    const i3 = idx * 3;
    const i4 = idx * 4;
    pool.posArr[i3] = x;
    pool.posArr[i3 + 1] = y;
    pool.posArr[i3 + 2] = z;

    pool.velArr[i3] = vx;
    pool.velArr[i3 + 1] = vy;
    pool.velArr[i3 + 2] = vz;

    this.smokeSeedCounter = (this.smokeSeedCounter + 0.371) % 1;
    pool.paramArr[i4] = this.currentTime;
    pool.paramArr[i4 + 1] = Math.max(0.08, life);
    pool.paramArr[i4 + 2] = size;
    pool.paramArr[i4 + 3] = this.smokeSeedCounter;

    this._color.setHex(colorHex);
    pool.colorArr[i3] = this._color.r;
    pool.colorArr[i3 + 1] = this._color.g;
    pool.colorArr[i3 + 2] = this._color.b;

    this.markDirty(pool, idx);
  }

  /**
   * Emits an omnidirectional radial spark burst (takedowns, bumps, crystal smash, rocket start).
   */
  public emitBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    spreadSpeed: number,
    scale = 1.0,
    groundY = y - 0.5,
  ): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.65) * spreadSpeed;
      const vx = Math.cos(theta) * horiz;
      const vz = Math.sin(theta) * horiz;
      const vy = 2.4 + Math.random() * spreadSpeed * 0.55;
      const life = 0.24 + Math.random() * 0.34;
      this.emitSpark(
        x + (Math.random() - 0.5) * 0.5,
        y + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.5,
        vx,
        vy,
        vz,
        colorHex,
        scale * (0.85 + Math.random() * 0.7),
        life,
        groundY,
        0,
      );
    }
  }

  /**
   * Emits an explosive directed backfire / nitro ignition burst of swirling vortex embers
   * and incandescent plasma from a tailpipe along -forward.
   */
  public emitNitroBackfireBurst(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rgtX: number,
    rgtY: number,
    rgtZ: number,
    colorHex: number,
    groundY: number,
    count = 12,
    jetSpeed = 20,
  ): void {
    for (let i = 0; i < count; i++) {
      const spreadX = (Math.random() - 0.5) * 5.2;
      const spreadY = (Math.random() - 0.35) * 3.4;
      const speed = jetSpeed * (0.65 + Math.random() * 0.65);
      const isCore = i % 3 === 0;
      this.emitSpark(
        x + (Math.random() - 0.5) * 0.14,
        y + (Math.random() - 0.5) * 0.12,
        z + (Math.random() - 0.5) * 0.14,
        -fwdX * speed + rgtX * spreadX,
        -fwdY * speed + rgtY * spreadX + spreadY,
        -fwdZ * speed + rgtZ * spreadX,
        isCore ? 0xffffff : colorHex,
        isCore ? 1.55 : 1.05 + Math.random() * 0.6,
        0.22 + Math.random() * 0.24,
        groundY,
        isCore ? 1 : 3,
      );
    }
  }

  /**
   * Emits a high-energy metallic collision spark shower biased along the impact ricochet vector
   * (white-hot flash core, incandescent gold & fierce orange ballistic sparks that bounce off asphalt).
   */
  public emitCollisionSparkShower(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    groundY: number,
    count = 28,
    speed = 19,
  ): void {
    const palette = [0xffffff, 0xfef08a, 0xfacc15, 0xfb923c, 0xf97316];
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const spread = (0.35 + Math.random() * 0.95) * speed * 0.56;
      const bias = (0.45 + Math.random() * 0.88) * speed;
      const vx = dirX * bias + Math.cos(theta) * spread;
      const vz = dirZ * bias + Math.sin(theta) * spread;
      const vy = Math.max(1.6, dirY * bias + 2.4 + Math.random() * speed * 0.42);
      const isFlash = i < Math.max(3, Math.floor(count * 0.22));
      const colorHex = isFlash ? 0xffffff : palette[i % palette.length];
      this.emitSpark(
        x + (Math.random() - 0.5) * 0.42,
        y + (Math.random() - 0.2) * 0.32,
        z + (Math.random() - 0.5) * 0.42,
        vx,
        vy,
        vz,
        colorHex,
        isFlash ? 2.55 : 1.38 + Math.random() * 0.95,
        0.42 + Math.random() * 0.46,
        groundY,
        0,
      );
    }
  }

  /**
   * Emits a dense, low-billowing black/charcoal soot smoke cloud from severe collisions or damaged engines.
   */
  public emitCollisionBlackSmokeBurst(
    x: number,
    y: number,
    z: number,
    velX: number,
    velY: number,
    velZ: number,
    count = 12,
    scale = 2.1,
  ): void {
    const sootPalette = [0x090b0f, 0x11141b, 0x191d27, 0x222733];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const radial = 1.0 + Math.random() * 3.4;
      const vx = velX + Math.cos(ang) * radial;
      const vz = velZ + Math.sin(ang) * radial;
      const vy = velY * 0.45 + 0.65 + Math.random() * 1.45;
      const colorHex = sootPalette[i % sootPalette.length];
      this.emitSmoke(
        x + (Math.random() - 0.5) * 0.52,
        y + Math.random() * 0.28,
        z + (Math.random() - 0.5) * 0.52,
        vx,
        vy,
        vz,
        colorHex,
        scale * (0.85 + Math.random() * 0.60),
        0.82 + Math.random() * 0.52,
      );
    }
  }

  /**
   * Advances GPU clock uniform and uploads ONLY dirty ring-buffer segments.
   * Performs zero per-particle CPU iteration!
   */
  public update(timeSeconds: number, pixelRatio: number): void {
    this.currentTime = timeSeconds;
    this.flushPool(this.sparkPool, timeSeconds, pixelRatio);
    this.flushPool(this.smokePool, timeSeconds, pixelRatio);
  }

  private flushPool(pool: GpuPoolBuffers, timeSeconds: number, pixelRatio: number): void {
    pool.material.uniforms.uTime.value = timeSeconds;
    pool.material.uniforms.uPixelRatio.value = pixelRatio;

    if (pool.dirtyCount <= 0) return;

    const ranges = computeDirtyRanges(pool.dirtyStart, pool.dirtyCount, pool.capacity);
    applyDirtyRangesToAttr(pool.posAttr, ranges);
    applyDirtyRangesToAttr(pool.velAttr, ranges);
    applyDirtyRangesToAttr(pool.paramAttr, ranges);
    applyDirtyRangesToAttr(pool.colorAttr, ranges);
    if (pool.groundYAttr) {
      applyDirtyRangesToAttr(pool.groundYAttr, ranges);
    }
    pool.dirtyCount = 0;
  }

  /**
   * Immediately expires all active particles (called on track switch or race reset).
   */
  public clear(): void {
    for (const pool of [this.sparkPool, this.smokePool]) {
      for (let i = 0; i < pool.capacity; i++) {
        pool.paramArr[i * 4] = -999;
        pool.paramArr[i * 4 + 1] = 0.001;
      }
      pool.cursor = 0;
      pool.dirtyStart = 0;
      pool.dirtyCount = pool.capacity;
    }
  }

  /**
   * Read-only diagnostic snapshot for automated unit tests.
   */
  public getDebugBufferSnapshot(): {
    sparkCursor: number;
    sparkDirtyCount: number;
    smokeCursor: number;
    smokeDirtyCount: number;
    sparkParams: Float32Array;
    smokeParams: Float32Array;
  } {
    return {
      sparkCursor: this.sparkPool.cursor,
      sparkDirtyCount: this.sparkPool.dirtyCount,
      smokeCursor: this.smokePool.cursor,
      smokeDirtyCount: this.smokePool.dirtyCount,
      sparkParams: this.sparkPool.paramArr,
      smokeParams: this.smokePool.paramArr,
    };
  }

  public dispose(): void {
    for (const pool of [this.sparkPool, this.smokePool]) {
      if (this.scene) {
        this.scene.remove(pool.points);
      }
      pool.geometry.dispose();
      pool.material.dispose();
    }
  }
}
