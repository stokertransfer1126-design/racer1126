import {
  buildTrackDefinition,
  sampleTrackAt,
  signedTrackDelta,
  trackToWorld,
  worldToMinimap,
  wrapTrackS,
} from './trackMath';
import { classifyImpactZone } from './collisionDamage';
import { PILOT_ROSTER, resolvePilotAnimState } from './pilotAnimationLogic';
import { evaluateStyleRank } from './progression';
import {
  DEFAULT_ENGINE_TUNING,
  DriftTier,
  EngineTuning,
  HudSnapshot,
  InputState,
  ItemType,
  KartState,
  RaceResult,
  RivalArchetype,
  SimulationState,
  TrackId,
  TrafficVehicleState,
} from './types';

export interface CreateSimulationOptions {
  playerPilotId?: string;
  withCountdown?: boolean;
}

export const DRIFT_TIER_THRESHOLDS = {
  tier1: 0.72,
  tier2: 1.58,
  tier3: 2.55,
} as const;

export const KART_LENGTH = 3.55;
export const KART_WIDTH = 2.15;

interface RivalPreset {
  id: string;
  name: string;
  archetype: RivalArchetype;
  primaryColor: number;
  accentColor: number;
}

const RIVAL_PRESETS: RivalPreset[] = [
  { id: 'rival-1', name: 'Valkiria Nitro', archetype: 'aggressor', primaryColor: 0xef4444, accentColor: 0xfacc15 },
  { id: 'rival-2', name: 'Kuro Apex', archetype: 'drifter', primaryColor: 0x06b6d4, accentColor: 0xf8fafc },
  { id: 'rival-3', name: 'Mina Turbo', archetype: 'saboteur', primaryColor: 0xa855f7, accentColor: 0xf97316 },
  { id: 'rival-4', name: 'Ráfaga GT', archetype: 'drafter', primaryColor: 0x22c55e, accentColor: 0xfef08a },
  { id: 'rival-5', name: 'Martillo V8', archetype: 'aggressor', primaryColor: 0xf97316, accentColor: 0x1e293b },
];

export function computeDriftTier(chargeSeconds: number): DriftTier {
  if (chargeSeconds >= DRIFT_TIER_THRESHOLDS.tier3) return 3;
  if (chargeSeconds >= DRIFT_TIER_THRESHOLDS.tier2) return 2;
  if (chargeSeconds >= DRIFT_TIER_THRESHOLDS.tier1) return 1;
  return 0;
}

const GEAR_SPEED_BOUNDS = [0, 0.20, 0.36, 0.54, 0.74, 0.94, 1.55] as const;
const GEAR_TORQUE_CURVE = [1.38, 1.24, 1.12, 1.00, 0.90, 0.82] as const;

/**
 * Computes realistic 6-speed arcade gearbox state (gear 1..6, RPM 0.18..1.0,
 * and torque multiplier) for punchy low-end launches and crisp Burnout 3 upshifts.
 */
export function computeGearAndTorque(
  speed: number,
  maxBaseSpeed: number,
): { gear: number; rpm: number; torqueMult: number } {
  const refMax = Math.max(30, maxBaseSpeed * 1.38);
  const ratio = Math.max(0, speed / refMax);
  let gear = 1;
  for (let g = 1; g <= 6; g++) {
    if (ratio >= GEAR_SPEED_BOUNDS[g - 1]) gear = g;
  }
  const low = GEAR_SPEED_BOUNDS[gear - 1];
  const high = GEAR_SPEED_BOUNDS[gear];
  const span = Math.max(0.05, high - low);
  const norm = Math.max(0, Math.min(1, (ratio - low) / span));
  const baseRpm = gear === 1 ? 0.2 + norm * 0.8 : 0.42 + norm * 0.58;
  return {
    gear,
    rpm: Math.min(1, baseRpm),
    torqueMult: GEAR_TORQUE_CURVE[gear - 1],
  };
}

/**
 * Checks whether a forward-moving swept interval [prevS, currS] along the closed
 * spline passes within `radius` of `targetS`. Prevents high-speed tunneling.
 */
export function sweptIntervalHitsTarget(
  prevS: number,
  currS: number,
  targetS: number,
  totalLength: number,
  radius: number,
): boolean {
  const stepDist = signedTrackDelta(prevS, currS, totalLength);
  const relTarget = signedTrackDelta(prevS, targetS, totalLength);
  if (stepDist >= 0) {
    return relTarget >= -radius && relTarget <= stepDist + radius;
  }
  return relTarget <= radius && relTarget >= stepDist - radius;
}

export function rollPowerUpForRank(rank: number, totalRacers: number, seed: number): ItemType {
  const frac = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
  if (rank === 1) {
    if (frac < 0.55) return 'scrap_mine';
    if (frac < 0.88) return 'armor_shield';
    return 'homing_shell';
  }
  if (rank >= totalRacers - 1) {
    if (frac < 0.45) return 'star_overdrive';
    if (frac < 0.82) return 'homing_shell';
    return 'armor_shield';
  }
  if (frac < 0.42) return 'homing_shell';
  if (frac < 0.68) return 'armor_shield';
  if (frac < 0.86) return 'scrap_mine';
  return 'star_overdrive';
}

export function createSimulation(
  trackId: TrackId,
  tuning: Partial<EngineTuning> = {},
  options: CreateSimulationOptions = {},
): SimulationState {
  const track = buildTrackDefinition(trackId);
  const mergedTuning: EngineTuning = { ...DEFAULT_ENGINE_TUNING, ...tuning };
  const requestedPilotId = options.playerPilotId ?? 'player';
  const playerSpec = PILOT_ROSTER.find((p) => p.id === requestedPilotId) ?? PILOT_ROSTER[0];
  const rivalSpecs = PILOT_ROSTER.filter((p) => p.id !== playerSpec.id);

  const karts: KartState[] = [];
  const gridConfigs: Array<{
    id: string;
    name: string;
    isPlayer: boolean;
    archetype: RivalArchetype;
    primaryColor: number;
    accentColor: number;
    pilotVisualId: string;
    speedStat: number;
    driftStat: number;
    weightStat: number;
    startS: number;
    lateral: number;
  }> = [
    {
      id: 'player',
      name: playerSpec.name,
      isPlayer: true,
      archetype: 'drifter',
      primaryColor: playerSpec.kartPrimaryNum,
      accentColor: playerSpec.kartAccentNum,
      pilotVisualId: playerSpec.id,
      speedStat: playerSpec.speedMult,
      driftStat: playerSpec.driftMult,
      weightStat: playerSpec.weightMult,
      startS: 10,
      lateral: -2.8,
    },
    ...RIVAL_PRESETS.map((r, i) => {
      const spec = rivalSpecs[i] ?? PILOT_ROSTER[(i + 1) % PILOT_ROSTER.length];
      return {
        id: r.id,
        name: spec.name,
        isPlayer: false,
        archetype: r.archetype,
        primaryColor: spec.kartPrimaryNum,
        accentColor: spec.kartAccentNum,
        pilotVisualId: spec.id,
        speedStat: spec.speedMult,
        driftStat: spec.driftMult,
        weightStat: spec.weightMult,
        startS: 16.5 + i * 7.8,
        lateral: i % 2 === 0 ? 3.0 : -3.0,
      };
    }),
  ];

  for (const cfg of gridConfigs) {
    const startS = wrapTrackS(cfg.startS, track.totalLength);
    const w = trackToWorld(track, startS, cfg.lateral, 0);
    karts.push({
      id: cfg.id,
      name: cfg.name,
      isPlayer: cfg.isPlayer,
      archetype: cfg.archetype,
      primaryColor: cfg.primaryColor,
      accentColor: cfg.accentColor,
      pilotVisualId: cfg.pilotVisualId,
      speedStat: cfg.speedStat,
      driftStat: cfg.driftStat,
      weightStat: cfg.weightStat,
      s: startS,
      prevS: startS,
      lateral: cfg.lateral,
      headingOffset: 0,
      speed: 0,
      lateralVel: 0,
      hopHeight: 0,
      hopVel: 0,
      airborne: false,
      airTrickDone: false,
      airTrickSpin: 0,
      airTricksCount: 0,
      rampCooldown: 0,
      suspensionBounce: 0,
      bodyPitch: 0,
      steerSmoothed: 0,
      throttleSmoothed: 0,
      turboSpool: 0,
      tireSlip: 0,
      gear: 1,
      rpm: 0.2,
      shiftKickTimer: 0,
      isBraking: false,
      longitudinalAccel: 0,
      isDrifting: false,
      driftDir: 0,
      driftCharge: 0,
      driftTier: 0,
      miniTurboTimer: 0,
      miniTurboPower: 0,
      miniTurbosTriggered: 0,
      slipstreamCharge: 0,
      isDrafting: false,
      nitro: 60,
      nitroMax: 100,
      boostLevel: 1,
      isBoosting: false,
      isOncoming: false,
      aftertouchActive: false,
      armorIntegrity: 100,
      takedowns: 0,
      nearMissCount: 0,
      nearMissCooldown: 0,
      wallGrindTimer: 0,
      collisionCooldown: 0,
      comboCount: 0,
      comboTimer: 0,
      styleScore: 0,
      heldItem: 'none',
      pendingItem: 'none',
      itemRouletteTimer: 0,
      shieldTimer: 0,
      overdriveTimer: 0,
      wreckTimer: 0,
      wreckSpinSpeed: 0,
      wreckPitch: 0,
      invulnTimer: 0,
      hitFlashTimer: 0,
      damageLevel: 0,
      lastImpactZone: null,
      lap: 1,
      lapStartTime: 0,
      bestLapTime: null,
      totalDistance: cfg.startS,
      rank: 1,
      finished: false,
      finishTime: 0,
      steerAngle: 0,
      wheelSpin: 0,
      bodyRoll: 0,
      pilotCelebrateTimer: 0,
      pilotThrowTimer: 0,
      pilotAnimState: 'idle_drive',
      aiTargetLane: cfg.lateral,
      aiLaneTimer: 1.5,
      aiItemDelay: 1.4,
      worldPos: w.pos,
      worldYaw: w.yaw,
      worldPitch: w.pitch,
      worldBank: w.sample.bankAngle,
    });
  }

  const itemBoxes = track.itemBoxSpawns.map((sp, i) => ({
    id: `box-${i}`,
    s: sp.s,
    lateralOffset: sp.lateralOffset,
    respawnTimer: 0,
  }));

  // Burnout 3 Live Boulevard Traffic (kept strictly clear of the starting grid s < 140m)
  const traffic: TrafficVehicleState[] = [];
  const trafficPalette: Array<{ kind: 'taxi' | 'sedan' | 'van'; color: number }> = [
    { kind: 'taxi', color: 0xfacc15 }, // Classic Guadalajara yellow-white taxi
    { kind: 'sedan', color: 0xe2e8f0 },
    { kind: 'van', color: 0xf8fafc },
    { kind: 'sedan', color: 0x3b82f6 },
    { kind: 'taxi', color: 0xfacc15 },
    { kind: 'sedan', color: 0x94a3b8 },
    { kind: 'van', color: 0xdbeafe },
    { kind: 'sedan', color: 0xdc2626 },
    { kind: 'taxi', color: 0xfacc15 },
    { kind: 'sedan', color: 0x10b981 },
  ];
  const halfLaneOuter = Math.min(7.2, track.roadWidth * 0.5 - 3.6);
  const halfLaneInner = Math.min(3.2, track.roadWidth * 0.5 - 6.8);
  const trafficCount = trafficPalette.length;
  for (let i = 0; i < trafficCount; i++) {
    const frac = 0.14 + (i / trafficCount) * 0.78;
    const startS = wrapTrackS(track.totalLength * frac, track.totalLength);
    const isOncoming = i % 2 === 0;
    const outerLane = i % 4 < 2;
    const lane = isOncoming
      ? -(outerLane ? halfLaneOuter : halfLaneInner)
      : outerLane
        ? halfLaneOuter
        : halfLaneInner;
    const baseSpeed = isOncoming ? -(23 + (i % 3) * 2.5) : 24 + (i % 3) * 2.8;
    const w = trackToWorld(track, startS, lane, 0);
    const preset = trafficPalette[i];
    traffic.push({
      id: `traffic-${i}`,
      kind: preset.kind,
      color: preset.color,
      s: startS,
      prevS: startS,
      lateral: lane,
      baseLateral: lane,
      speed: baseSpeed,
      baseSpeed,
      isOncoming,
      checkedTimer: 0,
      checkedById: null,
      checkedLatVel: 0,
      spinAngle: 0,
      nearMissCooldown: 0,
      worldPos: w.pos,
      worldYaw: isOncoming ? w.yaw + Math.PI : w.yaw,
      worldPitch: isOncoming ? -w.pitch : w.pitch,
    });
  }

  const withCountdown = Boolean(options.withCountdown);
  const state: SimulationState = {
    track,
    tuning: mergedTuning,
    playerPilotId: playerSpec.id,
    karts,
    traffic,
    itemBoxes,
    projectiles: [],
    hazards: [],
    raceTime: 0,
    countdown: withCountdown ? 2.6 : 0,
    countdownStage: withCountdown ? 3 : 0,
    countdownRevTime: 0,
    rocketStartResult: 'none',
    hitstopTimer: 0,
    slowMoTimer: 0,
    cameraTrauma: 0,
    lastBannerText: '',
    lastBannerTone: 'nitro',
    lastBannerTimer: 0,
    finished: false,
    events: [],
  };

  updateRankings(state);
  return state;
}

