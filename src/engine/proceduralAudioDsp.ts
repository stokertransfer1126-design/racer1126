import { VehicleArchetypeId } from './vehicleCatalog';

export type ForcedInductionType = 'na' | 'turbo' | 'supercharger' | 'hybrid_turbo';

export interface EngineAcousticProfile {
  archetype: VehicleArchetypeId;
  engineLabel: string;
  cylinders: number;
  idleFreqHz: number;
  redlineFreqHz: number;
  harmonic2Ratio: number;
  harmonic3Ratio: number;
  subBoomGain: number;
  saturationDrive: number;
  intakeResonanceHz: number;
  inductionType: ForcedInductionType;
  inductionPitchBaseHz: number;
  inductionPitchSpanHz: number;
  inductionGain: number;
  overrunCrackleIntensity: number;
  brakeSquealFreqHz: number;
}

export interface ProceduralAudioInput {
  speedKmh: number;
  rpm: number; // 0..1
  gear: number; // 1..6
  throttle: number; // 0..1
  brake: number; // 0..1
  longitudinalAccel: number; // m/s^2 (+ accelerating, - braking)
  isBoosting: boolean;
  isDrifting: boolean;
  tireSlip: number; // 0..1
  turboSpool: number; // 0..1
  timeSec: number;
  archetype?: VehicleArchetypeId;
}

export interface ProceduralAudioFrame {
  // 1. Multi-harmonic Engine Roar (Rugido de Motor)
  coreFreqHz: number;
  subFreqHz: number;
  overtoneFreqHz: number;
  engineFilterHz: number;
  engineFilterQ: number;
  exhaustDrive: number;
  engineGain: number;
  subGain: number;
  overtoneGain: number;
  revLimiterCut: number; // 0..1 pulse near redline

  // 2. Acceleration Surge & Forced Induction (Aceleración)
  accelLoad: number; // 0..1
  intakeFreqHz: number;
  intakeGain: number;
  inductionFreqHz: number;
  inductionGain: number;

  // 3. Braking & Tire Dynamics (Frenada)
  brakeIntensity: number; // 0..1
  absPulse: number; // 0..1 (14Hz hydraulic modulation under heavy braking)
  brakeSquealFreqHz: number;
  brakeSquealGain: number;
  brakeGrindFreqHz: number;
  brakeGrindGain: number;
  tireScreechFreqHz: number;
  tireScreechGain: number;
  overrunBurbleLevel: number; // 0..1 exhaust pops on decel / lift-off
}

