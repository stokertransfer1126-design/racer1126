import * as THREE from 'three';
import { DriftTier } from './types';

export interface TurboFlameInput {
  isBoosting: boolean;
  miniTurboTimer: number;
  overdriveTimer: number;
  shiftKickTimer: number;
  isDrifting: boolean;
  driftTier: DriftTier;
  turboSpool: number;
  speed: number;
}

export interface TurboFlameVisuals {
  active: boolean;
  intensity: number;
  lengthScale: number;
  radiusScale: number;
  coreHex: number;
  outerHex: number;
  pulseSpeed: number;
}

export interface HeatDistortionInput {
  isBoosting: boolean;
  miniTurboTimer: number;
  overdriveTimer: number;
  shiftKickTimer: number;
  isDrifting: boolean;
  driftTier: DriftTier;
  turboSpool: number;
  rpm: number;
  speed: number;
}

export interface HeatDistortionVisuals {
  active: boolean;
  strength: number;
  shimmerSpeed: number;
  lengthScale: number;
  radiusScale: number;
  tintHex: number;
  tintAmount: number;
  pipeGlow: number;
}

export interface UnderglowInput {
  isBoosting: boolean;
  miniTurboTimer: number;
  overdriveTimer: number;
  isDrifting: boolean;
  driftTier: DriftTier;
  airborne: boolean;
  speed: number;
}

export interface UnderglowVisuals {
  active: boolean;
  hex: number;
  intensity: number;
  pulseSpeed: number;
  flowSpeed: number;
}

/**
 * Pure HSL -> 24-bit RGB hex converter (keeps visual state resolvers decoupled from Three.js).
 */
export function hslToHex(hNorm: number, s: number, l: number): number {
  const h = ((hNorm % 1) + 1) % 1;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = l - c * 0.5;
  let r = 0;
  let g = 0;
  let b = 0;
  const sector = Math.floor(h * 6);
  if (sector === 0) {
    r = c;
    g = x;
  } else if (sector === 1) {
    r = x;
    g = c;
  } else if (sector === 2) {
    g = c;
    b = x;
  } else if (sector === 3) {
    g = x;
    b = c;
  } else if (sector === 4) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const ri = Math.max(0, Math.min(255, Math.round((r + m) * 255)));
  const gi = Math.max(0, Math.min(255, Math.round((g + m) * 255)));
  const bi = Math.max(0, Math.min(255, Math.round((b + m) * 255)));
  return (ri << 16) | (gi << 8) | bi;
}

/**
 * Canonical color mapping for Mario Kart drift tiers (Blue -> Orange -> Violet).
 */
export function resolveDriftSparkColor(driftTier: DriftTier): number {
  if (driftTier === 3) return 0xc084fc;
  if (driftTier === 2) return 0xf97316;
  if (driftTier === 1) return 0x38bdf8;
  return 0xfef08a;
}

/**
 * Pure deterministic visual resolver for multi-exhaust afterburner shaders.
 * Returns `active: false` when idle so the renderer skips idle flame draw calls.
 */
export function resolveTurboFlameVisuals(input: TurboFlameInput): TurboFlameVisuals {
  const spool = Math.max(0, Math.min(1, input.turboSpool));

  if (input.overdriveTimer > 0) {
    return {
      active: true,
      intensity: 1.55,
      lengthScale: 1.78 + spool * 0.28,
      radiusScale: 1.28,
      coreHex: 0xffffff,
      outerHex: 0xfacc15,
      pulseSpeed: 32,
    };
  }

  if (input.isBoosting) {
    return {
      active: true,
      intensity: 1.44,
      lengthScale: 1.62 + spool * 0.36,
      radiusScale: 1.22,
      coreHex: 0xf0f9ff,
      outerHex: 0x0ea5e9,
      pulseSpeed: 28,
    };
  }

  if (input.miniTurboTimer > 0) {
    return {
      active: true,
      intensity: 1.28,
      lengthScale: 1.42 + Math.min(0.32, input.miniTurboTimer * 0.24),
      radiusScale: 1.14,
      coreHex: 0xfef9c3,
      outerHex: 0xf97316,
      pulseSpeed: 24,
    };
  }

  if (input.shiftKickTimer > 0) {
    return {
      active: true,
      intensity: 1.10,
      lengthScale: 1.04,
      radiusScale: 1.02,
      coreHex: 0xfff7ed,
      outerHex: 0xfb923c,
      pulseSpeed: 34,
    };
  }

  if (input.isDrifting && input.driftTier > 0) {
    const outerHex = resolveDriftSparkColor(input.driftTier);
    const coreHex =
      input.driftTier === 3 ? 0xf5d0fe : input.driftTier === 2 ? 0xfef08a : 0xe0f2fe;
    return {
      active: true,
      intensity: 0.62 + input.driftTier * 0.20,
      lengthScale: 0.64 + input.driftTier * 0.24,
      radiusScale: 0.82 + input.driftTier * 0.08,
      coreHex,
      outerHex,
      pulseSpeed: 15 + input.driftTier * 3.8,
    };
  }

  return {
    active: false,
    intensity: 0,
    lengthScale: 0,
    radiusScale: 0,
    coreHex: 0x38bdf8,
    outerHex: 0x0ea5e9,
    pulseSpeed: 12,
  };
}

