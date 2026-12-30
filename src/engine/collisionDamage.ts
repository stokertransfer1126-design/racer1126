import * as THREE from 'three';
import type { Vec3 } from './types';

export type ImpactZone =
  | 'front'
  | 'rear'
  | 'left'
  | 'right'
  | 'front_left'
  | 'front_right'
  | 'rear_left'
  | 'rear_right';

export interface DamageImpact {
  localPoint: Vec3;
  localNormal: Vec3;
  severity: number; // 0..1
  zone: ImpactZone;
}

export interface DeformableMeshTarget {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  deformAmounts: Float32Array;
  hasVertexColors: boolean;
}

export interface BendablePanelRef {
  mesh: THREE.Object3D;
  zone: 'front' | 'rear' | 'left' | 'right';
  restPos: Vec3;
  restRot: Vec3;
}

export interface VehicleDeformationRig {
  targets: DeformableMeshTarget[];
  panels: BendablePanelRef[];
  zoneDamage: Record<'front' | 'rear' | 'left' | 'right', number>;
  totalDamage: number;
  impactCount: number;
}

export interface ContinuousDamageVfx {
  emitBlackSmoke: boolean;
  smokeProbability: number;
  smokeSize: number;
  smokeDarkness: number; // 0..1
  emitSparks: boolean;
  sparkProbability: number;
  originLocal: Vec3;
}

/**
 * Classifies a local-space collision point (car forward = +Z, right = +X)
 * into a canonical vehicle impact zone.
 */
export function classifyImpactZone(localPoint: Vec3): ImpactZone {
  const absX = Math.abs(localPoint.x);
  const absZ = Math.abs(localPoint.z);

  if (localPoint.z > 0.75) {
    if (absX > 0.45) return localPoint.x > 0 ? 'front_right' : 'front_left';
    return 'front';
  }
  if (localPoint.z < -0.75) {
    if (absX > 0.45) return localPoint.x > 0 ? 'rear_right' : 'rear_left';
    return 'rear';
  }
  if (absX >= absZ * 0.45) {
    return localPoint.x >= 0 ? 'right' : 'left';
  }
  return localPoint.z >= 0 ? 'front' : 'rear';
}

/**
 * Builds a normalized DamageImpact descriptor from a vehicle-local impact direction and severity.
 */
export function buildDamageImpact(
  localX: number,
  localY: number,
  localZ: number,
  severity: number,
): DamageImpact {
  const clampedSev = Math.max(0.08, Math.min(1, severity));
  const localPoint: Vec3 = {
    x: Math.max(-1.05, Math.min(1.05, localX)),
    y: Math.max(0.24, Math.min(0.95, localY)),
    z: Math.max(-1.92, Math.min(1.94, localZ)),
  };

  // Inward crush direction pointing from impact surface into chassis center (0, 0.50, 0)
  const dx = -localPoint.x;
  const dy = 0.50 - localPoint.y;
  const dz = -localPoint.z;
  const len = Math.hypot(dx, dy, dz) || 1;

  return {
    localPoint,
    localNormal: { x: dx / len, y: dy / len, z: dz / len },
    severity: clampedSev,
    zone: classifyImpactZone(localPoint),
  };
}

/**
 * Prepares a BufferGeometry for real-time vertex crumpling & scorch shading:
 * ensures a writable RGB `color` attribute initialized to pristine white (1, 1, 1)
 * and snapshots exact rest positions for lossless race reset.
 */
export function createDeformableMeshTarget(mesh: THREE.Mesh): DeformableMeshTarget {
  const geometry = mesh.geometry;
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const restPositions = new Float32Array(posAttr.array.length);
  restPositions.set(posAttr.array as Float32Array);

  const vertCount = posAttr.count;
  let colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!colorAttr) {
    const colors = new Float32Array(vertCount * 3);
    colors.fill(1.0);
    colorAttr = new THREE.BufferAttribute(colors, 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', colorAttr);
  }
  posAttr.setUsage(THREE.DynamicDrawUsage);

  return {
    mesh,
    geometry,
    restPositions,
    deformAmounts: new Float32Array(vertCount),
    hasVertexColors: true,
  };
}

