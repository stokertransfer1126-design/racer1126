import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDriftTier,
  computeGearAndTorque,
  createSimulation,
  DRIFT_TIER_THRESHOLDS,
  extractHudSnapshot,
  extractRaceResult,
  stepSimulation,
  sweptIntervalHitsTarget,
  triggerItemUse,
} from './hybridPhysics';
import {
  CAMERA_MODES,
  computeAnalogStickResponse,
  computeGamepadScale,
  getNextCameraMode,
  getNextRivalIndex,
} from './cameraAndControls';
import { buildTrackDefinition, sampleTrackAt, trackToWorld } from './trackMath';
import {
  createDefaultCareerProfile,
  evaluateMedal,
  evaluateStyleRank,
  formatRaceClock,
  getNextTrackId,
  recordRaceInProfile,
} from './progression';
import { InputState } from './types';

const IDLE_INPUT: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  drift: false,
  nitro: false,
  useItem: false,
};

test('Calzada Olímpica Guadalajara and all closed Catmull-Rom tracks form continuous smooth loops', () => {
  for (const id of ['calzada-olimpica', 'coastal-solar', 'volcanic-overpass'] as const) {
    const track = buildTrackDefinition(id);
    assert.ok(track.totalLength > 800, `${id} should be over 800m long`);
    const start = sampleTrackAt(track, 0);
    const end = sampleTrackAt(track, track.totalLength - 0.001);
    const gap = Math.hypot(
      start.pos.x - end.pos.x,
      start.pos.y - end.pos.y,
      start.pos.z - end.pos.z,
    );
    assert.ok(gap < 0.25, `${id} start/end seam should be closed, got ${gap}`);
  }
  const gdl = buildTrackDefinition('calzada-olimpica');
  assert.ok(gdl.name.includes('Calzada Olímpica'));
  assert.equal(gdl.roadWidth, 23);
});

test('Pro Driving 6-speed gearbox shifts smoothly from gear 1 to 5+ with launch torque', () => {
  const g1 = computeGearAndTorque(5, 60);
  const g5 = computeGearAndTorque(62, 60);
  assert.equal(g1.gear, 1);
  assert.ok(g1.torqueMult > g5.torqueMult, 'Low gear should have stronger launch torque');
  assert.ok(g5.gear >= 4, `Expected gear >= 4 at 62 m/s, got ${g5.gear}`);

  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.lateral = 3.0;
  for (let i = 0; i < 95; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.ok(player.gear >= 4, `Expected player to shift up to gear >= 4, got ${player.gear}`);
  assert.ok(player.speed > 50, `Expected strong acceleration > 50 m/s, got ${player.speed}`);
});

test('Banked curves keep cars strictly flush on the road surface (zero sinking) with inward banking on right turns', () => {
  for (const id of ['calzada-olimpica', 'coastal-solar', 'volcanic-overpass'] as const) {
    const track = buildTrackDefinition(id);
    const halfW = track.roadWidth * 0.5;
    let rightTurnSamples = 0;

    for (const smp of track.samples) {
      // Orthonormality check for banked surface frame
      const dotRU =
        smp.bankedRight.x * smp.bankedUp.x +
        smp.bankedRight.y * smp.bankedUp.y +
        smp.bankedRight.z * smp.bankedUp.z;
      assert.ok(Math.abs(dotRU) < 1e-4, `${id}: bankedRight and bankedUp must be perpendicular`);

      // Verify left & right road edges from trackToWorld match exact banked road ribbon height (0m error)
      for (const lat of [-halfW, halfW]) {
        const worldPos = trackToWorld(track, smp.s, lat, 0).pos;
        const ribbonPos = {
          x: smp.pos.x + smp.bankedRight.x * lat,
          y: smp.pos.y + smp.bankedRight.y * lat,
          z: smp.pos.z + smp.bankedRight.z * lat,
        };
        const err = Math.hypot(
          worldPos.x - ribbonPos.x,
          worldPos.y - ribbonPos.y,
          worldPos.z - ribbonPos.z,
        );
        assert.ok(err < 1e-3, `${id}: trackToWorld drifted ${err}m from banked road surface`);
      }

      // On right turns (curvature > 0.015), banking must be inward (bankAngle < 0 -> outer/left edge higher)
      if (smp.curvature > 0.015) {
        rightTurnSamples++;
        assert.ok(smp.bankAngle < 0, `${id}: right turn must bank inward (negative bankAngle)`);
        const leftEdge = trackToWorld(track, smp.s, -halfW, 0).pos;
        const rightEdge = trackToWorld(track, smp.s, halfW, 0).pos;
        assert.ok(
          leftEdge.y > rightEdge.y,
          `${id}: outer/left edge (${leftEdge.y}) must be higher than inner/right edge (${rightEdge.y}) on right turns`,
        );
      }
    }
    assert.ok(rightTurnSamples > 20, `${id} should have right-hand banked curves`);
  }
});

test('Curve steering authority cleanly holds inside sharpest Calzada Olímpica turns at high speed', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];

  // Find sharpest right turn on Calzada Olímpica
  let sharpest = sim.track.samples[0];
  for (const smp of sim.track.samples) {
    if (smp.curvature > sharpest.curvature) sharpest = smp;
  }
  assert.ok(sharpest.curvature > 0.02, 'Calzada Olímpica should have a pronounced right curve');

  player.s = sharpest.s;
  player.lateral = 0;
  player.speed = 56;
  player.lateralVel = 0;

  for (let i = 0; i < 18; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, right: true }, 0.03);
  }
  assert.ok(
    player.lateral > 1.5,
    `Holding right through sharpest right turn must steer cleanly inward, got lateral=${player.lateral}`,
  );
  const halfRoad = sim.track.roadWidth * 0.5 - 1.35;
  assert.ok(
    player.lateral > -halfRoad + 1.0,
    'Car must never be forced onto the outer left wall while steering into a right curve',
  );
});

