import { PILOT_ROSTER } from './pilotAnimationLogic';

export type VehicleArchetypeId =
  | 'porsche_911_gt3rs'
  | 'ferrari_sf90_xx'
  | 'nissan_gtr_nismo'
  | 'lamborghini_revuelto'
  | 'mclaren_765lt'
  | 'ford_mustang_gtd';

export type WheelRimStyle =
  | 'gt3_y_spoke'
  | 'ferrari_five_star'
  | 'nismo_six_spoke_gold'
  | 'revuelto_aero_blade'
  | 'mclaren_ten_forged'
  | 'gtd_magnesium_y';

export interface ExhaustNozzleSpec {
  x: number;
  y: number;
  z: number;
}

export interface VehicleSpec {
  pilotId: string;
  archetype: VehicleArchetypeId;
  modelName: string;
  categoryLabel: string;
  chassisLength: number;
  chassisWidth: number;
  wheelbaseFrontZ: number;
  wheelbaseRearZ: number;
  trackWidthFront: number;
  trackWidthRear: number;
  frontWheelRadius: number;
  rearWheelRadius: number;
  tireWidthFront: number;
  tireWidthRear: number;
  rimStyle: WheelRimStyle;
  rimColor: number;
  caliperColor: number;
  paintMetalness: number;
  paintRoughness: number;
  clearcoat: number;
  pilotOffsetY: number;
  pilotOffsetZ: number;
  exhaustX: number;
  exhaustY: number;
  exhaustZ: number;
  exhaustNozzles: readonly ExhaustNozzleSpec[];
  hoodDecalY: number;
  hoodDecalZ: number;
  hoodDecalPitch: number;
  rearDecalY: number;
  rearDecalZ: number;
  rearDecalPitch: number;
}