function registerComboAction(state: SimulationState, kart: KartState, basePoints: number): void {
  kart.comboCount = Math.min(99, kart.comboCount + 1);
  kart.comboTimer = 4.6;
  const multiplier = Math.min(5, kart.comboCount);
  kart.styleScore += Math.round(basePoints * multiplier);
  if (kart.comboCount >= 2) {
    const bonusNitro = Math.min(10, kart.comboCount * 2) * state.tuning.nitroChargeRate;
    kart.nitro = Math.min(kart.nitroMax, kart.nitro + bonusNitro);
    if (kart.isPlayer) {
      state.events.push({
        type: 'combo_up',
        actorId: kart.id,
        label: `x${kart.comboCount}`,
        intensity: Math.min(3, kart.comboCount * 0.4),
        worldPos: { ...kart.worldPos },
      });
    }
  }
}

export function updateRankings(state: SimulationState): void {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalDistance - a.totalDistance;
  });
  sorted.forEach((k, idx) => {
    k.rank = idx + 1;
  });
}

function buildAiInput(state: SimulationState, kart: KartState, dt: number): InputState {
  const track = state.track;
  const halfRoad = track.roadWidth * 0.5 - 2.1;
  const nearAhead = sampleTrackAt(track, kart.s + 22);
  const farAhead = sampleTrackAt(track, kart.s + 50);
  const player = state.karts[0];

  kart.aiLaneTimer -= dt;
  if (kart.aiLaneTimer <= 0) {
    kart.aiLaneTimer = 0.72 + ((kart.totalDistance * 0.029) % 0.85);
    const seed = Math.sin(state.raceTime * 1.45 + kart.s * 0.045 + kart.primaryColor);

    // 1. High-priority opportunity scan: nearby Boost Pad, Jump Ramp, or Crystal Item Box
    const nearbyPad = track.boostPads.find((p) => {
      const ds = signedTrackDelta(kart.s, p.s, track.totalLength);
      return ds > 6 && ds < 46 && Math.abs(p.lateralOffset - kart.lateral) < 6.5;
    });
    const nearbyRamp = track.jumpRamps.find((r) => {
      const ds = signedTrackDelta(kart.s, r.s, track.totalLength);
      return ds > 8 && ds < 52 && Math.abs(r.lateralOffset - kart.lateral) < 5.2;
    });
    const nearbyCrystal =
      kart.heldItem === 'none'
        ? state.itemBoxes.find((b) => {
            if (b.respawnTimer > 0) return false;
            const ds = signedTrackDelta(kart.s, b.s, track.totalLength);
            return ds > 6 && ds < 56 && Math.abs(b.lateralOffset - kart.lateral) < 7.2;
          })
        : undefined;

    if (nearbyPad && Math.abs(farAhead.curvature) < 0.03) {
      kart.aiTargetLane = nearbyPad.lateralOffset;
    } else if (nearbyRamp && Math.abs(farAhead.curvature) < 0.024 && kart.speed > 35) {
      kart.aiTargetLane = nearbyRamp.lateralOffset;
    } else if (nearbyCrystal && (kart.archetype === 'saboteur' || kart.rank >= 3)) {
      kart.aiTargetLane = nearbyCrystal.lateralOffset;
    } else if (kart.archetype === 'aggressor') {
      // Hunt nearest rival side-by-side for Burnout Slam Takedown
      let targetRival: KartState | null = null;
      let bestAbsDs = 16;
      for (const other of state.karts) {
        if (other.id === kart.id || other.wreckTimer > 0) continue;
        const absDs = Math.abs(signedTrackDelta(kart.s, other.s, track.totalLength));
        if (absDs < bestAbsDs) {
          bestAbsDs = absDs;
          targetRival = other;
        }
      }
      if (targetRival) {
        kart.aiTargetLane = Math.max(-halfRoad, Math.min(halfRoad, targetRival.lateral));
      } else {
        // Set up apex line
        kart.aiTargetLane =
          Math.abs(farAhead.curvature) > 0.015
            ? Math.sign(farAhead.curvature) * halfRoad * 0.58
            : seed * (halfRoad * 0.55);
      }
    } else if (kart.archetype === 'drifter') {
      // Classic racing line: hug inner apex of upcoming turn
      const curve = Math.abs(nearAhead.curvature) > 0.014 ? nearAhead.curvature : farAhead.curvature;
      kart.aiTargetLane =
        curve > 0.014
          ? halfRoad * 0.66
          : curve < -0.014
            ? -halfRoad * 0.66
            : seed * 2.4;
    } else {
      // Drafter: slipstream behind the closest car ahead, then pull out to overtake
      let bestAhead: KartState | null = null;
      let bestDist = 38;
      for (const other of state.karts) {
        if (other.id === kart.id || other.wreckTimer > 0) continue;
        const d = signedTrackDelta(kart.s, other.s, track.totalLength);
        if (d > 3 && d < bestDist) {
          bestDist = d;
          bestAhead = other;
        }
      }
      if (bestAhead) {
        if (bestDist < 10 && kart.speed > bestAhead.speed + 1.5) {
          // Pull out cleanly to pass without rear-ending
          kart.aiTargetLane =
            bestAhead.lateral > 0
              ? Math.max(-halfRoad, bestAhead.lateral - 4.0)
              : Math.min(halfRoad, bestAhead.lateral + 4.0);
        } else {
          kart.aiTargetLane = bestAhead.lateral;
        }
      } else {
        kart.aiTargetLane = seed * (halfRoad * 0.45);
      }
    }
  }

  let targetLane = Math.max(-halfRoad, Math.min(halfRoad, kart.aiTargetLane));

  // 2. Smart hazard avoidance: Scrap Mines & Oncoming Boulevard Traffic
  for (const h of state.hazards) {
    const ds = signedTrackDelta(kart.s, h.s, track.totalLength);
    if (ds > 2 && ds < 34 && Math.abs(h.lateral - targetLane) < 2.6) {
      targetLane =
        h.lateral > 0 ? Math.max(-halfRoad, h.lateral - 4.2) : Math.min(halfRoad, h.lateral + 4.2);
      break;
    }
  }

  for (const tv of state.traffic) {
    const ds = signedTrackDelta(kart.s, tv.s, track.totalLength);
    const dodgeRange = tv.isOncoming ? 54 : 34;
    if (ds > 3 && ds < dodgeRange && Math.abs(tv.lateral - targetLane) < 2.75) {
      // Aggressor rivals intentionally Traffic-Check same-way sedans when fast; always dodge oncoming!
      const wantsTrafficCheck =
        !tv.isOncoming && kart.archetype === 'aggressor' && (kart.isBoosting || kart.speed > 52);
      if (!wantsTrafficCheck) {
        targetLane =
          tv.lateral > 0
            ? Math.max(-halfRoad, tv.lateral - 4.6)
            : Math.min(halfRoad, tv.lateral + 4.6);
        break;
      }
    }
  }

  // 3. Smooth proportional analog steering (eliminates robotic zig-zagging!)
  const laneError = targetLane - kart.lateral;
  const steerAxis = Math.max(-1, Math.min(1, laneError * 0.36));

  const sharpTurn = Math.abs(nearAhead.curvature) > 0.028 || Math.abs(farAhead.curvature) > 0.036;
  const veryTightTurn = Math.abs(nearAhead.curvature) > 0.044;
  const wantDrift =
    (kart.archetype === 'drifter' && sharpTurn && kart.speed > 30) ||
    (sharpTurn && Math.abs(laneError) > 1.1 && kart.speed > 36);

  const wantNitro =
    kart.nitro > 32 &&
    !sharpTurn &&
    (kart.archetype === 'aggressor' || kart.rank > 1 || Math.abs(signedTrackDelta(kart.s, player.s, track.totalLength)) < 25) &&
    kart.speed > 28;

  // 4. Context-aware Tactical Item Usage
  let useItem = false;
  if (kart.heldItem !== 'none') {
    kart.aiItemDelay -= dt;
    if (kart.aiItemDelay <= 0) {
      if (kart.heldItem === 'scrap_mine') {
        // Drop mine when someone is closely chasing behind
        const chaser = state.karts.some(
          (o) =>
            o.id !== kart.id &&
            o.wreckTimer <= 0 &&
            signedTrackDelta(o.s, kart.s, track.totalLength) > 3 &&
            signedTrackDelta(o.s, kart.s, track.totalLength) < 24 &&
            Math.abs(o.lateral - kart.lateral) < 3.4,
        );
        if (chaser || kart.aiItemDelay < -2.2) {
          useItem = true;
          kart.aiItemDelay = 1.5;
        }
      } else if (kart.heldItem === 'armor_shield') {
        // Trigger shield defensively if shell incoming or side-by-side clash
        const threatened =
          state.projectiles.some((p) => p.targetId === kart.id) ||
          state.karts.some(
            (o) =>
              o.id !== kart.id &&
              Math.abs(signedTrackDelta(kart.s, o.s, track.totalLength)) < 9,
          );
        if (threatened || kart.aiItemDelay < -2.0) {
          useItem = true;
          kart.aiItemDelay = 1.5;
        }
      } else if (kart.heldItem === 'homing_shell') {
        const targetAhead = state.karts.some(
          (o) =>
            o.id !== kart.id &&
            o.wreckTimer <= 0 &&
            signedTrackDelta(kart.s, o.s, track.totalLength) > 8 &&
            signedTrackDelta(kart.s, o.s, track.totalLength) < 150,
        );
        if (targetAhead || kart.aiItemDelay < -1.8) {
          useItem = true;
          kart.aiItemDelay = 1.6;
        }
      } else {
        // Star Overdrive: ignite immediately on straightaways!
        if (!veryTightTurn) {
          useItem = true;
          kart.aiItemDelay = 1.5;
        }
      }
    }
  }

  return {
    throttle: true,
    brake: veryTightTurn && kart.speed > state.tuning.maxBaseSpeed * 1.05 && !kart.isDrifting,
    left: steerAxis < -0.15,
    right: steerAxis > 0.15,
    steerAxis,
    drift: wantDrift,
    nitro: wantNitro,
    useItem,
  };
}