test('Pro Driving progressive steering responds smoothly, snaps on counter-steer, and self-centers', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.s = 30;
  player.lateral = 0;
  player.speed = 42;

  // Turn right
  for (let i = 0; i < 6; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, right: true }, 0.03);
  }
  assert.ok(player.steerSmoothed > 0.5, 'Steer should ramp up smoothly');
  assert.ok(player.lateral > 0.3, 'Car should move crisply to the right');
  assert.ok(player.bodyRoll < -0.05, 'Chassis should roll into the turn');

  // Counter-steer left snaps rapidly across zero
  for (let i = 0; i < 4; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, left: true }, 0.03);
  }
  assert.ok(player.steerSmoothed < 0, 'Counter-steer should snap rapidly past center');

  // Release steering: self-centering caster returns steerSmoothed near 0
  for (let i = 0; i < 15; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.ok(Math.abs(player.steerSmoothed) < 0.05, 'Steering should self-center cleanly');
});

test('Mario Kart drift charges 3 tiers and releases Mini-Turbo + Burnout Nitro', () => {
  assert.equal(computeDriftTier(0.2), 0);
  assert.equal(computeDriftTier(DRIFT_TIER_THRESHOLDS.tier1), 1);
  assert.equal(computeDriftTier(DRIFT_TIER_THRESHOLDS.tier2), 2);
  assert.equal(computeDriftTier(DRIFT_TIER_THRESHOLDS.tier3), 3);

  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.s = 350;
  player.speed = 45;
  player.nitro = 20;

  const driftInput: InputState = {
    ...IDLE_INPUT,
    throttle: true,
    right: true,
    drift: true,
  };
  for (let i = 0; i < 60; i++) {
    stepSimulation(sim, driftInput, 0.03);
  }
  assert.ok(player.isDrifting, 'Player should be drifting');
  assert.ok(player.driftTier >= 2, `Expected drift tier >= 2, got ${player.driftTier}`);
  assert.ok(player.nitro > 30, 'Drifting should recharge Burnout Nitro bar');

  stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  assert.equal(player.isDrifting, false);
  assert.ok(player.miniTurboTimer > 0.5, 'Mini-Turbo timer should activate on release');
  assert.equal(player.miniTurbosTriggered, 1);
});

test('Burnout Nitro accelerates beyond base top speed and drains gauge', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.s = 350;
  player.speed = sim.tuning.maxBaseSpeed;
  const startNitro = player.nitro;

  const boostInput: InputState = { ...IDLE_INPUT, throttle: true, nitro: true };
  for (let i = 0; i < 30; i++) {
    stepSimulation(sim, boostInput, 0.03);
  }
  assert.ok(
    player.speed > sim.tuning.maxBaseSpeed * 1.15,
    `Nitro speed ${player.speed} should exceed base speed ${sim.tuning.maxBaseSpeed}`,
  );
  assert.ok(player.nitro < startNitro, 'Nitro bar should drain while boosting');
});

test('Burnout 3 Oncoming (Contramano) charges Boost rapidly on left boulevard lanes', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.s = 30;
  player.lateral = -4.2; // Left oncoming lane
  player.speed = 48;
  player.nitro = 15;

  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.equal(player.isOncoming, true);
  assert.ok(player.nitro > 22, 'Driving oncoming should rapidly charge Burnout Boost');
});