export function createVehicleDeformationRig(
  deformableMeshes: THREE.Mesh[],
  bendablePanels: Array<{ mesh: THREE.Object3D; zone: 'front' | 'rear' | 'left' | 'right' }> = [],
): VehicleDeformationRig {
  const targets = deformableMeshes.map((m) => createDeformableMeshTarget(m));
  const panels: BendablePanelRef[] = bendablePanels.map(({ mesh, zone }) => ({
    mesh,
    zone,
    restPos: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
    restRot: { x: mesh.rotation.x, y: mesh.rotation.y, z: mesh.rotation.z },
  }));

  return {
    targets,
    panels,
    zoneDamage: { front: 0, rear: 0, left: 0, right: 0 },
    totalDamage: 0,
    impactCount: 0,
  };
}

/**
 * Deterministic high-frequency metallic crease function so crumpled panels form
 * realistic sharp folds instead of smooth rubbery dents.
 */
function metallicCreaseNoise(x: number, y: number, z: number, seed: number): number {
  const a = Math.sin(x * 13.7 + z * 9.3 + seed * 3.1);
  const b = Math.cos(y * 17.1 - z * 11.4 + seed * 5.7);
  const c = Math.sin((x + y) * 21.3 - z * 6.8);
  return (a * 0.45 + b * 0.35 + c * 0.20);
}

/**
 * Applies real-time 3D geometric vertex crumpling, hood buckling, paint scorch/scrape darkening,
 * normal recomputation, and secondary aero panel bending on a severe collision.
 * Returns the maximum vertex displacement applied (meters).
 */
