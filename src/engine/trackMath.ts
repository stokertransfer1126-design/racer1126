import { BoostPadDef, JumpRampDef, TrackDefinition, TrackId, TrackSample, Vec3 } from './types';

function vecAdd(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function vecSub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function vecScale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function vecLen(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

function vecNorm(a: Vec3): Vec3 {
  const len = vecLen(a);
  if (len < 1e-6) return { x: 0, y: 0, z: 1 };
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

function vecCross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function catmullRomClosed(points: Vec3[], t: number): Vec3 {
  const n = points.length;
  const scaled = ((t % 1) + 1) % 1 * n;
  const idx = Math.floor(scaled);
  const f = scaled - idx;

  const p0 = points[(idx - 1 + n) % n];
  const p1 = points[idx % n];
  const p2 = points[(idx + 1) % n];
  const p3 = points[(idx + 2) % n];

  const f2 = f * f;
  const f3 = f2 * f;

  const calc = (c0: number, c1: number, c2: number, c3: number) =>
    0.5 *
    (2 * c1 +
      (-c0 + c2) * f +
      (2 * c0 - 5 * c1 + 4 * c2 - c3) * f2 +
      (-c0 + 3 * c1 - 3 * c2 + c3) * f3);

  return {
    x: calc(p0.x, p1.x, p2.x, p3.x),
    y: calc(p0.y, p1.y, p2.y, p3.y),
    z: calc(p0.z, p1.z, p2.z, p3.z),
  };
}

interface TrackBlueprint {
  id: TrackId;
  name: string;
  subtitle: string;
  roadWidth: number;
  controlPoints: Vec3[];
  boostPadFractions: Array<{ frac: number; lane: number }>;
  jumpRampFractions: Array<{ frac: number; lane: number; launchVel: number }>;
  itemGateFractions: number[];
}

const TRACK_BLUEPRINTS: Record<TrackId, TrackBlueprint> = {
  'calzada-olimpica': {
    id: 'calzada-olimpica',
    name: 'Calzada Olímpica · Guadalajara',
    subtitle: 'Bulevar tapatío, Estadio Tecnológico, CUCEI, jacarandas y viaducto Línea 3',
    roadWidth: 23,
    controlPoints: [
      // Recta principal Calzada Olímpica frente a Estadio Tecnológico / CODE
      { x: 0, y: 0, z: 25 },
      { x: 0, y: 0, z: -130 },
      // Curva amplia rodeando zona CUCEI / Revolución
      { x: 48, y: 1.5, z: -260 },
      { x: 175, y: 4.0, z: -285 },
      // Paso elevado hacia Blvd. Marcelino García Barragán
      { x: 280, y: 6.5, z: -200 },
      { x: 295, y: 3.5, z: -65 },
      // Chicana rápida frente al Velódromo y Glorieta Olímpica
      { x: 215, y: 1.0, z: 35 },
      { x: 245, y: 2.5, z: 150 },
      // Curva de regreso por Av. Olímpica hacia la recta de meta
      { x: 155, y: 1.5, z: 235 },
      { x: 45, y: 0.4, z: 220 },
      { x: -10, y: 0, z: 130 },
    ],
    boostPadFractions: [
      { frac: 0.045, lane: 0 },
      { frac: 0.19, lane: -4.5 },
      { frac: 0.38, lane: 4.2 },
      { frac: 0.56, lane: 0 },
      { frac: 0.74, lane: -3.8 },
      { frac: 0.90, lane: 3.0 },
    ],
    jumpRampFractions: [
      { frac: 0.115, lane: 3.6, launchVel: 11.4 },
      { frac: 0.45, lane: 0, launchVel: 12.2 },
      { frac: 0.81, lane: -3.2, launchVel: 11.6 },
    ],
    itemGateFractions: [0.072, 0.27, 0.49, 0.70, 0.87],
  },
  'coastal-solar': {
    id: 'coastal-solar',
    name: 'Circuito Solar Costero',
    subtitle: 'Curvas de derrape en acantilado, puente colgante y rectas de nitro Burnout',
    roadWidth: 21,
    controlPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0.4, z: -120 },
      { x: 52, y: 5.5, z: -230 },
      { x: 165, y: 9.5, z: -255 },
      { x: 255, y: 6.0, z: -185 },
      { x: 265, y: 2.0, z: -70 },
      { x: 195, y: 4.5, z: 20 },
      { x: 235, y: 8.5, z: 125 },
      { x: 165, y: 6.0, z: 215 },
      { x: 55, y: 2.2, z: 210 },
      { x: -12, y: 0.5, z: 120 },
    ],
    boostPadFractions: [
      { frac: 0.048, lane: 0 },
      { frac: 0.22, lane: -4.2 },
      { frac: 0.42, lane: 3.8 },
      { frac: 0.61, lane: 0 },
      { frac: 0.78, lane: -3.5 },
      { frac: 0.91, lane: 2.5 },
    ],
    jumpRampFractions: [
      { frac: 0.13, lane: 0, launchVel: 12.0 },
      { frac: 0.48, lane: -3.4, launchVel: 12.6 },
      { frac: 0.83, lane: 3.2, launchVel: 11.8 },
    ],
    itemGateFractions: [0.075, 0.29, 0.52, 0.72, 0.88],
  },
  'volcanic-overpass': {
    id: 'volcanic-overpass',
    name: 'Autopista Volcánica Nocturna',
    subtitle: 'Viaductos elevados, horquillas agresivas y pasillos estrechos para derribos',
    roadWidth: 19.5,
    controlPoints: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 2.0, z: -135 },
      { x: -65, y: 9.0, z: -245 },
      { x: -195, y: 12.5, z: -240 },
      { x: -270, y: 6.5, z: -145 },
      { x: -205, y: 2.5, z: -45 },
      { x: -255, y: 5.5, z: 65 },
      { x: -190, y: 10.0, z: 185 },
      { x: -75, y: 6.5, z: 220 },
      { x: 15, y: 1.5, z: 135 },
    ],
    boostPadFractions: [
      { frac: 0.048, lane: 0 },
      { frac: 0.21, lane: 3.5 },
      { frac: 0.39, lane: -3.8 },
      { frac: 0.54, lane: 0 },
      { frac: 0.72, lane: 3.2 },
      { frac: 0.88, lane: -2.8 },
    ],
    jumpRampFractions: [
      { frac: 0.125, lane: -2.8, launchVel: 12.4 },
      { frac: 0.46, lane: 0, launchVel: 13.0 },
      { frac: 0.79, lane: 2.6, launchVel: 12.0 },
    ],
    itemGateFractions: [0.075, 0.28, 0.50, 0.69, 0.85],
  },
};