/**
 * Pure deterministic visual resolver for screen-space exhaust heat distortion
 * and incandescent tailpipe interior glow.
 * Active gently at high RPM/speed (hot exhaust mirage) and surges intensely under Nitro/Mini-Turbo/Overdrive.
 */
export function resolveHeatDistortionVisuals(input: HeatDistortionInput): HeatDistortionVisuals {
  const spool = Math.max(0, Math.min(1, input.turboSpool));
  const rpm = Math.max(0, Math.min(1, input.rpm));

  if (input.overdriveTimer > 0) {
    return {
      active: true,
      strength: 1.45,
      shimmerSpeed: 24,
      lengthScale: 2.05 + spool * 0.25,
      radiusScale: 1.38,
      tintHex: 0xfef08a,
      tintAmount: 0.26,
      pipeGlow: 1.0,
    };
  }

  if (input.isBoosting) {
    return {
      active: true,
      strength: 1.45 + spool * 0.25,
      shimmerSpeed: 23,
      lengthScale: 1.95 + spool * 0.35,
      radiusScale: 1.42,
      tintHex: 0x38bdf8,
      tintAmount: 0.28,
      pipeGlow: 0.98,
    };
  }

  if (input.miniTurboTimer > 0) {
    return {
      active: true,
      strength: 1.08,
      shimmerSpeed: 18.5,
      lengthScale: 1.62 + Math.min(0.28, input.miniTurboTimer * 0.22),
      radiusScale: 1.24,
      tintHex: 0xfb923c,
      tintAmount: 0.20,
      pipeGlow: 0.88,
    };
  }

  if (input.shiftKickTimer > 0) {
    return {
      active: true,
      strength: 0.92,
      shimmerSpeed: 22,
      lengthScale: 1.32,
      radiusScale: 1.15,
      tintHex: 0xf97316,
      tintAmount: 0.16,
      pipeGlow: 0.78,
    };
  }

  if (input.isDrifting && input.driftTier > 0) {
    return {
      active: true,
      strength: 0.56 + input.driftTier * 0.14,
      shimmerSpeed: 13 + input.driftTier * 2.2,
      lengthScale: 1.05 + input.driftTier * 0.18,
      radiusScale: 1.05 + input.driftTier * 0.06,
      tintHex: resolveDriftSparkColor(input.driftTier),
      tintAmount: 0.11,
      pipeGlow: 0.45 + input.driftTier * 0.14,
    };
  }

  // Pure transparent hot-air exhaust mirage while cruising at high RPM or fast throttle
  if (rpm > 0.52 || input.speed > 18) {
    const heatNorm = Math.max((rpm - 0.52) / 0.48, Math.min(1, (input.speed - 18) / 40));
    return {
      active: true,
      strength: 0.24 + heatNorm * 0.24,
      shimmerSpeed: 8.5 + heatNorm * 5.0,
      lengthScale: 0.78 + heatNorm * 0.34,
      radiusScale: 0.90 + heatNorm * 0.12,
      tintHex: 0xffedd5,
      tintAmount: 0.0,
      pipeGlow: 0.12 + heatNorm * 0.26,
    };
  }

  return {
    active: false,
    strength: 0,
    shimmerSpeed: 6,
    lengthScale: 0,
    radiusScale: 0,
    tintHex: 0x38bdf8,
    tintAmount: 0,
    pipeGlow: 0,
  };
}

/**
 * Pure deterministic resolver for the animated ground underglow shader.
 */
