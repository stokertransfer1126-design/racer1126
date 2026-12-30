import { TrackDefinition } from './types';

export interface OccupiedFootprint {
  x: number;
  z: number;
  radius: number;
}

export interface HousePlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
  stories: 1 | 2;
  roofStyle: 'gable' | 'hip' | 'azotea';
  wallTint: number;
  roofTint: number;
  hasGarage: boolean;
  hasPorch: boolean;
}

export interface BuildingPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  depth: number;
  floors: number;
  wallTint: number;
  awningTint: number;
  hasStorefront: boolean;
  hasPenthouse: boolean;
}

export interface OrganicTreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  isJacaranda: boolean;
  shade: number;
  lean: number;
}

export interface UrbanSceneryPlan {
  houses: HousePlacement[];
  buildings: BuildingPlacement[];
  trees: OrganicTreePlacement[];
}

const HOUSE_WALL_TINTS = [
  0xf5e8d4, // Warm cream stucco
  0xebd2b3, // Sandstone plaster
  0xe4bba0, // Soft terracotta
  0xdce2d6, // Weathered sage plaster
  0xf0dfc4, // Sunlit ochre
  0xe6ded4, // Classic limestone white
] as const;

const HOUSE_ROOF_TINTS = [
  0xa44a2e, // Classic Mexican terracotta tile
  0x8b3a24, // Deep burnt clay
  0x6b4433, // Weathered brown tile
  0x4b5563, // Modern slate roof
] as const;

const BUILDING_WALL_TINTS = [
  0xf0eee9, // Architectural concrete
  0xd9e1e8, // Cool urban precast
  0xe9dfd0, // Warm sandstone concrete
  0xcfd6de, // Slate concrete
  0xe5d3c3, // Warm clay-concrete
] as const;

const AWNING_TINTS = [
  0x1e3a5f, // Deep navy
  0x7c2d12, // Terracotta burgundy
  0x14532d, // Forest green
  0x334155, // Charcoal slate
] as const;