export function getTrackList(): Array<{ id: TrackId; name: string; subtitle: string }> {
  return Object.values(TRACK_BLUEPRINTS).map((b) => ({
    id: b.id,
    name: b.name,
    subtitle: b.subtitle,
  }));
}

const trackCache = new Map<TrackId, TrackDefinition>();

export function buildTrackDefinition(id: TrackId, sampleCount = 360): TrackDefinition {
  const cached = trackCache.get(id);
  if (cached && cached.samples.length === sampleCount) {
    return cached;
  }

  const bp = TRACK_BLUEPRINTS[id];
  const rawPositions: Vec3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    rawPositions.push(catmullRomClosed(bp.controlPoints, i / sampleCount));
  }

  // Compute cumulative arc length
  const cumulative: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i <= sampleCount; i++) {
    const prev = rawPositions[i - 1];
    const curr = rawPositions[i % sampleCount];
    totalLength += vecLen(vecSub(curr, prev));
    cumulative.push(totalLength);
  }

  // Resample at uniform arc-length intervals so physics speed is perfectly uniform
  const samples: TrackSample[] = [];
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 };

  const uniformPositions: Vec3[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const targetS = (i / sampleCount) * totalLength;
    let seg = 0;
    while (seg < sampleCount - 1 && cumulative[seg + 1] < targetS) {
      seg++;
    }
    const segLen = Math.max(1e-5, cumulative[seg + 1] - cumulative[seg]);
    const alpha = (targetS - cumulative[seg]) / segLen;
    const pA = rawPositions[seg];
    const pB = rawPositions[(seg + 1) % sampleCount];
    uniformPositions.push({
      x: pA.x + (pB.x - pA.x) * alpha,
      y: pA.y + (pB.y - pA.y) * alpha,
      z: pA.z + (pB.z - pA.z) * alpha,
    });
  }

  // First pass: compute raw signed curvature (positive = turning RIGHT, negative = turning LEFT)
  const rawCurvatures: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPositions[(i - 1 + sampleCount) % sampleCount];
    const curr = uniformPositions[i];
    const next = uniformPositions[(i + 1) % sampleCount];
    const prevDir = vecNorm(vecSub(curr, prev));
    const nextDir = vecNorm(vecSub(next, curr));
    // Verified right-hand XZ sign: positive when bending toward flatRight (right turn)
    const turnRight = prevDir.x * nextDir.z - prevDir.z * nextDir.x;
    rawCurvatures.push(Math.max(-0.14, Math.min(0.14, turnRight * 5.2)));
  }

  // Second pass: 7-sample smoothing window for silky-smooth curve entry/exit & banking
  const smoothCurvatures: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    let sum = 0;
    for (let k = -3; k <= 3; k++) {
      sum += rawCurvatures[(i + k + sampleCount) % sampleCount];
    }
    smoothCurvatures.push(sum / 7);
  }

  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPositions[(i - 1 + sampleCount) % sampleCount];
    const curr = uniformPositions[i];
    const next = uniformPositions[(i + 1) % sampleCount];

    const tangent = vecNorm(vecSub(next, prev));
    const right = vecNorm(vecCross(tangent, worldUp));
    const up = vecNorm(vecCross(right, tangent));

    const curvature = smoothCurvatures[i];
    // Inward racetrack banking: right turn (curvature > 0) -> bankAngle < 0 -> outer/left edge rises!
    const bankAngle = Math.max(-0.105, Math.min(0.105, -curvature * 0.72));
    const bCos = Math.cos(bankAngle);
    const bSin = Math.sin(bankAngle);
    const bankedRight = vecNorm(vecAdd(vecScale(right, bCos), vecScale(up, bSin)));
    const bankedUp = vecNorm(vecSub(vecScale(up, bCos), vecScale(right, bSin)));

    samples.push({
      s: (i / sampleCount) * totalLength,
      t: i / sampleCount,
      pos: curr,
      tangent,
      right,
      up,
      bankedRight,
      bankedUp,
      curvature,
      bankAngle,
    });
  }

  const boostPads: BoostPadDef[] = bp.boostPadFractions.map((pad, idx) => ({
    id: `${id}-pad-${idx}`,
    s: pad.frac * totalLength,
    lateralOffset: pad.lane,
    width: 4.4,
    length: 11.5,
  }));

  const jumpRamps: JumpRampDef[] = bp.jumpRampFractions.map((ramp, idx) => ({
    id: `${id}-ramp-${idx}`,
    s: ramp.frac * totalLength,
    lateralOffset: ramp.lane,
    width: 5.2,
    length: 10.0,
    launchVel: ramp.launchVel,
  }));

  const itemBoxSpawns: Array<{ s: number; lateralOffset: number }> = [];
  const laneOffsets = [-5.4, -1.8, 1.8, 5.4];
  for (const frac of bp.itemGateFractions) {
    for (const lane of laneOffsets) {
      itemBoxSpawns.push({ s: frac * totalLength, lateralOffset: lane });
    }
  }

  // Normalized 2D minimap points in [0.1..0.9]
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const smp of samples) {
    if (smp.pos.x < minX) minX = smp.pos.x;
    if (smp.pos.x > maxX) maxX = smp.pos.x;
    if (smp.pos.z < minZ) minZ = smp.pos.z;
    if (smp.pos.z > maxZ) maxZ = smp.pos.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 1);
  const padX = (span - (maxX - minX)) * 0.5;
  const padZ = (span - (maxZ - minZ)) * 0.5;

  const minimapPoints: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < sampleCount; i += 3) {
    const p = samples[i].pos;
    minimapPoints.push({
      x: 0.1 + ((p.x - minX + padX) / span) * 0.8,
      y: 0.1 + ((p.z - minZ + padZ) / span) * 0.8,
    });
  }

  const def: TrackDefinition = {
    id: bp.id,
    name: bp.name,
    subtitle: bp.subtitle,
    roadWidth: bp.roadWidth,
    totalLength,
    samples,
    boostPads,
    jumpRamps,
    itemBoxSpawns,
    minimapPoints,
  };
  trackCache.set(id, def);
  return def;
}