test('Normal-Split Lateral Slam Takedown extends Burnout 3 Boost bar (x1 -> x2), triggers hitstop, and refills Nitro', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const rival = sim.karts[1];

  player.s = 120;
  player.lateral = 0;
  player.speed = 68;
  player.lateralVel = 16;
  player.isBoosting = true;
  player.nitro = 25;

  rival.s = 120.4;
  rival.lateral = 1.6;
  rival.speed = 46;
  rival.lateralVel = 0;
  rival.shieldTimer = 0;

  stepSimulation(sim, { ...IDLE_INPUT, throttle: true, right: true, nitro: true }, 0.03);

  assert.equal(player.takedowns, 1, 'Player should score a Burnout Lateral Slam Takedown');
  assert.equal(player.boostLevel, 2, 'Takedown should extend Burnout 3 boost bar to x2');
  assert.equal(player.nitroMax, 150, 'x2 Burnout Boost bar should expand max Nitro to 150');
  assert.ok(rival.wreckTimer > 0.5, 'Rival should enter wreck spin-out state');
  assert.ok(sim.hitstopTimer > 0, 'Takedown should trigger simulation hitstop');
  assert.ok(player.nitro > 60, 'Takedown should grant instant Nitro refill');
});

test('Normal-Split Longitudinal Rear-End Shunt resolves along S without lateral teleport and triggers Shunt Takedown when boosting', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const rival = sim.karts[1];

  player.s = 60;
  player.lateral = 0;
  player.speed = 76;
  player.isBoosting = true;
  player.nitro = 40;

  rival.s = 62.5; // directly ahead on same lane -> normPenS < normPenL
  rival.lateral = 0;
  rival.speed = 42;
  rival.shieldTimer = 0;

  stepSimulation(sim, { ...IDLE_INPUT, throttle: true, nitro: true }, 0.03);

  assert.equal(player.takedowns, 1, 'High-speed Nitro rear shunt should score Shunt Takedown');
  assert.ok(rival.wreckTimer > 0.5, 'Rear-ended rival should wreck');
  assert.ok(Math.abs(player.lateral) < 0.5, 'Rear-end shunt should not teleport attacker sideways');
});

test('Burnout 3 Traffic Check blasts same-way traffic car forward and grants Boost', () => {
  const sim = createSimulation('calzada-olimpica');
  const player = sim.karts[0];
  const sameWayCar = sim.traffic.find((t) => !t.isOncoming)!;
  assert.ok(sameWayCar, 'Simulation should spawn same-way traffic');

  player.s = 50;
  player.lateral = sameWayCar.baseLateral;
  player.speed = 62;
  player.nitro = 30;
  sameWayCar.s = 52.8;
  sameWayCar.lateral = sameWayCar.baseLateral;

  stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);

  assert.ok(sameWayCar.checkedTimer > 1.0, 'Same-way car should enter Traffic Checked state');
  assert.ok(sameWayCar.speed > 65, 'Checked traffic car should launch forward');
  assert.ok(player.nitro > 38, 'Traffic Check should reward Boost');
});

test('Burnout 3 Aftertouch lets wrecked player steer into rival for an Aftertouch Takedown', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const rival = sim.karts[1];

  player.s = 90;
  player.lateral = 0;
  player.speed = 24;
  player.wreckTimer = 1.2;
  player.aftertouchActive = true;

  rival.s = 90.5;
  rival.lateral = 2.4;
  rival.speed = 24;
  rival.shieldTimer = 0;

  for (let i = 0; i < 12; i++) {
    rival.s = player.s + 0.3;
    rival.lateral = 2.2;
    stepSimulation(sim, { ...IDLE_INPUT, right: true }, 0.03);
    if (rival.wreckTimer > 0) break;
  }

  assert.equal(player.takedowns, 1, 'Steering wreck into rival should score Aftertouch Takedown');
  assert.ok(rival.wreckTimer > 0, 'Rival hit during Aftertouch should wreck');
});

test('Slipstream drafting builds charge, boosts speed and recharges Nitro', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const rival = sim.karts[1];

  player.s = 35;
  player.lateral = 0;
  player.speed = 48;
  player.nitro = 20;

  rival.s = 50; // 15m directly ahead on Calzada Olímpica main straight
  rival.lateral = 0;
  rival.speed = 48;

  for (let i = 0; i < 20; i++) {
    rival.lateral = 0;
    rival.aiTargetLane = 0;
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.ok(player.isDrafting, 'Player trailing rival should enter slipstream drafting');
  assert.ok(player.nitro > 20, 'Slipstream drafting should recharge Nitro');
});