export function triggerItemUse(state: SimulationState, kart: KartState): void {
  if (kart.wreckTimer > 0) return;
  // Mario Kart mechanic: pressing Item while roulette is spinning snap-locks it early!
  if (kart.itemRouletteTimer > 0 && kart.pendingItem !== 'none') {
    kart.heldItem = kart.pendingItem;
    kart.pendingItem = 'none';
    kart.itemRouletteTimer = 0;
    state.events.push({
      type: 'item_ready',
      actorId: kart.id,
      label: kart.heldItem,
      intensity: 0.6,
      worldPos: { ...kart.worldPos },
    });
    return;
  }
  if (kart.heldItem === 'none') return;

  const item = kart.heldItem;
  kart.heldItem = 'none';
  kart.pilotThrowTimer = 0.65;

  if (item === 'armor_shield') {
    kart.shieldTimer = 6.5;
    kart.armorIntegrity = 100;
    if (kart.isPlayer) {
      state.lastBannerText = 'ESCUDO DE CHOQUE ACTIVO';
      state.lastBannerTone = 'item';
      state.lastBannerTimer = 1.8;
    }
  } else if (item === 'star_overdrive') {
    kart.overdriveTimer = 5.5;
    kart.nitro = Math.min(kart.nitroMax, kart.nitro + 35);
    if (kart.isPlayer) {
      state.lastBannerText = 'SOBREVOLTAJE ESTELAR';
      state.lastBannerTone = 'nitro';
      state.lastBannerTimer = 2.0;
    }
  } else if (item === 'scrap_mine') {
    const behindS = wrapTrackS(kart.s - 4.5, state.track.totalLength);
    const w = trackToWorld(state.track, behindS, kart.lateral, 0.45);
    state.hazards.push({
      id: `mine-${state.raceTime.toFixed(3)}-${kart.id}`,
      ownerId: kart.id,
      s: behindS,
      lateral: kart.lateral,
      life: 24,
      worldPos: w.pos,
    });
    if (kart.isPlayer) {
      state.lastBannerText = 'MINA DE CHATARRA DESPLEGADA';
      state.lastBannerTone = 'item';
      state.lastBannerTimer = 1.5;
    }
  } else if (item === 'homing_shell') {
    let targetId: string | null = null;
    let bestDs = 185;
    for (const other of state.karts) {
      if (other.id === kart.id || other.wreckTimer > 0) continue;
      const ds = signedTrackDelta(kart.s, other.s, state.track.totalLength);
      if (ds > 2 && ds < bestDs) {
        bestDs = ds;
        targetId = other.id;
      }
    }
    const frontS = wrapTrackS(kart.s + 4.2, state.track.totalLength);
    const w = trackToWorld(state.track, frontS, kart.lateral, 0.55);
    state.projectiles.push({
      id: `shell-${state.raceTime.toFixed(3)}-${kart.id}`,
      ownerId: kart.id,
      s: frontS,
      prevS: frontS,
      lateral: kart.lateral,
      speed: Math.max(kart.speed + 38, state.tuning.maxBaseSpeed * 1.7),
      targetId,
      life: 6.5,
      worldPos: w.pos,
    });
    if (kart.isPlayer) {
      state.lastBannerText = 'CAPARAZÓN BUSCADOR LANZADO';
      state.lastBannerTone = 'item';
      state.lastBannerTimer = 1.5;
    }
  }

  state.events.push({
    type: 'item_fire',
    actorId: kart.id,
    label: item,
    intensity: 0.75,
    worldPos: { ...kart.worldPos },
  });
}

function accumulateKartDamage(
  kart: KartState,
  delta: number,
  impactLocal: { x: number; y: number; z: number },
): void {
  if (delta <= 0) return;
  kart.damageLevel = Math.min(1, kart.damageLevel + delta);
  kart.lastImpactZone = classifyImpactZone(impactLocal);
}

function applyWreck(
  state: SimulationState,
  victim: KartState,
  attacker: KartState | null,
  reasonLabel: string,
  impactLocal: { x: number; y: number; z: number } = { x: 0, y: 0.56, z: 1.82 },
): void {
  if (victim.invulnTimer > 0 || victim.overdriveTimer > 0) return;
  if (victim.shieldTimer > 0) {
    victim.shieldTimer = 0;
    victim.invulnTimer = 0.85;
    victim.hitFlashTimer = 0.14;
    state.events.push({
      type: 'kart_bump',
      actorId: victim.id,
      deformTargetId: victim.id,
      intensity: 0.65,
      worldPos: { ...victim.worldPos },
      impactLocal: { ...impactLocal },
      impactZone: classifyImpactZone(impactLocal),
    });
    return;
  }

  victim.wreckTimer = victim.isPlayer ? 1.45 : 1.3;
  victim.aftertouchActive = victim.isPlayer;
  victim.wreckSpinSpeed = (victim.lateral >= 0 ? -1 : 1) * 9.8;
  victim.wreckPitch = 0.36;
  victim.invulnTimer = 2.4;
  victim.hitFlashTimer = 0.18;
  victim.isDrifting = false;
  victim.driftCharge = 0;
  victim.driftTier = 0;
  victim.isBoosting = false;
  victim.isOncoming = false;
  victim.slipstreamCharge = 0;
  victim.isDrafting = false;
  victim.speed = Math.max(12, victim.speed * 0.38);
  victim.armorIntegrity = 100;
  victim.comboCount = 0;
  victim.comboTimer = 0;

  const impactZone = classifyImpactZone(impactLocal);
  accumulateKartDamage(victim, 0.58, impactLocal);

  // Burnout 3 rule: getting wrecked drops 1 Boost segment (min x1)
  if (victim.boostLevel > 1) {
    victim.boostLevel = Math.max(1, victim.boostLevel - 1);
    victim.nitroMax = 100 + (victim.boostLevel - 1) * 50;
    victim.nitro = Math.min(victim.nitro, victim.nitroMax);
  }

  if (attacker && attacker.id !== victim.id) {
    attacker.takedowns += 1;
    attacker.pilotCelebrateTimer = 1.65;
    // Burnout 3 4x Boost Extension: each Takedown expands the bar up to x4 (250) and refills!
    attacker.boostLevel = Math.min(4, attacker.boostLevel + 1);
    attacker.nitroMax = 100 + (attacker.boostLevel - 1) * 50;
    attacker.nitro = Math.min(attacker.nitroMax, attacker.nitro + Math.max(55, attacker.nitroMax * 0.45));
    registerComboAction(state, attacker, 350);

    if (attacker.isPlayer) {
      state.hitstopTimer = 0.068;
      state.slowMoTimer = 0.36;
      state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.9);
      state.lastBannerText = `${reasonLabel} · BOOST x${attacker.boostLevel}`;
      state.lastBannerTone = 'takedown';
      state.lastBannerTimer = 2.3;
    }

    state.events.push({
      type: 'takedown',
      actorId: attacker.id,
      targetId: victim.id,
      deformTargetId: victim.id,
      label: reasonLabel,
      intensity: 1.0,
      worldPos: { ...victim.worldPos },
      impactLocal: { ...impactLocal },
      impactZone,
    });
  } else {
    if (victim.isPlayer) {
      state.slowMoTimer = 0.55; // Burnout 3 Impact Time / Aftertouch slow-mo
      state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.72);
      state.lastBannerText = `${reasonLabel} · AFTERTOUCH`;
      state.lastBannerTone = 'takedown';
      state.lastBannerTimer = 1.8;
    }
    state.events.push({
      type: 'wreck',
      actorId: victim.id,
      deformTargetId: victim.id,
      label: reasonLabel,
      intensity: 0.92,
      worldPos: { ...victim.worldPos },
      impactLocal: { ...impactLocal },
      impactZone,
    });
  }
}

/**
 * Steps Burnout 3 Urban Boulevard Traffic & resolves Near Misses,
 * Same-Way Traffic Checking, Oncoming Head-On Crashes, and Traffic Takedowns.
 */
