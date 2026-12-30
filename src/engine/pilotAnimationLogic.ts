export type PilotAnimState =
  | 'idle_drive'
  | 'turn_left'
  | 'turn_right'
  | 'boost_fist'
  | 'jump_trick'
  | 'item_throw'
  | 'hit_spin'
  | 'victory_cheer';

export type PilotAccessory = 'mustache' | 'ponytail' | 'visor' | 'crown_grin' | 'tall_cap' | 'horns';

export interface PilotVisualSpec {
  id: string;
  name: string;
  shortName: string;
  emblemLetter: string;
  styleTag: string;
  capHex: string;
  capDarkHex: string;
  capNum: number;
  suitHex: string;
  suitDarkHex: string;
  suitNum: number;
  overallHex: string;
  overallNum: number;
  skinHex: string;
  skinShadeHex: string;
  skinNum: number;
  hairHex: string;
  hairNum: number;
  accentHex: string;
  accentNum: number;
  kartPrimaryNum: number;
  kartAccentNum: number;
  speedMult: number;
  driftMult: number;
  weightMult: number;
  statSpeed: number; // 1..5 display bars
  statDrift: number; // 1..5 display bars
  statWeight: number; // 1..5 display bars
  accessory: PilotAccessory;
}

export interface PilotAnimationSpec {
  id: PilotAnimState;
  label: string;
  shortLabel: string;
  frameCount: number;
  defaultFps: number;
  marioRef: string;
}

export const PILOT_ANIMATION_SPECS: readonly PilotAnimationSpec[] = [
  {
    id: 'idle_drive',
    label: 'Conduciendo',
    shortLabel: 'MANEJO',
    frameCount: 4,
    defaultFps: 8,
    marioRef: 'Rebote de motor clásico + manos al volante',
  },
  {
    id: 'turn_left',
    label: 'Giro / Derrape Izq',
    shortLabel: 'GIRO IZQ',
    frameCount: 4,
    defaultFps: 10,
    marioRef: 'Inclinación lateral + mirada al vértice con chispas',
  },
  {
    id: 'turn_right',
    label: 'Giro / Derrape Der',
    shortLabel: 'GIRO DER',
    frameCount: 4,
    defaultFps: 10,
    marioRef: 'Inclinación derecha + contraviraje con chispas',
  },
  {
    id: 'boost_fist',
    label: 'Turbo Puño Alto',
    shortLabel: 'TURBO',
    frameCount: 4,
    defaultFps: 12,
    marioRef: 'Puño en alto estilo Mario Bros al acelerar',
  },
  {
    id: 'jump_trick',
    label: 'Salto Mario Bros',
    shortLabel: 'SALTO',
    frameCount: 4,
    defaultFps: 11,
    marioRef: 'Salto icónico con brazo extendido y destello',
  },
  {
    id: 'item_throw',
    label: 'Lanzar Poder',
    shortLabel: 'PODER',
    frameCount: 4,
    defaultFps: 12,
    marioRef: 'Brazo al frente lanzando caparazón / estrella',
  },
  {
    id: 'hit_spin',
    label: 'Trompo / Mareado',
    shortLabel: 'GOLPE',
    frameCount: 4,
    defaultFps: 12,
    marioRef: 'Giro 360° en 4 ángulos con estrellitas',
  },
  {
    id: 'victory_cheer',
    label: 'Victoria / Derribo',
    shortLabel: 'VICTORIA',
    frameCount: 4,
    defaultFps: 9,
    marioRef: 'Doble puño celebrando con chispas doradas',
  },
] as const;

