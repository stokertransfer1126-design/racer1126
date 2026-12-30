import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyVehicleDeformation,
  buildDamageImpact,
  classifyImpactZone,
  createVehicleDeformationRig,
  resetVehicleDeformation,
  resolveContinuousDamageVfx,
} from './collisionDamage';
import { createSimulation, stepSimulation } from './hybridPhysics';
import { DEFAULT_ENGINE_TUNING } from './types';
import { RacingVfxParticleSystem } from './vfxParticles';

test('classifyImpactZone and buildDamageImpact resolve directional collision zones accurately', () => {
  assert.equal(classifyImpactZone({ x: 0, y: 0.5, z: 1.8 }), 'front');
  assert.equal(classifyImpactZone({ x: -0.8, y: 0.5, z: 1.4 }), 'front_left');
  assert.equal(classifyImpactZone({ x: 0.9, y: 0.5, z: 0.1 }), 'right');
  assert.equal(classifyImpactZone({ x: -0.9, y: 0.5, z: -0.1 }), 'left');
  assert.equal(classifyImpactZone({ x: 0.0, y: 0.5, z: -1.8 }), 'rear');

  const impact = buildDamageImpact(0.95, 0.52, 1.65, 0.9);
  assert.equal(impact.zone, 'front_right');
  assert.ok(impact.localNormal.x < 0, 'right impact normal pushes inward (-X)');
  assert.ok(impact.localNormal.z < 0, 'front impact normal pushes inward (-Z)');
});

test('applyVehicleDeformation crumples vertices, darkens vertex scorch colors, bends panels, and resets cleanly', () => {
  const hullGeo = new THREE.BoxGeometry(2.0, 0.8, 3.8, 8, 4, 14);
  hullGeo.translate(0, 0.55, 0);
  const hullMesh = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ vertexColors: true }));

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.4), new THREE.MeshStandardMaterial());
  splitter.position.set(0, 0.15, 1.75);

  const rig = createVehicleDeformationRig([hullMesh], [{ mesh: splitter, zone: 'front' }]);
  const restCopy = new Float32Array(rig.targets[0].restPositions);

  // Severe frontal collision
  const peakDisp = applyVehicleDeformation(rig, buildDamageImpact(0.2, 0.55, 1.85, 0.95));
  assert.ok(peakDisp > 0.12 && peakDisp <= 0.541, `peak displacement ${peakDisp} should be substantial and safely clamped`);
  assert.ok(rig.totalDamage > 0.45, 'severe frontal crash raises totalDamage');
  assert.ok(rig.zoneDamage.front > 0.45, 'frontal zone damage accumulates');

  // Verify vertices near front nose moved and darkened, while distant rear vertices remained pristine
  const posAttr = hullGeo.getAttribute('position') as THREE.BufferAttribute;
  const colorAttr = hullGeo.getAttribute('color') as THREE.BufferAttribute;
  let deformedCount = 0;
  let darkenedCount = 0;
  let untouchedRearCount = 0;

  for (let i = 0; i < posAttr.count; i++) {
    const rx = restCopy[i * 3];
    const ry = restCopy[i * 3 + 1];
    const rz = restCopy[i * 3 + 2];
    const dx = posAttr.getX(i) - rx;
    const dy = posAttr.getY(i) - ry;
    const dz = posAttr.getZ(i) - rz;
    const d = Math.hypot(dx, dy, dz);
    if (d > 0.03) deformedCount += 1;
    if (colorAttr.getX(i) < 0.95) darkenedCount += 1;
    if (rz < -1.2 && d < 0.0001) untouchedRearCount += 1;
  }

  assert.ok(deformedCount >= 12, `expected >= 12 deformed front vertices, got ${deformedCount}`);
  assert.ok(darkenedCount >= 12, `expected >= 12 scorched vertices, got ${darkenedCount}`);
  assert.ok(untouchedRearCount >= 10, `expected distant rear vertices to remain untouched, got ${untouchedRearCount}`);
  assert.ok(splitter.position.z < 1.75, 'front splitter shifts inward on severe frontal crash');
  assert.ok(Math.abs(splitter.rotation.x) > 0.04, 'front splitter tilts on severe frontal crash');

  // Reset must restore factory-new geometry, white vertex colors, and pristine panel transforms
  resetVehicleDeformation(rig);
  assert.equal(rig.totalDamage, 0);
  assert.equal(rig.impactCount, 0);
  assert.equal(splitter.position.z, 1.75);
  assert.equal(splitter.rotation.x, 0);
  for (let i = 0; i < posAttr.count; i++) {
    assert.ok(Math.abs(posAttr.getX(i) - restCopy[i * 3]) < 1e-6);
    assert.ok(Math.abs(posAttr.getY(i) - restCopy[i * 3 + 1]) < 1e-6);
    assert.ok(Math.abs(posAttr.getZ(i) - restCopy[i * 3 + 2]) < 1e-6);
    assert.equal(colorAttr.getX(i), 1.0);
  }
});