export function resolveUnderglowVisuals(
  input: UnderglowInput,
  worldTime: number,
): UnderglowVisuals {
  if (input.airborne) {
    return { active: false, hex: 0x38bdf8, intensity: 0, pulseSpeed: 0, flowSpeed: 0 };
  }

  if (input.overdriveTimer > 0) {
    return {
      active: true,
      hex: hslToHex((worldTime * 2.1) % 1, 0.95, 0.58),
      intensity: 0.94,
      pulseSpeed: 10,
      flowSpeed: 16,
    };
  }

  if (input.isBoosting) {
    return {
      active: true,
      hex: 0x38bdf8,
      intensity: 0.88,
      pulseSpeed: 9,
      flowSpeed: 15,
    };
  }

  if (input.miniTurboTimer > 0) {
    return {
      active: true,
      hex: 0xf59e0b,
      intensity: 0.78,
      pulseSpeed: 8,
      flowSpeed: 13,
    };
  }

  if (input.isDrifting && input.driftTier > 0) {
    return {
      active: true,
      hex: resolveDriftSparkColor(input.driftTier),
      intensity: 0.44 + input.driftTier * 0.14,
      pulseSpeed: 5 + input.driftTier * 1.8,
      flowSpeed: 7 + input.driftTier * 2.2,
    };
  }

  return { active: false, hex: 0x38bdf8, intensity: 0, pulseSpeed: 0, flowSpeed: 0 };
}

// ============================================================================
// Shared VFX Geometries (allocated once, reused across all karts/shockwaves)
// ============================================================================

let sharedFlameGeo: THREE.BufferGeometry | null = null;
let sharedHeatPlumeGeo: THREE.BufferGeometry | null = null;
let sharedUnderglowGeo: THREE.BufferGeometry | null = null;
let sharedShockwaveGeo: THREE.BufferGeometry | null = null;

/**
 * Shared open-ended tapered afterburner cone.
 * Oriented along -Z: uv.y = 0 sits at the exhaust nozzle (z = 0), uv.y = 1 at the tip (z = -1.64).
 */
export function getSharedFlameGeometry(): THREE.BufferGeometry {
  if (!sharedFlameGeo) {
    const geo = new THREE.CylinderGeometry(0.014, 0.18, 1.64, 14, 8, true);
    geo.rotateX(-Math.PI * 0.5);
    geo.translate(0, 0, -0.82);
    sharedFlameGeo = geo;
  }
  return sharedFlameGeo;
}

/**
 * Shared volumetric expanding exhaust heat-haze plume cone.
 * Starts tight around the tailpipe (radius 0.19) and billows outward (radius 0.56)
 * across 2.45m behind the vehicle for dramatic turbulent air refraction.
 */
export function getSharedHeatPlumeGeometry(): THREE.BufferGeometry {
  if (!sharedHeatPlumeGeo) {
    const geo = new THREE.CylinderGeometry(0.84, 0.24, 3.35, 16, 10, true);
    geo.rotateX(-Math.PI * 0.5);
    geo.translate(0, 0, -1.65);
    sharedHeatPlumeGeo = geo;
  }
  return sharedHeatPlumeGeo;
}

/**
 * Shared flat ground halo quad for analytical underglow shader.
 */
export function getSharedUnderglowGeometry(): THREE.BufferGeometry {
  if (!sharedUnderglowGeo) {
    const geo = new THREE.PlaneGeometry(3.6, 5.4);
    geo.rotateX(-Math.PI * 0.5);
    sharedUnderglowGeo = geo;
  }
  return sharedUnderglowGeo;
}

/**
 * Shared 2-triangle quad for analytical expanding shockwave rings.
 */
export function getSharedShockwaveGeometry(): THREE.BufferGeometry {
  if (!sharedShockwaveGeo) {
    const geo = new THREE.PlaneGeometry(2.6, 2.6);
    geo.rotateX(-Math.PI * 0.5);
    sharedShockwaveGeo = geo;
  }
  return sharedShockwaveGeo;
}

// ============================================================================
// Optimized Branchless GLSL ShaderMaterials
// ============================================================================

