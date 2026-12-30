import * as THREE from 'three';
import { sampleTrackAt, trackToWorld } from './trackMath';
import { TrackDefinition, TrackId } from './types';
import { TrackTextureBundle } from './textures';

import type { VehicleDeformationRig } from './collisionDamage';
import { PilotVisualSpec } from './pilotAnimationLogic';
import { buildCharacterVehicleRig } from './vehicleBuilders';
import { ExhaustNozzleSpec } from './vehicleCatalog';
import { OccupiedFootprint, planUrbanScenery } from './urbanLayout';
import { buildRealisticUrbanScenery } from './worldSceneryBuilder';

export interface Pilot3DRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  steeringWheel: THREE.Group;
  dizzyStarsGroup: THREE.Group;
}

export interface KartRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  pilotRig: Pilot3DRig;
  frontWheels: THREE.Group[];
  allTireMeshes: THREE.Mesh[];
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  flameMeshes: THREE.Mesh[];
  flameMat: THREE.ShaderMaterial;
  exhaustNozzles: ExhaustNozzleSpec[];
  exhaustGlowMat: THREE.MeshStandardMaterial;
  heatPlumeGroup: THREE.Group;
  heatPlumeMeshes: THREE.Mesh[];
  heatPlumeMat: THREE.ShaderMaterial;
  shieldMesh: THREE.Mesh;
  underglowMesh: THREE.Mesh;
  underglowMat: THREE.ShaderMaterial;
  hullMaterial: THREE.MeshPhysicalMaterial;
  tailBarMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  customDecalMat: THREE.MeshStandardMaterial;
  customDecalMeshes: THREE.Mesh[];
  deformation: VehicleDeformationRig;
}

export interface PetalParticle {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  radius: number;
}

function buildPilot3DRig(pilot: PilotVisualSpec): Pilot3DRig {
  const root = new THREE.Group();
  root.position.set(0, 0.56, -0.06);

  const suitMat = new THREE.MeshStandardMaterial({
    color: pilot.suitNum,
    roughness: 0.62,
    metalness: 0.08,
  });
  const overallMat = new THREE.MeshStandardMaterial({
    color: pilot.overallNum,
    roughness: 0.72,
    metalness: 0.05,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: pilot.capNum,
    roughness: 0.48,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: pilot.skinNum,
    roughness: 0.68,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: pilot.hairNum,
    roughness: 0.75,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.4,
    metalness: 0.05,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.7,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.4,
  });

  // 1. Articulated Steering Wheel mounted inside open cockpit
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.34, 0.48);
  steeringWheel.rotation.x = 0.45;
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 8, 16), darkMat);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), goldMat);
  wheelHub.rotation.x = Math.PI * 0.5;
  steeringWheel.add(wheelRing, wheelHub);
  root.add(steeringWheel);

  // 2. Torso Group (bounces, leans into turns, jumps off seat on tricks)
  const torsoGroup = new THREE.Group();
  root.add(torsoGroup);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.30), suitMat);
  chest.position.set(0, 0.26, 0);
  chest.castShadow = true;
  torsoGroup.add(chest);

  const bib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), overallMat);
  bib.position.set(0, 0.23, 0.01);
  torsoGroup.add(bib);

  // Iconic Mario golden overall buttons (front) + racing number stripe (back visible from chase cam)
  for (const sx of [-0.09, 0.09]) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), goldMat);
    btn.position.set(sx, 0.31, 0.17);
    torsoGroup.add(btn);
  }
  const backEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 12), gloveMat);
  backEmblem.rotation.x = Math.PI * 0.5;
  backEmblem.position.set(0, 0.30, -0.16);
  torsoGroup.add(backEmblem);

  // 3. Head + Classic Mario Peaked Racing Cap (very readable from rear Mario Kart chase camera!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.54, 0.02);
  torsoGroup.add(headGroup);

  const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
  headSphere.position.y = 0.12;
  headSphere.castShadow = true;
  headGroup.add(headSphere);

  // Back hair band + side hair
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.16), hairMat);
  hairBack.position.set(0, 0.08, -0.12);
  headGroup.add(hairBack);

  // Peaked Mario Bros Cap dome + front visor brim + white front & back emblems
  const capHeight = pilot.accessory === 'tall_cap' ? 0.22 : 0.16;
  const capDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capMat,
  );
  capDome.scale.set(1.06, capHeight / 0.18, 1.12);
  capDome.position.set(0, 0.20, -0.01);
  capDome.castShadow = true;
  headGroup.add(capDome);

  const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.045, 14), capMat);
  capBrim.scale.set(1.0, 1, 1.15);
  capBrim.position.set(0, 0.21, 0.16);
  capBrim.rotation.x = 0.12;
  headGroup.add(capBrim);

  const capBadgeFront = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), gloveMat);
  capBadgeFront.rotation.x = Math.PI * 0.5;
  capBadgeFront.position.set(0, 0.29, 0.24);
  headGroup.add(capBadgeFront);

  // Character-specific Mario-style accessories
  if (pilot.accessory === 'mustache' || pilot.accessory === 'tall_cap') {
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), skinMat);
    nose.position.set(0, 0.10, 0.22);
    headGroup.add(nose);
    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.06), hairMat);
    stache.position.set(0, 0.04, 0.21);
    headGroup.add(stache);
  } else if (pilot.accessory === 'ponytail') {
    const ponytail = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.34, 8), hairMat);
    ponytail.rotation.x = -0.85;
    ponytail.position.set(0, 0.10, -0.28);
    headGroup.add(ponytail);
  } else if (pilot.accessory === 'visor') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.10), darkMat);
    visor.position.set(0, 0.13, 0.19);
    headGroup.add(visor);
  } else if (pilot.accessory === 'horns') {
    for (const sx of [-0.18, 0.18]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.20, 8), gloveMat);
      horn.position.set(sx, 0.34, 0.02);
      horn.rotation.z = -sx * 2.2;
      headGroup.add(horn);
    }
  } else if (pilot.accessory === 'crown_grin') {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.10, 6), goldMat);
    crown.position.set(0, 0.39, 0);
    headGroup.add(crown);
  }

  // 4. Articulated Left & Right Arms with Classic Plump White Mario Gloves
  const buildArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.29, 0.42, 0.02);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.34, 8), suitMat);
    sleeve.rotation.x = Math.PI * 0.5;
    sleeve.position.set(0, -0.02, 0.16);
    pivot.add(sleeve);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), gloveMat);
    glove.position.set(0, -0.02, 0.35);
    pivot.add(glove);

    return pivot;
  };

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);
  torsoGroup.add(leftArmPivot, rightArmPivot);

  // 5. Orbiting Golden Mario Dizzy Stars (visible during spin-out / hit_spin!)
  const dizzyStarsGroup = new THREE.Group();
  dizzyStarsGroup.position.set(0, 0.98, 0);
  dizzyStarsGroup.visible = false;
  const starGeo = new THREE.OctahedronGeometry(0.085, 0);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(starGeo, goldMat);
    star.position.set(Math.cos(angle) * 0.36, 0, Math.sin(angle) * 0.36);
    dizzyStarsGroup.add(star);
  }
  root.add(dizzyStarsGroup);

  return {
    root,
    torsoGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    steeringWheel,
    dizzyStarsGroup,
  };
}