export const VEHICLE_CATALOG: readonly VehicleSpec[] = [
  {
    pilotId: 'player',
    archetype: 'porsche_911_gt3rs',
    modelName: 'Porsche 911 GT3 RS',
    categoryLabel: 'Track GT3 · 992',
    chassisLength: 3.82,
    chassisWidth: 2.04,
    wheelbaseFrontZ: 1.15,
    wheelbaseRearZ: -1.10,
    trackWidthFront: 0.94,
    trackWidthRear: 0.99,
    frontWheelRadius: 0.38,
    rearWheelRadius: 0.40,
    tireWidthFront: 0.34,
    tireWidthRear: 0.40,
    rimStyle: 'gt3_y_spoke',
    rimColor: 0xdbe4ee,
    caliperColor: 0x0ea5e9,
    paintMetalness: 0.66,
    paintRoughness: 0.18,
    clearcoat: 1.0,
    pilotOffsetY: 0.56,
    pilotOffsetZ: -0.06,
    exhaustX: 0.22,
    exhaustY: 0.31,
    exhaustZ: -1.86,
    exhaustNozzles: [
      { x: -0.22, y: 0.31, z: -1.86 },
      { x: 0.22, y: 0.31, z: -1.86 },
    ],
    hoodDecalY: 0.78,
    hoodDecalZ: 1.12,
    hoodDecalPitch: 0.20,
    rearDecalY: 0.94,
    rearDecalZ: -1.14,
    rearDecalPitch: -0.24,
  },
  {
    pilotId: 'rival-1',
    archetype: 'ferrari_sf90_xx',
    modelName: 'Ferrari SF90 XX Stradale',
    categoryLabel: 'Hypercar V8 Híbrido',
    chassisLength: 3.88,
    chassisWidth: 2.06,
    wheelbaseFrontZ: 1.18,
    wheelbaseRearZ: -1.12,
    trackWidthFront: 0.95,
    trackWidthRear: 1.00,
    frontWheelRadius: 0.38,
    rearWheelRadius: 0.40,
    tireWidthFront: 0.33,
    tireWidthRear: 0.40,
    rimStyle: 'ferrari_five_star',
    rimColor: 0xe6edf5,
    caliperColor: 0xfacc15,
    paintMetalness: 0.64,
    paintRoughness: 0.16,
    clearcoat: 1.0,
    pilotOffsetY: 0.54,
    pilotOffsetZ: -0.04,
    exhaustX: 0.28,
    exhaustY: 0.48,
    exhaustZ: -1.89,
    exhaustNozzles: [
      { x: -0.28, y: 0.48, z: -1.89 },
      { x: 0.28, y: 0.48, z: -1.89 },
    ],
    hoodDecalY: 0.75,
    hoodDecalZ: 1.14,
    hoodDecalPitch: 0.22,
    rearDecalY: 0.92,
    rearDecalZ: -1.12,
    rearDecalPitch: -0.18,
  },
  {
    pilotId: 'rival-2',
    archetype: 'nissan_gtr_nismo',
    modelName: 'Nissan GT-R Nismo R35',
    categoryLabel: 'Supercar JDM Biturbo',
    chassisLength: 3.84,
    chassisWidth: 2.10,
    wheelbaseFrontZ: 1.16,
    wheelbaseRearZ: -1.10,
    trackWidthFront: 0.97,
    trackWidthRear: 1.01,
    frontWheelRadius: 0.38,
    rearWheelRadius: 0.39,
    tireWidthFront: 0.35,
    tireWidthRear: 0.40,
    rimStyle: 'nismo_six_spoke_gold',
    rimColor: 0xfbbf24,
    caliperColor: 0x06b6d4,
    paintMetalness: 0.68,
    paintRoughness: 0.19,
    clearcoat: 1.0,
    pilotOffsetY: 0.58,
    pilotOffsetZ: -0.08,
    exhaustX: 0.56,
    exhaustY: 0.30,
    exhaustZ: -1.88,
    exhaustNozzles: [
      { x: -0.64, y: 0.30, z: -1.88 },
      { x: -0.46, y: 0.30, z: -1.88 },
      { x: 0.46, y: 0.30, z: -1.88 },
      { x: 0.64, y: 0.30, z: -1.88 },
    ],
    hoodDecalY: 0.84,
    hoodDecalZ: 1.08,
    hoodDecalPitch: 0.14,
    rearDecalY: 0.92,
    rearDecalZ: -1.16,
    rearDecalPitch: -0.14,
  },
  {
    pilotId: 'rival-3',
    archetype: 'lamborghini_revuelto',
    modelName: 'Lamborghini Revuelto V12',
    categoryLabel: 'Hypercar V12 Stealth',
    chassisLength: 3.92,
    chassisWidth: 2.10,
    wheelbaseFrontZ: 1.20,
    wheelbaseRearZ: -1.14,
    trackWidthFront: 0.96,
    trackWidthRear: 1.01,
    frontWheelRadius: 0.38,
    rearWheelRadius: 0.41,
    tireWidthFront: 0.34,
    tireWidthRear: 0.42,
    rimStyle: 'revuelto_aero_blade',
    rimColor: 0xd1d5db,
    caliperColor: 0xf97316,
    paintMetalness: 0.74,
    paintRoughness: 0.17,
    clearcoat: 1.0,
    pilotOffsetY: 0.53,
    pilotOffsetZ: 0.02,
    exhaustX: 0.23,
    exhaustY: 0.56,
    exhaustZ: -1.91,
    exhaustNozzles: [
      { x: -0.23, y: 0.56, z: -1.91 },
      { x: 0.23, y: 0.56, z: -1.91 },
    ],
    hoodDecalY: 0.72,
    hoodDecalZ: 1.16,
    hoodDecalPitch: 0.24,
    rearDecalY: 0.90,
    rearDecalZ: -1.12,
    rearDecalPitch: -0.15,
  },
  {
    pilotId: 'rival-4',
    archetype: 'mclaren_765lt',
    modelName: 'McLaren 765LT Spider',
    categoryLabel: 'Hyper-Aero V8 LT',
    chassisLength: 3.86,
    chassisWidth: 2.04,
    wheelbaseFrontZ: 1.18,
    wheelbaseRearZ: -1.12,
    trackWidthFront: 0.94,
    trackWidthRear: 0.98,
    frontWheelRadius: 0.38,
    rearWheelRadius: 0.40,
    tireWidthFront: 0.33,
    tireWidthRear: 0.39,
    rimStyle: 'mclaren_ten_forged',
    rimColor: 0xe2e8f0,
    caliperColor: 0xfef08a,
    paintMetalness: 0.70,
    paintRoughness: 0.17,
    clearcoat: 1.0,
    pilotOffsetY: 0.54,
    pilotOffsetZ: 0.00,
    exhaustX: 0.27,
    exhaustY: 0.56,
    exhaustZ: -1.89,
    exhaustNozzles: [
      { x: -0.34, y: 0.56, z: -1.89 },
      { x: -0.12, y: 0.56, z: -1.89 },
      { x: 0.12, y: 0.56, z: -1.89 },
      { x: 0.34, y: 0.56, z: -1.89 },
    ],
    hoodDecalY: 0.74,
    hoodDecalZ: 1.16,
    hoodDecalPitch: 0.21,
    rearDecalY: 0.90,
    rearDecalZ: -1.12,
    rearDecalPitch: -0.16,
  },
  {
    pilotId: 'rival-5',
    archetype: 'ford_mustang_gtd',
    modelName: 'Ford Mustang GTD',
    categoryLabel: 'Track V8 GT3 · 2025',
    chassisLength: 3.90,
    chassisWidth: 2.12,
    wheelbaseFrontZ: 1.18,
    wheelbaseRearZ: -1.10,
    trackWidthFront: 0.97,
    trackWidthRear: 1.02,
    frontWheelRadius: 0.39,
    rearWheelRadius: 0.41,
    tireWidthFront: 0.36,
    tireWidthRear: 0.42,
    rimStyle: 'gtd_magnesium_y',
    rimColor: 0xd4d4d8,
    caliperColor: 0xef4444,
    paintMetalness: 0.62,
    paintRoughness: 0.20,
    clearcoat: 1.0,
    pilotOffsetY: 0.59,
    pilotOffsetZ: -0.10,
    exhaustX: 0.54,
    exhaustY: 0.30,
    exhaustZ: -1.89,
    exhaustNozzles: [
      { x: -0.62, y: 0.30, z: -1.89 },
      { x: -0.44, y: 0.30, z: -1.89 },
      { x: 0.44, y: 0.30, z: -1.89 },
      { x: 0.62, y: 0.30, z: -1.89 },
    ],
    hoodDecalY: 0.85,
    hoodDecalZ: 1.06,
    hoodDecalPitch: 0.12,
    rearDecalY: 0.93,
    rearDecalZ: -1.16,
    rearDecalPitch: -0.14,
  },
] as const;

export function getVehicleSpecForPilot(pilotId: string): VehicleSpec {
  return VEHICLE_CATALOG.find((v) => v.pilotId === pilotId) ?? VEHICLE_CATALOG[0];
}

export function getAllVehiclePilotIds(): string[] {
  return PILOT_ROSTER.map((p) => p.id);
}