function stepTrafficAndCollisions(state: SimulationState, simDt: number, isAttractMode: boolean): void {
  const { track, tuning } = state;
  const halfRoad = track.roadWidth * 0.5 - 1.5;

  for (const tv of state.traffic) {
    tv.prevS = tv.s;
    if (tv.nearMissCooldown > 0) tv.nearMissCooldown = Math.max(0, tv.nearMissCooldown - simDt);

    if (tv.checkedTimer > 0) {
      tv.checkedTimer = Math.max(0, tv.checkedTimer - simDt);
      tv.speed += (tv.baseSpeed - tv.speed) * Math.min(1, simDt * 1.8);
      tv.lateral += tv.checkedLatVel * simDt;
      tv.checkedLatVel *= Math.exp(-3.2 * simDt);
      tv.spinAngle += 7.5 * simDt;
      if (Math.abs(tv.lateral) > halfRoad) {
        tv.lateral = Math.sign(tv.lateral) * halfRoad;
        tv.checkedLatVel *= -0.5;
      }
      if (tv.checkedTimer <= 0) {
        tv.checkedById = null;
        tv.spinAngle = 0;
        tv.speed = tv.baseSpeed;
      }
    } else {
      // Gently return to home lane after settling
      tv.lateral += (tv.baseLateral - tv.lateral) * Math.min(1, simDt * 2.2);
      tv.spinAngle = 0;
    }

    tv.s = wrapTrackS(tv.s + tv.speed * simDt, track.totalLength);
    const w = trackToWorld(track, tv.s, tv.lateral, 0);
    tv.worldPos = w.pos;
    tv.worldYaw = (tv.isOncoming ? w.yaw + Math.PI : w.yaw) + tv.spinAngle;
    tv.worldPitch = tv.isOncoming ? -w.pitch : w.pitch;

    // Interactions with racing karts
    for (const kart of state.karts) {
      if (kart.wreckTimer > 0) continue;
      const ds = signedTrackDelta(kart.s, tv.s, track.totalLength);
      const absDs = Math.abs(ds);
      const absDl = Math.abs(kart.lateral - tv.lateral);

      // 1. Burnout 3 Traffic Near Miss (Roce de Tráfico)
      if (
        kart.isPlayer &&
        !isAttractMode &&
        tv.nearMissCooldown <= 0 &&
        kart.speed > 30 &&
        absDs < 4.4 &&
        absDl >= 2.2 &&
        absDl < 4.7
      ) {
        tv.nearMissCooldown = 1.6;
        kart.nearMissCount += 1;
        const gain = (tv.isOncoming ? 20 : 15) * tuning.nitroChargeRate;
        kart.nitro = Math.min(kart.nitroMax, kart.nitro + gain);
        registerComboAction(state, kart, tv.isOncoming ? 180 : 140);
        state.lastBannerText = tv.isOncoming
          ? `ROCE CONTRAMANO · +${Math.round(gain)} BOOST`
          : `ROCE TRÁFICO · +${Math.round(gain)} BOOST`;
        state.lastBannerTone = 'nitro';
        state.lastBannerTimer = 1.3;
        state.events.push({
          type: 'near_miss',
          actorId: kart.id,
          intensity: tv.isOncoming ? 0.72 : 0.55,
          worldPos: { ...kart.worldPos },
        });
      }

      // 2. Physical overlap with Traffic Vehicle
      const hitS =
        absDs < 3.7 ||
        sweptIntervalHitsTarget(kart.prevS, kart.s, tv.s, track.totalLength, 2.2);
      if (hitS && absDl < 2.2) {
        const trafficLocalX = Math.max(-0.85, Math.min(0.85, -(tv.lateral - kart.lateral) * 0.38));
        const frontImpact = { x: trafficLocalX, y: 0.52, z: 1.86 };

        if (tv.checkedTimer > 0 && tv.checkedById && tv.checkedById !== kart.id) {
          // A Burnout Traffic-Checked car slammed into a rival!
          const attacker = state.karts.find((k) => k.id === tv.checkedById) ?? null;
          applyWreck(state, kart, attacker, 'DERRIBO CON TRÁFICO', frontImpact);
          continue;
        }

        if (!tv.isOncoming && (kart.speed > 34 || kart.isBoosting || kart.overdriveTimer > 0)) {
          // Burnout Traffic Check: blast same-way traffic car forward!
          tv.checkedTimer = 2.0;
          tv.checkedById = kart.id;
          tv.speed = Math.max(kart.speed + 24, 72);
          tv.checkedLatVel = (tv.lateral >= kart.lateral ? 1 : -1) * 5.2;
          tv.s = wrapTrackS(kart.s + 4.3, track.totalLength);
          kart.speed = Math.max(24, kart.speed * 0.92);
          kart.nitro = Math.min(kart.nitroMax, kart.nitro + 12 * tuning.nitroChargeRate);
          accumulateKartDamage(kart, 0.24, frontImpact);
          registerComboAction(state, kart, 150);
          if (kart.isPlayer && !isAttractMode) {
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.34);
            state.lastBannerText = 'TRAFFIC CHECK · +12 BOOST';
            state.lastBannerTone = 'nitro';
            state.lastBannerTimer = 1.4;
          }
          state.events.push({
            type: 'traffic_check',
            actorId: kart.id,
            deformTargetId: kart.id,
            intensity: 0.78,
            worldPos: { ...tv.worldPos },
            impactLocal: frontImpact,
            impactZone: classifyImpactZone(frontImpact),
          });
        } else if (tv.isOncoming) {
          // Head-on oncoming collision!
          if (kart.overdriveTimer > 0 || kart.shieldTimer > 0) {
            tv.checkedTimer = 1.8;
            tv.checkedById = kart.id;
            tv.speed = 65;
            tv.checkedLatVel = (tv.lateral >= kart.lateral ? 1 : -1) * 14;
            if (kart.shieldTimer > 0 && kart.overdriveTimer <= 0) {
              kart.shieldTimer = 0;
              kart.invulnTimer = 0.8;
            }
          } else {
            // Find if a nearby rival slammed them into this oncoming car (Traffic Takedown!)
            let slammer: KartState | null = null;
            for (const other of state.karts) {
              if (other.id === kart.id || other.wreckTimer > 0) continue;
              if (
                Math.abs(signedTrackDelta(kart.s, other.s, track.totalLength)) < 9 &&
                Math.abs(kart.lateral - other.lateral) < 5.5
              ) {
                slammer = other;
                break;
              }
            }
            applyWreck(
              state,
              kart,
              slammer,
              slammer ? 'DERRIBO CONTRA TRÁFICO' : 'CHOQUE CONTRAMANO',
              frontImpact,
            );
          }
        } else {
          // Slow rear bump on same-way traffic: elastic slowdown without unfair wreck
          kart.speed = Math.min(kart.speed, Math.max(12, tv.speed - 2));
          kart.s = wrapTrackS(tv.s - 3.9, track.totalLength);
          accumulateKartDamage(kart, 0.16, frontImpact);
          if (kart.isPlayer && kart.collisionCooldown <= 0) {
            kart.collisionCooldown = 0.2;
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.2);
            state.events.push({
              type: 'kart_bump',
              actorId: kart.id,
              deformTargetId: kart.id,
              intensity: 0.54,
              worldPos: { ...tv.worldPos },
              impactLocal: frontImpact,
              impactZone: classifyImpactZone(frontImpact),
            });
          }
        }
      }
    }
  }
}

function updateSlipstreamDrafting(state: SimulationState, simDt: number): void {
  const { track, tuning } = state;
  for (const kart of state.karts) {
    if (kart.wreckTimer > 0 || kart.speed < 28) {
      kart.slipstreamCharge = Math.max(0, kart.slipstreamCharge - simDt * 1.8);
      kart.isDrafting = false;
      continue;
    }

    let inSlipstream = false;
    for (const leader of state.karts) {
      if (leader.id === kart.id || leader.wreckTimer > 0) continue;
      const ds = signedTrackDelta(kart.s, leader.s, track.totalLength);
      if (ds >= 4.5 && ds <= 27 && Math.abs(kart.lateral - leader.lateral) <= 2.45) {
        inSlipstream = true;
        break;
      }
    }

    if (inSlipstream) {
      kart.slipstreamCharge = Math.min(1, kart.slipstreamCharge + simDt * 1.35);
      kart.isDrafting = kart.slipstreamCharge >= 0.35;
      if (kart.isDrafting) {
        kart.nitro = Math.min(kart.nitroMax, kart.nitro + 10.5 * tuning.nitroChargeRate * simDt);
      }
    } else {
      kart.slipstreamCharge = Math.max(0, kart.slipstreamCharge - simDt * 1.4);
      kart.isDrafting = false;
    }
  }
}

/**
 * Polished 2D Separating-Axis / Normal-Split Collision Solver in Spline Space.
 * Resolves Longitudinal Rear-End Shunts separately from Lateral Side-Slams
 * and Guardrail Wall-Pin Takedowns, eliminating lateral teleport artifacts.
 */
function resolvePackCollisions(state: SimulationState): void {
  const { track, tuning } = state;
  const halfRoad = track.roadWidth * 0.5 - 1.35;

  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i];
      const b = state.karts[j];
      if (a.wreckTimer > 0 || b.wreckTimer > 0) continue;

      const ds = signedTrackDelta(a.s, b.s, track.totalLength); // positive means b is ahead of a
      const dl = b.lateral - a.lateral; // positive means b is to the right of a
      const absDs = Math.abs(ds);
      const absDl = Math.abs(dl);

      // 1. Burnout Near Miss (Roce) Detection for Player
      if (absDs < 3.8 && absDl >= KART_WIDTH + 0.15 && absDl < 4.6) {
        if (a.isPlayer && a.nearMissCooldown <= 0 && a.speed > 34) {
          a.nearMissCooldown = 1.5;
          a.nearMissCount += 1;
          a.nitro = Math.min(a.nitroMax, a.nitro + 18 * tuning.nitroChargeRate);
          registerComboAction(state, a, 140);
          state.lastBannerText = 'ROCE AL LÍMITE · +18 NITRO';
          state.lastBannerTone = 'nitro';
          state.lastBannerTimer = 1.3;
          state.events.push({
            type: 'near_miss',
            actorId: a.id,
            intensity: 0.5,
            worldPos: { ...a.worldPos },
          });
        }
      }

      // 2. Physical Bounding Overlap (KART_LENGTH x KART_WIDTH)
      if (absDs < KART_LENGTH && absDl < KART_WIDTH) {
        const penS = KART_LENGTH - absDs;
        const penL = KART_WIDTH - absDl;
        const normPenS = penS / KART_LENGTH;
        const normPenL = penL / KART_WIDTH;
        const midPos = {
          x: (a.worldPos.x + b.worldPos.x) * 0.5,
          y: (a.worldPos.y + b.worldPos.y) * 0.5,
          z: (a.worldPos.z + b.worldPos.z) * 0.5,
        };

        if (normPenS < normPenL) {
          // --- LONGITUDINAL REAR-END SHUNT / BUMP-DRAFT COLLISION ---
          const rear = ds >= 0 ? a : b;
          const front = ds >= 0 ? b : a;

          // Separate strictly along spline s (never sideways teleport!)
          const sepS = penS * 0.52;
          rear.s = wrapTrackS(rear.s - sepS, track.totalLength);
          front.s = wrapTrackS(front.s + sepS, track.totalLength);

          const closingSpeed = rear.speed - front.speed;
          const rearBoosted =
            rear.isBoosting || rear.overdriveTimer > 0 || rear.miniTurboTimer > 0 || rear.shieldTimer > 0;

          if (closingSpeed > 15 && rearBoosted) {
            // Burnout Rear Shunt Takedown!
            front.lateralVel += (front.lateral >= 0 ? 1 : -1) * 8.5;
            const noseHit = { x: 0, y: 0.52, z: 1.84 };
            accumulateKartDamage(rear, 0.20, noseHit);
            applyWreck(state, front, rear, 'DERRIBO POR ALCANCE', { x: 0, y: 0.56, z: -1.84 });
          } else if (closingSpeed > 1) {
            // Elastic longitudinal momentum transfer (e = 0.35)
            const impulse = closingSpeed * 0.55;
            front.speed = Math.min(tuning.maxBaseSpeed * 1.45, front.speed + impulse * 0.72);
            rear.speed = Math.max(8, rear.speed - impulse * 0.42);
            front.hitFlashTimer = 0.06;
            rear.hitFlashTimer = 0.06;
            const bumpSeverity = Math.min(0.88, 0.35 + closingSpeed * 0.028);
            const rearNoseLocal = { x: 0, y: 0.48, z: 1.84 };
            if (closingSpeed > 6.5) {
              accumulateKartDamage(rear, bumpSeverity * 0.28, rearNoseLocal);
              accumulateKartDamage(front, bumpSeverity * 0.28, { x: 0, y: 0.52, z: -1.84 });
            }
            if ((rear.isPlayer || front.isPlayer) && rear.collisionCooldown <= 0) {
              rear.collisionCooldown = 0.16;
              state.cameraTrauma = Math.min(1, state.cameraTrauma + Math.min(0.32, closingSpeed * 0.015));
              state.events.push({
                type: 'kart_bump',
                actorId: rear.id,
                targetId: front.id,
                deformTargetId: rear.id,
                intensity: bumpSeverity,
                worldPos: midPos,
                impactLocal: rearNoseLocal,
                impactZone: classifyImpactZone(rearNoseLocal),
              });
            }
          }
        } else {
          // --- LATERAL SIDE-BY-SIDE SLAM / WALL-PIN TAKEDOWN ---
          const pushDir = dl >= 0 ? 1 : -1;
          const sepL = penL * 0.54;
          a.lateral = Math.max(-halfRoad, Math.min(halfRoad, a.lateral - pushDir * sepL));
          b.lateral = Math.max(-halfRoad, Math.min(halfRoad, b.lateral + pushDir * sepL));

          // Lateral closing velocity toward each other
          const closingLat = (a.lateralVel - b.lateralVel) * pushDir;
          const relFwd = Math.abs(a.speed - b.speed);

          const aPower =
            (Math.max(0, closingLat) +
              Math.abs(a.lateralVel) * 0.45 +
              relFwd * 0.45 +
              (a.isBoosting ? 11.5 : 0) +
              (a.miniTurboTimer > 0 ? 7.5 : 0) +
              (a.shieldTimer > 0 ? 10 : 0) +
              (a.overdriveTimer > 0 ? 26 : 0)) *
            a.weightStat;

          const bPower =
            (Math.max(0, closingLat) +
              Math.abs(b.lateralVel) * 0.45 +
              relFwd * 0.45 +
              (b.isBoosting ? 11.5 : 0) +
              (b.miniTurboTimer > 0 ? 7.5 : 0) +
              (b.shieldTimer > 0 ? 10 : 0) +
              (b.overdriveTimer > 0 ? 26 : 0)) *
            b.weightStat;

          const aNearWall = Math.abs(a.lateral) >= halfRoad - 1.5;
          const bNearWall = Math.abs(b.lateral) >= halfRoad - 1.5;

          const threshB = bNearWall
            ? tuning.takedownImpulseThreshold * 0.82
            : tuning.takedownImpulseThreshold;
          const threshA = aNearWall
            ? tuning.takedownImpulseThreshold * 0.82
            : tuning.takedownImpulseThreshold;

          // Smooth elastic lateral rebound without violent jitter
          const rebound = Math.min(13.5, 6.5 + Math.max(0, closingLat) * 0.48);
          a.lateralVel = -pushDir * rebound * 0.85;
          b.lateralVel = pushDir * rebound * 0.85;

          // Vehicle local +X = track LEFT, -X = track RIGHT:
          // pushDir = +1 means b is right of a -> a is hit on local -X (right), b is hit on local +X (left).
          const aSideImpact = { x: -pushDir * 0.96, y: 0.54, z: 0.25 };
          const bSideImpact = { x: pushDir * 0.96, y: 0.54, z: 0.25 };

          if (aPower >= threshB && aPower > bPower + 3.0) {
            const label = bNearWall ? 'DERRIBO CONTRA GUARNICIÓN' : 'DERRIBO SLAM LATERAL';
            accumulateKartDamage(a, 0.16, aSideImpact);
            applyWreck(state, b, a, label, bSideImpact);
          } else if (bPower >= threshA && bPower > aPower + 3.0) {
            const label = aNearWall ? 'DERRIBO CONTRA GUARNICIÓN' : 'DERRIBO SLAM LATERAL';
            accumulateKartDamage(b, 0.16, bSideImpact);
            applyWreck(state, a, b, label, aSideImpact);
          } else {
            // Paint-trading side rub: sparks + camera crunch, fair momentum exchange
            a.hitFlashTimer = 0.07;
            b.hitFlashTimer = 0.07;
            const sideSeverity = Math.min(0.85, 0.45 + Math.max(0, closingLat) * 0.04);
            if (closingLat > 3.0 || relFwd > 10) {
              accumulateKartDamage(a, sideSeverity * 0.28, aSideImpact);
              accumulateKartDamage(b, sideSeverity * 0.28, bSideImpact);
            }
            if ((a.isPlayer || b.isPlayer) && a.collisionCooldown <= 0) {
              a.collisionCooldown = 0.14;
              b.collisionCooldown = 0.14;
              state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.22);
              state.events.push({
                type: 'kart_bump',
                actorId: a.id,
                targetId: b.id,
                deformTargetId: a.id,
                intensity: sideSeverity,
                worldPos: midPos,
                impactLocal: aSideImpact,
                impactZone: classifyImpactZone(aSideImpact),
              });
            }
          }
        }
      }
    }
  }
}