/**
 * Builds each character's bespoke, sculpted 3D real-car-inspired vehicle rig
 * with rounded LatheGeometry tires, multi-spoke alloy rims, fixed brake calipers,
 * curved windscreen, articulated 3D pilot, and twin Mach-diamond nitro exhausts.
 * Bottom-center pivot sits strictly flush on road surface (y = 0).
 */
export function createKartRig(
  primaryColor: number,
  accentColor: number,
  contactShadowMap: THREE.Texture,
  pilotVisualId = 'player',
  underglowMap?: THREE.Texture,
): KartRig {
  return buildCharacterVehicleRig(
    primaryColor,
    accentColor,
    contactShadowMap,
    pilotVisualId,
    buildPilot3DRig,
    underglowMap,
  );
}

/**
 * Builds a recognizable Mario Kart-inspired 3D Spiked Homing Shell projectile.
 */
export function createProjectileRig(): THREE.Group {
  const group = new THREE.Group();
  const shellDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshPhysicalMaterial({
      color: 0xef4444,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.65,
      roughness: 0.18,
      metalness: 0.32,
      clearcoat: 1.0,
    }),
  );
  shellDome.position.y = 0.05;
  group.add(shellDome);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.66, 0.13, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 }),
  );
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.08;
  group.add(rim);

  const coreGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.48, 0.26, 12),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  coreGlow.position.y = -0.05;
  group.add(coreGlow);

  const spikeGeo = new THREE.ConeGeometry(0.14, 0.34, 6);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.5 });
  const topSpike = new THREE.Mesh(spikeGeo, spikeMat);
  topSpike.position.y = 0.78;
  group.add(topSpike);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const sp = new THREE.Mesh(spikeGeo, spikeMat);
    sp.position.set(Math.cos(a) * 0.52, 0.42, Math.sin(a) * 0.52);
    sp.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    group.add(sp);
  }
  return group;
}

/**
 * Builds a high-contrast 3D Scrap Mine hazard with metallic spikes and glowing warning ring.
 */
export function createMineRig(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.62, 0),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.8,
    }),
  );
  group.add(body);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    }),
  );
  beacon.position.y = 0.58;
  group.add(beacon);

  const warnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1.12, 20),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    }),
  );
  warnRing.rotation.x = -Math.PI * 0.5;
  warnRing.position.y = -0.35;
  group.add(warnRing);

  return group;
}

/**
 * Builds lightweight, clearly readable urban boulevard traffic vehicles
 * (Guadalajara yellow-white Taxis, sedans, and delivery vans) for Burnout 3
 * Near Misses, Traffic Checks, and Oncoming risks.
 */
export function createTrafficRig(
  kind: 'taxi' | 'sedan' | 'van',
  color: number,
  contactShadowMap: THREE.CanvasTexture,
): THREE.Group {
  const root = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.34,
    metalness: 0.28,
    clearcoat: 0.65,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: kind === 'taxi' ? 0xf8fafc : color,
    roughness: 0.36,
    metalness: 0.22,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.72,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.9,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef08a,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xff1e2d,
    emissiveIntensity: 2.2,
    roughness: 0.18,
  });

  const isVan = kind === 'van';
  const length = isVan ? 4.4 : 3.95;
  const width = isVan ? 1.92 : 1.78;
  const lowerH = isVan ? 1.15 : 0.68;

  // Lower chassis body
  const lower = new THREE.Mesh(new THREE.BoxGeometry(width, lowerH, length), bodyMat);
  lower.position.y = 0.35 + lowerH * 0.5;
  root.add(lower);

  // Upper cabin
  const cabinH = isVan ? 0.68 : 0.58;
  const cabinL = isVan ? 3.55 : 2.05;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, cabinH, cabinL), cabinMat);
  cabin.position.set(0, 0.35 + lowerH + cabinH * 0.45, isVan ? -0.18 : -0.15);
  root.add(cabin);

  // Tinted wrap-around windshield glass band
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.91, cabinH * 0.66, cabinL * 0.88),
    glassMat,
  );
  glass.position.set(0, 0.35 + lowerH + cabinH * 0.48, isVan ? -0.12 : -0.12);
  root.add(glass);

  // Guadalajara Taxi luminous roof sign
  if (kind === 'taxi') {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.22, 0.28),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.6,
      }),
    );
    sign.position.set(0, 0.35 + lowerH + cabinH + 0.08, 0.05);
    root.add(sign);
  }

  // Bright front headlights (+Z) & red taillights (-Z) for instant oncoming readability
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.12), headMat);
    hl.position.set(side * (width * 0.34), 0.72, length * 0.5 + 0.02);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.12), tailMat);
    tl.position.set(side * (width * 0.34), 0.74, -length * 0.5 - 0.02);
    root.add(tl);
  }

  // 4 wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 10);
  wheelGeo.rotateZ(Math.PI * 0.5);
  for (const [wx, wz] of [
    [-width * 0.48, length * 0.31],
    [width * 0.48, length * 0.31],
    [-width * 0.48, -length * 0.31],
    [width * 0.48, -length * 0.31],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, 0.36, wz);
    root.add(w);
  }

  // Contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.8, length + 0.8),
    new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.03;
  root.add(shadow);

  return root;
}

/**
 * Builds the 3D spline ribbon asphalt road, raised side guardrails,
 * Start/Finish Gantry Arch, Boost Pads, and natural coastal/volcanic scenery.
 */