export function wrapTrackS(s: number, totalLength: number): number {
  const m = s % totalLength;
  return m < 0 ? m + totalLength : m;
}

export function signedTrackDelta(fromS: number, toS: number, totalLength: number): number {
  let diff = wrapTrackS(toS, totalLength) - wrapTrackS(fromS, totalLength);
  if (diff > totalLength * 0.5) diff -= totalLength;
  if (diff < -totalLength * 0.5) diff += totalLength;
  return diff;
}

export function sampleTrackAt(track: TrackDefinition, rawS: number): TrackSample {
  const s = wrapTrackS(rawS, track.totalLength);
  const n = track.samples.length;
  const exactIdx = (s / track.totalLength) * n;
  const i0 = Math.floor(exactIdx) % n;
  const i1 = (i0 + 1) % n;
  const alpha = exactIdx - Math.floor(exactIdx);

  const a = track.samples[i0];
  const b = track.samples[i1];

  const lerp = (u: number, v: number) => u + (v - u) * alpha;
  const pos: Vec3 = {
    x: lerp(a.pos.x, b.pos.x),
    y: lerp(a.pos.y, b.pos.y),
    z: lerp(a.pos.z, b.pos.z),
  };
  const tangent = vecNorm({
    x: lerp(a.tangent.x, b.tangent.x),
    y: lerp(a.tangent.y, b.tangent.y),
    z: lerp(a.tangent.z, b.tangent.z),
  });
  const right = vecNorm({
    x: lerp(a.right.x, b.right.x),
    y: lerp(a.right.y, b.right.y),
    z: lerp(a.right.z, b.right.z),
  });
  const up = vecNorm({
    x: lerp(a.up.x, b.up.x),
    y: lerp(a.up.y, b.up.y),
    z: lerp(a.up.z, b.up.z),
  });

  const curvature = lerp(a.curvature, b.curvature);
  const bankAngle = lerp(a.bankAngle, b.bankAngle);
  const bCos = Math.cos(bankAngle);
  const bSin = Math.sin(bankAngle);
  const bankedRight = vecNorm(vecAdd(vecScale(right, bCos), vecScale(up, bSin)));
  const bankedUp = vecNorm(vecSub(vecScale(up, bCos), vecScale(right, bSin)));

  return {
    s,
    t: s / track.totalLength,
    pos,
    tangent,
    right,
    up,
    bankedRight,
    bankedUp,
    curvature,
    bankAngle,
  };
}