test('Swept interval detection prevents high-speed Homing Shell tunneling', () => {
  assert.equal(sweptIntervalHitsTarget(100, 118, 110, 1000, 1.5), true);
  assert.equal(sweptIntervalHitsTarget(995, 12, 3, 1000, 1.5), true);
  assert.equal(sweptIntervalHitsTarget(100, 105, 130, 1000, 1.5), false);

  const sim = createSimulation('volcanic-overpass');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const rival = sim.karts[1];

  player.s = 200;
  player.lateral = 0;
  player.speed = 48;
  player.heldItem = 'homing_shell';

  rival.s = 216;
  rival.lateral = 0.2;
  rival.speed = 40;
  rival.shieldTimer = 0;

  triggerItemUse(sim, player);
  assert.equal(player.heldItem, 'none');
  assert.equal(sim.projectiles.length, 1);

  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
    if (rival.wreckTimer > 0) break;
  }

  assert.ok(rival.wreckTimer > 0, 'Homing shell should strike and wreck the rival ahead');
  assert.equal(player.takedowns, 1, 'Homing shell wreck should count as an Item Takedown');
});

test('HUD snapshot stays valid without input for opening seconds', () => {
  const sim = createSimulation('calzada-olimpica');
  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, IDLE_INPUT, 0.03);
  }
  const hud = extractHudSnapshot(sim);
  assert.equal(hud.lap, 1);
  assert.equal(hud.totalRacers, 6);
  assert.equal(hud.boostLevel, 1);
  assert.equal(hud.gear, 1);
  assert.equal(Number.isFinite(hud.speedKmh), true);
  assert.equal(hud.kartsMinimap.length, 6);
});

test('Mario Kart camera modes, rival spectate cycling, analog joystick curve, and gamepad auto-scaling work accurately', () => {
  assert.equal(CAMERA_MODES.length, 6);
  assert.equal(getNextCameraMode('mario_far'), 'burnout_close');
  assert.equal(getNextCameraMode('pack_battle'), 'tv_replay');
  assert.equal(getNextCameraMode('tv_replay'), 'mario_far');

  // Rival cycling visits 1..5 and never selects player 0
  let idx = 1;
  const visited = new Set<number>();
  for (let i = 0; i < 6; i++) {
    visited.add(idx);
    idx = getNextRivalIndex(idx, 6);
  }
  assert.equal(visited.has(0), false);
  assert.equal(visited.size, 5);

  // Deadzone + non-linear precision curve
  const dead = computeAnalogStickResponse(2, 0, 40, 0.08);
  assert.equal(dead.steerAxis, 0);
  const mid = computeAnalogStickResponse(20, 0, 40, 0.08);
  assert.ok(mid.steerAxis > 0.25 && mid.steerAxis < 0.5, `Mid stick curve should be smooth, got ${mid.steerAxis}`);
  const full = computeAnalogStickResponse(40, 0, 40, 0.08);
  assert.ok(full.steerAxis > 0.99);

  // Responsive auto-scale across phone & desktop
  assert.ok(computeGamepadScale(360, 740) < computeGamepadScale(1440, 900));
});

test('Analog joystick steerAxis steers proportionally smoother than full lock', () => {
  const simSoft = createSimulation('calzada-olimpica');
  const simFull = createSimulation('calzada-olimpica');
  simSoft.traffic.length = 0;
  simFull.traffic.length = 0;

  for (const sim of [simSoft, simFull]) {
    sim.karts[0].s = 95;
    sim.karts[0].lateral = 0;
    sim.karts[0].speed = 46;
  }

  for (let i = 0; i < 6; i++) {
    stepSimulation(simSoft, { ...IDLE_INPUT, throttle: true, steerAxis: 0.35 }, 0.03);
    stepSimulation(simFull, { ...IDLE_INPUT, throttle: true, steerAxis: 1.0 }, 0.03);
  }

  assert.ok(simSoft.karts[0].lateral > 0.25, 'Partial joystick tilt should steer cleanly right');
  assert.ok(
    simFull.karts[0].lateral > simSoft.karts[0].lateral * 1.8,
    `Full joystick lock (${simFull.karts[0].lateral.toFixed(2)}) should carve significantly tighter than 35% tilt (${simSoft.karts[0].lateral.toFixed(2)})`,
  );
});