export function buildTrackWorld(
  track: TrackDefinition,
  textures: TrackTextureBundle,
): {
  worldGroup: THREE.Group;
  itemBoxMeshes: THREE.Mesh[];
  gantryLightMats: THREE.MeshStandardMaterial[];
  animatedTrain: THREE.Group | null;
  petalsMesh: THREE.InstancedMesh | null;
  petalsData: PetalParticle[];
  groundTexture: THREE.CanvasTexture;
  skyColor: number;
  fogColor: number;
} {
  const isVolcanic = track.id === 'volcanic-overpass';
  const isGuadalajara = track.id === 'calzada-olimpica';
  const worldGroup = new THREE.Group();

  const samples = track.samples;
  const n = samples.length;
  const halfW = track.roadWidth * 0.5;

  // 0. Atmospheric Gradient Sky Dome with Painted Soft Clouds
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d')!;
  const skyGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  if (isVolcanic) {
    skyGrad.addColorStop(0.0, '#090918');
    skyGrad.addColorStop(0.45, '#1d1638');
    skyGrad.addColorStop(0.68, '#582538');
    skyGrad.addColorStop(0.84, '#b45309');
    skyGrad.addColorStop(1.0, '#1e1624');
  } else if (isGuadalajara) {
    // Iconic warm late-afternoon Jalisco sky: deep cobalt zenith -> bright sky blue -> golden horizon haze
    skyGrad.addColorStop(0.0, '#184e9a');
    skyGrad.addColorStop(0.32, '#3b8ad9');
    skyGrad.addColorStop(0.54, '#88c5f2');
    skyGrad.addColorStop(0.66, '#f6d8b4');
    skyGrad.addColorStop(0.76, '#f7c58a');
    skyGrad.addColorStop(1.0, '#78917d');
  } else {
    skyGrad.addColorStop(0.0, '#124e9a');
    skyGrad.addColorStop(0.42, '#4ba3e8');
    skyGrad.addColorStop(0.68, '#bce3fa');
    skyGrad.addColorStop(0.82, '#fde6be');
    skyGrad.addColorStop(1.0, '#0b6380');
  }
  sCtx.fillStyle = skyGrad;
  sCtx.fillRect(0, 0, 512, 256);

  // Soft volumetric cloud wisps painted seamlessly onto sky dome
  for (let i = 0; i < 24; i++) {
    const cx = (i * 47 + 20) % 512;
    const cy = 62 + ((i * 19) % 68);
    const rx = 28 + ((i * 13) % 44);
    const ry = 7 + ((i * 7) % 10);
    const cloudGrad = sCtx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    if (isVolcanic) {
      cloudGrad.addColorStop(0, 'rgba(251, 146, 60, 0.24)');
      cloudGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    } else if (isGuadalajara) {
      cloudGrad.addColorStop(0, 'rgba(255, 244, 224, 0.45)');
      cloudGrad.addColorStop(1, 'rgba(255, 244, 224, 0)');
    } else {
      cloudGrad.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
      cloudGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.scale(1, ry / rx);
    sCtx.fillStyle = cloudGrad;
    sCtx.beginPath();
    sCtx.arc(0, 0, rx, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.restore();
  }

  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(980, 28, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  worldGroup.add(skyDome);

  // Radiant golden-hour Jalisco / Coastal sun with soft warm corona (NormalBlending + toneMapped: false)
  if (!isVolcanic) {
    const sunHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(250, 250),
      new THREE.MeshBasicMaterial({
        map: textures.sunHaloMap,
        transparent: true,
        opacity: 1.0,
        blending: THREE.NormalBlending,
        toneMapped: false,
        fog: false,
        depthWrite: false,
      }),
    );
    sunHalo.position.set(225, 215, -760);
    sunHalo.lookAt(0, 0, 0);
    worldGroup.add(sunHalo);
  }

  // 1. Continuous Ribbon Road Geometry (locked 100% to smp.bankedRight & smp.bankedUp!)
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const smp = samples[i % n];
    const rx = smp.bankedRight.x;
    const ry = smp.bankedRight.y;
    const rz = smp.bankedRight.z;

    const leftX = smp.pos.x - rx * halfW;
    const leftY = smp.pos.y - ry * halfW;
    const leftZ = smp.pos.z - rz * halfW;

    const rightX = smp.pos.x + rx * halfW;
    const rightY = smp.pos.y + ry * halfW;
    const rightZ = smp.pos.z + rz * halfW;

    roadVerts.push(leftX, leftY, leftZ, rightX, rightY, rightZ);
    const vCoord = i / n;
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIndices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roadAlbedo,
    bumpMap: textures.roadBump,
    bumpScale: 0.14,
    roughness: 0.84,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  worldGroup.add(roadMesh);

  // Solid underside concrete bridge deck following exact banked surface (-0.55m along bankedUp)
  const deckVerts: number[] = [];
  const deckIndices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const smp = samples[i % n];
    const hw = halfW + (isGuadalajara ? 3.5 : 0.55);
    const ux = smp.bankedUp.x * 0.55;
    const uy = smp.bankedUp.y * 0.55;
    const uz = smp.bankedUp.z * 0.55;
    deckVerts.push(
      smp.pos.x - smp.bankedRight.x * hw - ux,
      smp.pos.y - smp.bankedRight.y * hw - uy,
      smp.pos.z - smp.bankedRight.z * hw - uz,
      smp.pos.x + smp.bankedRight.x * hw - ux,
      smp.pos.y + smp.bankedRight.y * hw - uy,
      smp.pos.z + smp.bankedRight.z * hw - uz,
    );
    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      deckIndices.push(a, c, b, b, c, d);
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setIndex(deckIndices);
  deckGeo.computeVertexNormals();
  worldGroup.add(
    new THREE.Mesh(
      deckGeo,
      new THREE.MeshStandardMaterial({
        color: isVolcanic ? 0x1f2433 : isGuadalajara ? 0x8b95a5 : 0x64748b,
        roughness: 0.88,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
    ),
  );

  // Calzada Olímpica textured concrete paver banquetas (sidewalks) locked flush to banked edges!
  if (isGuadalajara) {
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.sidewalkMap,
      bumpMap: textures.sidewalkBump,
      bumpScale: 0.09,
      roughness: 0.88,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const buildSidewalk = (side: -1 | 1) => {
      const swVerts: number[] = [];
      const swUvs: number[] = [];
      const swIndices: number[] = [];
      const inner = halfW + 0.1;
      const outer = halfW + 3.8;
      for (let i = 0; i <= n; i++) {
        const smp = samples[i % n];
        const liftX = smp.bankedUp.x * 0.24;
        const liftY = smp.bankedUp.y * 0.24;
        const liftZ = smp.bankedUp.z * 0.24;
        swVerts.push(
          smp.pos.x + smp.bankedRight.x * side * inner + liftX,
          smp.pos.y + smp.bankedRight.y * side * inner + liftY,
          smp.pos.z + smp.bankedRight.z * side * inner + liftZ,
          smp.pos.x + smp.bankedRight.x * side * outer + liftX,
          smp.pos.y + smp.bankedRight.y * side * outer + liftY,
          smp.pos.z + smp.bankedRight.z * side * outer + liftZ,
        );
        const vCoord = i / n;
        swUvs.push(0, vCoord, 1, vCoord);
        if (i < n) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side === 1) swIndices.push(a, b, c, b, d, c);
          else swIndices.push(a, c, b, b, c, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(swVerts, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(swUvs, 2));
      g.setIndex(swIndices);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, sidewalkMat);
      mesh.receiveShadow = true;
      return mesh;
    };
    worldGroup.add(buildSidewalk(-1));
    worldGroup.add(buildSidewalk(1));

    // Painted Urban Pedestrian Zebra Crosswalks along boulevard intersections
    const cwGeo = new THREE.PlaneGeometry(track.roadWidth - 1.2, 4.2);
    cwGeo.rotateX(-Math.PI * 0.5);
    const cwMat = new THREE.MeshStandardMaterial({
      map: textures.crosswalkMap,
      transparent: true,
      roughness: 0.84,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const cwBasis = new THREE.Matrix4();
    const cwX = new THREE.Vector3();
    const cwY = new THREE.Vector3();
    const cwZ = new THREE.Vector3();
    for (const frac of [0.065, 0.24, 0.44, 0.66, 0.86]) {
      const w = trackToWorld(track, track.totalLength * frac, 0, 0.05);
      const cw = new THREE.Mesh(cwGeo, cwMat);
      cw.position.set(w.pos.x, w.pos.y, w.pos.z);
      cwX.set(-w.sample.bankedRight.x, -w.sample.bankedRight.y, -w.sample.bankedRight.z);
      cwY.set(w.sample.bankedUp.x, w.sample.bankedUp.y, w.sample.bankedUp.z);
      cwZ.set(w.sample.tangent.x, w.sample.tangent.y, w.sample.tangent.z);
      cwBasis.makeBasis(cwX, cwY, cwZ);
      cw.quaternion.setFromRotationMatrix(cwBasis);
      worldGroup.add(cw);
    }
  }

  // 2. Left/right Burnout metallic guardrails / avenue curb barriers locked strictly to banked surface
  const buildRailRibbon = (side: -1 | 1) => {
    const verts: number[] = [];
    const indices: number[] = [];
    const railH = isGuadalajara ? 0.88 : 1.05;
    const edgeOffset = halfW + 0.18;

    for (let i = 0; i <= n; i++) {
      const smp = samples[i % n];
      const bx = smp.pos.x + smp.bankedRight.x * side * edgeOffset - smp.bankedUp.x * 0.45;
      const by = smp.pos.y + smp.bankedRight.y * side * edgeOffset - smp.bankedUp.y * 0.45;
      const bz = smp.pos.z + smp.bankedRight.z * side * edgeOffset - smp.bankedUp.z * 0.45;

      const tx = bx + smp.bankedUp.x * (railH + 0.45);
      const ty = by + smp.bankedUp.y * (railH + 0.45);
      const tz = bz + smp.bankedUp.z * (railH + 0.45);

      verts.push(bx, by, bz, tx, ty, tz);
      if (i < n) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: isVolcanic ? 0xf59e0b : isGuadalajara ? 0xcbd5e1 : 0xe2e8f0,
      roughness: isGuadalajara ? 0.58 : 0.34,
      metalness: isGuadalajara ? 0.32 : 0.68,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(geo, mat);
  };

  worldGroup.add(buildRailRibbon(-1));
  worldGroup.add(buildRailRibbon(1));

  // Support viaduct piers under elevated segments (InstancedMesh)
  const pierGeo = new THREE.CylinderGeometry(1.15, 1.45, 22, 10);
  const pierMat = new THREE.MeshStandardMaterial({
    color: isVolcanic ? 0x2a2f3d : 0x94a3b8,
    roughness: 0.85,
    metalness: 0.08,
  });
  const pierPositions: THREE.Vector3[] = [];
  for (let i = 0; i < n; i += 10) {
    const smp = samples[i];
    if (smp.pos.y > 0.8) {
      pierPositions.push(new THREE.Vector3(smp.pos.x, smp.pos.y - 11.4, smp.pos.z));
    }
  }
  if (pierPositions.length > 0) {
    const piers = new THREE.InstancedMesh(pierGeo, pierMat, pierPositions.length);
    const dummy = new THREE.Object3D();
    pierPositions.forEach((p, idx) => {
      dummy.position.copy(p);
      dummy.updateMatrix();
      piers.setMatrixAt(idx, dummy.matrix);
    });
    piers.computeBoundingSphere();
    worldGroup.add(piers);
  }

  // 3. Tall Iconic Start/Finish Gantry Arch (framed cleanly in initial spawn view!)
  const startSample = sampleTrackAt(track, 30);
  const gantry = new THREE.Group();
  gantry.position.set(startSample.pos.x, startSample.pos.y, startSample.pos.z);
  gantry.rotation.y = Math.atan2(startSample.tangent.x, startSample.tangent.z);

  const pillarMat = new THREE.MeshStandardMaterial({
    color: isVolcanic ? 0x334155 : isGuadalajara ? 0x64748b : 0xcbd5e1,
    roughness: 0.42,
    metalness: 0.68,
  });
  const pillarGeo = new THREE.BoxGeometry(1.25, 11.5, 1.4);
  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(side * (halfW + 1.3), 5.75, 0);
    p.castShadow = true;
    gantry.add(p);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(track.roadWidth + 3.6, 2.8, 0.85),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gantryBannerMap,
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  banner.position.set(0, 9.8, 0);
  gantry.add(banner);

  const gantryLightMats: THREE.MeshStandardMaterial[] = [];
  for (let i = -1; i <= 1; i++) {
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 1.9,
      roughness: 0.18,
    });
    gantryLightMats.push(podMat);
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), podMat);
    pod.position.set(i * 2.5, 8.05, -0.48);
    gantry.add(pod);
  }

  // Painted Checkered Start/Finish Strip flush on road beneath gantry
  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(track.roadWidth - 0.8, 4.4),
    new THREE.MeshStandardMaterial({
      map: textures.checkeredStartMap,
      roughness: 0.72,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  startStrip.rotation.x = -Math.PI * 0.5;
  startStrip.position.y = 0.06;
  gantry.add(startStrip);

  worldGroup.add(gantry);

  // 3B. High-Contrast Corner Chevron Warning Signs along sharp outer guardrails (InstancedMesh)
  const chevronSpots: Array<{ x: number; y: number; z: number; yaw: number; flip: number }> = [];
  for (let i = 10; i < n - 8; i += 4) {
    const smp = samples[i];
    if (Math.abs(smp.curvature) > 0.028) {
      // Outer guardrail is opposite the turn direction (curvature > 0 = right turn => outer = left = -1)
      const outerSide = smp.curvature > 0 ? -1 : 1;
      const dist = halfW + 0.72;
      chevronSpots.push({
        x: smp.pos.x + smp.bankedRight.x * outerSide * dist + smp.bankedUp.x * 1.48,
        y: smp.pos.y + smp.bankedRight.y * outerSide * dist + smp.bankedUp.y * 1.48,
        z: smp.pos.z + smp.bankedRight.z * outerSide * dist + smp.bankedUp.z * 1.48,
        yaw: Math.atan2(smp.tangent.x, smp.tangent.z),
        flip: smp.curvature > 0 ? 1 : -1,
      });
    }
  }
  if (chevronSpots.length > 0) {
    const chevInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.7, 1.32, 0.14),
      new THREE.MeshStandardMaterial({
        map: textures.chevronSignMap,
        emissive: 0xfacc15,
        emissiveMap: textures.chevronSignMap,
        emissiveIntensity: 0.18,
        roughness: 0.42,
        metalness: 0.15,
      }),
      chevronSpots.length,
    );
    const chevDummy = new THREE.Object3D();
    chevronSpots.forEach((c, idx) => {
      chevDummy.position.set(c.x, c.y, c.z);
      chevDummy.rotation.set(0, c.yaw + Math.PI + c.flip * 0.25, 0);
      chevDummy.scale.set(c.flip, 1, 1);
      chevDummy.updateMatrix();
      chevInst.setMatrixAt(idx, chevDummy.matrix);
    });
    chevInst.computeBoundingSphere();
    worldGroup.add(chevInst);
  }

  // 4. Boost Pads embedded slightly above road (+0.06m, zero Z-fighting)
  const padGeo = new THREE.PlaneGeometry(4.6, 12.0);
  padGeo.rotateX(-Math.PI * 0.5);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.boostPadMap,
    emissive: isVolcanic ? 0xf59e0b : 0x0ea5e9,
    emissiveMap: textures.boostPadMap,
    emissiveIntensity: 1.15,
    roughness: 0.28,
    metalness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const padBasis = new THREE.Matrix4();
  const padX = new THREE.Vector3();
  const padY = new THREE.Vector3();
  const padZ = new THREE.Vector3();

  for (const pad of track.boostPads) {
    const w = trackToWorld(track, pad.s, pad.lateralOffset, 0.06);
    const mesh = new THREE.Mesh(padGeo, padMat);
    mesh.position.set(w.pos.x, w.pos.y, w.pos.z);
    padX.set(-w.sample.bankedRight.x, -w.sample.bankedRight.y, -w.sample.bankedRight.z);
    padY.set(w.sample.bankedUp.x, w.sample.bankedUp.y, w.sample.bankedUp.z);
    padZ.set(w.sample.tangent.x, w.sample.tangent.y, w.sample.tangent.z);
    padBasis.makeBasis(padX, padY, padZ);
    mesh.quaternion.setFromRotationMatrix(padBasis);
    worldGroup.add(mesh);
  }

  // 4B. 3D Illuminated Mario Kart / Burnout Jump Ramps
  const rampDeckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rampMap,
    emissive: 0xf59e0b,
    emissiveMap: textures.rampMap,
    emissiveIntensity: 0.95,
    roughness: 0.3,
    metalness: 0.25,
  });
  const rampSideMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.55,
  });
  const rampNeonMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  for (const ramp of track.jumpRamps) {
    const w = trackToWorld(track, ramp.s, ramp.lateralOffset, 0.04);
    const rampGroup = new THREE.Group();
    rampGroup.position.set(w.pos.x, w.pos.y, w.pos.z);
    padX.set(-w.sample.bankedRight.x, -w.sample.bankedRight.y, -w.sample.bankedRight.z);
    padY.set(w.sample.bankedUp.x, w.sample.bankedUp.y, w.sample.bankedUp.z);
    padZ.set(w.sample.tangent.x, w.sample.tangent.y, w.sample.tangent.z);
    padBasis.makeBasis(padX, padY, padZ);
    rampGroup.quaternion.setFromRotationMatrix(padBasis);

    const rH = 1.45;
    const slopeLen = Math.hypot(ramp.length, rH);
    const slopeAngle = Math.atan2(rH, ramp.length);

    // Sloped glowing chevron deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, 0.14, slopeLen), rampDeckMat);
    deck.position.set(0, rH * 0.5, 0);
    deck.rotation.x = -slopeAngle;
    rampGroup.add(deck);

    // Solid metallic back support wall + side rails
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, rH, 0.35), rampSideMat);
    backWall.position.set(0, rH * 0.5, ramp.length * 0.5 - 0.18);
    rampGroup.add(backWall);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, slopeLen), rampNeonMat);
      rail.position.set(side * (ramp.width * 0.5 + 0.06), rH * 0.5 + 0.14, 0);
      rail.rotation.x = -slopeAngle;
      rampGroup.add(rail);
    }

    worldGroup.add(rampGroup);
  }

  // 5. Mario Kart Prismatic Rainbow Crystal Item Boxes (faceted shell + crystal edge cage + golden core)
  const boxGeo = new THREE.OctahedronGeometry(1.18, 0);
  const boxEdgeGeo = new THREE.EdgesGeometry(boxGeo);
  const boxEdgeMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
  });
  const boxMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0xa855f7,
    emissiveIntensity: 0.62,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.84,
  });
  const coreGeo = new THREE.IcosahedronGeometry(0.56, 0);
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.65,
    roughness: 0.15,
    metalness: 0.45,
  });
  const haloGeo = new THREE.RingGeometry(0.95, 1.32, 16);
  haloGeo.rotateX(-Math.PI * 0.5);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });

  const itemBoxMeshes: THREE.Mesh[] = [];
  for (const sp of track.itemBoxSpawns) {
    const w = trackToWorld(track, sp.s, sp.lateralOffset, 1.65);
    const mesh = new THREE.Mesh(boxGeo, boxMat.clone());
    mesh.position.set(w.pos.x, w.pos.y, w.pos.z);
    mesh.userData.baseY = w.pos.y;
    const edgeWire = new THREE.LineSegments(boxEdgeGeo, boxEdgeMat);
    const core = new THREE.Mesh(coreGeo, coreMat);
    mesh.add(edgeWire, core);

    // Subtle ground crystal reflection ring on the banked asphalt
    const groundW = trackToWorld(track, sp.s, sp.lateralOffset, 0.08);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(groundW.pos.x, groundW.pos.y, groundW.pos.z);
    padX.set(-groundW.sample.bankedRight.x, -groundW.sample.bankedRight.y, -groundW.sample.bankedRight.z);
    padY.set(groundW.sample.bankedUp.x, groundW.sample.bankedUp.y, groundW.sample.bankedUp.z);
    padZ.set(groundW.sample.tangent.x, groundW.sample.tangent.y, groundW.sample.tangent.z);
    padBasis.makeBasis(padX, padY, padZ);
    halo.quaternion.setFromRotationMatrix(padBasis);
    worldGroup.add(halo);

    worldGroup.add(mesh);
    itemBoxMeshes.push(mesh);
  }

  // Clearance helper so no building, rock, or tree ever intrudes onto any loop of the road
  const isClearOfTrack = (px: number, pz: number, minDist: number): boolean => {
    const minSq = minDist * minDist;
    for (let k = 0; k < n; k += 4) {
      const sp = samples[k].pos;
      const dx = px - sp.x;
      const dz = pz - sp.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  if (isGuadalajara) {
    // =========================================================================
    // CALZADA OLÍMPICA · GUADALAJARA, JALISCO, MÉXICO — RECOGNIZABLE LANDMARKS
    // =========================================================================
    // Urban Guadalajara terrain ground plane (real photographic lush grass turf + bump)
    const groundPlane = new THREE.Mesh(
      new THREE.CircleGeometry(1050, 48),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.groundDetailMap,
        bumpMap: textures.groundBumpMap,
        bumpScale: 0.22,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    groundPlane.rotation.x = -Math.PI * 0.5;
    groundPlane.position.y = -0.75;
    groundPlane.receiveShadow = true;
    worldGroup.add(groundPlane);

    // 1. ESTADIO TECNOLÓGICO / ESTADIO OLÍMPICO UdeG (right alongside start straight!)
    const stadium = new THREE.Group();
    stadium.position.set(58, -0.7, -85);
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xe3ddd3,
      map: textures.sidewalkMap,
      bumpMap: textures.sidewalkBump,
      bumpScale: 0.05,
      roughness: 0.85,
      metalness: 0.05,
    });
    const seatingMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 }); // Classic red-gold UdeG stands
    const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45, metalness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.38, metalness: 0.72 });
    const floodLightMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef3c7,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    const outerBowl = new THREE.Mesh(new THREE.CylinderGeometry(36, 31, 14, 24, 1, true), concreteMat);
    outerBowl.position.y = 7;
    outerBowl.material.side = THREE.DoubleSide;
    stadium.add(outerBowl);

    const upperRim = new THREE.Mesh(new THREE.TorusGeometry(35.5, 2.2, 8, 28), roofTrimMat);
    upperRim.rotation.x = Math.PI * 0.5;
    upperRim.position.y = 14.2;
    stadium.add(upperRim);

    const innerTier = new THREE.Mesh(new THREE.CylinderGeometry(31, 24, 9, 24, 1, true), seatingMat);
    innerTier.position.y = 6;
    innerTier.material.side = THREE.DoubleSide;
    stadium.add(innerTier);

    const pitch = new THREE.Mesh(
      new THREE.CircleGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.88 }),
    );
    pitch.rotation.x = -Math.PI * 0.5;
    pitch.position.y = 0.6;
    stadium.add(pitch);

    // 4 Iconic Stadium Floodlight Towers framing the Guadalajara skyline
    for (const [tx, tz] of [
      [-28, -24],
      [28, -24],
      [-28, 24],
      [28, 24],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.0, 29, 8), steelMat);
      pole.position.set(tx, 14.5, tz);
      stadium.add(pole);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.8, 1.4), floodLightMat);
      bank.position.set(tx, 29.2, tz);
      bank.lookAt(58, 10, -85);
      stadium.add(bank);
    }
    worldGroup.add(stadium);

    // 2. CAMPUS CUCEI UdeG & MODERNIST JALISCO TERRACOTTA/CONCRETE PAVILIONS (Photographic Textured Facades)
    const reservedLandmarks: OccupiedFootprint[] = [
      { x: 58, z: -85, radius: 42 }, // Estadio Tecnológico
      { x: 162, z: -135, radius: 34 }, // Velódromo CODE
    ];
    const cuceiFacadeWarmMat = new THREE.MeshStandardMaterial({
      color: 0xdec4b0,
      map: textures.buildingFacadeMap,
      bumpMap: textures.buildingFacadeBumpMap,
      bumpScale: 0.12,
      roughness: 0.62,
      metalness: 0.12,
    });
    const cuceiFacadeConcreteMat = new THREE.MeshStandardMaterial({
      color: 0xeae6df,
      map: textures.buildingFacadeMap,
      bumpMap: textures.buildingFacadeBumpMap,
      bumpScale: 0.12,
      roughness: 0.58,
      metalness: 0.14,
    });
    const cuceiBuildings: Array<{ x: number; z: number; w: number; h: number; d: number; ry: number; brick: boolean }> = [
      { x: -64, z: -38, w: 22, h: 15, d: 32, ry: 0.04, brick: true },
      { x: -58, z: -102, w: 24, h: 18, d: 30, ry: -0.02, brick: false },
      { x: -50, z: -165, w: 26, h: 13, d: 28, ry: 0.12, brick: true },
      { x: -44, z: 65, w: 20, h: 15, d: 26, ry: -0.05, brick: false },
      { x: 112, z: 75, w: 28, h: 16, d: 24, ry: 0.22, brick: true },
      { x: 120, z: -175, w: 30, h: 20, d: 22, ry: -0.15, brick: false },
    ];
    for (const b of cuceiBuildings) {
      if (!isClearOfTrack(b.x, b.z, halfW + Math.max(b.w, b.d) * 0.52 + 4)) continue;
      reservedLandmarks.push({ x: b.x, z: b.z, radius: Math.hypot(b.w * 0.5, b.d * 0.5) + 4 });

      const bGroup = new THREE.Group();
      bGroup.position.set(b.x, -0.75, b.z);
      bGroup.rotation.y = b.ry;

      const coreGeo = new THREE.BoxGeometry(b.w, b.h, b.d);
      const uv = coreGeo.attributes.uv as THREE.BufferAttribute;
      const nrm = coreGeo.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        const ny = Math.abs(nrm.getY(i));
        const nz = Math.abs(nrm.getZ(i));
        if (ny < 0.5) {
          const span = nz > 0.5 ? b.w : b.d;
          uv.setXY(i, uv.getX(i) * (span / 12.5), uv.getY(i) * (b.h / 13.0));
        }
      }
      uv.needsUpdate = true;

      const core = new THREE.Mesh(
        coreGeo,
        b.brick ? cuceiFacadeWarmMat : cuceiFacadeConcreteMat,
      );
      core.position.y = b.h * 0.5;
      core.castShadow = true;
      core.receiveShadow = true;
      bGroup.add(core);

      // Rooftop architectural cornice + ground entrance plinth
      const cornice = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.9, 0.75, b.d + 0.9),
        concreteMat,
      );
      cornice.position.y = b.h + 0.35;
      bGroup.add(cornice);

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(b.w + 0.6, 1.4, b.d + 0.6),
        new THREE.MeshStandardMaterial({
          color: 0x5c6470,
          map: textures.sidewalkMap,
          bumpMap: textures.sidewalkBump,
          bumpScale: 0.07,
          roughness: 0.78,
        }),
      );
      plinth.position.y = 0.7;
      bGroup.add(plinth);

      worldGroup.add(bGroup);
    }

    // 3. VELÓDROMO / COMPLEJO CODE JALISCO (Curved Metallic Arch Pavilion)
    const velodrome = new THREE.Group();
    velodrome.position.set(162, -0.75, -135);
    velodrome.rotation.y = 0.4;
    const domeShell = new THREE.Mesh(
      new THREE.CylinderGeometry(24, 24, 44, 16, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.32, metalness: 0.65 }),
    );
    domeShell.rotation.z = Math.PI * 0.5;
    domeShell.scale.set(0.62, 1, 1);
    domeShell.position.y = 3.5;
    velodrome.add(domeShell);
    const domeBase = new THREE.Mesh(new THREE.BoxGeometry(45, 5, 48), concreteMat);
    domeBase.position.y = 2.5;
    velodrome.add(domeBase);
    worldGroup.add(velodrome);

    // 4. VIADUCTO LÍNEA 3 · MI TREN GUADALAJARA crossing OVER the northern curve!
    const crossSample = sampleTrackAt(track, track.totalLength * 0.16);
    const viaduct = new THREE.Group();
    viaduct.position.set(crossSample.pos.x, crossSample.pos.y, crossSample.pos.z);
    // Cross roughly perpendicular to Calzada Olímpica like Av. Revolución / Blvd. Marcelino
    viaduct.rotation.y = Math.atan2(crossSample.tangent.x, crossSample.tangent.z) + Math.PI * 0.48;

    const viaductDeck = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 2.2, 155),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.62, metalness: 0.12 }),
    );
    viaductDeck.position.y = 13.5;
    viaduct.add(viaductDeck);

    // Signature Mi Tren cobalt blue accent rail along the viaduct parapet
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 1.35, 155),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.35 }),
      );
      stripe.position.set(side * 5.8, 14.8, 0);
      viaduct.add(stripe);
    }

    // Heavy cylindrical concrete viaduct columns standing cleanly outside the boulevard
    for (const zOff of [-58, -28, 28, 58]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, 14, 12), concreteMat);
      col.position.set(0, 6.5, zOff);
      viaduct.add(col);
    }

    // Animated Guadalajara Línea 3 Mi Tren light-rail train gliding atop the viaduct!
    const animatedTrain = new THREE.Group();
    animatedTrain.position.set(-2.2, 16.4, 0);
    const trainBody = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 3.4, 42),
      new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.22, clearcoat: 0.85 }),
    );
    animatedTrain.add(trainBody);
    const trainStripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.52, 0.95, 42.1),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3 }),
    );
    trainStripe.position.y = -0.75;
    animatedTrain.add(trainStripe);
    const trainWindows = new THREE.Mesh(
      new THREE.BoxGeometry(3.48, 1.05, 38.5),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
        roughness: 0.15,
      }),
    );
    trainWindows.position.y = 0.45;
    animatedTrain.add(trainWindows);
    viaduct.add(animatedTrain);
    worldGroup.add(viaduct);

    // 5. ALUMBRADO PÚBLICO TAPATÍO (Boulevard Streetlamps along sidewalks via InstancedMesh)
    const lampSpots: Array<{ x: number; y: number; z: number; yaw: number; side: number }> = [];
    for (let i = 0; i < n; i += 9) {
      const smp = samples[i];
      const yaw = Math.atan2(smp.tangent.x, smp.tangent.z);
      for (const side of [-1, 1]) {
        const dist = halfW + 2.3;
        lampSpots.push({
          x: smp.pos.x + smp.right.x * side * dist,
          y: smp.pos.y,
          z: smp.pos.z + smp.right.z * side * dist,
          yaw,
          side,
        });
      }
    }
    const lampPoleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.14, 0.2, 8.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 }),
      lampSpots.length,
    );
    const lampHeadInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.6, 0.26, 0.48),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfde68a,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      }),
      lampSpots.length,
    );
    lampSpots.forEach((l, idx) => {
      dummy.position.set(l.x, l.y + 4.1, l.z);
      dummy.rotation.set(0, l.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPoleInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(l.x - Math.cos(l.yaw) * l.side * 0.7, l.y + 8.15, l.z + Math.sin(l.yaw) * l.side * 0.7);
      dummy.updateMatrix();
      lampHeadInst.setMatrixAt(idx, dummy.matrix);
    });
    lampPoleInst.computeBoundingSphere();
    lampHeadInst.computeBoundingSphere();
    worldGroup.add(lampPoleInst, lampHeadInst);

    // 6. REALISTIC NEIGHBORHOOD HOUSES, MULTI-STORY URBAN BUILDINGS & ORGANIC TEXTURED TREES
    const urbanPlan = planUrbanScenery(track, reservedLandmarks);
    const urbanSceneryGroup = buildRealisticUrbanScenery(urbanPlan, textures, false);
    worldGroup.add(urbanSceneryGroup);

    // 7. Distant Cerro del Cuatro / Barranca silhouette hills framing the Guadalajara horizon
    const hillGeo = new THREE.ConeGeometry(95, 42, 7);
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x6b8473, roughness: 0.95 });
    for (const [hx, hz, s] of [
      [-320, -420, 1.4],
      [90, -490, 1.7],
      [440, -320, 1.3],
      [480, 160, 1.5],
      [-280, 390, 1.6],
    ]) {
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(hx, 18 * s - 4, hz);
      hill.scale.set(s * 1.6, s, s * 1.3);
      worldGroup.add(hill);
    }

    // 7B. Drifting Purple Jacaranda Blossom Petals floating across Calzada Olímpica
    const petalsData: PetalParticle[] = [];
    const petalCount = 84;
    const petalsMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.42, 0.28),
      new THREE.MeshBasicMaterial({
        color: 0xc4b5fd,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
      petalCount,
    );
    for (let i = 0; i < petalCount; i++) {
      const smp = samples[(i * 4) % n];
      const side = (i % 2 === 0 ? 1 : -1) * (4 + ((i * 7) % 14));
      petalsData.push({
        x: smp.pos.x + smp.right.x * side,
        y: smp.pos.y + 2.2 + ((i * 13) % 7),
        z: smp.pos.z + smp.right.z * side,
        phase: i * 0.77,
        speed: 0.7 + (i % 5) * 0.18,
        radius: 1.4 + (i % 4) * 0.45,
      });
    }
    petalsMesh.frustumCulled = false;
    worldGroup.add(petalsMesh);

    return {
      worldGroup,
      itemBoxMeshes,
      gantryLightMats,
      animatedTrain,
      petalsMesh,
      petalsData,
      groundTexture: textures.groundDetailMap,
      skyColor: 0x6cb8ec,
      fogColor: 0xb7dcf5,
    };
  }

  // 6. Extended Natural Environment Terrain (Shimmering Coastal Ocean OR Glowing Volcanic Magma Basin)
  const groundPlane = new THREE.Mesh(
    new THREE.CircleGeometry(950, 48),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.groundDetailMap,
      emissive: isVolcanic ? 0xf97316 : 0x000000,
      emissiveMap: isVolcanic ? textures.groundDetailMap : null,
      emissiveIntensity: isVolcanic ? 0.65 : 0,
      roughness: isVolcanic ? 0.85 : 0.22,
      metalness: isVolcanic ? 0.1 : 0.35,
    }),
  );
  groundPlane.rotation.x = -Math.PI * 0.5;
  groundPlane.position.y = -10.5;
  worldGroup.add(groundPlane);

  // Signature Landmarks for Coastal Solar (Suspension Bridge Towers) & Volcanic Overpass (Illuminated Archways)
  if (!isVolcanic) {
    const towerMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.38, metalness: 0.55 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8 });
    for (const frac of [0.22, 0.58]) {
      const smp = sampleTrackAt(track, track.totalLength * frac);
      const bridge = new THREE.Group();
      bridge.position.set(smp.pos.x, smp.pos.y, smp.pos.z);
      bridge.rotation.y = Math.atan2(smp.tangent.x, smp.tangent.z);
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 34, 2.2), towerMat);
        pylon.position.set(side * (halfW + 2.2), 14, 0);
        bridge.add(pylon);
        for (const zOff of [-18, -10, 10, 18]) {
          const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 24, 6), cableMat);
          stay.position.set(side * (halfW + 1.9), 15, zOff * 0.5);
          stay.rotation.x = Math.atan2(zOff, 20);
          bridge.add(stay);
        }
      }
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(track.roadWidth + 6.5, 2.0, 2.0), towerMat);
      crossBeam.position.set(0, 26, 0);
      bridge.add(crossBeam);
      worldGroup.add(bridge);
    }
  } else {
    const archMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    const neonArchMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf97316,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    for (const frac of [0.18, 0.42, 0.68, 0.85]) {
      const smp = sampleTrackAt(track, track.totalLength * frac);
      const arch = new THREE.Group();
      arch.position.set(smp.pos.x, smp.pos.y, smp.pos.z);
      arch.rotation.y = Math.atan2(smp.tangent.x, smp.tangent.z);
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(halfW + 2.4, 0.85, 8, 22, Math.PI),
        archMat,
      );
      rib.position.y = 0.5;
      arch.add(rib);
      const strip = new THREE.Mesh(
        new THREE.TorusGeometry(halfW + 1.6, 0.2, 6, 22, Math.PI),
        neonArchMat,
      );
      strip.position.y = 0.5;
      arch.add(strip);
      worldGroup.add(arch);
    }
  }

  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: isVolcanic ? 0x3b2d38 : 0xb88b5a,
    roughness: 0.88,
    metalness: 0.05,
  });

  const validRocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; shade: number }> = [];
  for (let i = 0; i < 160; i++) {
    const smp = samples[(i * 2) % n];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = halfW + 26 + ((i * 29) % 58);
    const px = smp.pos.x + smp.right.x * side * dist;
    const pz = smp.pos.z + smp.right.z * side * dist;
    const scaleW = 7 + ((i * 11) % 14);
    const scaleH = 9 + ((i * 17) % 24);
    if (!isClearOfTrack(px, pz, halfW + scaleW + 7)) continue;
    validRocks.push({
      x: px,
      y: -10.5 + scaleH * 0.58,
      z: pz,
      sx: scaleW,
      sy: scaleH,
      sz: scaleW * 0.88,
      ry: i * 0.7,
      shade: 0.84 + ((i * 7) % 30) / 100,
    });
  }

  if (validRocks.length > 0) {
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, validRocks.length);
    validRocks.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.ry, 0);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(idx, dummy.matrix);
      tint.setHex(isVolcanic ? 0x453240 : 0xc29869).multiplyScalar(r.shade);
      rockInst.setColorAt(idx, tint);
    });
    rockInst.computeBoundingSphere();
    worldGroup.add(rockInst);
  }

  // Realistic multi-cluster textured organic trees flanking Coastal & Volcanic shoulders
  const sideSceneryPlan = planUrbanScenery(track);
  const sideSceneryGroup = buildRealisticUrbanScenery(sideSceneryPlan, textures, isVolcanic);
  worldGroup.add(sideSceneryGroup);

  const skyColor = isVolcanic ? 0x161224 : 0x5db7f0;
  const fogColor = isVolcanic ? 0x1e1830 : 0x8ccdf7;

  return {
    worldGroup,
    itemBoxMeshes,
    gantryLightMats,
    animatedTrain: null,
    petalsMesh: null,
    petalsData: [],
    groundTexture: textures.groundDetailMap,
    skyColor,
    fogColor,
  };
}