export const PILOT_ROSTER: readonly PilotVisualSpec[] = [
  {
    id: 'player',
    name: 'Piloto Apex',
    shortName: 'APEX',
    emblemLetter: 'A',
    styleTag: 'Equilibrado · Tapatío GT',
    capHex: '#e11d48',
    capDarkHex: '#9f1239',
    capNum: 0xe11d48,
    suitHex: '#f59e0b',
    suitDarkHex: '#b45309',
    suitNum: 0xf59e0b,
    overallHex: '#1d4ed8',
    overallNum: 0x1d4ed8,
    skinHex: '#fcd5b5',
    skinShadeHex: '#e5a97c',
    skinNum: 0xfcd5b5,
    hairHex: '#451a03',
    hairNum: 0x451a03,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
    kartPrimaryNum: 0xf59e0b,
    kartAccentNum: 0x0ea5e9,
    speedMult: 1.0,
    driftMult: 1.0,
    weightMult: 1.0,
    statSpeed: 4,
    statDrift: 4,
    statWeight: 3,
    accessory: 'mustache',
  },
  {
    id: 'rival-1',
    name: 'Valkiria Nitro',
    shortName: 'VALKIRIA',
    emblemLetter: 'V',
    styleTag: 'Velocista Fuego · Punta Alta',
    capHex: '#dc2626',
    capDarkHex: '#991b1b',
    capNum: 0xdc2626,
    suitHex: '#ef4444',
    suitDarkHex: '#991b1b',
    suitNum: 0xef4444,
    overallHex: '#1e293b',
    overallNum: 0x1e293b,
    skinHex: '#fde2c8',
    skinShadeHex: '#e6b48a',
    skinNum: 0xfde2c8,
    hairHex: '#facc15',
    hairNum: 0xfacc15,
    accentHex: '#facc15',
    accentNum: 0xfacc15,
    kartPrimaryNum: 0xef4444,
    kartAccentNum: 0xfacc15,
    speedMult: 1.045,
    driftMult: 0.96,
    weightMult: 1.06,
    statSpeed: 5,
    statDrift: 3,
    statWeight: 4,
    accessory: 'ponytail',
  },
  {
    id: 'rival-2',
    name: 'Kuro Apex',
    shortName: 'KURO',
    emblemLetter: 'K',
    styleTag: 'Drifter Cian · Mini-Turbo Pro',
    capHex: '#06b6d4',
    capDarkHex: '#0e7490',
    capNum: 0x06b6d4,
    suitHex: '#0f172a',
    suitDarkHex: '#020617',
    suitNum: 0x0f172a,
    overallHex: '#0284c7',
    overallNum: 0x0284c7,
    skinHex: '#f6cca8',
    skinShadeHex: '#d9a176',
    skinNum: 0xf6cca8,
    hairHex: '#0f172a',
    hairNum: 0x0f172a,
    accentHex: '#f8fafc',
    accentNum: 0xf8fafc,
    kartPrimaryNum: 0x06b6d4,
    kartAccentNum: 0xf8fafc,
    speedMult: 0.99,
    driftMult: 1.14,
    weightMult: 0.94,
    statSpeed: 4,
    statDrift: 5,
    statWeight: 2,
    accessory: 'visor',
  },
  {
    id: 'rival-3',
    name: 'Mina Turbo',
    shortName: 'MINA',
    emblemLetter: 'M',
    styleTag: 'Saboteadora · Agilidad Curva',
    capHex: '#9333ea',
    capDarkHex: '#6b21a8',
    capNum: 0x9333ea,
    suitHex: '#a855f7',
    suitDarkHex: '#6b21a8',
    suitNum: 0xa855f7,
    overallHex: '#f97316',
    overallNum: 0xf97316,
    skinHex: '#f8d4b4',
    skinShadeHex: '#dfa578',
    skinNum: 0xf8d4b4,
    hairHex: '#3b0764',
    hairNum: 0x3b0764,
    accentHex: '#facc15',
    accentNum: 0xfacc15,
    kartPrimaryNum: 0xa855f7,
    kartAccentNum: 0xf97316,
    speedMult: 1.01,
    driftMult: 1.08,
    weightMult: 0.98,
    statSpeed: 4,
    statDrift: 5,
    statWeight: 3,
    accessory: 'crown_grin',
  },
  {
    id: 'rival-4',
    name: 'Ráfaga GT',
    shortName: 'RÁFAGA',
    emblemLetter: 'R',
    styleTag: 'Rebufo Pro · Balance Rápido',
    capHex: '#16a34a',
    capDarkHex: '#15803d',
    capNum: 0x16a34a,
    suitHex: '#22c55e',
    suitDarkHex: '#15803d',
    suitNum: 0x22c55e,
    overallHex: '#1e3a8a',
    overallNum: 0x1e3a8a,
    skinHex: '#fcd8b8',
    skinShadeHex: '#e3aa7c',
    skinNum: 0xfcd8b8,
    hairHex: '#3f2212',
    hairNum: 0x3f2212,
    accentHex: '#fef08a',
    accentNum: 0xfef08a,
    kartPrimaryNum: 0x22c55e,
    kartAccentNum: 0xfef08a,
    speedMult: 1.03,
    driftMult: 1.04,
    weightMult: 0.95,
    statSpeed: 5,
    statDrift: 4,
    statWeight: 2,
    accessory: 'tall_cap',
  },
  {
    id: 'rival-5',
    name: 'Martillo V8',
    shortName: 'MARTILLO',
    emblemLetter: '8',
    styleTag: 'Ariete Pesado · Derribos KO',
    capHex: '#ea580c',
    capDarkHex: '#9a3412',
    capNum: 0xea580c,
    suitHex: '#f97316',
    suitDarkHex: '#9a3412',
    suitNum: 0xf97316,
    overallHex: '#1e293b',
    overallNum: 0x1e293b,
    skinHex: '#eab37e',
    skinShadeHex: '#c68751',
    skinNum: 0xeab37e,
    hairHex: '#7c2d12',
    hairNum: 0x7c2d12,
    accentHex: '#f8fafc',
    accentNum: 0xf8fafc,
    kartPrimaryNum: 0xf97316,
    kartAccentNum: 0x1e293b,
    speedMult: 1.02,
    driftMult: 0.92,
    weightMult: 1.24,
    statSpeed: 4,
    statDrift: 2,
    statWeight: 5,
    accessory: 'horns',
  },
] as const;