test('Smashing a Crystal Item Box triggers shatter event, Mario Kart roulette, and locks a power-up', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  const targetBox = sim.itemBoxes[0];

  player.s = targetBox.s - 1.4;
  player.lateral = targetBox.lateralOffset;
  player.speed = 52;
  player.nitro = 40;
  player.heldItem = 'none';

  stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.04);

  assert.ok(targetBox.respawnTimer > 5.0, 'Crystal box should shatter and enter respawn cooldown');
  assert.ok(
    sim.events.some((e) => e.type === 'item_pickup' && e.actorId === player.id),
    'Crystal smash must emit item_pickup shatter event',
  );
  assert.ok(player.itemRouletteTimer > 0.5, 'Player should enter Mario Kart item roulette spin');
  assert.ok(player.nitro > 44, 'Crystal smash should award Nitro resonance');

  const hudMid = extractHudSnapshot(sim);
  assert.equal(hudMid.itemRouletteActive, true);
  assert.notEqual(hudMid.roulettePreviewItem, 'none');

  // Let roulette finish naturally
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.equal(player.itemRouletteTimer, 0);
  assert.notEqual(player.heldItem, 'none', 'Roulette must lock a valid power-up into heldItem');
});

test('Career progression tracks medals without downgrading, records best race & lap times, and cycles Grand Prix circuits', () => {
  assert.equal(evaluateMedal(1), 'gold');
  assert.equal(evaluateMedal(2), 'silver');
  assert.equal(evaluateMedal(3), 'bronze');
  assert.equal(evaluateMedal(4), 'none');
  assert.equal(getNextTrackId('calzada-olimpica'), 'coastal-solar');
  assert.equal(getNextTrackId('volcanic-overpass'), 'calzada-olimpica');
  assert.equal(formatRaceClock(74.3), '01:14.3');

  let profile = createDefaultCareerProfile();
  const winRun = recordRaceInProfile(profile, 'calzada-olimpica', {
    trackId: 'calzada-olimpica',
    trackName: 'Calzada Olímpica',
    rank: 1,
    totalRacers: 6,
    raceTime: 92.4,
    bestLapTime: 29.8,
    takedowns: 3,
    miniTurbos: 6,
    nearMisses: 4,
    isVictory: true,
  });
  assert.equal(winRun.isNewBestTime, true);
  assert.equal(winRun.earnedMedal, 'gold');
  assert.equal(winRun.profile.records['calzada-olimpica'].medal, 'gold');
  assert.equal(winRun.profile.records['calzada-olimpica'].bestLap, 29.8);
  assert.equal(winRun.profile.totalWins, 1);

  // Slower 3rd-place run must NOT downgrade Gold medal or overwrite faster bestTime, but SHOULD capture faster bestLap
  profile = winRun.profile;
  const slowerRun = recordRaceInProfile(profile, 'calzada-olimpica', {
    trackId: 'calzada-olimpica',
    trackName: 'Calzada Olímpica',
    rank: 3,
    totalRacers: 6,
    raceTime: 98.1,
    bestLapTime: 28.5,
    takedowns: 1,
    miniTurbos: 2,
    nearMisses: 2,
    isVictory: true,
  });
  assert.equal(slowerRun.isNewBestTime, false);
  assert.equal(slowerRun.profile.records['calzada-olimpica'].medal, 'gold');
  assert.equal(slowerRun.profile.records['calzada-olimpica'].bestTime, 92.4);
  assert.equal(slowerRun.profile.records['calzada-olimpica'].bestLap, 28.5);
  assert.equal(slowerRun.profile.totalRaces, 2);
  assert.equal(slowerRun.profile.totalTakedowns, 4);
});

test('Pro driving turboSpool builds smoothly on throttle, tireSlip rises during drift, and trail-braking sharpens turn-in', () => {
  const sim = createSimulation('calzada-olimpica');
  sim.traffic.length = 0;
  const player = sim.karts[0];
  player.s = 90;
  player.lateral = 0;
  player.speed = 38;
  player.turboSpool = 0;

  for (let i = 0; i < 25; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  }
  assert.ok(player.turboSpool > 0.65, `Turbo spool should build on throttle, got ${player.turboSpool}`);

  // Drifting must elevate tireSlip for 3D rubber skid-marks & screech audio
  for (let i = 0; i < 12; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, right: true, drift: true }, 0.03);
  }
  assert.ok(player.tireSlip > 0.55, `Drifting should elevate tireSlip > 0.55, got ${player.tireSlip}`);

  // Compare coast-turn vs trail-braking turn-in at 44 m/s
  const simCoast = createSimulation('calzada-olimpica');
  const simTrail = createSimulation('calzada-olimpica');
  simCoast.traffic.length = 0;
  simTrail.traffic.length = 0;
  for (const s of [simCoast, simTrail]) {
    s.karts[0].s = 95;
    s.karts[0].lateral = 0;
    s.karts[0].speed = 44;
  }
  for (let i = 0; i < 6; i++) {
    stepSimulation(simCoast, { ...IDLE_INPUT, right: true }, 0.03);
    stepSimulation(simTrail, { ...IDLE_INPUT, brake: true, right: true }, 0.03);
  }
  assert.ok(
    simTrail.karts[0].lateral > simCoast.karts[0].lateral,
    `Trail-braking (${simTrail.karts[0].lateral.toFixed(3)}) should sharpen turn-in over coasting (${simCoast.karts[0].lateral.toFixed(3)})`,
  );
});

