import type { ImpactZone } from './collisionDamage';
import type { PilotAnimState } from './pilotAnimationLogic';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type TrackId = 'calzada-olimpica' | 'coastal-solar' | 'volcanic-overpass';

export type ItemType =
  | 'none'
  | 'homing_shell'
  | 'scrap_mine'
  | 'armor_shield'
  | 'star_overdrive';

export type DriftTier = 0 | 1 | 2 | 3;

export type RivalArchetype = 'aggressor' | 'drifter' | 'saboteur' | 'drafter';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface EngineTuning {
  /** Base top speed in m/s (~220 km/h arcade feel at 62 m/s) */
  maxBaseSpeed: number;
  /** Multiplier applied while Burnout Nitro is burning */
  nitroSpeedMultiplier: number;
  /** Extra speed bonus from Mario Kart Mini-Turbo tiers */
  miniTurboBonus: number;
  /** Drift lateral grip stiffness (higher = tighter cornering) */
  driftGripFactor: number;
  /** Relative kinetic impulse threshold required to trigger a Burnout Takedown */
  takedownImpulseThreshold: number;
  /** Rate at which drifting and near-misses charge Burnout Nitro */
  nitroChargeRate: number;
  /** AI rival competitiveness & slam aggression (0.6 - 1.4) */
  aiAggression: number;
  /** Number of laps in a race */
  totalLaps: number;
}

export const DEFAULT_ENGINE_TUNING: EngineTuning = {
  maxBaseSpeed: 60,
  nitroSpeedMultiplier: 1.4,
  miniTurboBonus: 19,
  driftGripFactor: 1.18,
  takedownImpulseThreshold: 14.0,
  nitroChargeRate: 1.0,
  aiAggression: 1.0,
  totalLaps: 3,
};

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  nitro: boolean;
  useItem: boolean;
  /** Optional continuous analog steering [-1..+1] from Pro Joystick or Hardware Gamepad */
  steerAxis?: number;
}

export interface TrackSample {
  s: number; // distance along track in meters
  t: number; // normalized [0..1)
  pos: Vec3;
  tangent: Vec3;
  right: Vec3; // horizontal unbanked right vector
  up: Vec3; // unbanked up vector
  bankedRight: Vec3; // exact road-surface lateral vector (incl. banking)
  bankedUp: Vec3; // exact road-surface normal vector (incl. banking)
  curvature: number; // positive = right turn, negative = left turn
  bankAngle: number; // negative on right turns so outer/left edge rises inward
}

export interface BoostPadDef {
  id: string;
  s: number;
  lateralOffset: number;
  width: number;
  length: number;
}

export interface JumpRampDef {
  id: string;
  s: number;
  lateralOffset: number;
  width: number;
  length: number;
  launchVel: number;
}

export interface ItemBoxState {
  id: string;
  s: number;
  lateralOffset: number;
  respawnTimer: number;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  subtitle: string;
  roadWidth: number;
  totalLength: number;
  samples: TrackSample[];
  boostPads: BoostPadDef[];
  jumpRamps: JumpRampDef[];
  itemBoxSpawns: Array<{ s: number; lateralOffset: number }>;
  minimapPoints: Array<{ x: number; y: number }>;
}

export interface KartState {
  id: string;
  name: string;
  isPlayer: boolean;
  archetype: RivalArchetype;
  primaryColor: number;
  accentColor: number;
  pilotVisualId: string;

  // Per-driver performance tuning multipliers (1.0 = balanced)
  speedStat: number;
  driftStat: number;
  weightStat: number;

  // Spline-space coordinates
  s: number;
  prevS: number;
  lateral: number; // -halfRoad .. +halfRoad
  headingOffset: number; // yaw angle relative to track tangent (radians)
  speed: number; // m/s
  lateralVel: number;

  // Vertical hop / jump ramp / air trick / suspension squash / chassis weight transfer
  hopHeight: number;
  hopVel: number;
  airborne: boolean;
  airTrickDone: boolean;
  airTrickSpin: number;
  airTricksCount: number;
  rampCooldown: number;
  suspensionBounce: number;
  bodyPitch: number;

  // Pro Driving: Progressive Steering, 6-Speed Gearbox, Turbo Spool & Tire Slip
  steerSmoothed: number; // -1..+1 analog-feel steering
  throttleSmoothed: number; // 0..1
  turboSpool: number; // 0..1 progressive boost/throttle surge
  tireSlip: number; // 0..1 drives 3D asphalt skid-marks & tire audio
  gear: number; // 1..6
  rpm: number; // 0.18..1.0
  shiftKickTimer: number;
  isBraking: boolean;
  longitudinalAccel: number; // m/s^2 (+ accelerating, - braking) for procedural audio DSP
  longitudinalAccel: number; // m/s^2 (+ accelerating, - braking) for procedural audio DSP

  // Mario Kart Drift, Mini-Turbo & Slipstream
  isDrifting: boolean;
  driftDir: -1 | 0 | 1;
  driftCharge: number; // seconds
  driftTier: DriftTier;
  miniTurboTimer: number;
  miniTurboPower: number;
  miniTurbosTriggered: number;
  slipstreamCharge: number; // 0..1
  isDrafting: boolean;

  // Burnout 3 Boost (x1..x4), Oncoming, Aftertouch, Risk Combo Chain & Takedown Combat
  nitro: number;
  nitroMax: number;
  boostLevel: number; // 1..4 Burnout 3 bar segments
  isBoosting: boolean;
  isOncoming: boolean;
  aftertouchActive: boolean;
  armorIntegrity: number; // 0..100
  takedowns: number;
  nearMissCount: number;
  nearMissCooldown: number;
  wallGrindTimer: number;
  collisionCooldown: number;
  comboCount: number;
  comboTimer: number;
  styleScore: number;

