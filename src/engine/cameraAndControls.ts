export type CameraMode =
  | 'mario_far'
  | 'burnout_close'
  | 'helicopter'
  | 'rival_cam'
  | 'pack_battle'
  | 'tv_replay';

export interface CameraModeMeta {
  id: CameraMode;
  label: string;
  shortLabel: string;
  description: string;
  followDist: number;
  followHeight: number;
  lookAhead: number;
  baseFov: number;
}

export const CAMERA_MODES: CameraModeMeta[] = [
  {
    id: 'mario_far',
    label: 'Mario Kart (Amplia)',
    shortLabel: 'MK AMPLIA',
    description: 'Vista clásica elevada a distancia con máxima visibilidad de curvas, cristales y rivales.',
    followDist: 13.6,
    followHeight: 6.2,
    lookAhead: 24,
    baseFov: 60,
  },
  {
    id: 'burnout_close',
    label: 'Burnout 3 (Cercana)',
    shortLabel: 'BURNOUT',
    description: 'Cámara baja y agresiva pegada al alerón con efecto túnel de velocidad.',
    followDist: 8.6,
    followHeight: 3.85,
    lookAhead: 19,
    baseFov: 64,
  },
  {
    id: 'helicopter',
    label: 'Aérea (Lejana)',
    shortLabel: 'AÉREA',
    description: 'Toma panorámica de gran distancia para ver trazadas largas y todo Calzada Olímpica.',
    followDist: 19.8,
    followHeight: 11.4,
    lookAhead: 30,
    baseFov: 56,
  },
  {
    id: 'rival_cam',
    label: 'Otros Autos (Rival)',
    shortLabel: 'RIVAL',
    description: 'Sigue de cerca a los demás competidores de la carrera estilo Mario Kart TV.',
    followDist: 10.4,
    followHeight: 4.7,
    lookAhead: 18,
    baseFov: 60,
  },
  {
    id: 'pack_battle',
    label: 'Duelo Pelotón',
    shortLabel: 'DUELO',
    description: 'Encuadre dinámico que sigue tu auto y al rival más cercano al mismo tiempo.',
    followDist: 15.2,
    followHeight: 6.9,
    lookAhead: 20,
    baseFov: 61,
  },
  {
    id: 'tv_replay',
    label: 'TV Replay (Cinemática)',
    shortLabel: 'TV REPLAY',
    description: 'Dirección de cámaras estilo transmisión TV con tomas de ápice, grúa y teleobjetivo.',
    followDist: 13.6,
    followHeight: 6.2,
    lookAhead: 24,
    baseFov: 48,
  },
];

export function getCameraModeMeta(mode: CameraMode): CameraModeMeta {
  return CAMERA_MODES.find((m) => m.id === mode) ?? CAMERA_MODES[0];
}

export function getNextCameraMode(current: CameraMode): CameraMode {
  const idx = CAMERA_MODES.findIndex((m) => m.id === current);
  return CAMERA_MODES[(idx + 1) % CAMERA_MODES.length].id;
}

export function getNextRivalIndex(currentIndex: number, totalKarts: number): number {
  const rivalCount = Math.max(1, totalKarts - 1);
  // Karts 1..totalKarts-1 are rivals (index 0 is player)
  const zeroBased = currentIndex >= 1 ? currentIndex - 1 : 0;
  return ((zeroBased + 1) % rivalCount) + 1;
}

/**
 * Computes ergonomic analog stick response with radial deadzone and precision non-linear racing curve.
 * Returns normalized axis in [-1, 1] and magnitude in [0, 1].
 */
export function computeAnalogStickResponse(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone = 0.08,
): { x: number; y: number; steerAxis: number; magnitude: number } {
  const safeRadius = Math.max(1, maxRadius);
  const rawDist = Math.hypot(dx, dy);
  const clampedDist = Math.min(rawDist, safeRadius);
  const nx = rawDist > 1e-5 ? (dx / rawDist) * (clampedDist / safeRadius) : 0;
  const ny = rawDist > 1e-5 ? (dy / rawDist) * (clampedDist / safeRadius) : 0;
  const magnitude = clampedDist / safeRadius;

  const absX = Math.abs(nx);
  if (absX <= deadzone) {
    return { x: nx, y: ny, steerAxis: 0, magnitude };
  }
  const remapped = (absX - deadzone) / (1 - deadzone);
  // Precision racing curve: smooth micro-corrections near center, crisp full lock at rim
  const curved = Math.pow(Math.min(1, remapped), 1.32);
  return {
    x: nx,
    y: ny,
    steerAxis: Math.sign(nx) * curved,
    magnitude,
  };
}

/**
 * Computes responsive auto-scale factor for the Pro Gamepad so thumbstick & buttons
 * stay ergonomic on compact phones (360-430px), tablets, and desktop screens.
 */
export function computeGamepadScale(viewportWidth: number, viewportHeight: number): number {
  const minDim = Math.min(viewportWidth, viewportHeight);
  if (minDim <= 370) return 0.8;
  if (minDim <= 430) return 0.9;
  if (minDim <= 640) return 0.96;
  if (minDim <= 900) return 1.04;
  return 1.1;
}