test('Smart tactical AI dodges oncoming traffic ahead and deploys Scrap Mine when chased closely', () => {
  const sim = createSimulation('calzada-olimpica');
  const rival = sim.karts[1];
  const chaser = sim.karts[2];
  const oncoming = sim.traffic.find((t) => t.isOncoming)!;
  assert.ok(oncoming);

  // Place oncoming vehicle directly ahead of rival on the same lane
  rival.s = 80;
  rival.lateral = -4.2;
  rival.speed = 50;
  rival.aiTargetLane = -4.2;
  oncoming.s = 112;
  oncoming.lateral = -4.2;
  oncoming.baseLateral = -4.2;

  for (let i = 0; i < 16; i++) {
    stepSimulation(sim, IDLE_INPUT, 0.03);
  }
  assert.ok(
    Math.abs(rival.lateral - oncoming.lateral) > 1.2,
    `AI rival should steer away from oncoming traffic, got rival=${rival.lateral.toFixed(2)} vs oncoming=${oncoming.lateral.toFixed(2)}`,
  );

  // Place chaser 12m behind rival while rival holds a Scrap Mine -> AI drops mine tactically
  sim.raceTime = 4.0;
  sim.hazards.length = 0;
  rival.s = 200;
  rival.lateral = 1.0;
  rival.heldItem = 'scrap_mine';
  rival.aiItemDelay = 0;
  chaser.s = 188;
  chaser.lateral = 1.0;

  stepSimulation(sim, IDLE_INPUT, 0.03);
  assert.equal(rival.heldItem, 'none', 'AI should tactically deploy Scrap Mine against close chaser');
  assert.ok(sim.hazards.length >= 1, 'Dropped Scrap Mine should spawn on track');
});

test('3-2-1 starting grid countdown holds karts and rewards sweet-spot Rocket Start', () => {
  const sim = createSimulation('calzada-olimpica', {}, { withCountdown: true });
  const player = sim.karts[0];
  assert.equal(sim.countdownStage, 3);
  assert.equal(player.speed, 0);

  // Wait through stage 3 and stage 2 without revving early
  for (let i = 0; i < 65; i++) {
    stepSimulation(sim, IDLE_INPUT, 0.03);
  }
  assert.equal(player.speed, 0, 'Kart must stay pinned to grid during countdown');
  assert.ok(sim.countdownStage >= 1 && sim.countdownStage <= 2);

  // Hold throttle during stage 1 (~0.9s inside sweet spot 0.35..1.45s) through GO
  let sawRocketEvent = false;
  for (let i = 0; i < 40; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
    if (sim.events.some((e) => e.type === 'rocket_start')) {
      sawRocketEvent = true;
    }
  }

  assert.equal(sim.countdownStage, 0, 'Countdown should finish and enter live racing');
  assert.equal(sim.rocketStartResult, 'perfect', 'Holding throttle in sweet spot should trigger perfect Rocket Start');
  assert.ok(sawRocketEvent, 'Rocket Start should emit a rocket_start event');
  assert.ok(player.speed > 25, `Rocket Start should grant instant launch speed, got ${player.speed.toFixed(1)}`);
  assert.ok(player.miniTurboTimer > 0.5, 'Rocket Start should trigger a Mini-Turbo burst');
  assert.ok(player.nitro > 40, `Rocket Start should award bonus Nitro, got ${player.nitro.toFixed(1)}`);
});