function isClearOfTrack(
  track: TrackDefinition,
  px: number,
  pz: number,
  minDist: number,
): boolean {
  const minSq = minDist * minDist;
  const samples = track.samples;
  for (let k = 0; k < samples.length; k += 2) {
    const sp = samples[k].pos;
    const dx = px - sp.x;
    const dz = pz - sp.z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  return true;
}

function isClearOfFootprints(
  footprints: readonly OccupiedFootprint[],
  px: number,
  pz: number,
  radius: number,
): boolean {
  for (let i = 0; i < footprints.length; i++) {
    const fp = footprints[i];
    const minDist = fp.radius + radius;
    const dx = px - fp.x;
    const dz = pz - fp.z;
    if (dx * dx + dz * dz < minDist * minDist) return false;
  }
  return true;
}

/**
 * Generates a deterministic, collision-free roadside neighborhood of real residential houses,
 * multi-story urban buildings, and organic multi-canopy trees flanking the track spline.
 */
export function planUrbanScenery(
  track: TrackDefinition,
  reservedLandmarks: readonly OccupiedFootprint[] = [],
): UrbanSceneryPlan {
  const isGuadalajara = track.id === 'calzada-olimpica';
  const isVolcanic = track.id === 'volcanic-overpass';
  const samples = track.samples;
  const n = samples.length;
  const halfW = track.roadWidth * 0.5;
  const groundY = isGuadalajara ? -0.75 : -10.5;

  const occupied: OccupiedFootprint[] = reservedLandmarks.map((f) => ({ ...f }));
  const houses: HousePlacement[] = [];
  const buildings: BuildingPlacement[] = [];
  const trees: OrganicTreePlacement[] = [];

  if (isGuadalajara) {
    // 1. Place realistic residential houses & mid-rise urban buildings along BOTH sides of the boulevard
    const step = 6;
    let seed = 1;
    for (let i = 2; i < n; i += step) {
      const smp = samples[i];
      // Skip elevated bridge/overpass segments where street-level houses would float
      if (smp.pos.y > 2.2) continue;

      const roadYaw = Math.atan2(smp.tangent.x, smp.tangent.z);

      for (const side of [-1, 1] as const) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        // Showcase realistic residential houses prominently along the opening boulevard straight
        // alongside multi-story urban buildings, then alternate naturally around the full circuit
        const isOpeningStraight = i <= 26;
        const isHouse = isOpeningStraight
          ? side === -1 || i === 14
          : (i + (side > 0 ? 3 : 0)) % 5 !== 0 && (seed % 10) < 6;
        // Face facade squarely toward the boulevard!
        const faceYaw = roadYaw + (side === 1 ? -Math.PI * 0.5 : Math.PI * 0.5);

        if (isHouse) {
          const width = 9.8 + (seed % 5) * 1.1; // 9.8m..14.2m frontage
          const depth = 8.4 + ((seed >>> 3) % 4) * 0.9; // 8.4m..11.1m deep
          const stories: 1 | 2 = isOpeningStraight || (seed >>> 5) % 3 !== 0 ? 2 : 1;
          const distFromCenter = halfW + 7.2 + depth * 0.5 + ((seed >>> 7) % 4) * 1.2;
          const px = smp.pos.x + smp.right.x * side * distFromCenter;
          const pz = smp.pos.z + smp.right.z * side * distFromCenter;
          const radius = Math.hypot(width * 0.5, depth * 0.5) + 1.4;

          if (!isClearOfTrack(track, px, pz, halfW + depth * 0.5 + 5.2)) continue;
          if (!isClearOfFootprints(occupied, px, pz, radius)) continue;

          const roofChoice = (seed >>> 9) % 3;
          const roofStyle: 'gable' | 'hip' | 'azotea' = isOpeningStraight
            ? (i % 12 === 2 ? 'gable' : 'hip')
            : roofChoice === 0
              ? 'gable'
              : roofChoice === 1
                ? 'hip'
                : 'azotea';

          houses.push({
            x: px,
            y: groundY,
            z: pz,
            yaw: faceYaw,
            width,
            depth,
            stories,
            roofStyle,
            wallTint: HOUSE_WALL_TINTS[(seed >>> 2) % HOUSE_WALL_TINTS.length],
            roofTint: HOUSE_ROOF_TINTS[(seed >>> 6) % HOUSE_ROOF_TINTS.length],
            hasGarage: width >= 11.0,
            hasPorch: isOpeningStraight || (seed >>> 11) % 3 !== 0,
          });
          occupied.push({ x: px, z: pz, radius });
        } else {
          const width = 14.0 + (seed % 4) * 2.4; // 14m..21.2m wide urban building
          const depth = 11.5 + ((seed >>> 3) % 4) * 1.6;
          const floors = 4 + ((seed >>> 5) % 5); // 4..8 stories
          const distFromCenter = halfW + 10.5 + depth * 0.5 + ((seed >>> 8) % 5) * 2.2;
          const px = smp.pos.x + smp.right.x * side * distFromCenter;
          const pz = smp.pos.z + smp.right.z * side * distFromCenter;
          const radius = Math.hypot(width * 0.5, depth * 0.5) + 2.2;

          if (!isClearOfTrack(track, px, pz, halfW + depth * 0.5 + 6.5)) continue;
          if (!isClearOfFootprints(occupied, px, pz, radius)) continue;

          buildings.push({
            x: px,
            y: groundY,
            z: pz,
            yaw: faceYaw,
            width,
            depth,
            floors,
            wallTint: BUILDING_WALL_TINTS[(seed >>> 4) % BUILDING_WALL_TINTS.length],
            awningTint: AWNING_TINTS[(seed >>> 7) % AWNING_TINTS.length],
            hasStorefront: floors >= 4,
            hasPenthouse: floors >= 5,
          });
          occupied.push({ x: px, z: pz, radius });
        }
      }
    }

    // 2. Second-row skyline backdrop buildings further back for rich city depth
    for (let i = 5; i < n; i += 14) {
      const smp = samples[i];
      const roadYaw = Math.atan2(smp.tangent.x, smp.tangent.z);
      for (const side of [-1, 1] as const) {
        const width = 18 + ((i * 7) % 10);
        const depth = 14 + ((i * 5) % 8);
        const floors = 6 + ((i * 3 + (side > 0 ? 2 : 0)) % 6);
        const dist = halfW + 38 + ((i * 11) % 20);
        const px = smp.pos.x + smp.right.x * side * dist;
        const pz = smp.pos.z + smp.right.z * side * dist;
        const radius = Math.hypot(width * 0.5, depth * 0.5) + 3.0;

        if (!isClearOfTrack(track, px, pz, halfW + depth * 0.5 + 14)) continue;
        if (!isClearOfFootprints(occupied, px, pz, radius)) continue;

        buildings.push({
          x: px,
          y: groundY,
          z: pz,
          yaw: roadYaw + (side === 1 ? -Math.PI * 0.5 : Math.PI * 0.5),
          width,
          depth,
          floors,
          wallTint: BUILDING_WALL_TINTS[(i + (side > 0 ? 1 : 3)) % BUILDING_WALL_TINTS.length],
          awningTint: AWNING_TINTS[i % AWNING_TINTS.length],
          hasStorefront: false,
          hasPenthouse: true,
        });
        occupied.push({ x: px, z: pz, radius });
      }
    }

    // 3. Organic roadside boulevard trees & blooming Jacarandas (strictly clear of road & buildings!)
    for (let i = 0; i < 210; i++) {
      const smp = samples[(i * 2) % n];
      const side = i % 2 === 0 ? -1 : 1;
      const dist = halfW + 5.6 + ((i * 11) % 22);
      const px = smp.pos.x + smp.right.x * side * dist;
      const pz = smp.pos.z + smp.right.z * side * dist;
      if (!isClearOfTrack(track, px, pz, halfW + 4.8)) continue;
      if (!isClearOfFootprints(occupied, px, pz, 2.9)) continue;

      trees.push({
        x: px,
        y: Math.max(groundY, smp.pos.y - 0.65),
        z: pz,
        scale: 0.84 + ((i * 17) % 34) / 100,
        yaw: i * 1.37,
        isJacaranda: i % 3 === 0,
        shade: 0.84 + ((i * 9) % 26) / 100,
        lean: side * (0.02 + (i % 4) * 0.012),
      });
      occupied.push({ x: px, z: pz, radius: 2.6 });
    }
  } else {
    // Coastal Solar & Volcanic Overpass: organic trees flanking clear shoulders
    for (let i = 0; i < 120; i++) {
      const smp = samples[(i * 3) % n];
      const side = i % 2 === 0 ? -1 : 1;
      const dist = halfW + 8.5 + ((i * 13) % 16);
      const px = smp.pos.x + smp.right.x * side * dist;
      const pz = smp.pos.z + smp.right.z * side * dist;
      if (!isClearOfTrack(track, px, pz, halfW + 5.5)) continue;
      if (!isClearOfFootprints(occupied, px, pz, 3.0)) continue;

      trees.push({
        x: px,
        y: Math.max(-10, smp.pos.y - 1.3),
        z: pz,
        scale: 0.85 + ((i * 19) % 30) / 100,
        yaw: i * 1.15,
        isJacaranda: false,
        shade: 0.84 + ((i * 11) % 28) / 100,
        lean: side * (isVolcanic ? 0.04 : 0.055),
      });
      occupied.push({ x: px, z: pz, radius: 2.8 });
    }
  }

  return { houses, buildings, trees };
}