export function getPilotSpec(kartId: string): PilotVisualSpec {
  return PILOT_ROSTER.find((p) => p.id === kartId) ?? PILOT_ROSTER[0];
}

export function getPilotAnimationSpec(state: PilotAnimState): PilotAnimationSpec {
  return PILOT_ANIMATION_SPECS.find((a) => a.id === state) ?? PILOT_ANIMATION_SPECS[0];
}

export interface PilotAnimInput {
  wreckTimer: number;
  finished: boolean;
  rank: number;
  celebrateTimer: number;
  hopHeight: number;
  itemThrowTimer: number;
  isBoosting: boolean;
  miniTurboTimer: number;
  overdriveTimer: number;
  steerSmoothed: number;
  driftDir: -1 | 0 | 1;
}

/**
 * Deterministic Mario-Bros / Mario-Kart priority state machine for pilot animation frames.
 */
export function resolvePilotAnimState(input: PilotAnimInput): PilotAnimState {
  if (input.wreckTimer > 0) {
    return 'hit_spin';
  }
  if ((input.finished && input.rank <= 3) || input.celebrateTimer > 0) {
    return 'victory_cheer';
  }
  if (input.hopHeight > 0.08) {
    return 'jump_trick';
  }
  if (input.itemThrowTimer > 0) {
    return 'item_throw';
  }
  if (input.isBoosting || input.miniTurboTimer > 0 || input.overdriveTimer > 0) {
    return 'boost_fist';
  }
  if (input.driftDir === -1 || input.steerSmoothed < -0.22) {
    return 'turn_left';
  }
  if (input.driftDir === 1 || input.steerSmoothed > 0.22) {
    return 'turn_right';
  }
  return 'idle_drive';
}

/**
 * Computes the active frame index [0..frameCount-1] from elapsed animation time and FPS.
 */
export function computePilotFrameIndex(
  elapsedSeconds: number,
  fps: number,
  frameCount: number,
): number {
  const safeCount = Math.max(1, Math.floor(frameCount));
  const safeFps = Math.max(1, fps);
  const raw = Math.floor(Math.max(0, elapsedSeconds) * safeFps);
  return raw % safeCount;
}