test('3D Jump Ramp launches kart airborne and mid-air drift button performs 360 Air Trick + landing boost', () => {
  const sim = createSimulation('calzada-olimpica');
  const player = sim.karts[0];
  const ramp = sim.track.jumpRamps[0];
  assert.ok(ramp, 'Track should include 3D jump ramps');

  // Position kart just before ramp crest at high speed
  player.s = ramp.s - 2.0;
  player.lateral = ramp.lateralOffset;
  player.speed = 55;
  sim.traffic.length = 0;

  let launched = false;
  for (let i = 0; i < 12; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.02);
    if (sim.events.some((e) => e.type === 'ramp_launch')) {
      launched = true;
      break;
    }
  }
  assert.ok(launched, 'Crossing a jump ramp at speed should emit ramp_launch');
  assert.equal(player.airborne, true, 'Kart should become airborne off jump ramp');
  assert.ok(player.hopVel > 8, `Ramp should impart strong upward velocity, got ${player.hopVel.toFixed(2)}`);

  // Trigger Air Trick while airborne (rising or mid-flight)
  let tricked = false;
  for (let i = 0; i < 8; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, drift: true }, 0.02);
    if (sim.events.some((e) => e.type === 'air_trick')) {
      tricked = true;
      break;
    }
  }
  assert.ok(tricked, 'Pressing drift mid-air should perform a 360 Air Trick');
  assert.equal(player.airTrickDone, true);
  assert.equal(player.airTricksCount, 1);
  assert.ok(player.comboCount >= 1, 'Air Trick should advance Burnout Risk Combo chain');

  // Let kart touch down and verify landing Mini-Turbo
  for (let i = 0; i < 90; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.02);
    if (!player.airborne) break;
  }
  assert.equal(player.airborne, false, 'Kart should return smoothly to ground');
  assert.ok(player.miniTurboTimer > 0.5, 'Landing a successful Air Trick should grant a Mini-Turbo boost');
});

test('Selectable pilot roster assigns visual identity, stat multipliers, and keeps all 6 pilots unique on grid', () => {
  const sim = createSimulation('calzada-olimpica', {}, { playerPilotId: 'rival-1' });
  const player = sim.karts[0];
  assert.equal(player.pilotVisualId, 'rival-1', 'Player should adopt selected pilot visual ID');
  assert.ok(player.speedStat > 1.0, 'Valkiria Nitro should have a top-speed bonus');

  const visualIds = new Set(sim.karts.map((k) => k.pilotVisualId));
  assert.equal(visualIds.size, 6, 'All 6 karts on the grid should use distinct pilot visuals');
  assert.ok(visualIds.has('player'), 'Default Apex pilot should move into a rival slot when player selects another pilot');
});

test('Burnout Risk Combo Chain accumulates style score, resets on wreck, and computes Style Rank', () => {
  const sim = createSimulation('calzada-olimpica');
  const player = sim.karts[0];
  const savedOncoming = sim.traffic.find((t) => t.isOncoming)!;
  assert.ok(savedOncoming);
  sim.traffic.length = 0;

  // Trigger a Mini-Turbo by drifting then releasing
  player.s = 120;
  player.speed = 54;
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true, drift: true, right: true }, 0.03);
  }
  stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.03);
  assert.ok(player.comboCount >= 1, 'Mini-Turbo should start a Burnout Combo chain');
  assert.ok(player.styleScore > 0, 'Style score should increase with combo actions');

  // Trigger an Air Trick right after to extend the combo chain
  player.airborne = true;
  player.hopHeight = 1.6;
  player.hopVel = 4.0;
  player.airTrickDone = false;
  stepSimulation(sim, { ...IDLE_INPUT, throttle: true, drift: true }, 0.03);
  assert.ok(player.comboCount >= 2, `Combo chain should increment to >=2, got ${player.comboCount}`);

  // Style rank evaluation
  assert.equal(evaluateStyleRank(1, 2200, 3), 'S');
  assert.equal(evaluateStyleRank(2, 1300, 1), 'A');
  assert.equal(evaluateStyleRank(4, 650, 0), 'B');
  assert.equal(evaluateStyleRank(6, 100, 0), 'C');

  const result = extractRaceResult(sim);
  assert.ok(['S', 'A', 'B', 'C'].includes(result.styleRank ?? ''));

  // Wrecking via direct oncoming head-on collision must reset active combo streak
  savedOncoming.s = player.s + 2.2;
  savedOncoming.prevS = savedOncoming.s;
  savedOncoming.lateral = player.lateral;
  savedOncoming.baseLateral = player.lateral;
  savedOncoming.speed = -24;
  savedOncoming.checkedTimer = 0;
  player.airborne = false;
  player.hopHeight = 0;
  player.speed = 52;
  player.shieldTimer = 0;
  sim.traffic.push(savedOncoming);
  for (let i = 0; i < 6; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.02);
    if (player.wreckTimer > 0) break;
  }
  assert.ok(player.wreckTimer > 0, 'Head-on oncoming hit should trigger wreck');
  assert.equal(player.comboCount, 0, 'Wrecking must reset the active Burnout Combo chain');
});