export function stepSimulation(
  state: SimulationState,
  playerInput: InputState,
  rawDt: number,
  isAttractMode = false,
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.events.length = 0;

  state.cameraTrauma = Math.max(0, state.cameraTrauma - dt * 1.9);
  if (state.lastBannerTimer > 0) {
    state.lastBannerTimer = Math.max(0, state.lastBannerTimer - dt);
    if (state.lastBannerTimer === 0) state.lastBannerText = '';
  }

  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return;
  }

  // Mario Kart / Burnout 3 Starting Grid Countdown & Rocket Start Launch!
  if (state.countdown > 0 && !isAttractMode) {
    state.countdown = Math.max(0, state.countdown - dt);
    const nextStage =
      state.countdown > 1.75 ? 3 : state.countdown > 0.9 ? 2 : state.countdown > 0 ? 1 : 0;
    const player = state.karts[0];

    if (nextStage !== state.countdownStage) {
      state.countdownStage = nextStage;
      if (nextStage > 0) {
        state.events.push({
          type: 'countdown_beep',
          actorId: player.id,
          label: String(nextStage),
          intensity: 0.55 + (3 - nextStage) * 0.15,
          worldPos: { ...player.worldPos },
        });
      } else {
        state.events.push({
          type: 'countdown_go',
          actorId: player.id,
          label: 'GO',
          intensity: 1.0,
          worldPos: { ...player.worldPos },
        });
      }
    }

    if (playerInput.throttle) {
      state.countdownRevTime += dt;
      player.rpm = Math.min(1, 0.28 + state.countdownRevTime * 0.48);
      player.turboSpool = Math.min(1, player.turboSpool + dt * 2.2);
      player.bodyPitch = -0.025;
    } else {
      state.countdownRevTime = Math.max(0, state.countdownRevTime - dt * 1.45);
      player.rpm = Math.max(0.2, player.rpm - dt * 1.2);
      player.turboSpool = Math.max(0, player.turboSpool - dt * 2.0);
      player.bodyPitch *= 0.85;
    }

    if (state.countdown > 0) {
      for (const k of state.karts) {
        k.speed = 0;
        k.pilotAnimState =
          k.isPlayer && playerInput.throttle && state.countdownRevTime > 0.3
            ? 'boost_fist'
            : 'idle_drive';
      }
      return;
    }

    // Countdown just hit 0 -> evaluate Rocket Start sweet-spot!
    if (state.countdownRevTime >= 0.35 && state.countdownRevTime <= 1.45) {
      state.rocketStartResult = 'perfect';
      player.speed = 32;
      player.miniTurboTimer = 1.25;
      player.miniTurboPower = state.tuning.miniTurboBonus * 1.45;
      player.nitro = Math.min(player.nitroMax, player.nitro + 25 * state.tuning.nitroChargeRate);
      player.pilotCelebrateTimer = 0.85;
      state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.36);
      state.lastBannerText = 'SALIDA TURBO PERFECTA · +25 BOOST';
      state.lastBannerTone = 'nitro';
      state.lastBannerTimer = 1.85;
      registerComboAction(state, player, 250);
      state.events.push({
        type: 'rocket_start',
        actorId: player.id,
        label: 'perfect',
        intensity: 1.0,
        worldPos: { ...player.worldPos },
      });
    } else if (
      (state.countdownRevTime >= 0.12 && state.countdownRevTime < 0.35) ||
      (state.countdownRevTime > 1.45 && state.countdownRevTime <= 1.95)
    ) {
      state.rocketStartResult = 'good';
      player.speed = 20;
      player.miniTurboTimer = 0.65;
      player.miniTurboPower = state.tuning.miniTurboBonus * 0.85;
      player.nitro = Math.min(player.nitroMax, player.nitro + 12 * state.tuning.nitroChargeRate);
      state.lastBannerText = 'SALIDA RÁPIDA · +12 BOOST';
      state.lastBannerTone = 'nitro';
      state.lastBannerTimer = 1.4;
      state.events.push({
        type: 'rocket_start',
        actorId: player.id,
        label: 'good',
        intensity: 0.65,
        worldPos: { ...player.worldPos },
      });
    } else if (state.countdownRevTime > 1.95) {
      state.rocketStartResult = 'stall';
      player.speed = 4;
      player.tireSlip = 1.0;
      state.lastBannerText = 'MOTOR AHOGADO';
      state.lastBannerTone = 'takedown';
      state.lastBannerTimer = 1.2;
    }
  }

  let timeScale = 1.0;
  if (state.slowMoTimer > 0) {
    state.slowMoTimer = Math.max(0, state.slowMoTimer - dt);
    timeScale = 0.42;
  }

  const simDt = dt * timeScale;
  state.raceTime += simDt;

  const { track, tuning } = state;
  const halfRoad = track.roadWidth * 0.5 - 1.35;

  for (const box of state.itemBoxes) {
    if (box.respawnTimer > 0) {
      box.respawnTimer = Math.max(0, box.respawnTimer - simDt);
    }
  }

  // Evaluate Slipstream Drafting across pack before velocity integration
  updateSlipstreamDrafting(state, simDt);

  for (const kart of state.karts) {
    kart.prevS = kart.s;
    if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - simDt);
    if (kart.hitFlashTimer > 0) kart.hitFlashTimer = Math.max(0, kart.hitFlashTimer - simDt);
    if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - simDt);
    if (kart.overdriveTimer > 0) kart.overdriveTimer = Math.max(0, kart.overdriveTimer - simDt);
    if (kart.nearMissCooldown > 0) kart.nearMissCooldown = Math.max(0, kart.nearMissCooldown - simDt);
    if (kart.wallGrindTimer > 0) kart.wallGrindTimer = Math.max(0, kart.wallGrindTimer - simDt);
    if (kart.collisionCooldown > 0) kart.collisionCooldown = Math.max(0, kart.collisionCooldown - simDt);
    if (kart.miniTurboTimer > 0) kart.miniTurboTimer = Math.max(0, kart.miniTurboTimer - simDt);
    if (kart.shiftKickTimer > 0) kart.shiftKickTimer = Math.max(0, kart.shiftKickTimer - simDt);
    if (kart.rampCooldown > 0) kart.rampCooldown = Math.max(0, kart.rampCooldown - simDt);
    if (kart.comboTimer > 0) {
      kart.comboTimer = Math.max(0, kart.comboTimer - simDt);
      if (kart.comboTimer === 0) kart.comboCount = 0;
    }

    // Smoothly damp suspension landing compression back to 0
    kart.suspensionBounce *= Math.exp(-14 * simDt);

    const input: InputState =
      kart.isPlayer && !isAttractMode && !kart.finished
        ? playerInput
        : buildAiInput(state, kart, simDt);

    kart.pilotCelebrateTimer = Math.max(0, kart.pilotCelebrateTimer - simDt);
    kart.pilotThrowTimer = Math.max(0, kart.pilotThrowTimer - simDt);

    if (kart.itemRouletteTimer > 0) {
      kart.itemRouletteTimer = Math.max(0, kart.itemRouletteTimer - simDt);
      if (kart.itemRouletteTimer === 0 && kart.pendingItem !== 'none') {
        kart.heldItem = kart.pendingItem;
        kart.pendingItem = 'none';
        if (kart.isPlayer && !isAttractMode) {
          const itemLabels: Record<ItemType, string> = {
            none: '',
            homing_shell: 'PODER: CAPARAZÓN BUSCADOR',
            scrap_mine: 'PODER: MINA DE CHATARRA',
            armor_shield: 'PODER: ESCUDO DE CHOQUE',
            star_overdrive: 'PODER: SOBREVOLTAJE ESTELAR',
          };
          state.lastBannerText = itemLabels[kart.heldItem];
          state.lastBannerTone = 'item';
          state.lastBannerTimer = 1.65;
        }
        state.events.push({
          type: 'item_ready',
          actorId: kart.id,
          label: kart.heldItem,
          intensity: 0.72,
          worldPos: { ...kart.worldPos },
        });
      }
    }

    if (input.useItem && (kart.heldItem !== 'none' || kart.itemRouletteTimer > 0)) {
      triggerItemUse(state, kart);
    }

    if (kart.wreckTimer > 0) {
      kart.wreckTimer = Math.max(0, kart.wreckTimer - simDt);
      kart.speed = Math.max(6, kart.speed - 22 * simDt);
      kart.headingOffset += kart.wreckSpinSpeed * simDt;
      kart.wreckPitch = Math.max(0, kart.wreckPitch - simDt * 0.35);

      // Burnout 3 AFTERTOUCH: player can steer tumbling wreck into rivals for an Aftertouch Takedown!
      if (kart.aftertouchActive && kart.isPlayer && !isAttractMode) {
        const atSteer =
          input.steerAxis !== undefined && Math.abs(input.steerAxis) > 0.001
            ? Math.max(-1, Math.min(1, input.steerAxis))
            : (input.right ? 1 : 0) - (input.left ? 1 : 0);
        kart.lateralVel += atSteer * 42 * simDt;
        kart.lateralVel = Math.max(-18, Math.min(18, kart.lateralVel));
        for (const rival of state.karts) {
          if (rival.id === kart.id || rival.wreckTimer > 0) continue;
          const dsR = Math.abs(signedTrackDelta(kart.s, rival.s, track.totalLength));
          const dlR = Math.abs(kart.lateral - rival.lateral);
          if (dsR < KART_LENGTH + 0.6 && dlR < KART_WIDTH + 0.5) {
            const atDir = rival.lateral >= kart.lateral ? 1 : -1;
            applyWreck(state, rival, kart, 'DERRIBO AFTERTOUCH', {
              x: atDir * 0.96,
              y: 0.54,
              z: 0.4,
            });
            kart.aftertouchActive = false;
            break;
          }
        }
      }

      kart.lateral += kart.lateralVel * simDt;
      kart.lateralVel *= Math.exp(-3.0 * simDt);
      if (Math.abs(kart.lateral) > halfRoad) {
        kart.lateral = Math.sign(kart.lateral) * halfRoad;
        kart.lateralVel *= -0.45;
      }
      const prevS = kart.s;
      kart.s = wrapTrackS(kart.s + kart.speed * simDt, track.totalLength);
      kart.totalDistance += signedTrackDelta(prevS, kart.s, track.totalLength);
      if (kart.wreckTimer <= 0) {
        kart.headingOffset = 0;
        kart.wreckPitch = 0;
        kart.aftertouchActive = false;
      }
      const w = trackToWorld(track, kart.s, kart.lateral, Math.max(0, kart.hopHeight));
      kart.worldPos = w.pos;
      kart.worldYaw = w.yaw - kart.headingOffset;
      kart.worldPitch = w.pitch + kart.wreckPitch;
      kart.worldBank = w.sample.bankAngle;
      kart.pilotAnimState = resolvePilotAnimState({
        wreckTimer: kart.wreckTimer,
        finished: kart.finished,
        rank: kart.rank,
        celebrateTimer: kart.pilotCelebrateTimer,
        hopHeight: kart.hopHeight,
        itemThrowTimer: kart.pilotThrowTimer,
        isBoosting: kart.isBoosting,
        miniTurboTimer: kart.miniTurboTimer,
        overdriveTimer: kart.overdriveTimer,
        steerSmoothed: kart.steerSmoothed,
        driftDir: kart.driftDir,
      });
      continue;
    }

    // Pro Driving: True Analog Joystick / Gamepad Steering + Crisp Counter-Steer Snap & Caster Return
    const hasAnalog = input.steerAxis !== undefined && Math.abs(input.steerAxis) > 0.001;
    const rawSteer = hasAnalog
      ? Math.max(-1, Math.min(1, input.steerAxis!))
      : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (rawSteer !== 0) {
      const isCounterSteer =
        kart.steerSmoothed !== 0 && Math.sign(rawSteer) !== Math.sign(kart.steerSmoothed);
      const steerRate = hasAnalog ? 26.0 : isCounterSteer ? 22.5 : 14.2;
      kart.steerSmoothed += (rawSteer - kart.steerSmoothed) * Math.min(1, simDt * steerRate);
    } else {
      // Crisp self-centering caster return (zero lane wobble)
      kart.steerSmoothed += (0 - kart.steerSmoothed) * Math.min(1, simDt * 15.5);
      if (Math.abs(kart.steerSmoothed) < 0.008) kart.steerSmoothed = 0;
    }
    const steerInput = kart.steerSmoothed;
    const sample = sampleTrackAt(track, kart.s);

    // Hop & Mario Kart Drift Initiation (disabled while airborne on jump ramp — drift key performs Air Trick!)
    const canDrift = input.drift && kart.speed > 18 && !kart.airborne;
    if (canDrift && !kart.isDrifting) {
      kart.hopVel = 5.6;
      const dir = steerInput !== 0 ? (steerInput > 0 ? 1 : -1) : sample.curvature >= 0 ? 1 : -1;
      kart.isDrifting = true;
      kart.driftDir = dir;
      kart.driftCharge = 0;
      kart.driftTier = 0;
      state.events.push({
        type: 'hop',
        actorId: kart.id,
        intensity: 0.45,
        worldPos: { ...kart.worldPos },
      });
    } else if (!canDrift && kart.isDrifting) {
      const tier = kart.driftTier;
      if (tier > 0) {
        const tierMult = tier === 1 ? 0.62 : tier === 2 ? 1.02 : 1.48;
        kart.miniTurboTimer = 0.72 + tier * 0.45;
        kart.miniTurboPower = tuning.miniTurboBonus * tierMult;
        kart.miniTurbosTriggered += 1;
        kart.nitro = Math.min(kart.nitroMax, kart.nitro + (8 + tier * 7) * tuning.nitroChargeRate);
        registerComboAction(state, kart, 100 * tier);
        if (kart.isPlayer) {
          state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.16 + tier * 0.08);
          state.lastBannerText =
            tier === 3
              ? 'ULTRA MINI-TURBO MORADO'
              : tier === 2
                ? 'SUPER MINI-TURBO NARANJA'
                : 'MINI-TURBO AZUL';
          state.lastBannerTone = 'nitro';
          state.lastBannerTimer = 1.4;
        }
        state.events.push({
          type: 'miniturbo',
          actorId: kart.id,
          intensity: 0.5 + tier * 0.18,
          worldPos: { ...kart.worldPos },
        });
      }
      kart.isDrifting = false;
      kart.driftDir = 0;
      kart.driftCharge = 0;
      kart.driftTier = 0;
    }

    // Mid-Air Trick Activation (Mario Kart Jump Boost!)
    if (kart.airborne && !kart.airTrickDone && kart.hopHeight > 0.4) {
      const wantsTrick = kart.isPlayer && !isAttractMode ? input.drift : kart.hopVel < 4.5;
      if (wantsTrick) {
        kart.airTrickDone = true;
        kart.airTrickSpin = Math.PI * 2;
        kart.airTricksCount += 1;
        kart.pilotCelebrateTimer = 0.95;
        kart.nitro = Math.min(kart.nitroMax, kart.nitro + 18 * tuning.nitroChargeRate);
        registerComboAction(state, kart, 220);
        if (kart.isPlayer && !isAttractMode) {
          state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.22);
          state.lastBannerText = 'TRUCO AÉREO 360° · +18 BOOST';
          state.lastBannerTone = 'nitro';
          state.lastBannerTimer = 1.5;
        }
        state.events.push({
          type: 'air_trick',
          actorId: kart.id,
          intensity: 0.85,
          worldPos: { ...kart.worldPos },
        });
      }
    }
    if (kart.airTrickSpin > 0) {
      kart.airTrickSpin = Math.max(0, kart.airTrickSpin - simDt * Math.PI * 3.1);
    }

    if (kart.hopHeight > 0 || kart.hopVel !== 0) {
      kart.hopHeight += kart.hopVel * simDt;
      kart.hopVel -= 28 * simDt;
      if (kart.hopHeight <= 0) {
        kart.hopHeight = 0;
        kart.hopVel = 0;
        if (kart.airborne) {
          if (kart.airTrickDone) {
            kart.miniTurboTimer = Math.max(kart.miniTurboTimer, 1.05);
            kart.miniTurboPower = Math.max(kart.miniTurboPower, tuning.miniTurboBonus * 1.18);
            kart.suspensionBounce = -0.32;
          } else {
            kart.suspensionBounce = -0.26;
          }
          kart.airborne = false;
          kart.airTrickDone = false;
          kart.airTrickSpin = 0;
        } else {
          kart.suspensionBounce = -0.22; // tactile landing squash
        }
      }
    }

    if (kart.isDrifting) {
      const sameDir = Math.sign(rawSteer) === kart.driftDir;
      const tightenBonus = sameDir ? 1.38 : rawSteer === 0 ? 1.0 : 0.68;
      kart.driftCharge += simDt * tightenBonus * kart.driftStat;
      kart.driftTier = computeDriftTier(kart.driftCharge);
      kart.nitro = Math.min(kart.nitroMax, kart.nitro + 14.0 * tuning.nitroChargeRate * simDt);
    }

    // Burnout 3 ONCOMING (CONTRAMANO) Risk-Reward Boost Fill on left half of boulevard
    kart.isOncoming = kart.lateral < -1.1 && kart.speed > 26;
    if (kart.isOncoming && !kart.isBoosting) {
      kart.nitro = Math.min(kart.nitroMax, kart.nitro + 16.5 * tuning.nitroChargeRate * simDt);
    }

    const wantsNitro = input.nitro && kart.nitro > 1.5 && (input.throttle || kart.speed > 12);
    kart.isBoosting = wantsNitro;
    if (kart.isBoosting) {
      kart.nitro = Math.max(0, kart.nitro - 21 * simDt);
    }

    // Pro Driving: 6-Speed Gearbox, Smooth Throttle & Torque Curve
    const throttleTarget = input.throttle || kart.isBoosting || kart.overdriveTimer > 0 ? 1 : 0;
    const prevThrottleSmoothed = kart.throttleSmoothed;
    const wasBraking = kart.isBraking;
    kart.throttleSmoothed +=
      (throttleTarget - kart.throttleSmoothed) * Math.min(1, simDt * (throttleTarget > 0 ? 10.5 : 7.5));
    kart.isBraking = input.brake && kart.speed > 2 && !kart.isBoosting;

    // Immediate hydraulic caliper bite & tire lockup chirp when slamming brakes at speed
    if (!wasBraking && kart.isBraking && kart.speed > 26 && kart.isPlayer && !isAttractMode) {
      state.events.push({
        type: 'brake_lockup',
        actorId: kart.id,
        intensity: Math.min(1, kart.speed / 65),
        worldPos: { ...kart.worldPos },
      });
    }

    const prevGear = kart.gear;
    const gearData = computeGearAndTorque(kart.speed, tuning.maxBaseSpeed);
    kart.gear = gearData.gear;
    kart.rpm = kart.shiftKickTimer > 0 ? Math.max(0.45, gearData.rpm - 0.16) : gearData.rpm;
    if (kart.gear > prevGear && kart.speed > 12) {
      kart.shiftKickTimer = 0.13;
      if (kart.isPlayer && !isAttractMode) {
        state.events.push({
          type: 'gear_shift',
          actorId: kart.id,
          intensity: 0.45 + kart.turboSpool * 0.45,
          worldPos: { ...kart.worldPos },
        });
      }
    } else if (kart.gear < prevGear && kart.speed > 14 && (kart.isBraking || throttleTarget === 0)) {
      // Heel-toe rev-match downshift exhaust bark under braking / corner entry
      if (kart.isPlayer && !isAttractMode) {
        state.events.push({
          type: 'downshift_blip',
          actorId: kart.id,
          intensity: Math.min(1, 0.45 + kart.speed / 70),
          worldPos: { ...kart.worldPos },
        });
      }
    }

    let maxSpeed = tuning.maxBaseSpeed * kart.speedStat;
    if (!kart.isPlayer && !isAttractMode) {
      const player = state.karts[0];
      const deltaToPlayer = player.totalDistance - kart.totalDistance;
      const rubberBand = Math.max(-0.14, Math.min(0.18, deltaToPlayer * 0.0022));
      const archetypeSpeed =
        kart.archetype === 'drifter' ? 0.99 : kart.archetype === 'aggressor' ? 1.01 : 0.98;
      maxSpeed *= (0.91 + 0.08 * tuning.aiAggression + rubberBand) * archetypeSpeed;
    }

    if (kart.isBoosting) maxSpeed *= tuning.nitroSpeedMultiplier;
    if (kart.overdriveTimer > 0) maxSpeed *= 1.32;
    if (kart.miniTurboTimer > 0) maxSpeed += kart.miniTurboPower;
    if (kart.isDrafting) maxSpeed += 12 * kart.slipstreamCharge;

    // Realistic progressive acceleration + Turbo Spool + visceral Burnout 3 Boost surge
    const isBoostSurge = kart.isBoosting || kart.overdriveTimer > 0 || kart.miniTurboTimer > 0;
    const prevTurboSpool = kart.turboSpool;
    if (isBoostSurge) {
      kart.turboSpool = Math.min(1, kart.turboSpool + simDt * 4.8);
    } else if (throttleTarget > 0) {
      kart.turboSpool = Math.min(1, kart.turboSpool + simDt * 1.45);
    } else {
      kart.turboSpool = Math.max(0, kart.turboSpool - simDt * 2.1);
    }

    // Wastegate blow-off valve flutter when lifting throttle off high turbo boost
    if (
      prevTurboSpool > 0.62 &&
      prevThrottleSmoothed > 0.5 &&
      throttleTarget === 0 &&
      !isBoostSurge &&
      kart.speed > 20 &&
      kart.isPlayer &&
      !isAttractMode
    ) {
      state.events.push({
        type: 'turbo_blowoff',
        actorId: kart.id,
        intensity: prevTurboSpool,
        worldPos: { ...kart.worldPos },
      });
    }

    const baseAccel = isBoostSurge ? 58 : 27.0;
    const tractionRamp = 0.36 + 0.64 * kart.throttleSmoothed;
    const spoolBoost = 1.0 + kart.turboSpool * 0.14;
    const accel = baseAccel * gearData.torqueMult * tractionRamp * spoolBoost;
    const prevSpeed = kart.speed;

    // Slight realistic tire cornering scrub when carving hard without boost
    const cornerScrub =
      !isBoostSurge && Math.abs(kart.lateralVel) > 9.0
        ? Math.min(3.8, (Math.abs(kart.lateralVel) - 9.0) * 0.22)
        : 0;

    if (throttleTarget > 0) {
      if (kart.speed < maxSpeed) {
        kart.speed = Math.min(maxSpeed, Math.max(0, kart.speed + (accel - cornerScrub) * simDt));
      } else {
        kart.speed = Math.max(maxSpeed, kart.speed - 22 * simDt);
      }
    } else if (input.brake) {
      kart.speed = Math.max(0, kart.speed - 56 * simDt);
    } else {
      // Smooth realistic coasting (aerodynamic drag + engine braking)
      const aeroDrag = 7.2 + kart.speed * 0.095;
      kart.speed = Math.max(0, kart.speed - aeroDrag * simDt);
    }

    // Dynamic chassis pitch & real-time longitudinal acceleration telemetry (drives audio DSP)
    const longAccel = (kart.speed - prevSpeed) / Math.max(0.005, simDt);
    kart.longitudinalAccel = longAccel;
    const targetPitch = kart.isBraking
      ? 0.064
      : Math.max(-0.052, Math.min(0.045, -longAccel * 0.0014 - (kart.isBoosting ? 0.022 : 0)));
    kart.bodyPitch += (targetPitch - kart.bodyPitch) * Math.min(1, simDt * 10.5);

    // Pro Curve Turning Physics: Banking-assisted grip + Trail-Braking apex turn-in + guaranteed authority!
    const lowSpeedRamp = kart.speed < 0.8 ? 0 : Math.min(1, Math.max(0.28, kart.speed / 13));
    const highSpeedStability = 1.0 - Math.min(0.14, Math.max(0, (kart.speed - 48) * 0.0035));
    const trailBrakeTurnIn = kart.isBraking && kart.speed > 20 ? 1.18 : 1.0;
    let targetLateralVel = 0;
    if (kart.isDrifting) {
      const baseSlide = kart.driftDir * 11.4 * tuning.driftGripFactor;
      const counterMod = steerInput * 12.6 * tuning.driftGripFactor;
      targetLateralVel = (baseSlide + counterMod) * lowSpeedRamp;
    } else {
      targetLateralVel = steerInput * 22.4 * lowSpeedRamp * highSpeedStability * trailBrakeTurnIn;
    }

    // Real cornering physics: outward centrifugal push partially offset by inward road banking
    const rawCentrifugal = -sample.curvature * kart.speed * 0.62;
    const bankAssist = -Math.sin(sample.bankAngle) * 14.0;
    const netCentrifugal = Math.max(-7.2, Math.min(7.2, rawCentrifugal + bankAssist));
    const lateralGripRate = kart.isDrifting ? 9.6 : 15.2;
    kart.lateralVel +=
      ((targetLateralVel + netCentrifugal) - kart.lateralVel) * Math.min(1, simDt * lateralGripRate);
    kart.lateral += kart.lateralVel * simDt;

    // Live Tire Slip metric (0..1) driving 3D asphalt skid-marks and tire audio
    const targetSlip =
      kart.wreckTimer > 0
        ? 0.9
        : kart.isDrifting
          ? 0.72 + kart.driftTier * 0.09
          : kart.isBraking && kart.speed > 24
            ? 0.65
            : Math.abs(kart.lateralVel) > 13.5 && kart.speed > 28
              ? Math.min(0.65, (Math.abs(kart.lateralVel) - 13.5) * 0.08)
              : 0;
    kart.tireSlip += (targetSlip - kart.tireSlip) * Math.min(1, simDt * 12);

    // Polished Curb / Guardrail Wall Collision (Soft Brush vs Heavy Slam with real-time deformation)
    if (Math.abs(kart.lateral) > halfRoad) {
      const side = Math.sign(kart.lateral);
      kart.lateral = side * halfRoad;
      const impactLat = Math.abs(kart.lateralVel);
      const isHeavyWallSlam = impactLat > 7.8 || (impactLat > 5.4 && kart.speed > 38);
      if (isHeavyWallSlam) {
        kart.lateralVel = -side * Math.min(7.8, impactLat * 0.44);
        kart.speed = Math.max(14, kart.speed * 0.88);
        kart.wallGrindTimer = 0.42;
        kart.suspensionBounce = -0.22;
        kart.hitFlashTimer = Math.max(kart.hitFlashTimer, 0.08);

        if (kart.collisionCooldown <= 0) {
          kart.collisionCooldown = 0.22;
          const severity = Math.min(
            1.0,
            0.52 + Math.max(0, impactLat - 5.2) * 0.055 + Math.max(0, kart.speed - 32) * 0.007,
          );
          // Vehicle local +X = track LEFT (-lateral), -X = track RIGHT (+lateral)
          const wallLocalImpact = {
            x: -side * 0.98,
            y: 0.52,
            z: 0.96,
          };
          accumulateKartDamage(kart, 0.24 + severity * 0.26, wallLocalImpact);

          if (kart.isPlayer && !isAttractMode) {
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.24 + severity * 0.26);
          }
          state.events.push({
            type: 'wall_scrape',
            actorId: kart.id,
            deformTargetId: kart.id,
            intensity: severity,
            worldPos: { ...kart.worldPos },
            impactLocal: wallLocalImpact,
            impactZone: classifyImpactZone(wallLocalImpact),
          });
        }
      } else {
        kart.lateralVel = -side * Math.min(2.2, impactLat * 0.2);
        kart.speed = Math.max(14, kart.speed * (1 - 0.42 * simDt));
        kart.wallGrindTimer = 0.16;
      }
    }

    // Authentic Slip-Angle Yaw + Responsive Front Wheel Lock + Weight-Transfer Body Roll
    const slipYaw = Math.max(-0.22, Math.min(0.22, kart.lateralVel * 0.011));
    const desiredHeading = kart.isDrifting
      ? kart.driftDir * 0.38 + steerInput * 0.18
      : steerInput * 0.15 + slipYaw * 0.55;
    kart.headingOffset += (desiredHeading - kart.headingOffset) * Math.min(1, simDt * 12.5);
    kart.steerAngle += (steerInput * 0.54 - kart.steerAngle) * Math.min(1, simDt * 16.0);
    const targetRoll = Math.max(
      -0.078,
      Math.min(0.078, -(kart.lateralVel * 0.0034 + steerInput * 0.022)),
    );
    kart.bodyRoll += (targetRoll - kart.bodyRoll) * Math.min(1, simDt * 14.0);
    kart.wheelSpin += (kart.speed * simDt) / 0.42;

    const prevS = kart.s;
    const ds = kart.speed * simDt;
    kart.s = wrapTrackS(kart.s + ds, track.totalLength);
    kart.totalDistance += ds;

    if (
      prevS > track.totalLength * 0.75 &&
      kart.s < track.totalLength * 0.25 &&
      kart.totalDistance > track.totalLength * 0.6
    ) {
      const lapDuration = Math.max(1, state.raceTime - kart.lapStartTime);
      if (kart.bestLapTime === null || lapDuration < kart.bestLapTime) {
        kart.bestLapTime = lapDuration;
      }
      kart.lapStartTime = state.raceTime;
      kart.lap += 1;
      if (kart.lap > tuning.totalLaps && !kart.finished) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        if (kart.isPlayer && !isAttractMode) {
          state.finished = true;
          state.events.push({
            type: 'race_finish',
            actorId: kart.id,
            intensity: 1.0,
            worldPos: { ...kart.worldPos },
          });
        }
      } else if (kart.isPlayer && !isAttractMode) {
        state.lastBannerText = `VUELTA ${kart.lap} / ${tuning.totalLaps}`;
        state.lastBannerTone = 'lap';
        state.lastBannerTimer = 2.0;
        state.events.push({
          type: 'lap_complete',
          actorId: kart.id,
          intensity: 0.8,
          worldPos: { ...kart.worldPos },
        });
      }
    }

    // Swept Boost Pad Detection (zero tunneling at 300+ km/h)
    for (const pad of track.boostPads) {
      if (
        sweptIntervalHitsTarget(prevS, kart.s, pad.s, track.totalLength, pad.length * 0.5) &&
        Math.abs(kart.lateral - pad.lateralOffset) < pad.width * 0.76
      ) {
        if (kart.miniTurboTimer < 0.65) {
          kart.miniTurboTimer = 0.88;
          kart.miniTurboPower = tuning.miniTurboBonus * 1.18;
          kart.nitro = Math.min(kart.nitroMax, kart.nitro + 15 * tuning.nitroChargeRate);
          if (kart.isPlayer) {
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.16);
          }
          state.events.push({
            type: 'boost_pad',
            actorId: kart.id,
            intensity: 0.65,
            worldPos: { ...kart.worldPos },
          });
        }
      }
    }

    // Swept 3D Jump Ramp Launch Detection
    if (!kart.airborne && kart.rampCooldown <= 0 && kart.speed > 18) {
      for (const ramp of track.jumpRamps) {
        if (
          sweptIntervalHitsTarget(prevS, kart.s, ramp.s, track.totalLength, ramp.length * 0.5) &&
          Math.abs(kart.lateral - ramp.lateralOffset) < ramp.width * 0.68
        ) {
          const speedScale = Math.min(1.22, Math.max(0.75, kart.speed / 50));
          kart.hopVel = Math.max(10.2, ramp.launchVel * speedScale);
          kart.hopHeight = Math.max(kart.hopHeight, 0.35);
          kart.airborne = true;
          kart.airTrickDone = false;
          kart.rampCooldown = 0.72;
          kart.isDrifting = false;
          kart.driftDir = 0;
          kart.driftCharge = 0;
          kart.driftTier = 0;
          if (kart.isPlayer && !isAttractMode) {
            state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.18);
          }
          state.events.push({
            type: 'ramp_launch',
            actorId: kart.id,
            intensity: 0.8,
            worldPos: { ...kart.worldPos },
          });
          break;
        }
      }
    }

    // Swept Crystal Item Box Smash & Mario Kart Roulette Detection
    for (const box of state.itemBoxes) {
      if (box.respawnTimer > 0) continue;
      if (
        sweptIntervalHitsTarget(prevS, kart.s, box.s, track.totalLength, 2.35) &&
        Math.abs(kart.lateral - box.lateralOffset) < 2.45
      ) {
        box.respawnTimer = 6.0;
        const boxPos = trackToWorld(track, box.s, box.lateralOffset, 1.55).pos;
        // Crystal resonance adds a small Burnout boost spark on smash!
        kart.nitro = Math.min(kart.nitroMax, kart.nitro + 5 * tuning.nitroChargeRate);
        if (kart.isPlayer && !isAttractMode) {
          state.cameraTrauma = Math.min(1, state.cameraTrauma + 0.14);
        }

        let rolled: ItemType = kart.heldItem;
        if (kart.heldItem === 'none' && kart.itemRouletteTimer <= 0) {
          rolled = rollPowerUpForRank(
            kart.rank,
            state.karts.length,
            state.raceTime * 17 + kart.s + kart.primaryColor,
          );
          if (kart.isPlayer && !isAttractMode) {
            kart.pendingItem = rolled;
            kart.itemRouletteTimer = 0.82;
          } else {
            kart.heldItem = rolled;
          }
        }
        // Always emit crystal shatter burst at exact crystal position
        state.events.push({
          type: 'item_pickup',
          actorId: kart.id,
          label: rolled,
          intensity: 0.85,
          worldPos: boxPos,
        });
      }
    }

    const w = trackToWorld(track, kart.s, kart.lateral, kart.hopHeight);
    kart.worldPos = w.pos;
    kart.worldYaw = w.yaw - kart.headingOffset;
    kart.worldPitch = w.pitch;
    kart.worldBank = w.sample.bankAngle;
    kart.pilotAnimState = resolvePilotAnimState({
      wreckTimer: kart.wreckTimer,
      finished: kart.finished,
      rank: kart.rank,
      celebrateTimer: kart.pilotCelebrateTimer,
      hopHeight: kart.hopHeight,
      itemThrowTimer: kart.pilotThrowTimer,
      isBoosting: kart.isBoosting,
      miniTurboTimer: kart.miniTurboTimer,
      overdriveTimer: kart.overdriveTimer,
      steerSmoothed: kart.steerSmoothed,
      driftDir: kart.driftDir,
    });
  }

  // Polished Normal-Split Pack Collision Resolution + Burnout 3 Boulevard Traffic
  resolvePackCollisions(state);
  stepTrafficAndCollisions(state, simDt, isAttractMode);

  // Swept Homing Shell Projectiles (zero tunneling!)
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.life -= simDt;
    if (p.life <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }

    p.prevS = p.s;
    p.s = wrapTrackS(p.s + p.speed * simDt, track.totalLength);
    if (p.targetId) {
      const target = state.karts.find((k) => k.id === p.targetId);
      if (target && target.wreckTimer <= 0) {
        p.lateral += (target.lateral - p.lateral) * Math.min(1, simDt * 8.0);
      }
    }
    const w = trackToWorld(track, p.s, p.lateral, 0.55);
    p.worldPos = w.pos;

    let hit = false;
    for (const k of state.karts) {
      if (k.id === p.ownerId || k.wreckTimer > 0) continue;
      if (
        sweptIntervalHitsTarget(p.prevS, p.s, k.s, track.totalLength, 2.3) &&
        Math.abs(p.lateral - k.lateral) < 2.25
      ) {
        const attacker = state.karts.find((a) => a.id === p.ownerId) ?? null;
        applyWreck(state, k, attacker, 'DERRIBO POR CAPARAZÓN', { x: 0, y: 0.58, z: -1.82 });
        hit = true;
        break;
      }
    }
    if (hit) {
      state.projectiles.splice(i, 1);
    }
  }

  // Swept Scrap Mine Hazards
  for (let i = state.hazards.length - 1; i >= 0; i--) {
    const h = state.hazards[i];
    h.life -= simDt;
    if (h.life <= 0) {
      state.hazards.splice(i, 1);
      continue;
    }

    let triggered = false;
    for (const k of state.karts) {
      if (k.wreckTimer > 0) continue;
      if (k.id === h.ownerId && h.life > 22.8) continue;
      if (
        sweptIntervalHitsTarget(k.prevS, k.s, h.s, track.totalLength, 2.0) &&
        Math.abs(h.lateral - k.lateral) < 2.15
      ) {
        const attacker = state.karts.find((a) => a.id === h.ownerId) ?? null;
        applyWreck(state, k, attacker, 'DERRIBO CON MINA', { x: 0, y: 0.46, z: 1.55 });
        triggered = true;
        break;
      }
    }
    if (triggered) {
      state.hazards.splice(i, 1);
    }
  }

  updateRankings(state);
}