export function applyVehicleDeformation(
  rig: VehicleDeformationRig,
  impact: DamageImpact,
): number {
  const sev = Math.max(0.08, Math.min(1, impact.severity));
  const influenceRadius = 0.92 + sev * 0.96;
  const maxStepPush = 0.20 + sev * 0.36;
  const maxCumulativeDisp = 0.54;

  rig.impactCount += 1;
  const seed = rig.impactCount * 1.618;

  // Track directional damage zones
  if (impact.zone.includes('front')) {
    rig.zoneDamage.front = Math.min(1, rig.zoneDamage.front + sev * 0.65);
  }
  if (impact.zone.includes('rear')) {
    rig.zoneDamage.rear = Math.min(1, rig.zoneDamage.rear + sev * 0.65);
  }
  if (impact.zone.includes('left')) {
    rig.zoneDamage.left = Math.min(1, rig.zoneDamage.left + sev * 0.65);
  }
  if (impact.zone.includes('right')) {
    rig.zoneDamage.right = Math.min(1, rig.zoneDamage.right + sev * 0.65);
  }
  rig.totalDamage = Math.min(
    1,
    Math.max(
      rig.totalDamage + sev * 0.36,
      rig.zoneDamage.front,
      rig.zoneDamage.rear,
      rig.zoneDamage.left,
      rig.zoneDamage.right,
    ),
  );

  let peakDisplacement = 0;

  for (let tIdx = 0; tIdx < rig.targets.length; tIdx++) {
    const target = rig.targets[tIdx];
    const posAttr = target.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colorAttr = target.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const posArr = posAttr.array as Float32Array;
    const rest = target.restPositions;
    const amounts = target.deformAmounts;
    const vertCount = posAttr.count;
    let mutated = false;

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const rx = rest[i3];
      const ry = rest[i3 + 1];
      const rz = rest[i3 + 2];

      const cx = posArr[i3];
      const cy = posArr[i3 + 1];
      const cz = posArr[i3 + 2];

      const dx = cx - impact.localPoint.x;
      const dy = cy - impact.localPoint.y;
      const dz = cz - impact.localPoint.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= influenceRadius) continue;

      const u = 1 - dist / influenceRadius;
      // Smooth cubic falloff concentrated near impact core
      let weight = u * u * (3 - 2 * u);

      // Protect inner pilot cockpit safety cell so crumpled bodywork never pierces the driver
      if (Math.abs(rx) < 0.48 && rz > -0.62 && rz < 0.34 && ry > 0.50) {
        weight *= 0.16;
      }
      // Keep bottom floor edge mostly flat so car remains cleanly grounded on the road
      if (ry < 0.22) {
        weight *= 0.35;
      }

      if (weight < 0.005) continue;

      const crease = metallicCreaseNoise(rx, ry, rz, seed);
      const push = maxStepPush * weight * (0.78 + 0.34 * Math.abs(crease));

      // Directional inward crush + pronounced sharp metallic fold ripple
      let nx = cx + impact.localNormal.x * push + crease * 0.068 * weight * sev;
      let ny = cy + impact.localNormal.y * push * 0.48 + crease * 0.058 * weight * sev;
      let nz = cz + impact.localNormal.z * push + crease * 0.064 * weight * sev;

      // Realistic upward hood buckling on severe frontal impacts!
      if (impact.zone.includes('front') && ry > 0.46 && rz > 0.52) {
        ny += (0.12 + 0.10 * Math.abs(crease)) * weight * sev;
      }
      // Slight rear deck upward crunch on severe rear-end shunts
      if (impact.zone.includes('rear') && ry > 0.52 && rz < -0.75) {
        ny += 0.08 * weight * sev;
      }

      // Clamp total cumulative displacement relative to pristine rest vertex
      let totDx = nx - rx;
      let totDy = ny - ry;
      let totDz = nz - rz;
      const totLen = Math.hypot(totDx, totDy, totDz);
      if (totLen > maxCumulativeDisp) {
        const scale = maxCumulativeDisp / totLen;
        totDx *= scale;
        totDy *= scale;
        totDz *= scale;
        nx = rx + totDx;
        ny = ry + totDy;
        nz = rz + totDz;
      }

      // Floor safety clamp (never sink below chassis floor clearance)
      ny = Math.max(0.14, ny);

      posArr[i3] = nx;
      posArr[i3 + 1] = ny;
      posArr[i3 + 2] = nz;

      const finalDisp = Math.hypot(nx - rx, ny - ry, nz - rz);
      amounts[i] = Math.min(1, finalDisp / (maxCumulativeDisp * 0.58));
      if (finalDisp > peakDisplacement) {
        peakDisplacement = finalDisp;
      }

      // Deep charred-metal & scraped-primer darkening proportional to crumple depth
      if (colorAttr) {
        const dmg = amounts[i];
        const shade = Math.max(0.14, 1 - dmg * 0.86);
        // Dark carbon-charcoal soot tint in deepest folded creases
        const r = shade * (1 - dmg * 0.08);
        const g = shade * (1 - dmg * 0.16);
        const b = shade * (1 - dmg * 0.22);
        colorAttr.setXYZ(i, r, g, b);
      }

      mutated = true;
    }

    if (mutated) {
      posAttr.needsUpdate = true;
      if (colorAttr) colorAttr.needsUpdate = true;
      target.geometry.computeVertexNormals();
    }
  }

  // Twist & droop secondary aero panels (front splitter, rear wing, side skirts) to match damage
  for (let pIdx = 0; pIdx < rig.panels.length; pIdx++) {
    const p = rig.panels[pIdx];
    const zDmg = rig.zoneDamage[p.zone];
    if (zDmg <= 0.05) continue;

    if (p.zone === 'front') {
      p.mesh.position.set(
        p.restPos.x + (impact.localPoint.x >= 0 ? -0.04 : 0.04) * zDmg,
        p.restPos.y - 0.03 * zDmg,
        p.restPos.z - 0.16 * zDmg,
      );
      p.mesh.rotation.set(
        p.restRot.x - 0.18 * zDmg,
        p.restRot.y + (impact.localPoint.x >= 0 ? 0.14 : -0.14) * zDmg,
        p.restRot.z + (impact.localPoint.x >= 0 ? -0.10 : 0.10) * zDmg,
      );
    } else if (p.zone === 'rear') {
      p.mesh.position.set(
        p.restPos.x,
        p.restPos.y - 0.07 * zDmg,
        p.restPos.z + 0.10 * zDmg,
      );
      p.mesh.rotation.set(
        p.restRot.x + 0.18 * zDmg,
        p.restRot.y + 0.12 * zDmg,
        p.restRot.z - 0.19 * zDmg,
      );
    } else {
      const sign = p.zone === 'right' ? 1 : -1;
      p.mesh.position.set(
        p.restPos.x - sign * 0.09 * zDmg,
        p.restPos.y + 0.02 * zDmg,
        p.restPos.z,
      );
      p.mesh.rotation.set(
        p.restRot.x,
        p.restRot.y + sign * 0.08 * zDmg,
        p.restRot.z + sign * 0.14 * zDmg,
      );
    }
  }

  return peakDisplacement;
}

