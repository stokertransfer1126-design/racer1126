import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { computeDirtyRanges, RacingVfxParticleSystem } from './vfxParticles';
import {
  createHeatDistortionShaderMaterial,
  getSharedHeatPlumeGeometry,
  hslToHex,
  resolveDriftSparkColor,
  resolveHeatDistortionVisuals,
  resolveTurboFlameVisuals,
  resolveUnderglowVisuals,
} from './vfxShaders';

test('resolveDriftSparkColor maps all Mario Kart drift tiers accurately', () => {
  assert.equal(resolveDriftSparkColor(1), 0x38bdf8);
  assert.equal(resolveDriftSparkColor(2), 0xf97316);
  assert.equal(resolveDriftSparkColor(3), 0xc084fc);
  assert.equal(resolveDriftSparkColor(0), 0xfef08a);
});

test('resolveTurboFlameVisuals skips idle draw calls and prioritizes boost modes', () => {
  const idle = resolveTurboFlameVisuals({
    isBoosting: false,
    miniTurboTimer: 0,
    overdriveTimer: 0,
    shiftKickTimer: 0,
    isDrifting: false,
    driftTier: 0,
    turboSpool: 0,
    speed: 30,
  });
  assert.equal(idle.active, false);
  assert.equal(idle.intensity, 0);

  const driftT3 = resolveTurboFlameVisuals({
    isBoosting: false,
    miniTurboTimer: 0,
    overdriveTimer: 0,
    shiftKickTimer: 0,
    isDrifting: true,
    driftTier: 3,
    turboSpool: 0.4,
    speed: 48,
  });
  assert.equal(driftT3.active, true);
  assert.equal(driftT3.outerHex, 0xc084fc);
  assert.ok(driftT3.lengthScale > 1.0);

  const nitro = resolveTurboFlameVisuals({
    isBoosting: true,
    miniTurboTimer: 0.5,
    overdriveTimer: 0,
    shiftKickTimer: 0.1,
    isDrifting: true,
    driftTier: 2,
    turboSpool: 1.0,
    speed: 75,
  });
  assert.equal(nitro.active, true);
  assert.equal(nitro.outerHex, 0x0ea5e9);
  assert.ok(nitro.lengthScale > driftT3.lengthScale);

  const overdrive = resolveTurboFlameVisuals({
    isBoosting: true,
    miniTurboTimer: 0.5,
    overdriveTimer: 4.0,
    shiftKickTimer: 0,
    isDrifting: false,
    driftTier: 0,
    turboSpool: 1.0,
    speed: 85,
  });
  assert.equal(overdrive.active, true);
  assert.equal(overdrive.outerHex, 0xfacc15);
  assert.ok(overdrive.intensity > nitro.intensity);
});

test('resolveHeatDistortionVisuals scales from idle to hot high-RPM mirage to intense Nitro refraction', () => {
  const parked = resolveHeatDistortionVisuals({
    isBoosting: false,
    miniTurboTimer: 0,
    overdriveTimer: 0,
    shiftKickTimer: 0,
    isDrifting: false,
    driftTier: 0,
    turboSpool: 0,
    rpm: 0.25,
    speed: 0,
  });
  assert.equal(parked.active, false);
  assert.equal(parked.strength, 0);

  const highRpmCruise = resolveHeatDistortionVisuals({
    isBoosting: false,
    miniTurboTimer: 0,
    overdriveTimer: 0,
    shiftKickTimer: 0,
    isDrifting: false,
    driftTier: 0,
    turboSpool: 0.3,
    rpm: 0.85,
    speed: 38,
  });
  assert.equal(highRpmCruise.active, true);
  assert.ok(highRpmCruise.strength > 0.2 && highRpmCruise.strength < 0.7);
  assert.ok(highRpmCruise.pipeGlow > 0.1);

  const nitro = resolveHeatDistortionVisuals({
    isBoosting: true,
    miniTurboTimer: 0,
    overdriveTimer: 0,
    shiftKickTimer: 0,
    isDrifting: false,
    driftTier: 0,
    turboSpool: 0.9,
    rpm: 0.95,
    speed: 74,
  });
  assert.equal(nitro.active, true);
  assert.ok(nitro.strength > highRpmCruise.strength * 2);
  assert.ok(nitro.lengthScale > 1.8);
  assert.ok(nitro.pipeGlow > 0.9);

  const heatGeo = getSharedHeatPlumeGeometry();
  const heatMat = createHeatDistortionShaderMaterial(null);
  assert.ok(heatGeo instanceof THREE.BufferGeometry);
  assert.ok(heatMat instanceof THREE.ShaderMaterial);
  assert.ok(heatMat.uniforms.uSceneColor);
  assert.ok(heatMat.uniforms.uStrength);
  heatMat.dispose();
});