const TURBO_FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulseSpeed;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Supersonic pressure-node bulge + high-frequency exhaust flutter
    float tipWeight = uv.y * uv.y;
    float wave = sin(uv.y * 18.0 - uTime * uPulseSpeed) * 0.052 * uv.y;
    float swell = 1.0 + wave + sin(uTime * uPulseSpeed * 0.75) * 0.07 * tipWeight;
    pos.xy *= swell;

    // Slight tip whip along Z for live combustion roar
    pos.z *= 1.0 + sin(uTime * uPulseSpeed * 1.45 + uv.x * 6.28318) * 0.08 * uv.y;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TURBO_FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uPulseSpeed;
  uniform vec3 uCoreColor;
  uniform vec3 uOuterColor;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    // Volumetric Fresnel edge feathering
    float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float fresnel = smoothstep(0.06, 0.55, ndv);

    // Crisp nozzle ignition -> soft aerodynamic taper
    float nozzleFade = smoothstep(0.0, 0.06, vUv.y);
    float tailFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.28);

    // Sharp Mach shock-diamond pressure rings pulsing rapidly down the jet
    float machWave = 0.5 + 0.5 * sin(vUv.y * 26.0 - uTime * uPulseSpeed * 1.35);
    float machDiamonds = pow(machWave, 3.8) * (1.0 - vUv.y * 0.52);

    // Turbulent helical plasma streaks
    float streakA = sin(vUv.x * 25.1327 + vUv.y * 10.0 - uTime * uPulseSpeed * 0.9);
    float streakB = sin(vUv.x * 12.5663 - vUv.y * 14.0 - uTime * uPulseSpeed * 1.2);
    float streak = 0.80 + 0.20 * (streakA * 0.6 + streakB * 0.4);

    float coreMask = clamp(pow(ndv, 1.35) * (1.0 - vUv.y * 0.40) + machDiamonds * 0.72, 0.0, 1.0);
    vec3 color = mix(uOuterColor, uCoreColor, coreMask);
    color += uCoreColor * (machDiamonds * 0.68);

    float alpha = fresnel * nozzleFade * tailFade * streak * clamp(uIntensity, 0.0, 1.65);
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

