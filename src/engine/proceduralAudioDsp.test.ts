import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProceduralAudioFrame,
  createExhaustSaturationCurve,
  ENGINE_ACOUSTIC_PROFILES,
  getEngineAcousticProfile,
} from './proceduralAudioDsp';
import { VEHICLE_CATALOG } from './vehicleCatalog';

test('every supercar in VEHICLE_CATALOG has a distinct acoustic engine profile', () => {
  const labels = new Set<string>();
  const idleFreqs = new Set<number>();
  for (const spec of VEHICLE_CATALOG) {
    const profile = getEngineAcousticProfile(spec.archetype);
    assert.equal(profile.archetype, spec.archetype);
    assert.ok(profile.redlineFreqHz > profile.idleFreqHz * 2.5);
    assert.ok(profile.brakeSquealFreqHz >= 2500 && profile.brakeSquealFreqHz <= 3600);
    labels.add(profile.engineLabel);
    idleFreqs.add(profile.idleFreqHz);
  }
  assert.equal(labels.size, VEHICLE_CATALOG.length);
  assert.equal(Object.keys(ENGINE_ACOUSTIC_PROFILES).length, 6);
  // Mustang V8 muscle idles lower and hits heavier sub-bass than Lamborghini V12 exotic
  assert.ok(
    ENGINE_ACOUSTIC_PROFILES.ford_mustang_gtd.idleFreqHz <
      ENGINE_ACOUSTIC_PROFILES.lamborghini_revuelto.idleFreqHz,
  );
  assert.ok(
    ENGINE_ACOUSTIC_PROFILES.ford_mustang_gtd.subBoomGain >
      ENGINE_ACOUSTIC_PROFILES.lamborghini_revuelto.subBoomGain,
  );
});

test('hard acceleration increases engine roar frequency, filter cutoff, exhaust drive, and intake air-rush', () => {
  const idle = computeProceduralAudioFrame({
    speedKmh: 0,
    rpm: 0.2,
    gear: 1,
    throttle: 0,
    brake: 0,
    longitudinalAccel: 0,
    isBoosting: false,
    isDrifting: false,
    tireSlip: 0,
    turboSpool: 0,
    timeSec: 1.0,
    archetype: 'nissan_gtr_nismo',
  });

  const hardAccel = computeProceduralAudioFrame({
    speedKmh: 165,
    rpm: 0.86,
    gear: 4,
    throttle: 1,
    brake: 0,
    longitudinalAccel: 28,
    isBoosting: false,
    isDrifting: false,
    tireSlip: 0.1,
    turboSpool: 0.88,
    timeSec: 1.0,
    archetype: 'nissan_gtr_nismo',
  });

  const nitroBoost = computeProceduralAudioFrame({
    speedKmh: 235,
    rpm: 0.96,
    gear: 6,
    throttle: 1,
    brake: 0,
    longitudinalAccel: 42,
    isBoosting: true,
    isDrifting: false,
    tireSlip: 0.15,
    turboSpool: 1.0,
    timeSec: 1.0,
    archetype: 'nissan_gtr_nismo',
  });

  assert.ok(hardAccel.coreFreqHz > idle.coreFreqHz * 2.2);
  assert.ok(hardAccel.engineFilterHz > idle.engineFilterHz * 2.0);
  assert.ok(hardAccel.exhaustDrive > idle.exhaustDrive);
  assert.ok(hardAccel.intakeGain > idle.intakeGain * 5);
  assert.ok(hardAccel.inductionGain > idle.inductionGain * 5);
  assert.ok(nitroBoost.coreFreqHz > hardAccel.coreFreqHz);
  assert.ok(nitroBoost.engineFilterHz > hardAccel.engineFilterHz);
  assert.ok(nitroBoost.inductionGain > hardAccel.inductionGain);
});

test('heavy braking engages carbon-ceramic brake squeal, rotor grind, ABS pulse, tire screech, and exhaust overrun', () => {
  const cruising = computeProceduralAudioFrame({
    speedKmh: 150,
    rpm: 0.72,
    gear: 4,
    throttle: 0.6,
    brake: 0,
    longitudinalAccel: 4,
    isBoosting: false,
    isDrifting: false,
    tireSlip: 0,
    turboSpool: 0.5,
    timeSec: 0.0178, // near positive peak of 14Hz sine wave
    archetype: 'porsche_911_gt3rs',
  });

  const hardBraking = computeProceduralAudioFrame({
    speedKmh: 150,
    rpm: 0.72,
    gear: 4,
    throttle: 0,
    brake: 1,
    longitudinalAccel: -42,
    isBoosting: false,
    isDrifting: false,
    tireSlip: 0.68,
    turboSpool: 0.2,
    timeSec: 0.0178,
    archetype: 'porsche_911_gt3rs',
  });

  assert.equal(cruising.brakeIntensity, 0);
  assert.ok(hardBraking.brakeIntensity > 0.85, `Expected strong brakeIntensity, got ${hardBraking.brakeIntensity}`);
  assert.ok(hardBraking.absPulse > 0.8, `Expected active ABS hydraulic pulse, got ${hardBraking.absPulse}`);
  assert.ok(hardBraking.brakeSquealGain > cruising.brakeSquealGain * 10);
  assert.ok(hardBraking.brakeGrindGain > cruising.brakeGrindGain * 10);
  assert.ok(hardBraking.tireScreechGain > cruising.tireScreechGain * 10);
  assert.ok(hardBraking.overrunBurbleLevel > 0.3, 'Hard braking off-throttle should trigger exhaust overrun burble');
  assert.ok(
    hardBraking.brakeSquealFreqHz > 2400 && hardBraking.brakeSquealFreqHz < 3600,
    'Carbon-ceramic brake squeal should resonate in realistic high-frequency band',
  );
});

test('createExhaustSaturationCurve produces bounded monotonic soft-clipping wave shaper table', () => {
  const curve = createExhaustSaturationCurve(2.8, 129);
  assert.equal(curve.length, 129);
  assert.ok(curve[0] <= -0.85 && curve[0] >= -1.05);
  assert.ok(curve[128] >= 0.85 && curve[128] <= 1.05);
  assert.ok(Math.abs(curve[64]) < 0.02, 'Zero crossing should stay centered near 0');
  for (let i = 1; i < curve.length; i++) {
    assert.ok(curve[i] >= curve[i - 1] - 0.001, 'Saturation curve must remain smooth and non-folding');
  }
});