test('HUD snapshot flags incoming Homing Shell warning when a rival locks onto player', () => {
  const sim = createSimulation('calzada-olimpica');
  const player = sim.karts[0];
  const rival = sim.karts[1];
  player.s = 220;
  player.lateral = 0;
  rival.s = 195;
  rival.lateral = 0;
  rival.heldItem = 'homing_shell';

  triggerItemUse(sim, rival);
  assert.equal(sim.projectiles.length, 1, 'Rival should launch a Homing Shell projectile');
  const snap = extractHudSnapshot(sim);
  assert.equal(snap.incomingShellWarning, true, 'HUD should warn player of incoming Homing Shell');
});

test('Hybrid physics tracks longitudinalAccel and fires gear_shift, turbo_blowoff, brake_lockup, and downshift_blip events', () => {
  const sim = createSimulation('calzada-olimpica', undefined, { withCountdown: false });
  const player = sim.karts[0];
  const seenEvents = new Set<string>();

  // 1. Hard full-throttle acceleration through multiple gears
  let maxPosAccel = 0;
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.025);
    maxPosAccel = Math.max(maxPosAccel, player.longitudinalAccel);
    for (const evt of sim.events) {
      if (evt.actorId === player.id) seenEvents.add(evt.type);
    }
    sim.events.length = 0;
  }
  assert.ok(maxPosAccel > 15, `Expected positive acceleration m/s^2, got ${maxPosAccel}`);
  assert.ok(player.gear >= 3, `Expected upshift to gear >= 3, got ${player.gear}`);
  assert.ok(seenEvents.has('gear_shift'), 'Upshifting under acceleration should emit gear_shift');

  // 2. Lift off throttle & slam brakes from high speed
  let minNegAccel = 0;
  for (let i = 0; i < 70; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: false, brake: true }, 0.025);
    minNegAccel = Math.min(minNegAccel, player.longitudinalAccel);
    for (const evt of sim.events) {
      if (evt.actorId === player.id) seenEvents.add(evt.type);
    }
    sim.events.length = 0;
  }
  assert.ok(minNegAccel < -30, `Expected strong negative braking deceleration, got ${minNegAccel}`);
  assert.ok(seenEvents.has('turbo_blowoff'), 'Lifting throttle off high turbo spool should emit turbo_blowoff');
  assert.ok(seenEvents.has('brake_lockup'), 'Slamming brakes from high speed should emit brake_lockup');
  assert.ok(seenEvents.has('downshift_blip'), 'Braking through lower gears should emit downshift_blip');
});


test('Hybrid physics tracks longitudinalAccel and fires gear_shift, turbo_blowoff, brake_lockup, and downshift_blip events', () => {
  const sim = createSimulation('calzada-olimpica', undefined, { withCountdown: false });
  const player = sim.karts[0];
  const seenEvents = new Set<string>();

  // 1. Hard full-throttle acceleration through multiple gears
  let maxPosAccel = 0;
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: true }, 0.025);
    maxPosAccel = Math.max(maxPosAccel, player.longitudinalAccel);
    for (const evt of sim.events) {
      if (evt.actorId === player.id) seenEvents.add(evt.type);
    }
    sim.events.length = 0;
  }
  assert.ok(maxPosAccel > 15, `Expected positive acceleration m/s^2, got ${maxPosAccel}`);
  assert.ok(player.gear >= 3, `Expected upshift to gear >= 3, got ${player.gear}`);
  assert.ok(seenEvents.has('gear_shift'), 'Upshifting under acceleration should emit gear_shift');

  // 2. Lift off throttle & slam brakes from high speed
  let minNegAccel = 0;
  for (let i = 0; i < 70; i++) {
    stepSimulation(sim, { ...IDLE_INPUT, throttle: false, brake: true }, 0.025);
    minNegAccel = Math.min(minNegAccel, player.longitudinalAccel);
    for (const evt of sim.events) {
      if (evt.actorId === player.id) seenEvents.add(evt.type);
    }
    sim.events.length = 0;
  }
  assert.ok(minNegAccel < -30, `Expected strong negative braking deceleration, got ${minNegAccel}`);
  assert.ok(seenEvents.has('turbo_blowoff'), 'Lifting throttle off high turbo spool should emit turbo_blowoff');
  assert.ok(seenEvents.has('brake_lockup'), 'Slamming brakes from high speed should emit brake_lockup');
  assert.ok(seenEvents.has('downshift_blip'), 'Braking through lower gears should emit downshift_blip');
});


