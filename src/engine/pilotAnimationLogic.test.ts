import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePilotFrameIndex,
  getPilotAnimationSpec,
  getPilotSpec,
  PILOT_ANIMATION_SPECS,
  PILOT_ROSTER,
  PilotAnimInput,
  resolvePilotAnimState,
} from './pilotAnimationLogic';
import { createSimulation, stepSimulation, triggerItemUse } from './hybridPhysics';

const BASE_INPUT: PilotAnimInput = {
  wreckTimer: 0,
  finished: false,
  rank: 3,
  celebrateTimer: 0,
  hopHeight: 0,
  itemThrowTimer: 0,
  isBoosting: false,
  miniTurboTimer: 0,
  overdriveTimer: 0,
  steerSmoothed: 0,
  driftDir: 0,
};

test('pilot roster has 6 distinct pilots and 8 Mario-style animations of 4 frames each (192 frames)', () => {
  assert.equal(PILOT_ROSTER.length, 6);
  assert.equal(PILOT_ANIMATION_SPECS.length, 8);
  const totalFramesPerPilot = PILOT_ANIMATION_SPECS.reduce((acc, s) => acc + s.frameCount, 0);
  assert.equal(totalFramesPerPilot, 32);
  assert.equal(PILOT_ROSTER.length * totalFramesPerPilot, 192);

  const ids = new Set(PILOT_ROSTER.map((p) => p.id));
  assert.equal(ids.size, 6);
  assert.equal(getPilotSpec('rival-4').shortName, 'RÁFAGA');
  assert.equal(getPilotSpec('unknown-id').id, 'player');
});

test('resolvePilotAnimState respects Mario Bros / Mario Kart animation priority order', () => {
  // Default cruising
  assert.equal(resolvePilotAnimState(BASE_INPUT), 'idle_drive');

  // Steering & drifting left / right
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, steerSmoothed: -0.5 }), 'turn_left');
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, steerSmoothed: 0.5 }), 'turn_right');
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, driftDir: -1 }), 'turn_left');
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, driftDir: 1 }), 'turn_right');

  // Boost / Mini-Turbo / Star Overdrive overrides turn into raised Mario fist pump
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, steerSmoothed: 0.8, isBoosting: true }),
    'boost_fist',
  );
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, miniTurboTimer: 0.4 }), 'boost_fist');
  assert.equal(resolvePilotAnimState({ ...BASE_INPUT, overdriveTimer: 2.0 }), 'boost_fist');

  // Item throw overrides boost
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, isBoosting: true, itemThrowTimer: 0.3 }),
    'item_throw',
  );

  // Hop / jump trick overrides item throw & boost
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, isBoosting: true, itemThrowTimer: 0.3, hopHeight: 0.25 }),
    'jump_trick',
  );

  // Victory / Takedown celebration overrides jump & boost
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, hopHeight: 0.3, celebrateTimer: 1.2 }),
    'victory_cheer',
  );
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, finished: true, rank: 1 }),
    'victory_cheer',
  );

  // Wreck / hit spin has top priority over everything
  assert.equal(
    resolvePilotAnimState({ ...BASE_INPUT, celebrateTimer: 1.0, hopHeight: 0.5, wreckTimer: 0.8 }),
    'hit_spin',
  );
});

test('computePilotFrameIndex cycles cleanly across 4 frames at target FPS', () => {
  assert.equal(computePilotFrameIndex(0, 8, 4), 0);
  assert.equal(computePilotFrameIndex(0.13, 8, 4), 1);
  assert.equal(computePilotFrameIndex(0.26, 8, 4), 2);
  assert.equal(computePilotFrameIndex(0.38, 8, 4), 3);
  assert.equal(computePilotFrameIndex(0.51, 8, 4), 0);
  assert.equal(getPilotAnimationSpec('jump_trick').frameCount, 4);
});

test('simulation updates kart pilotAnimState on item use and boost', () => {
  const sim = createSimulation('calzada-olimpica');
  const player = sim.karts[0];
  player.heldItem = 'homing_shell';
  triggerItemUse(sim, player);
  assert.ok(player.pilotThrowTimer > 0);

  stepSimulation(
    sim,
    {
      throttle: true,
      brake: false,
      left: false,
      right: false,
      drift: false,
      nitro: false,
      useItem: false,
    },
    0.05,
    false,
  );
  assert.equal(player.pilotAnimState, 'item_throw');
});