export const ENGINE_ACOUSTIC_PROFILES: Record<VehicleArchetypeId, EngineAcousticProfile> = {
  porsche_911_gt3rs: {
    archetype: 'porsche_911_gt3rs',
    engineLabel: 'Boxer Flat-6 4.0L · 9,000 RPM',
    cylinders: 6,
    idleFreqHz: 56,
    redlineFreqHz: 248,
    harmonic2Ratio: 1.5,
    harmonic3Ratio: 3.0,
    subBoomGain: 0.42,
    saturationDrive: 2.35,
    intakeResonanceHz: 940,
    inductionType: 'na',
    inductionPitchBaseHz: 540,
    inductionPitchSpanHz: 580,
    inductionGain: 0.018,
    overrunCrackleIntensity: 0.72,
    brakeSquealFreqHz: 3180,
  },
  ferrari_sf90_xx: {
    archetype: 'ferrari_sf90_xx',
    engineLabel: 'V8 Biturbo Plano + E-Drive',
    cylinders: 8,
    idleFreqHz: 60,
    redlineFreqHz: 262,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 4.0,
    subBoomGain: 0.38,
    saturationDrive: 2.55,
    intakeResonanceHz: 1120,
    inductionType: 'hybrid_turbo',
    inductionPitchBaseHz: 780,
    inductionPitchSpanHz: 1080,
    inductionGain: 0.044,
    overrunCrackleIntensity: 0.85,
    brakeSquealFreqHz: 3340,
  },
  nissan_gtr_nismo: {
    archetype: 'nissan_gtr_nismo',
    engineLabel: 'V6 Biturbo VR38DETT',
    cylinders: 6,
    idleFreqHz: 50,
    redlineFreqHz: 214,
    harmonic2Ratio: 1.5,
    harmonic3Ratio: 2.5,
    subBoomGain: 0.56,
    saturationDrive: 2.8,
    intakeResonanceHz: 780,
    inductionType: 'turbo',
    inductionPitchBaseHz: 680,
    inductionPitchSpanHz: 1160,
    inductionGain: 0.052,
    overrunCrackleIntensity: 0.78,
    brakeSquealFreqHz: 2890,
  },
  lamborghini_revuelto: {
    archetype: 'lamborghini_revuelto',
    engineLabel: 'V12 Atmosférico 6.5L',
    cylinders: 12,
    idleFreqHz: 66,
    redlineFreqHz: 295,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 3.0,
    subBoomGain: 0.36,
    saturationDrive: 2.45,
    intakeResonanceHz: 1260,
    inductionType: 'na',
    inductionPitchBaseHz: 640,
    inductionPitchSpanHz: 740,
    inductionGain: 0.024,
    overrunCrackleIntensity: 0.92,
    brakeSquealFreqHz: 3420,
  },
  mclaren_765lt: {
    archetype: 'mclaren_765lt',
    engineLabel: 'V8 Biturbo Titanio 4.0L',
    cylinders: 8,
    idleFreqHz: 58,
    redlineFreqHz: 252,
    harmonic2Ratio: 2.0,
    harmonic3Ratio: 3.5,
    subBoomGain: 0.44,
    saturationDrive: 2.7,
    intakeResonanceHz: 1050,
    inductionType: 'turbo',
    inductionPitchBaseHz: 720,
    inductionPitchSpanHz: 1220,
    inductionGain: 0.05,
    overrunCrackleIntensity: 0.95,
    brakeSquealFreqHz: 3260,
  },
  ford_mustang_gtd: {
    archetype: 'ford_mustang_gtd',
    engineLabel: 'V8 Supercharged 5.2L Cross-Plane',
    cylinders: 8,
    idleFreqHz: 44,
    redlineFreqHz: 196,
    harmonic2Ratio: 1.25,
    harmonic3Ratio: 2.0,
    subBoomGain: 0.72,
    saturationDrive: 3.15,
    intakeResonanceHz: 690,
    inductionType: 'supercharger',
    inductionPitchBaseHz: 860,
    inductionPitchSpanHz: 1450,
    inductionGain: 0.058,
    overrunCrackleIntensity: 0.88,
    brakeSquealFreqHz: 2740,
  },
};

export function getEngineAcousticProfile(
  archetype: VehicleArchetypeId = 'porsche_911_gt3rs',
): EngineAcousticProfile {
  return ENGINE_ACOUSTIC_PROFILES[archetype] ?? ENGINE_ACOUSTIC_PROFILES.porsche_911_gt3rs;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Generates a smooth nonlinear tanh saturation curve for Web Audio WaveShaperNode
 * to emulate real exhaust manifold harmonic distortion and chest-thumping engine roar.
 */
export function createExhaustSaturationCurve(drive = 2.5, samples = 256): Float32Array {
  const curve = new Float32Array(samples);
  const k = Math.max(0.5, drive);
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight asymmetric even-harmonic warmth characteristic of combustion exhausts
    curve[i] = Math.tanh((x + 0.08 * x * x) * k) / norm;
  }
  return curve;
}

/**
 * Pure deterministic procedural audio synthesizer frame calculator.
 * Shared mathematically with ProceduralAudioSynth.cs in the C# Hybrid Engine.
 */