export function createTurboFlameShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: TURBO_FLAME_VERT,
    fragmentShader: TURBO_FLAME_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uPulseSpeed: { value: 24 },
      uCoreColor: { value: new THREE.Color(0xf0f9ff) },
      uOuterColor: { value: new THREE.Color(0x0ea5e9) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// ============================================================================
// Screen-Space Refractive Exhaust Heat-Distortion Shader (FramebufferTexture)
// ============================================================================

const HEAT_DISTORTION_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uShimmerSpeed;
  uniform float uStrength;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Rising turbulent convection sway + jet expansion wobble
    float plumeT = uv.y;
    float sway = sin(plumeT * 10.0 - uTime * uShimmerSpeed) * 0.075 * plumeT * uStrength;
    pos.x += sway;
    pos.y += plumeT * plumeT * (0.24 + 0.06 * cos(uTime * uShimmerSpeed * 0.8 + uv.x * 6.28318));

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const HEAT_DISTORTION_FRAG = /* glsl */ `
  uniform sampler2D uSceneColor;
  uniform float uHasSceneTex;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uStrength;
  uniform float uShimmerSpeed;
  uniform vec3 uTintColor;
  uniform float uTintAmount;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  // Lightweight 2D procedural value noise for organic turbulent heat waves
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float fresnel = smoothstep(0.06, 0.52, ndv);

    // Smooth axial fade that stays strong well past the afterburner flames into the turbulent wake
    float nozzleFade = smoothstep(0.0, 0.10, vUv.y);
    float tailFade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 0.92);
    float mask = fresnel * nozzleFade * tailFade;
    if (mask < 0.008) discard;

    // Two-octave turbulent thermal convection waves + supersonic exhaust shock ripples
    vec2 flowUv1 = vec2(vUv.x * 7.5 + sin(vUv.y * 6.0 - uTime * 4.2) * 0.42, vUv.y * 6.5 - uTime * uShimmerSpeed * 0.48);
    vec2 flowUv2 = vec2(vUv.x * 15.0 - uTime * 2.6, vUv.y * 13.5 - uTime * uShimmerSpeed * 0.82);
    float n1 = valueNoise(flowUv1) - 0.5;
    float n2 = valueNoise(flowUv2) - 0.5;
    float shockBand = sin(vUv.y * 32.0 - uTime * uShimmerSpeed * 1.55);
    float rippleX = n1 * 0.78 + n2 * 0.44 + shockBand * 0.36;
    float rippleY = (valueNoise(flowUv1 + vec2(4.7, 2.3)) - 0.5) * 0.85 + cos(vUv.y * 24.0 - uTime * uShimmerSpeed * 1.2) * 0.32;

    // Screen-space UV refraction offset with refined photorealistic optical thermal dispersion
    vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    float dispScale = 0.026 * uStrength * mask;
    vec2 refractOffset = vec2(rippleX, rippleY * 1.18) * dispScale;

    if (uHasSceneTex > 0.5) {
      vec2 uvR = clamp(screenUv + refractOffset * 1.10, vec2(0.002), vec2(0.998));
      vec2 uvG = clamp(screenUv + refractOffset, vec2(0.002), vec2(0.998));
      vec2 uvB = clamp(screenUv + refractOffset * 0.90, vec2(0.002), vec2(0.998));

      vec3 refracted = vec3(
        texture2D(uSceneColor, uvR).r,
        texture2D(uSceneColor, uvG).g,
        texture2D(uSceneColor, uvB).b
      );

      // Luminous thermal wave mirage caustics along refraction crests (only during active boost/nitro!)
      float waveCrest = smoothstep(0.22, 0.68, abs(rippleX) + abs(rippleY) * 0.6) * mask;
      vec3 finalColor = refracted + uTintColor * (waveCrest * uTintAmount * 1.15);
      float alpha = clamp(mask * 0.94, 0.0, 1.0);
      gl_FragColor = vec4(finalColor, alpha);
    } else {
      float shimmer = (0.35 + 0.65 * abs(rippleX + rippleY)) * mask * clamp(uStrength, 0.0, 1.4);
      gl_FragColor = vec4(uTintColor, shimmer * 0.18);
    }
  }
`;

export function createHeatDistortionShaderMaterial(
  sceneColorTex: THREE.Texture | null = null,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: HEAT_DISTORTION_VERT,
    fragmentShader: HEAT_DISTORTION_FRAG,
    uniforms: {
      uSceneColor: { value: sceneColorTex },
      uHasSceneTex: { value: sceneColorTex ? 1.0 : 0.0 },
      uResolution: { value: new THREE.Vector2(1440, 900) },
      uTime: { value: 0 },
      uStrength: { value: 0.6 },
      uShimmerSpeed: { value: 14 },
      uTintColor: { value: new THREE.Color(0x38bdf8) },
      uTintAmount: { value: 0.18 },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const UNDERGLOW_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const UNDERGLOW_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPulseSpeed;
  uniform float uFlowSpeed;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r2 = dot(p, p);

    // Smooth elliptical plasma falloff with guaranteed zero edge clipping at quad border
    float edgeMask = smoothstep(1.0, 0.22, r2);
    float coreHalo = exp(-r2 * 2.15) * 0.95;

    // Directional energy ripples sweeping backward beneath the chassis
    float flowWave = 0.85 + 0.15 * sin(p.y * 12.0 + uTime * uFlowSpeed);
    float pulse = 0.92 + 0.08 * sin(uTime * uPulseSpeed);

    // Brighter neon rim glow framing the vehicle silhouette on the asphalt
    float rimRing = exp(-abs(sqrt(r2) - 0.50) * 6.5) * 0.65;

    float alpha = clamp((coreHalo + rimRing) * edgeMask * flowWave * pulse * uIntensity * 1.18, 0.0, 1.0);
    vec3 col = mix(uColor * 1.25, vec3(1.0), clamp(coreHalo * 0.28 + rimRing * 0.32, 0.0, 0.55));
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

export function createUnderglowShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: UNDERGLOW_VERT,
    fragmentShader: UNDERGLOW_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
      uIntensity: { value: 0 },
      uPulseSpeed: { value: 8 },
      uFlowSpeed: { value: 12 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}

const SHOCKWAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHOCKWAVE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);

    float ringRadius = mix(0.18, 0.88, uProgress);
    float bandWidth = mix(0.15, 0.07, uProgress);
    float primaryRing = exp(-pow((r - ringRadius) / bandWidth, 2.0));

    // Secondary trailing plasma harmonic ring
    float trailRadius = max(0.05, ringRadius - 0.14);
    float secondaryRing = exp(-pow((r - trailRadius) / (bandWidth * 1.35), 2.0)) * 0.42;

    float edgeFade = smoothstep(1.0, 0.82, r);
    float fadeOut = pow(clamp(1.0 - uProgress, 0.0, 1.0), 1.25);

    float strength = (primaryRing + secondaryRing) * edgeFade * fadeOut * uOpacity;
    vec3 col = mix(uColor, vec3(1.0), primaryRing * 0.55);
    gl_FragColor = vec4(col * strength, strength);
  }
`;

export function createShockwaveShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SHOCKWAVE_VERT,
    fragmentShader: SHOCKWAVE_FRAG,
    uniforms: {
      uColor: { value: new THREE.Color(0x38bdf8) },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