/**
 * Exact surface-locked world transform along the banked road ribbon.
 * Guarantees heightOffset = 0 rests strictly flush on the asphalt at every curve & hill.
 */
export function trackToWorld(
  track: TrackDefinition,
  s: number,
  lateral: number,
  heightOffset = 0,
): { pos: Vec3; sample: TrackSample; yaw: number; pitch: number } {
  const sample = sampleTrackAt(track, s);
  const pos = vecAdd(
    vecAdd(sample.pos, vecScale(sample.bankedRight, lateral)),
    vecScale(sample.bankedUp, heightOffset),
  );
  const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
  const pitch = Math.asin(Math.max(-0.9, Math.min(0.9, sample.tangent.y)));
  return { pos, sample, yaw, pitch };
}

export function worldToMinimap(
  track: TrackDefinition,
  worldPos: Vec3,
): { x: number; y: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const smp of track.samples) {
    if (smp.pos.x < minX) minX = smp.pos.x;
    if (smp.pos.x > maxX) maxX = smp.pos.x;
    if (smp.pos.z < minZ) minZ = smp.pos.z;
    if (smp.pos.z > maxZ) maxZ = smp.pos.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 1);
  const padX = (span - (maxX - minX)) * 0.5;
  const padZ = (span - (maxZ - minZ)) * 0.5;
  return {
    x: 0.1 + ((worldPos.x - minX + padX) / span) * 0.8,
    y: 0.1 + ((worldPos.z - minZ + padZ) / span) * 0.8,
  };
}