export function extractHudSnapshot(state: SimulationState): HudSnapshot {
  const player = state.karts[0];
  const driftProgress = player.isDrifting
    ? Math.min(1, player.driftCharge / DRIFT_TIER_THRESHOLDS.tier3)
    : 0;

  const rouletteCycle: ItemType[] = ['homing_shell', 'armor_shield', 'scrap_mine', 'star_overdrive'];
  const itemRouletteActive = player.itemRouletteTimer > 0;
  const roulettePreviewItem: ItemType = itemRouletteActive
    ? rouletteCycle[Math.floor(state.raceTime * 16) % rouletteCycle.length]
    : player.heldItem;

  const incomingShellWarning = state.projectiles.some((p) => p.targetId === player.id);

  let closestRivalDeltaM: number | null = null;
  let bestAbsDelta = 95;
  for (const rival of state.karts) {
    if (rival.isPlayer) continue;
    const d = signedTrackDelta(player.s, rival.s, state.track.totalLength);
    if (Math.abs(d) < bestAbsDelta) {
      bestAbsDelta = Math.abs(d);
      closestRivalDeltaM = Math.round(d);
    }
  }

  return {
    speedKmh: Math.round(player.speed * 3.6),
    gear: player.gear,
    rpm: player.rpm,
    rank: player.rank,
    totalRacers: state.karts.length,
    lap: Math.min(player.lap, state.tuning.totalLaps),
    totalLaps: state.tuning.totalLaps,
    nitro: Math.round(player.nitro),
    nitroMax: Math.round(player.nitroMax),
    boostLevel: player.boostLevel,
    isBoosting: player.isBoosting || player.overdriveTimer > 0 || player.miniTurboTimer > 0,
    isDrafting: player.isDrafting,
    isOncoming: player.isOncoming,
    aftertouchActive: player.aftertouchActive,
    driftTier: player.driftTier,
    driftProgress,
    heldItem: player.heldItem,
    itemRouletteActive,
    roulettePreviewItem,
    shieldActive: player.shieldTimer > 0,
    overdriveActive: player.overdriveTimer > 0,
    takedowns: player.takedowns,
    nearMissCount: player.nearMissCount,
    miniTurbos: player.miniTurbosTriggered,
    airTricksCount: player.airTricksCount,
    airborne: player.airborne,
    airTrickReady: player.airborne && !player.airTrickDone && player.hopHeight > 0.35,
    comboCount: player.comboCount,
    comboTimerPct: player.comboCount > 0 ? Math.min(1, player.comboTimer / 4.6) : 0,
    styleScore: player.styleScore,
    countdown: state.countdown,
    countdownRevPct: Math.min(1, state.countdownRevTime / 2.1),
    rocketStartResult: state.rocketStartResult,
    incomingShellWarning,
    closestRivalDeltaM,
    raceTime: state.raceTime,
    statusTag: state.lastBannerText,
    statusTone: state.lastBannerTone,
    wrecking: player.wreckTimer > 0,
    pilotId: player.pilotVisualId,
    pilotAnimState: player.pilotAnimState,
    kartsMinimap: state.karts.map((k) => {
      const m = worldToMinimap(state.track, k.worldPos);
      return {
        x: m.x,
        y: m.y,
        isPlayer: k.isPlayer,
        color: `#${k.primaryColor.toString(16).padStart(6, '0')}`,
      };
    }),
  };
}

export function extractRaceResult(state: SimulationState): RaceResult {
  const player = state.karts[0];
  return {
    trackId: state.track.id,
    rank: player.rank,
    totalRacers: state.karts.length,
    raceTime: player.finishTime > 0 ? player.finishTime : state.raceTime,
    bestLapTime: player.bestLapTime,
    takedowns: player.takedowns,
    miniTurbos: player.miniTurbosTriggered,
    nearMisses: player.nearMissCount,
    airTricks: player.airTricksCount,
    styleScore: player.styleScore,
    styleRank: evaluateStyleRank(player.rank, player.styleScore, player.takedowns),
    trackName: state.track.name,
    isVictory: player.rank <= 3,
  };
}