/**
 * Restores a vehicle's geometry, vertex normals, paint vertex colors, and aero panels
 * to factory-new condition (called on race restart, track change, or showroom switch).
 */
export function resetVehicleDeformation(rig: VehicleDeformationRig): void {
  for (const target of rig.targets) {
    const posAttr = target.geometry.getAttribute('position') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    posArr.set(target.restPositions);
    posAttr.needsUpdate = true;

    target.deformAmounts.fill(0);

    const colorAttr = target.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (colorAttr) {
      const cArr = colorAttr.array as Float32Array;
      cArr.fill(1.0);
      colorAttr.needsUpdate = true;
    }

    target.geometry.computeVertexNormals();
  }

  for (const p of rig.panels) {
    p.mesh.position.set(p.restPos.x, p.restPos.y, p.restPos.z);
    p.mesh.rotation.set(p.restRot.x, p.restRot.y, p.restRot.z);
  }

  rig.zoneDamage.front = 0;
  rig.zoneDamage.rear = 0;
  rig.zoneDamage.left = 0;
  rig.zoneDamage.right = 0;
  rig.totalDamage = 0;
  rig.impactCount = 0;
}

/**
 * Pure deterministic resolver for ongoing black engine/chassis smoke & intermittent electrical/metal sparks
 * emitted by a vehicle after suffering severe collision damage.
 */
export function resolveContinuousDamageVfx(
  damageLevel: number,
  wreckTimer: number,
  lastImpactZone: ImpactZone | null,
): ContinuousDamageVfx {
  const dmg = Math.max(0, Math.min(1, damageLevel));
  const wrecking = wreckTimer > 0;

  // Pick local smoke/spark origin near damaged engine bay or crushed zone
  let originLocal: Vec3 = { x: 0, y: 0.72, z: 1.05 };
  if (lastImpactZone === 'rear' || lastImpactZone === 'rear_left' || lastImpactZone === 'rear_right') {
    originLocal = {
      x: lastImpactZone === 'rear_left' ? -0.42 : lastImpactZone === 'rear_right' ? 0.42 : 0,
      y: 0.78,
      z: -1.15,
    };
  } else if (lastImpactZone === 'left' || lastImpactZone === 'front_left') {
    originLocal = { x: -0.68, y: 0.68, z: 0.72 };
  } else if (lastImpactZone === 'right' || lastImpactZone === 'front_right') {
    originLocal = { x: 0.68, y: 0.68, z: 0.72 };
  }

  if (wrecking) {
    return {
      emitBlackSmoke: true,
      smokeProbability: 0.95,
      smokeSize: 2.35,
      smokeDarkness: 0.96,
      emitSparks: true,
      sparkProbability: 0.78,
      originLocal,
    };
  }

  if (dmg < 0.25) {
    return {
      emitBlackSmoke: false,
      smokeProbability: 0,
      smokeSize: 0,
      smokeDarkness: 0,
      emitSparks: false,
      sparkProbability: 0,
      originLocal,
    };
  }

  const norm = (dmg - 0.25) / 0.75; // 0..1
  return {
    emitBlackSmoke: true,
    smokeProbability: 0.55 + norm * 0.45,
    smokeSize: 1.55 + norm * 1.15,
    smokeDarkness: 0.65 + norm * 0.35,
    emitSparks: dmg >= 0.40,
    sparkProbability: dmg >= 0.40 ? 0.36 + ((dmg - 0.40) / 0.60) * 0.54 : 0,
    originLocal,
  };
}