test('resolveUnderglowVisuals hides when airborne and animates overdrive hue', () => {
  const air = resolveUnderglowVisuals(
    {
      isBoosting: true,
      miniTurboTimer: 0,
      overdriveTimer: 0,
      isDrifting: false,
      driftTier: 0,
      airborne: true,
      speed: 70,
    },
    1.0,
  );
  assert.equal(air.active, false);

  const boost = resolveUnderglowVisuals(
    {
      isBoosting: true,
      miniTurboTimer: 0,
      overdriveTimer: 0,
      isDrifting: false,
      driftTier: 0,
      airborne: false,
      speed: 72,
    },
    1.0,
  );
  assert.equal(boost.active, true);
  assert.equal(boost.hex, 0x38bdf8);

  const od1 = resolveUnderglowVisuals(
    {
      isBoosting: false,
      miniTurboTimer: 0,
      overdriveTimer: 3,
      isDrifting: false,
      driftTier: 0,
      airborne: false,
      speed: 80,
    },
    0.0,
  );
  const od2 = resolveUnderglowVisuals(
    {
      isBoosting: false,
      miniTurboTimer: 0,
      overdriveTimer: 3,
      isDrifting: false,
      driftTier: 0,
      airborne: false,
      speed: 80,
    },
    0.2,
  );
  assert.equal(od1.active, true);
  assert.notEqual(od1.hex, od2.hex);
  assert.equal(hslToHex(0, 1, 0.5), 0xff0000);
});

test('computeDirtyRanges handles non-wrapping, wrapping, and full ring-buffer ranges', () => {
  assert.deepEqual(computeDirtyRanges(0, 0, 100), []);
  assert.deepEqual(computeDirtyRanges(10, 5, 100), [{ offset: 10, count: 5 }]);
  assert.deepEqual(computeDirtyRanges(97, 6, 100), [
    { offset: 97, count: 3 },
    { offset: 0, count: 3 },
  ]);
  assert.deepEqual(computeDirtyRanges(20, 120, 100), [{ offset: 0, count: 100 }]);
});

test('RacingVfxParticleSystem packs GPU ring buffers, emits vortex nitro backfire bursts, and clears cleanly', () => {
  const sys = new RacingVfxParticleSystem(null, 1, 16, 4);
  sys.update(2.5, 1);

  sys.emitSpark(1, 2, 3, 4, 5, 6, 0x38bdf8, 1.2, 0.45, 0.1, 0);
  sys.emitSpark(2, 3, 4, 5, 6, 7, 0xf97316, 1.5, 0.35, 0.2, 1);
  sys.emitNitroBackfireBurst(0, 0.4, -1.9, 0, 0, 1, 1, 0, 0, 0x38bdf8, 0, 6, 20);
  sys.emitSmoke(0, 1, 2, -2, 1, -4, 0xdbe2ea, 1.6, 0.7);

  let snap = sys.getDebugBufferSnapshot();
  assert.equal(snap.sparkCursor, 8);
  assert.equal(snap.sparkDirtyCount, 8);
  assert.equal(snap.smokeCursor, 1);
  assert.equal(snap.smokeDirtyCount, 1);
  assert.equal(snap.sparkParams[0], 2.5); // spawnTime
  assert.ok(Math.abs(snap.sparkParams[1] - 0.45) < 1e-5); // life
  assert.equal(snap.sparkParams[3], 0); // kind=spark
  assert.equal(snap.sparkParams[7], 1); // kind=turboPlasma
  // Burst packs alternating core plasma (kind=1) and helical vortex embers (kind=3)
  assert.equal(snap.sparkParams[8 + 3], 1);
  assert.equal(snap.sparkParams[12 + 3], 3);

  // Update flushes dirty counts back to 0 so idle frames upload 0 bytes
  sys.update(2.6, 1);
  snap = sys.getDebugBufferSnapshot();
  assert.equal(snap.sparkDirtyCount, 0);
  assert.equal(snap.smokeDirtyCount, 0);

  // Clear expires all slots and resets cursors
  sys.clear();
  snap = sys.getDebugBufferSnapshot();
  assert.equal(snap.sparkCursor, 0);
  assert.equal(snap.sparkParams[0], -999);
  assert.equal(snap.smokeParams[0], -999);

  sys.dispose();
});