export function computeProceduralAudioFrame(input: ProceduralAudioInput): ProceduralAudioFrame {
  const profile = getEngineAcousticProfile(input.archetype);
  const speedKmh = Math.max(0, input.speedKmh);
  const normSpeed = clamp(speedKmh / 220, 0, 1.5);
  const rpm = clamp(input.rpm, 0.12, 1.0);
  const gear = clamp(Math.round(input.gear), 1, 6);
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const tireSlip = clamp(input.tireSlip, 0, 1);
  const spool = clamp(input.turboSpool, 0, 1);
  const boostFlag = input.isBoosting ? 1 : 0;
  const driftFlag = input.isDrifting ? 1 : 0;

  // 1. MULTI-HARMONIC ENGINE ROAR (Rugido de Motor)
  // Subtle organic idle cam lope when stationary / low RPM
  const idleFactor = clamp((0.32 - rpm) / 0.2, 0, 1);
  const camLope = idleFactor * Math.sin(input.timeSec * 38.0) * 3.8;

  // Soft redline rev-limiter rhythmic cut when rpm >= 0.965 under load
  const atRedline = rpm > 0.965 && (throttle > 0.5 || boostFlag > 0);
  const revLimiterCut = atRedline ? (Math.sin(input.timeSec * 88.0) > 0.2 ? 0.35 : 0) : 0;

  // Core firing frequency tracks RPM exponentially + subtle gear load tension + boost surge
  const rpmCurve = Math.pow(rpm, 1.18);
  const coreFreqHz =
    profile.idleFreqHz +
    rpmCurve * (profile.redlineFreqHz - profile.idleFreqHz) +
    (gear - 1) * 6.5 +
    boostFlag * 28 +
    driftFlag * 10 +
    camLope;

  const subFreqHz = Math.max(24, coreFreqHz * 0.5);
  const overtoneFreqHz = coreFreqHz * profile.harmonic2Ratio;

  // Positive longitudinal acceleration swell (0..1) drives intake roar & exhaust resonance opening
  const accelSurge = clamp(input.longitudinalAccel / 32.0, 0, 1);
  const accelLoad = clamp(throttle * 0.58 + accelSurge * 0.42 + boostFlag * 0.35, 0, 1);

  // Exhaust lowpass filter opens wide under acceleration & Nitro, tightens smoothly during coasting
  const engineFilterHz = clamp(
    240 +
      rpm * 860 +
      accelLoad * 720 +
      boostFlag * 640 +
      driftFlag * 260 -
      revLimiterCut * 480,
    200,
    3200,
  );
  const engineFilterQ = 1.6 + accelLoad * 1.9 + boostFlag * 0.9;
  const exhaustDrive = profile.saturationDrive * (0.72 + accelLoad * 0.52 + boostFlag * 0.32);

  const limiterAtten = 1 - revLimiterCut * 0.55;
  const engineGain =
    (0.068 + normSpeed * 0.042 + rpm * 0.048 + accelLoad * 0.055 + boostFlag * 0.04) *
    limiterAtten;
  const subGain = engineGain * profile.subBoomGain * (0.75 + accelLoad * 0.55);
  const overtoneGain =
    engineGain * (0.28 + rpm * 0.42 + accelLoad * 0.3) * (profile.cylinders >= 10 ? 1.18 : 1.0);

  // 2. ACCELERATION INTAKE AIR-RUSH & FORCED INDUCTION (Turbo / Supercharger)
  const intakeFreqHz = profile.intakeResonanceHz + rpm * 740 + accelLoad * 420;
  const intakeGain =
    accelLoad > 0.14
      ? clamp((accelLoad - 0.14) * (0.048 + rpm * 0.052 + boostFlag * 0.04), 0.0001, 0.14)
      : 0.0001;

  // Supercharger tracks RPM directly; Turbo tracks spool + RPM + boost
  const inductionDrive =
    profile.inductionType === 'supercharger'
      ? clamp(rpm * 0.65 + accelLoad * 0.45 + boostFlag * 0.25, 0, 1.2)
      : clamp(spool * 0.78 + boostFlag * 0.42 + accelSurge * 0.18, 0, 1.25);
  const inductionFreqHz =
    profile.inductionPitchBaseHz +
    inductionDrive * profile.inductionPitchSpanHz +
    rpm * 240 +
    boostFlag * 340;
  const inductionGain =
    inductionDrive > 0.22
      ? clamp((inductionDrive - 0.22) * profile.inductionGain * (1 + boostFlag * 0.65), 0.0001, 0.095)
      : 0.0001;

  // 3. BRAKING, ABS LOCKUP & DUAL-BAND TIRE DYNAMICS (Frenada)
  const decelForce = clamp(-input.longitudinalAccel / 45.0, 0, 1);
  const speedBrakeWindow = clamp((speedKmh - 8) / 45, 0, 1);
  const brakeIntensity = clamp(
    brake * speedBrakeWindow * (0.58 + decelForce * 0.42),
    0,
    1,
  );

  // 14 Hz ABS hydraulic modulation active under hard braking at speed
  const absActive = brakeIntensity > 0.42 && speedKmh > 38;
  const absPulse = absActive ? 0.5 + 0.5 * Math.sin(input.timeSec * Math.PI * 2 * 14.0) : 0;

  // Carbon-ceramic brake disc squeal (sharp resonant metallic whistle that sweeps down subtly as wheels slow)
  const brakeSquealFreqHz =
    profile.brakeSquealFreqHz - (1 - clamp(speedKmh / 160, 0, 1)) * 460 + absPulse * 110;
  const brakeSquealGain =
    brakeIntensity > 0.12
      ? clamp(
          (brakeIntensity - 0.12) * 0.052 * (0.72 + absPulse * 0.42) * (0.55 + normSpeed * 0.6),
          0.0001,
          0.075,
        )
      : 0.0001;

  // Low-mid carbon rotor & asphalt braking bite/grind rumble (420..880 Hz)
  const brakeGrindFreqHz = 420 + clamp(speedKmh / 180, 0, 1) * 440 + brakeIntensity * 140;
  const brakeGrindGain =
    brakeIntensity > 0.08
      ? clamp(brakeIntensity * (0.075 + absPulse * 0.032), 0.0001, 0.11)
      : 0.0001;

  // High-frequency rubber tire screech from lateral drift slip OR heavy threshold braking
  const combinedSlip = clamp(Math.max(tireSlip, brakeIntensity * 0.82), 0, 1);
  const tireScreechFreqHz =
    980 + combinedSlip * 620 + normSpeed * 220 - brakeIntensity * 140 + absPulse * 180;
  const tireScreechGain =
    combinedSlip > 0.2 && speedKmh > 26
      ? clamp((combinedSlip - 0.2) * (0.105 + brakeIntensity * 0.045), 0.0001, 0.14)
      : 0.0001;

  // Exhaust overrun decel burble when off-throttle / braking at mid-high RPM
  const offThrottle = throttle < 0.18 && !input.isBoosting;
  const overrunBurbleLevel =
    offThrottle && rpm > 0.44 && speedKmh > 40
      ? clamp((rpm - 0.44) * 1.65 * profile.overrunCrackleIntensity * (1 + brake * 0.35), 0, 1)
      : 0;

  return {
    coreFreqHz,
    subFreqHz,
    overtoneFreqHz,
    engineFilterHz,
    engineFilterQ,
    exhaustDrive,
    engineGain,
    subGain,
    overtoneGain,
    revLimiterCut,
    accelLoad,
    intakeFreqHz,
    intakeGain,
    inductionFreqHz,
    inductionGain,
    brakeIntensity,
    absPulse,
    brakeSquealFreqHz,
    brakeSquealGain,
    brakeGrindFreqHz,
    brakeGrindGain,
    tireScreechFreqHz,
    tireScreechGain,
    overrunBurbleLevel,
  };
}