  // Items & Power-ups (Mario Kart Crystal Roulette)
  heldItem: ItemType;
  pendingItem: ItemType;
  itemRouletteTimer: number;
  shieldTimer: number;
  overdriveTimer: number;

  // Wreck / Spin-out recovery & real-time structural collision damage
  wreckTimer: number;
  wreckSpinSpeed: number;
  wreckPitch: number;
  invulnTimer: number;
  hitFlashTimer: number;
  damageLevel: number; // 0..1 cumulative structural damage driving black smoke & sparks
  lastImpactZone: ImpactZone | null;

  // Race progress & lap timing
  lap: number;
  lapStartTime: number;
  bestLapTime: number | null;
  totalDistance: number;
  rank: number;
  finished: boolean;
  finishTime: number;

  // Visual / wheel & Mario-style pilot animation state
  steerAngle: number;
  wheelSpin: number;
  bodyRoll: number;
  pilotCelebrateTimer: number;
  pilotThrowTimer: number;
  pilotAnimState: PilotAnimState;

  // AI memory
  aiTargetLane: number;
  aiLaneTimer: number;
  aiItemDelay: number;

  // World-space cached transform
  worldPos: Vec3;
  worldYaw: number;
  worldPitch: number;
  worldBank: number;
}

export interface TrafficVehicleState {
  id: string;
  kind: 'taxi' | 'sedan' | 'van';
  color: number;
  s: number;
  prevS: number;
  lateral: number;
  baseLateral: number;
  speed: number; // negative = oncoming (left lanes), positive = same-way (right lanes)
  baseSpeed: number;
  isOncoming: boolean;
  checkedTimer: number; // >0 when blasted forward via Burnout Traffic Check
  checkedById: string | null;
  checkedLatVel: number;
  spinAngle: number;
  nearMissCooldown: number;
  worldPos: Vec3;
  worldYaw: number;
  worldPitch: number;
}

export interface ProjectileState {
  id: string;
  ownerId: string;
  s: number;
  prevS: number;
  lateral: number;
  speed: number;
  targetId: string | null;
  life: number;
  worldPos: Vec3;
}

export interface HazardState {
  id: string;
  ownerId: string;
  s: number;
  lateral: number;
  life: number;
  worldPos: Vec3;
}

export interface SimEvent {
  type:
    | 'hop'
    | 'ramp_launch'
    | 'air_trick'
    | 'miniturbo'
    | 'takedown'
    | 'near_miss'
    | 'traffic_check'
    | 'gear_shift'
    | 'downshift_blip'
    | 'brake_lockup'
    | 'turbo_blowoff'
    | 'item_pickup'
    | 'item_ready'
    | 'item_fire'
    | 'boost_pad'
    | 'wreck'
    | 'wall_scrape'
    | 'kart_bump'
    | 'lap_complete'
    | 'race_finish'
    | 'countdown_beep'
    | 'countdown_go'
    | 'rocket_start'
    | 'combo_up';
  actorId: string;
  targetId?: string;
  deformTargetId?: string;
  label?: string;
  intensity: number;
  worldPos: Vec3;
  impactLocal?: Vec3;
  impactZone?: ImpactZone;
}

export interface SimulationState {
  track: TrackDefinition;
  tuning: EngineTuning;
  playerPilotId: string;
  karts: KartState[];
  traffic: TrafficVehicleState[];
  itemBoxes: ItemBoxState[];
  projectiles: ProjectileState[];
  hazards: HazardState[];
  raceTime: number;
  countdown: number;
  countdownStage: number;
  countdownRevTime: number;
  rocketStartResult: 'none' | 'perfect' | 'good' | 'stall';
  hitstopTimer: number;
  slowMoTimer: number;
  cameraTrauma: number;
  lastBannerText: string;
  lastBannerTone: 'nitro' | 'takedown' | 'item' | 'lap';
  lastBannerTimer: number;
  finished: boolean;
  events: SimEvent[];
}

export interface HudSnapshot {
  speedKmh: number;
  gear: number;
  rpm: number; // 0..1
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  nitro: number;
  nitroMax: number;
  boostLevel: number; // 1..4 Burnout 3 segments
  isBoosting: boolean;
  isDrafting: boolean;
  isOncoming: boolean;
  aftertouchActive: boolean;
  driftTier: DriftTier;
  driftProgress: number; // 0..1
  heldItem: ItemType;
  itemRouletteActive: boolean;
  roulettePreviewItem: ItemType;
  shieldActive: boolean;
  overdriveActive: boolean;
  takedowns: number;
  nearMissCount: number;
  miniTurbos: number;
  airTricksCount: number;
  airborne: boolean;
  airTrickReady: boolean;
  comboCount: number;
  comboTimerPct: number; // 0..1
  styleScore: number;
  countdown: number;
  countdownRevPct: number; // 0..1
  rocketStartResult: 'none' | 'perfect' | 'good' | 'stall';
  incomingShellWarning: boolean;
  closestRivalDeltaM: number | null;
  raceTime: number;
  statusTag: string;
  statusTone: 'nitro' | 'takedown' | 'item' | 'lap';
  wrecking: boolean;
  pilotId: string;
  pilotAnimState: PilotAnimState;
  kartsMinimap: Array<{ x: number; y: number; isPlayer: boolean; color: string }>;
}

export interface RaceResult {
  trackId: TrackId;
  rank: number;
  totalRacers: number;
  raceTime: number;
  bestLapTime: number | null;
  takedowns: number;
  miniTurbos: number;
  nearMisses: number;
  airTricks?: number;
  styleScore?: number;
  styleRank?: 'S' | 'A' | 'B' | 'C';
  trackName: string;
  isVictory: boolean;
}