test('resolveContinuousDamageVfx emits dense black smoke and intermittent sparks under severe damage or wreck', () => {
  const pristine = resolveContinuousDamageVfx(0.1, 0, null);
  assert.equal(pristine.emitBlackSmoke, false);
  assert.equal(pristine.emitSparks, false);

  const moderate = resolveContinuousDamageVfx(0.35, 0, 'front');
  assert.equal(moderate.emitBlackSmoke, true);
  assert.ok(moderate.smokeProbability > 0.5);
  assert.equal(moderate.emitSparks, false);

  const severe = resolveContinuousDamageVfx(0.85, 0, 'right');
  assert.equal(severe.emitBlackSmoke, true);
  assert.equal(severe.emitSparks, true);
  assert.ok(severe.smokeDarkness > 0.8);
  assert.ok(severe.originLocal.x > 0.4, 'right impact shifts smoke/spark plume origin to right fender');

  const wreck = resolveContinuousDamageVfx(0.6, 1.1, 'rear');
  assert.equal(wreck.emitBlackSmoke, true);
  assert.equal(wreck.emitSparks, true);
  assert.ok(wreck.smokeSize >= 2.0);
  assert.ok(wreck.originLocal.z < -0.8);
});

test('severe high-speed guardrail collision accumulates structural damage and emits local impact event', () => {
  const sim = createSimulation('calzada-olimpica', DEFAULT_ENGINE_TUNING, { withCountdown: false });
  const player = sim.karts[0];
  player.speed = 62;
  player.lateral = sim.track.roadWidth * 0.5 - 1.5;
  player.lateralVel = 16;

  stepSimulation(
    sim,
    { throttle: true, brake: false, left: false, right: true, drift: false, nitro: true, useItem: false },
    0.03,
    false,
  );

  const wallEvt = sim.events.find((e) => e.type === 'wall_scrape' && e.actorId === player.id);
  assert.ok(wallEvt, 'expected a severe wall_scrape event on high-speed guardrail slam');
  assert.ok(wallEvt.impactLocal, 'wall_scrape event includes local impact coordinates');
  assert.ok(wallEvt.impactLocal.x < -0.5, 'right-guardrail slam maps to car local -X fender');
  assert.ok(player.damageLevel >= 0.35, `expected damageLevel >= 0.35, got ${player.damageLevel}`);
  assert.ok(player.lastImpactZone !== null, 'lastImpactZone recorded for continuous black smoke');
});

test('RacingVfxParticleSystem emits severe collision spark showers and black smoke bursts into GPU buffers', () => {
  const vfx = new RacingVfxParticleSystem(null, 1, 128, 64);
  vfx.update(1.5, 1);

  vfx.emitCollisionSparkShower(0, 0.8, 2, 1, 0.4, 0, 0, 18, 20);
  vfx.emitCollisionBlackSmokeBurst(0, 0.9, 2, 1, 1.5, 0, 8, 2.2);

  const snap = vfx.getDebugBufferSnapshot();
  assert.equal(snap.sparkCursor, 18);
  assert.equal(snap.sparkDirtyCount, 18);
  assert.equal(snap.smokeCursor, 8);
  assert.equal(snap.smokeDirtyCount, 8);

  vfx.dispose();
});
