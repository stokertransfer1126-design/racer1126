import * as THREE from 'three';
import { getPilotSpec, PilotVisualSpec } from './pilotAnimationLogic';
import {
  createHeatDistortionShaderMaterial,
  createTurboFlameShaderMaterial,
  createUnderglowShaderMaterial,
  getSharedFlameGeometry,
  getSharedHeatPlumeGeometry,
  getSharedUnderglowGeometry,
} from './vfxShaders';
import {
  ExhaustNozzleSpec,
  getVehicleSpecForPilot,
  VehicleSpec,
  WheelRimStyle,
} from './vehicleCatalog';
import { createVehicleDeformationRig } from './collisionDamage';
import type { KartRig, Pilot3DRig } from './sceneBuilders';

interface BuiltBodyDeformParts {
  hullMesh: THREE.Mesh;
  panels: Array<{ mesh: THREE.Object3D; zone: 'front' | 'rear' | 'left' | 'right' }>;
}

interface AutomotiveTextureCache {
  carbon: THREE.CanvasTexture | null;
  grille: THREE.CanvasTexture | null;
  tireTread: THREE.CanvasTexture | null;
  brakeRotor: THREE.CanvasTexture | null;
}

let cachedAutoTextures: AutomotiveTextureCache | null = null;

function createCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function getAutomotiveTextures(): AutomotiveTextureCache {
  if (cachedAutoTextures) return cachedAutoTextures;

  let carbon: THREE.CanvasTexture | null = null;
  const carbonCanvas = createCanvas(128);
  if (carbonCanvas) {
    const ctx = carbonCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0e131b';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 8) {
        for (let x = 0; x < 128; x += 8) {
          const shift = ((x + y) / 8) % 2 === 0;
          ctx.fillStyle = shift ? '#212b3b' : '#131924';
          ctx.fillRect(x, y, 7, 4);
          ctx.fillStyle = shift ? '#151c28' : '#293447';
          ctx.fillRect(x, y + 4, 7, 4);
        }
      }
      carbon = new THREE.CanvasTexture(carbonCanvas);
      carbon.colorSpace = THREE.SRGBColorSpace;
      carbon.wrapS = THREE.RepeatWrapping;
      carbon.wrapT = THREE.RepeatWrapping;
      carbon.repeat.set(5, 5);
    }
  }

  let grille: THREE.CanvasTexture | null = null;
  const grilleCanvas = createCanvas(128);
  if (grilleCanvas) {
    const ctx = grilleCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#05070c';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = '#243044';
      ctx.lineWidth = 2;
      const step = 12;
      for (let y = -step; y < 140; y += step) {
        for (let x = -step; x < 140; x += step) {
          const ox = ((Math.floor(y / step) % 2) * step) / 2;
          ctx.beginPath();
          ctx.moveTo(x + ox, y);
          ctx.lineTo(x + ox + step * 0.5, y + step * 0.5);
          ctx.lineTo(x + ox, y + step);
          ctx.lineTo(x + ox - step * 0.5, y + step * 0.5);
          ctx.closePath();
          ctx.stroke();
        }
      }
      grille = new THREE.CanvasTexture(grilleCanvas);
      grille.colorSpace = THREE.SRGBColorSpace;
      grille.wrapS = THREE.RepeatWrapping;
      grille.wrapT = THREE.RepeatWrapping;
      grille.repeat.set(5, 2.5);
    }
  }

  let tireTread: THREE.CanvasTexture | null = null;
  const tireCanvas = createCanvas(128);
  if (tireCanvas) {
    const ctx = tireCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#13161e';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 26, 128, 6);
      ctx.fillRect(0, 60, 128, 8);
      ctx.fillRect(0, 94, 128, 6);
      ctx.strokeStyle = '#1f2431';
      ctx.lineWidth = 2;
      for (let x = 0; x < 128; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.lineTo(x + 8, 25);
        ctx.moveTo(x, 120);
        ctx.lineTo(x + 8, 102);
        ctx.stroke();
      }
      tireTread = new THREE.CanvasTexture(tireCanvas);
      tireTread.colorSpace = THREE.SRGBColorSpace;
      tireTread.wrapS = THREE.RepeatWrapping;
      tireTread.wrapT = THREE.RepeatWrapping;
      tireTread.repeat.set(6, 1);
    }
  }

  let brakeRotor: THREE.CanvasTexture | null = null;
  const rotorCanvas = createCanvas(128);
  if (rotorCanvas) {
    const ctx = rotorCanvas.getContext('2d');
    if (ctx) {
      const cx = 64;
      const cy = 64;
      const grad = ctx.createRadialGradient(cx, cy, 14, cx, cy, 62);
      grad.addColorStop(0, '#334155');
      grad.addColorStop(0.35, '#94a3b8');
      grad.addColorStop(0.75, '#dbe4ee');
      grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#1e293b';
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        for (const r of [34, 44, 53]) {
          const px = cx + Math.cos(ang + r * 0.015) * r;
          const py = cy + Math.sin(ang + r * 0.015) * r;
          ctx.beginPath();
          ctx.arc(px, py, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      brakeRotor = new THREE.CanvasTexture(rotorCanvas);
      brakeRotor.colorSpace = THREE.SRGBColorSpace;
    }
  }

  cachedAutoTextures = { carbon, grille, tireTread, brakeRotor };
  return cachedAutoTextures;
}

// ============================================================================
// True Multi-Station 3D Automotive Lofted Unibody Mesher
// ============================================================================

export interface LoftStation {
  z: number;
  bottomY: number;
  lowerHalfW: number;
  midY: number;
  midHalfW: number;
  shoulderY: number;
  shoulderHalfW: number;
  deckY: number;
  deckHalfW: number;
  centerDeckY: number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function subdivideStations(stations: LoftStation[], stepsPerSpan = 2): LoftStation[] {
  const out: LoftStation[] = [];
  const n = stations.length;
  for (let i = 0; i < n - 1; i++) {
    const s0 = stations[Math.max(0, i - 1)];
    const s1 = stations[i];
    const s2 = stations[i + 1];
    const s3 = stations[Math.min(n - 1, i + 2)];
    for (let k = 0; k < stepsPerSpan; k++) {
      const t = k / stepsPerSpan;
      out.push({
        z: catmull(s0.z, s1.z, s2.z, s3.z, t),
        bottomY: catmull(s0.bottomY, s1.bottomY, s2.bottomY, s3.bottomY, t),
        lowerHalfW: Math.max(0.05, catmull(s0.lowerHalfW, s1.lowerHalfW, s2.lowerHalfW, s3.lowerHalfW, t)),
        midY: catmull(s0.midY, s1.midY, s2.midY, s3.midY, t),
        midHalfW: Math.max(0.06, catmull(s0.midHalfW, s1.midHalfW, s2.midHalfW, s3.midHalfW, t)),
        shoulderY: catmull(s0.shoulderY, s1.shoulderY, s2.shoulderY, s3.shoulderY, t),
        shoulderHalfW: Math.max(0.05, catmull(s0.shoulderHalfW, s1.shoulderHalfW, s2.shoulderHalfW, s3.shoulderHalfW, t)),
        deckY: catmull(s0.deckY, s1.deckY, s2.deckY, s3.deckY, t),
        deckHalfW: Math.max(0.03, catmull(s0.deckHalfW, s1.deckHalfW, s2.deckHalfW, s3.deckHalfW, t)),
        centerDeckY: catmull(s0.centerDeckY, s1.centerDeckY, s2.centerDeckY, s3.centerDeckY, t),
      });
    }
  }
  out.push(stations[n - 1]);
  return out;
}

/**
 * Generates a smooth, realistic 3D sculpted automotive unibody BufferGeometry
 * from ordered rear-to-front cross-section stations with true nose taper,
 * Coke-bottle door pinch, tumblehome curvature, raised fenders, and flared rear haunches.
 */
function createLoftedBodyGeometry(stations: LoftStation[], subdiv = 3): THREE.BufferGeometry {
  const rings = subdivideStations(stations, subdiv);
  const ringPts = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rings.length; i++) {
    const s = rings[i];
    const vCoord = i / (rings.length - 1);
    const contour: Array<[number, number]> = [
      [0, s.bottomY],
      [s.lowerHalfW * 0.84, s.bottomY + 0.015],
      [s.lowerHalfW, s.midY * 0.45 + s.bottomY * 0.55],
      [s.midHalfW, s.midY],
      [s.shoulderHalfW, s.shoulderY],
      [s.deckHalfW, s.deckY],
      [0, s.centerDeckY],
      [-s.deckHalfW, s.deckY],
      [-s.shoulderHalfW, s.shoulderY],
      [-s.midHalfW, s.midY],
      [-s.lowerHalfW, s.midY * 0.45 + s.bottomY * 0.55],
      [-s.lowerHalfW * 0.84, s.bottomY + 0.015],
    ];
    for (let j = 0; j < ringPts; j++) {
      positions.push(contour[j][0], contour[j][1], s.z);
      uvs.push(j / ringPts, vCoord);
    }
  }

  // Quad strips connecting ring i (rear) -> ring i+1 (front) with verified outward winding
  for (let i = 0; i < rings.length - 1; i++) {
    const baseA = i * ringPts;
    const baseB = (i + 1) * ringPts;
    for (let j = 0; j < ringPts; j++) {
      const nextJ = (j + 1) % ringPts;
      const a = baseA + j;
      const b = baseA + nextJ;
      const c = baseB + nextJ;
      const d = baseB + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Rear cap (i = 0, facing -Z)
  const rearS = rings[0];
  const rearCenterIdx = positions.length / 3;
  positions.push(0, (rearS.bottomY + rearS.centerDeckY) * 0.5, rearS.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringPts; j++) {
    const nextJ = (j + 1) % ringPts;
    indices.push(rearCenterIdx, nextJ, j);
  }

  // Front cap (i = last, facing +Z)
  const frontS = rings[rings.length - 1];
  const frontBase = (rings.length - 1) * ringPts;
  const frontCenterIdx = positions.length / 3;
  positions.push(0, (frontS.bottomY + frontS.centerDeckY) * 0.5, frontS.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringPts; j++) {
    const nextJ = (j + 1) % ringPts;
    indices.push(frontCenterIdx, frontBase + j, frontBase + nextJ);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a 2D side-elevation profile (zPos, yPos) across the X width
 * for sculpted wings, flying buttresses, fender blades, and splitter fins.
 */
function createSideProfileGeo(
  shape: THREE.Shape,
  width: number,
  bevelThickness = 0.03,
  bevelSize = 0.02,
  bevelSegments = 2,
): THREE.ExtrudeGeometry {
  const depth = Math.max(0.02, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic wide rounded-shoulder racing tire using LatheGeometry.
 */
function createSculptedTireGeo(radius: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const innerR = radius * 0.65;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(innerR, -hw * 0.88),
    new THREE.Vector2(radius * 0.80, -hw * 0.99),
    new THREE.Vector2(radius * 0.95, -hw * 0.96),
    new THREE.Vector2(radius * 0.996, -hw * 0.76),
    new THREE.Vector2(radius, -hw * 0.34),
    new THREE.Vector2(radius * 1.003, 0),
    new THREE.Vector2(radius, hw * 0.34),
    new THREE.Vector2(radius * 0.996, hw * 0.76),
    new THREE.Vector2(radius * 0.95, hw * 0.96),
    new THREE.Vector2(radius * 0.80, hw * 0.99),
    new THREE.Vector2(innerR, hw * 0.88),
  ];
  const geo = new THREE.LatheGeometry(pts, 22);
  geo.rotateZ(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

interface SharedMaterials {
  hull: THREE.MeshPhysicalMaterial;
  hullDeform: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshPhysicalMaterial;
  carbon: THREE.MeshStandardMaterial;
  glossBlack: THREE.MeshPhysicalMaterial;
  grille: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  titanium: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  exhaustGlow: THREE.MeshStandardMaterial;
  engineRed: THREE.MeshPhysicalMaterial;
  seatLeather: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  headlight: THREE.MeshStandardMaterial;
  drl: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  rotor: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  sideLed: THREE.MeshStandardMaterial;
}

function createVehicleMaterials(
  primaryColor: number,
  accentColor: number,
  spec: VehicleSpec,
): SharedMaterials {
  const tex = getAutomotiveTextures();

  const hull = new THREE.MeshPhysicalMaterial({
    color: primaryColor,
    roughness: spec.paintRoughness,
    metalness: spec.paintMetalness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: 0.05,
  });

  // Dedicated vertex-colored material exclusively for the lofted deformable unibody
  // (keeps non-deformable mirrors/wings/buttresses on mats.hull free of black vertexColor artifacts)
  const hullDeform = hull.clone();
  hullDeform.vertexColors = true;

  const accent = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.22,
    metalness: 0.48,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const carbon = new THREE.MeshStandardMaterial({
    color: 0x161c26,
    ...(tex.carbon ? { map: tex.carbon } : {}),
    roughness: 0.56,
    metalness: 0.26,
  });

  const glossBlack = new THREE.MeshPhysicalMaterial({
    color: 0x0b0f17,
    roughness: 0.14,
    metalness: 0.32,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const grille = new THREE.MeshStandardMaterial({
    color: 0x090c12,
    ...(tex.grille ? { map: tex.grille } : {}),
    roughness: 0.84,
    metalness: 0.2,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: 0xedf2f7,
    roughness: 0.11,
    metalness: 0.96,
  });

  const titanium = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.22,
    metalness: 0.92,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x222936,
    roughness: 0.36,
    metalness: 0.80,
  });

  // Dynamic glowing exhaust interior bore (heated cherry-red -> cyan-white by RacingViewport)
  const exhaustGlow = new THREE.MeshStandardMaterial({
    color: 0x080b12,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.0,
    roughness: 0.5,
    metalness: 0.3,
  });

  const engineRed = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    roughness: 0.32,
    metalness: 0.45,
    clearcoat: 0.7,
  });

  const seatLeather = new THREE.MeshStandardMaterial({
    color: 0x131720,
    roughness: 0.85,
    metalness: 0.05,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x102238,
    roughness: 0.05,
    metalness: 0.28,
    transparent: true,
    opacity: 0.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    side: THREE.DoubleSide,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.8,
    roughness: 0.08,
    metalness: 0.15,
  });

  const drl = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: 0xff192c,
    emissive: 0xff1528,
    emissiveIntensity: 2.3,
    roughness: 0.12,
  });

  const tire = new THREE.MeshStandardMaterial({
    color: 0x171a22,
    ...(tex.tireTread ? { map: tex.tireTread } : {}),
    roughness: 0.88,
    metalness: 0.04,
  });

  const rim = new THREE.MeshStandardMaterial({
    color: spec.rimColor,
    roughness: 0.15,
    metalness: 0.94,
  });

  const rotor = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    ...(tex.brakeRotor ? { map: tex.brakeRotor } : {}),
    roughness: 0.32,
    metalness: 0.86,
  });

  const caliper = new THREE.MeshStandardMaterial({
    color: spec.caliperColor,
    roughness: 0.28,
    metalness: 0.44,
  });

  const sideLed = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.2,
    roughness: 0.18,
  });

  return {
    hull,
    hullDeform,
    accent,
    carbon,
    glossBlack,
    grille,
    chrome,
    titanium,
    darkMetal,
    exhaustGlow,
    engineRed,
    seatLeather,
    glass,
    headlight,
    drl,
    taillight,
    tire,
    rim,
    rotor,
    caliper,
    sideLed,
  };
}

/**
 * Builds a realistic modern forged multi-spoke supercar wheel with concave deep-dish barrel,
 * motorsport tire-wall stripe ring, perforated brake rotor, and fixed Brembo caliper.
 */
function buildSculptedWheel(
  radius: number,
  width: number,
  side: -1 | 1,
  front: boolean,
  rimStyle: WheelRimStyle,
  mats: SharedMaterials,
): { pivot: THREE.Group; spinningMesh: THREE.Mesh } {
  const pivot = new THREE.Group();

  const tireGeo = createSculptedTireGeo(radius, width);
  const tireMesh = new THREE.Mesh(tireGeo, mats.tire);
  tireMesh.castShadow = true;

  const hw = width * 0.5;
  const rimOuterR = radius * 0.69;
  const spokeFaceX = side * (hw * 0.78);

  // Subtle motorsport painted sidewall trim ring (Pirelli P-Zero / Michelin Cup 2 track look)
  const sidewallStripe = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.82, 0.011, 6, 22),
    mats.accent,
  );
  sidewallStripe.rotation.y = Math.PI * 0.5;
  sidewallStripe.position.x = side * (hw * 0.96);
  tireMesh.add(sidewallStripe);

  // Open-ended concave inner barrel + recessed dark backplate
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimOuterR * 0.98, rimOuterR * 0.98, width * 0.84, 20, 1, true),
    mats.darkMetal,
  );
  barrel.rotation.z = Math.PI * 0.5;
  tireMesh.add(barrel);

  const innerBacking = new THREE.Mesh(
    new THREE.CylinderGeometry(rimOuterR * 0.95, rimOuterR * 0.95, 0.03, 16),
    mats.glossBlack,
  );
  innerBacking.rotation.z = Math.PI * 0.5;
  innerBacking.position.x = -side * (hw * 0.22);
  tireMesh.add(innerBacking);

  // Forged alloy outer lip ring
  const lipRing = new THREE.Mesh(
    new THREE.TorusGeometry(rimOuterR * 0.96, radius * 0.052, 8, 22),
    mats.rim,
  );
  lipRing.rotation.y = Math.PI * 0.5;
  lipRing.position.x = side * (hw * 0.92);
  tireMesh.add(lipRing);

  // Perforated carbon-ceramic brake disc behind the spokes
  const rotorDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(rimOuterR * 0.82, rimOuterR * 0.82, 0.03, 18),
    mats.rotor,
  );
  rotorDisc.rotation.z = Math.PI * 0.5;
  rotorDisc.position.x = side * (hw * 0.26);
  tireMesh.add(rotorDisc);

  // Forged 3D spokes tailored to each real supercar
  const spokeLen = rimOuterR * 0.92;
  const spokeDepth = 0.036;

  if (rimStyle === 'gt3_y_spoke' || rimStyle === 'gtd_magnesium_y' || rimStyle === 'ferrari_five_star') {
    const groups = 5;
    for (let i = 0; i < groups; i++) {
      const baseA = (i / groups) * Math.PI * 2;
      for (const delta of [-0.17, 0.17]) {
        const a = baseA + delta;
        const sp = new THREE.Mesh(
          new THREE.BoxGeometry(spokeDepth, spokeLen, rimStyle === 'ferrari_five_star' ? 0.030 : 0.025),
          mats.rim,
        );
        sp.position.set(
          spokeFaceX,
          Math.cos(a) * spokeLen * 0.48,
          Math.sin(a) * spokeLen * 0.48,
        );
        sp.rotation.x = a;
        tireMesh.add(sp);
      }
    }
  } else {
    const count =
      rimStyle === 'mclaren_ten_forged'
        ? 10
        : rimStyle === 'revuelto_aero_blade'
          ? 8
          : 6;
    const thickness =
      rimStyle === 'mclaren_ten_forged'
        ? 0.024
        : rimStyle === 'nismo_six_spoke_gold'
          ? 0.052
          : 0.044;
    const geo = new THREE.BoxGeometry(spokeDepth, spokeLen, thickness);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const sp = new THREE.Mesh(geo, mats.rim);
      sp.position.set(
        spokeFaceX,
        Math.cos(a) * spokeLen * 0.48,
        Math.sin(a) * spokeLen * 0.48,
      );
      sp.rotation.x = a + (rimStyle === 'revuelto_aero_blade' ? 0.34 * side : 0);
      tireMesh.add(sp);
    }
  }

  // Forged center hub & anodized center-lock nut
  const centerHub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.20, 0.08, 12),
    mats.rim,
  );
  centerHub.rotation.z = Math.PI * 0.5;
  centerHub.position.x = side * (hw * 0.72);
  tireMesh.add(centerHub);

  const centerNut = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.095, radius * 0.095, 0.09, 8),
    mats.caliper,
  );
  centerNut.rotation.z = Math.PI * 0.5;
  centerNut.position.x = side * (hw * 0.85);
  tireMesh.add(centerNut);

  pivot.add(tireMesh);

  // Stationary Brembo 6-piston brake caliper mounted on non-spinning knuckle
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, radius * 0.39, radius * 0.22),
    mats.caliper,
  );
  caliper.position.set(
    side * (hw * 0.46),
    radius * 0.09,
    front ? -radius * 0.36 : radius * 0.36,
  );
  pivot.add(caliper);

  return { pivot, spinningMesh: tireMesh };
}

/**
 * Builds a sleek modern supercar targa greenhouse:
 * panoramic curved glass windshield, sculpted A-pillars, side aero mirrors,
 * racing bucket seat bolsters, and optional rear flying buttresses.
 */
function buildModernGreenhouse(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  opts: {
    windscreenY: number;
    windscreenZ: number;
    radiusBottom: number;
    radiusTop: number;
    height: number;
    rake: number;
    pillarColorMat: THREE.Material;
    seatZ: number;
    seatY: number;
    mirrorX: number;
    mirrorY: number;
    mirrorZ: number;
    buttressTopY?: number;
    buttressRearZ?: number;
    buttressX?: number;
  },
): void {
  const arc = Math.PI * 0.78;
  const rBottom = opts.radiusBottom * 1.14;
  const rTop = opts.radiusTop * 1.10;
  const wsH = opts.height * 1.26;
  const wsGroup = new THREE.Group();
  wsGroup.position.set(0, opts.windscreenY + 0.04, opts.windscreenZ - 0.04);
  wsGroup.rotation.x = -opts.rake;

  // Panoramic curved tinted glass windshield
  const glassMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(
      rTop,
      rBottom,
      wsH,
      18,
      1,
      true,
      -arc * 0.5,
      arc,
    ),
    mats.glass,
  );
  wsGroup.add(glassMesh);

  // Top & bottom gloss-black windshield header frames
  const topHeader = new THREE.Mesh(
    new THREE.TorusGeometry(rTop, 0.032, 6, 18, arc),
    mats.glossBlack,
  );
  topHeader.rotation.x = Math.PI * 0.5;
  topHeader.rotation.z = Math.PI * 0.5 - arc * 0.5;
  topHeader.position.y = wsH * 0.5;
  wsGroup.add(topHeader);

  const botCowl = new THREE.Mesh(
    new THREE.TorusGeometry(rBottom, 0.028, 6, 18, arc),
    mats.carbon,
  );
  botCowl.rotation.x = Math.PI * 0.5;
  botCowl.rotation.z = Math.PI * 0.5 - arc * 0.5;
  botCowl.position.y = -wsH * 0.5;
  wsGroup.add(botCowl);

  // Sculpted angled A-pillars framing the panoramic glass
  for (const side of [-1, 1]) {
    const aAngle = side * (arc * 0.5);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.046, wsH + 0.06, 8),
      opts.pillarColorMat,
    );
    const midR = (rTop + rBottom) * 0.5;
    pillar.position.set(Math.sin(aAngle) * midR, 0, Math.cos(aAngle) * midR);
    pillar.rotation.z = side * 0.14;
    wsGroup.add(pillar);
  }
  bodyGroup.add(wsGroup);

  // Recessed carbon cockpit floor & racing bucket seat with bolsters
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 1.14), mats.carbon);
  tub.position.set(0, opts.seatY - 0.18, opts.seatZ + 0.34);
  bodyGroup.add(tub);

  const dash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.54, 0.16, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
    mats.seatLeather,
  );
  dash.position.set(0, opts.seatY - 0.04, opts.windscreenZ + 0.12);
  bodyGroup.add(dash);

  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.46, 0.12), mats.seatLeather);
  seatBack.position.set(0, opts.seatY + 0.07, opts.seatZ);
  seatBack.rotation.x = -0.20;
  bodyGroup.add(seatBack);

  for (const side of [-1, 1]) {
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.38, 0.22), mats.seatLeather);
    bolster.position.set(side * 0.30, opts.seatY + 0.05, opts.seatZ + 0.08);
    bolster.rotation.x = -0.18;
    bolster.rotation.y = -side * 0.16;
    bodyGroup.add(bolster);

    // Sculpted modern aerodynamic side mirrors on sleek swan-neck stalks
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.065), mats.carbon);
    stalk.position.set(side * (opts.mirrorX - 0.08), opts.mirrorY - 0.03, opts.mirrorZ);
    stalk.rotation.z = side * 0.32;
    bodyGroup.add(stalk);

    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), mats.hull);
    mirrorCap.scale.set(1.3, 0.58, 0.92);
    mirrorCap.position.set(side * opts.mirrorX, opts.mirrorY, opts.mirrorZ);
    bodyGroup.add(mirrorCap);
  }

  // Sweeping modern supercar flying buttresses / C-pillar targa arches behind cockpit
  if (opts.buttressTopY && opts.buttressRearZ && opts.buttressX) {
    const bShape = new THREE.Shape();
    bShape.moveTo(opts.buttressRearZ, 0.80);
    bShape.lineTo(opts.seatZ - 0.04, 0.78);
    bShape.quadraticCurveTo(opts.seatZ - 0.14, opts.buttressTopY, opts.seatZ - 0.42, opts.buttressTopY - 0.03);
    bShape.quadraticCurveTo((opts.seatZ + opts.buttressRearZ) * 0.55, opts.buttressTopY - 0.14, opts.buttressRearZ, 0.80);
    bShape.closePath();

    const bGeo = createSideProfileGeo(bShape, 0.24, 0.035, 0.025, 2);
    for (const side of [-1, 1]) {
      const buttress = new THREE.Mesh(bGeo, opts.pillarColorMat);
      buttress.position.x = side * opts.buttressX;
      buttress.castShadow = true;
      bodyGroup.add(buttress);
    }
  }
}

/**
 * Adds flush recessed inner wheel-well shadow liners tucked STRICTLY inside the sculpted
 * painted fenders (never poking above the hood line!), plus optional thin flush carbon wheel-arch trim.
 */
function buildWheelWellCutouts(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
  includeCarbonLips = false,
): void {
  // Recessed dark inner suspension backing discs tucked strictly behind each tire (never pokes through fenders!)
  const frontBacking = new THREE.CylinderGeometry(
    spec.frontWheelRadius * 0.84,
    spec.frontWheelRadius * 0.84,
    0.08,
    16,
  );
  frontBacking.rotateZ(Math.PI * 0.5);

  const rearBacking = new THREE.CylinderGeometry(
    spec.rearWheelRadius * 0.86,
    spec.rearWheelRadius * 0.86,
    0.10,
    16,
  );
  rearBacking.rotateZ(Math.PI * 0.5);

  for (const side of [-1, 1]) {
    const fl = new THREE.Mesh(frontBacking, mats.glossBlack);
    fl.position.set(side * (spec.trackWidthFront - 0.19), spec.frontWheelRadius, spec.wheelbaseFrontZ);
    bodyGroup.add(fl);

    const rl = new THREE.Mesh(rearBacking, mats.glossBlack);
    rl.position.set(side * (spec.trackWidthRear - 0.21), spec.rearWheelRadius, spec.wheelbaseRearZ);
    bodyGroup.add(rl);

    if (includeCarbonLips) {
      for (const [wz, wr, tx] of [
        [spec.wheelbaseFrontZ, spec.frontWheelRadius, spec.trackWidthFront + 0.01],
        [spec.wheelbaseRearZ, spec.rearWheelRadius, spec.trackWidthRear + 0.01],
      ] as const) {
        const lip = new THREE.Mesh(
          new THREE.TorusGeometry(wr + 0.025, 0.018, 6, 18, Math.PI),
          mats.carbon,
        );
        lip.rotation.y = Math.PI * 0.5;
        lip.position.set(side * tx, wr, wz);
        bodyGroup.add(lip);
      }
    }
  }
}

/**
 * Adds a multi-channel carbon Venturi rear diffuser + real hollow metallic exhaust pipes
 * with thermally-glowing inner bores at each car's exact ExhaustNozzleSpec positions.
 */
function buildDiffuserAndNozzles(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
  hexagonalTips = false,
): void {
  const diffZ = -spec.chassisLength * 0.5 + 0.16;
  const diffuser = new THREE.Mesh(
    new THREE.BoxGeometry(spec.chassisWidth * 0.82, 0.22, 0.36),
    mats.carbon,
  );
  diffuser.position.set(0, 0.21, diffZ);
  bodyGroup.add(diffuser);

  // Vertical Venturi diffuser strake blades
  for (const sx of [-0.62, -0.30, 0.0, 0.30, 0.62]) {
    const strake = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.21, 0.40), mats.carbon);
    strake.position.set(sx, 0.20, diffZ - 0.04);
    bodyGroup.add(strake);
  }

  const sides = hexagonalTips ? 6 : 14;
  const tipRadius = spec.exhaustNozzles.length >= 4 ? 0.078 : 0.098;
  const pipeGeo = new THREE.CylinderGeometry(tipRadius, tipRadius * 1.12, 0.34, sides);
  pipeGeo.rotateX(Math.PI * 0.5);
  const boreGeo = new THREE.CylinderGeometry(tipRadius * 0.78, tipRadius * 0.78, 0.06, sides);
  boreGeo.rotateX(Math.PI * 0.5);

  for (const nozzle of spec.exhaustNozzles) {
    const pipe = new THREE.Mesh(pipeGeo, mats.titanium);
    pipe.position.set(nozzle.x, nozzle.y, nozzle.z + 0.11);
    bodyGroup.add(pipe);

    const bore = new THREE.Mesh(boreGeo, mats.exhaustGlow);
    bore.position.set(nozzle.x, nozzle.y, nozzle.z - 0.04);
    bodyGroup.add(bore);
  }
}

/**
 * Adds a visible recessed mid-engine bay with metallic red V8/V12 intake runners
 * beneath translucent louvered glass (for Ferrari SF90 XX, Lamborghini Revuelto, McLaren 765LT).
 */
function buildVisibleMidEngineBay(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  centerZ: number,
  topY: number,
): void {
  const bay = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.16, 0.84), mats.glossBlack);
  bay.position.set(0, topY - 0.08, centerZ);
  bodyGroup.add(bay);

  // Twin V-bank red-painted intake plenums + titanium intake cross-ribs
  for (const side of [-0.20, 0.20]) {
    const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.66), mats.engineRed);
    plenum.position.set(side, topY - 0.01, centerZ);
    plenum.rotation.z = side > 0 ? -0.18 : 0.18;
    bodyGroup.add(plenum);
  }
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.72), mats.titanium);
  spine.position.set(0, topY + 0.01, centerZ);
  bodyGroup.add(spine);

  // Translucent louvered polycarbonate engine cover glass
  const coverGlass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.025, 0.82), mats.glass);
  coverGlass.position.set(0, topY + 0.07, centerZ);
  coverGlass.rotation.x = -0.10;
  bodyGroup.add(coverGlass);
}

// ============================================================================
// 1. PORSCHE 911 GT3 RS (992) — Track GT3 Supercar (Piloto Apex)
// ============================================================================
function buildPorsche911Gt3Rs(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.86, bottomY: 0.22, lowerHalfW: 0.88, midY: 0.56, midHalfW: 0.96, shoulderY: 0.82, shoulderHalfW: 0.88, deckY: 0.84, deckHalfW: 0.64, centerDeckY: 0.83 },
    { z: -1.45, bottomY: 0.18, lowerHalfW: 0.96, midY: 0.58, midHalfW: 1.04, shoulderY: 0.90, shoulderHalfW: 0.95, deckY: 0.93, deckHalfW: 0.68, centerDeckY: 0.92 },
    { z: -0.95, bottomY: 0.17, lowerHalfW: 0.98, midY: 0.56, midHalfW: 1.04, shoulderY: 0.94, shoulderHalfW: 0.94, deckY: 0.96, deckHalfW: 0.62, centerDeckY: 0.94 },
    { z: -0.45, bottomY: 0.16, lowerHalfW: 0.92, midY: 0.52, midHalfW: 0.95, shoulderY: 0.84, shoulderHalfW: 0.86, deckY: 0.72, deckHalfW: 0.56, centerDeckY: 0.62 },
    { z: 0.28, bottomY: 0.16, lowerHalfW: 0.92, midY: 0.52, midHalfW: 0.95, shoulderY: 0.84, shoulderHalfW: 0.86, deckY: 0.74, deckHalfW: 0.58, centerDeckY: 0.66 },
    { z: 0.82, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.56, midHalfW: 1.02, shoulderY: 0.86, shoulderHalfW: 0.92, deckY: 0.84, deckHalfW: 0.64, centerDeckY: 0.74 },
    { z: 1.28, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.54, midHalfW: 1.01, shoulderY: 0.80, shoulderHalfW: 0.90, deckY: 0.76, deckHalfW: 0.64, centerDeckY: 0.65 },
    { z: 1.66, bottomY: 0.16, lowerHalfW: 0.88, midY: 0.44, midHalfW: 0.92, shoulderY: 0.62, shoulderHalfW: 0.80, deckY: 0.58, deckHalfW: 0.56, centerDeckY: 0.52 },
    { z: 1.88, bottomY: 0.18, lowerHalfW: 0.74, midY: 0.34, midHalfW: 0.76, shoulderY: 0.44, shoulderHalfW: 0.64, deckY: 0.42, deckHalfW: 0.46, centerDeckY: 0.40 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // Weissach carbon front splitter + recessed wide GT3 radiator intake
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.44), mats.carbon);
  splitter.position.set(0, 0.15, 1.72);
  bodyGroup.add(splitter);
  panels.push({ mesh: splitter, zone: 'front' });

  const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.18, 0.08), mats.grille);
  frontIntake.position.set(0, 0.28, 1.87);
  bodyGroup.add(frontIntake);

  // Weissach twin recessed carbon hood radiator vents
  for (const side of [-0.26, 0.26]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.44), mats.carbon);
    vent.position.set(side, 0.68, 1.18);
    vent.rotation.x = 0.22;
    bodyGroup.add(vent);
  }

  // Iconic oval slanted Porsche 4-point Matrix LED headlights seated FLUSH on raised 992 front fenders!
  for (const side of [-1, 1]) {
    const lensRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.15, 0.05, 16),
      mats.glossBlack,
    );
    lensRim.scale.set(0.88, 1.0, 1.32);
    lensRim.position.set(side * 0.68, 0.66, 1.54);
    lensRim.rotation.x = 0.48;
    lensRim.rotation.y = side * -0.10;
    bodyGroup.add(lensRim);

    const lensCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.105, 0.04, 14),
      mats.headlight,
    );
    lensCore.scale.set(0.86, 1.0, 1.26);
    lensCore.position.set(side * 0.68, 0.675, 1.55);
    lensCore.rotation.x = 0.48;
    lensCore.rotation.y = side * -0.10;
    bodyGroup.add(lensCore);

    // GT3 RS carbon front fender louver vents + rear quarter air intakes + side skirts
    for (let l = 0; l < 3; l++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.022, 0.065), mats.carbon);
      louver.position.set(side * 0.78, 0.83 - l * 0.015, 1.02 + l * 0.14);
      louver.rotation.x = 0.16;
      bodyGroup.add(louver);
    }

    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, 1.56), mats.carbon);
    sideSkirt.position.set(side * 0.96, 0.17, 0.02);
    bodyGroup.add(sideSkirt);
    panels.push({ mesh: sideSkirt, zone: side > 0 ? 'right' : 'left' });

    const sideBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.42), mats.carbon);
    sideBlade.position.set(side * 0.98, 0.56, -0.58);
    sideBlade.rotation.y = side * 0.16;
    bodyGroup.add(sideBlade);
  }

  // Towering 992 GT3 RS Swan-Neck DRS Carbon Rear Wing!
  const wingGeo = new THREE.BoxGeometry(2.06, 0.055, 0.42);
  const wingMain = new THREE.Mesh(wingGeo, mats.carbon);
  wingMain.position.set(0, 1.24, -1.66);
  wingMain.rotation.x = 0.14;
  wingMain.castShadow = true;
  bodyGroup.add(wingMain);
  panels.push({ mesh: wingMain, zone: 'rear' });

  const wingFlap = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.032, 0.16), mats.hull);
  wingFlap.position.set(0, 1.30, -1.78);
  wingFlap.rotation.x = 0.24;
  bodyGroup.add(wingFlap);
  panels.push({ mesh: wingFlap, zone: 'rear' });

  for (const side of [-1, 1]) {
    const swanPylon = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.48, 0.24), mats.carbon);
    swanPylon.position.set(side * 0.44, 1.04, -1.56);
    swanPylon.rotation.x = 0.18;
    bodyGroup.add(swanPylon);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.34, 0.54), mats.carbon);
    endplate.position.set(side * 1.03, 1.24, -1.68);
    bodyGroup.add(endplate);

    const endplateTrim = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.055, 0.46), mats.accent);
    endplateTrim.position.set(side * 1.04, 1.12, -1.68);
    bodyGroup.add(endplateTrim);
  }

  // Signature Porsche 992 Full-Width Glowing Red Rear Lightbar inside recessed black panel!
  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.28, 0.08), mats.glossBlack);
  rearPanel.position.set(0, 0.62, -1.86);
  bodyGroup.add(rearPanel);

  const porscheLightbar = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.06, 0.06), mats.taillight);
  porscheLightbar.position.set(0, 0.68, -1.89);
  bodyGroup.add(porscheLightbar);

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.90,
    windscreenZ: 0.24,
    radiusBottom: 0.58,
    radiusTop: 0.50,
    height: 0.27,
    rake: 0.44,
    pillarColorMat: mats.hull,
    seatZ: -0.44,
    seatY: 0.80,
    mirrorX: 0.94,
    mirrorY: 0.86,
    mirrorZ: 0.44,
    buttressTopY: 1.10,
    buttressRearZ: -1.56,
    buttressX: 0.46,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, false);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, false);
  return { hullMesh: hull, panels };
}

// ============================================================================
// 2. FERRARI SF90 XX STRADALE — Italian Hybrid Hypercar (Valkiria Nitro)
// ============================================================================
function buildFerrariSf90Xx(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.90, bottomY: 0.22, lowerHalfW: 0.90, midY: 0.58, midHalfW: 0.98, shoulderY: 0.84, shoulderHalfW: 0.92, deckY: 0.86, deckHalfW: 0.66, centerDeckY: 0.84 },
    { z: -1.45, bottomY: 0.17, lowerHalfW: 0.98, midY: 0.56, midHalfW: 1.04, shoulderY: 0.90, shoulderHalfW: 0.95, deckY: 0.90, deckHalfW: 0.64, centerDeckY: 0.86 },
    { z: -0.92, bottomY: 0.16, lowerHalfW: 0.98, midY: 0.54, midHalfW: 1.04, shoulderY: 0.92, shoulderHalfW: 0.94, deckY: 0.88, deckHalfW: 0.58, centerDeckY: 0.82 },
    { z: -0.35, bottomY: 0.15, lowerHalfW: 0.90, midY: 0.48, midHalfW: 0.94, shoulderY: 0.80, shoulderHalfW: 0.85, deckY: 0.68, deckHalfW: 0.54, centerDeckY: 0.60 },
    { z: 0.34, bottomY: 0.15, lowerHalfW: 0.90, midY: 0.48, midHalfW: 0.94, shoulderY: 0.80, shoulderHalfW: 0.85, deckY: 0.70, deckHalfW: 0.56, centerDeckY: 0.62 },
    { z: 0.86, bottomY: 0.15, lowerHalfW: 0.96, midY: 0.54, midHalfW: 1.03, shoulderY: 0.83, shoulderHalfW: 0.93, deckY: 0.79, deckHalfW: 0.64, centerDeckY: 0.68 },
    { z: 1.32, bottomY: 0.15, lowerHalfW: 0.96, midY: 0.52, midHalfW: 1.02, shoulderY: 0.76, shoulderHalfW: 0.91, deckY: 0.72, deckHalfW: 0.64, centerDeckY: 0.60 },
    { z: 1.72, bottomY: 0.15, lowerHalfW: 0.88, midY: 0.42, midHalfW: 0.92, shoulderY: 0.58, shoulderHalfW: 0.80, deckY: 0.53, deckHalfW: 0.58, centerDeckY: 0.46 },
    { z: 1.94, bottomY: 0.17, lowerHalfW: 0.74, midY: 0.32, midHalfW: 0.76, shoulderY: 0.42, shoulderHalfW: 0.66, deckY: 0.39, deckHalfW: 0.48, centerDeckY: 0.36 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // Signature SF90 XX blacked-out aero nose bridge + S-duct + Modena yellow accent lip
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.00, 0.06, 0.46), mats.carbon);
  splitter.position.set(0, 0.14, 1.76);
  bodyGroup.add(splitter);
  panels.push({ mesh: splitter, zone: 'front' });

  const yellowLip = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.024, 0.06), mats.accent);
  yellowLip.position.set(0, 0.17, 1.97);
  bodyGroup.add(yellowLip);

  const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.14, 0.08), mats.glossBlack);
  noseBridge.position.set(0, 0.30, 1.92);
  bodyGroup.add(noseBridge);

  const sDuct = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.36), mats.carbon);
  sDuct.position.set(0, 0.60, 1.38);
  sDuct.rotation.x = 0.24;
  bodyGroup.add(sDuct);

  // Recessed gloss-black SF90 XX headlight pockets seated flush on the sloped Italian nose + glowing C-shaped LED blades
  for (const side of [-1, 1]) {
    const hlPod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.14), mats.glossBlack);
    hlPod.position.set(side * 0.54, 0.49, 1.72);
    hlPod.rotation.y = side * -0.18;
    hlPod.rotation.x = 0.40;
    bodyGroup.add(hlPod);

    const hlBlade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.05), mats.headlight);
    hlBlade.position.set(side * 0.54, 0.51, 1.75);
    hlBlade.rotation.y = side * -0.18;
    hlBlade.rotation.x = 0.40;
    bodyGroup.add(hlBlade);

    const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.88), mats.carbon);
    sideScoop.position.set(side * 0.94, 0.52, -0.24);
    sideScoop.rotation.y = side * 0.14;
    bodyGroup.add(sideScoop);

    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 1.56), mats.carbon);
    sideSkirt.position.set(side * 0.96, 0.16, 0.02);
    bodyGroup.add(sideSkirt);
    panels.push({ mesh: sideSkirt, zone: side > 0 ? 'right' : 'left' });
  }

  // Visible Rosso-painted V8 twin-turbo engine bay behind cockpit!
  buildVisibleMidEngineBay(bodyGroup, mats, -1.12, 0.86);

  // Iconic SF90 XX Fixed Full-Width Carbon Rear Wing + Quad Ferrari Squircle LED Taillights
  const xxWing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.36), mats.hull);
  xxWing.position.set(0, 1.06, -1.78);
  xxWing.rotation.x = 0.12;
  xxWing.castShadow = true;
  bodyGroup.add(xxWing);
  panels.push({ mesh: xxWing, zone: 'rear' });

  const xxWingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.03, 0.10), mats.carbon);
  xxWingBlade.position.set(0, 1.09, -1.90);
  bodyGroup.add(xxWingBlade);
  panels.push({ mesh: xxWingBlade, zone: 'rear' });

  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.44), mats.hull);
    fin.position.set(side * 0.98, 0.96, -1.76);
    bodyGroup.add(fin);
  }

  const rearGrille = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.34, 0.08), mats.grille);
  rearGrille.position.set(0, 0.62, -1.90);
  bodyGroup.add(rearGrille);

  for (const tx of [-0.68, -0.44, 0.44, 0.68]) {
    const squircle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.06), mats.taillight);
    squircle.position.set(tx, 0.72, -1.93);
    bodyGroup.add(squircle);
  }

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.87,
    windscreenZ: 0.28,
    radiusBottom: 0.56,
    radiusTop: 0.47,
    height: 0.25,
    rake: 0.50,
    pillarColorMat: mats.glossBlack,
    seatZ: -0.40,
    seatY: 0.78,
    mirrorX: 0.94,
    mirrorY: 0.82,
    mirrorZ: 0.46,
    buttressTopY: 1.08,
    buttressRearZ: -1.62,
    buttressX: 0.48,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, false);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, false);
  return { hullMesh: hull, panels };
}

// ============================================================================
// 3. NISSAN GT-R NISMO R35 — Modern JDM Widebody Supercar (Kuro Apex)
// ============================================================================
function buildNissanGtrNismo(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.88, bottomY: 0.21, lowerHalfW: 0.94, midY: 0.58, midHalfW: 1.02, shoulderY: 0.88, shoulderHalfW: 0.94, deckY: 0.90, deckHalfW: 0.68, centerDeckY: 0.90 },
    { z: -1.42, bottomY: 0.17, lowerHalfW: 1.00, midY: 0.58, midHalfW: 1.06, shoulderY: 0.94, shoulderHalfW: 0.96, deckY: 0.95, deckHalfW: 0.70, centerDeckY: 0.94 },
    { z: -0.92, bottomY: 0.17, lowerHalfW: 1.00, midY: 0.58, midHalfW: 1.06, shoulderY: 0.94, shoulderHalfW: 0.95, deckY: 0.93, deckHalfW: 0.64, centerDeckY: 0.90 },
    { z: -0.42, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.54, midHalfW: 0.99, shoulderY: 0.86, shoulderHalfW: 0.88, deckY: 0.74, deckHalfW: 0.58, centerDeckY: 0.64 },
    { z: 0.30, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.54, midHalfW: 0.99, shoulderY: 0.86, shoulderHalfW: 0.88, deckY: 0.76, deckHalfW: 0.60, centerDeckY: 0.68 },
    { z: 0.82, bottomY: 0.16, lowerHalfW: 0.98, midY: 0.56, midHalfW: 1.03, shoulderY: 0.88, shoulderHalfW: 0.90, deckY: 0.84, deckHalfW: 0.62, centerDeckY: 0.84 },
    { z: 1.32, bottomY: 0.16, lowerHalfW: 0.97, midY: 0.54, midHalfW: 1.01, shoulderY: 0.82, shoulderHalfW: 0.86, deckY: 0.76, deckHalfW: 0.58, centerDeckY: 0.76 },
    { z: 1.74, bottomY: 0.16, lowerHalfW: 0.88, midY: 0.46, midHalfW: 0.90, shoulderY: 0.64, shoulderHalfW: 0.78, deckY: 0.62, deckHalfW: 0.54, centerDeckY: 0.62 },
    { z: 1.90, bottomY: 0.18, lowerHalfW: 0.76, midY: 0.38, midHalfW: 0.78, shoulderY: 0.52, shoulderHalfW: 0.68, deckY: 0.50, deckHalfW: 0.48, centerDeckY: 0.49 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // Iconic R35 GT-R V-Motion blacked-out front grille + exposed metallic intercooler + carbon Nismo lip
  const vGrille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 0.08), mats.grille);
  vGrille.position.set(0, 0.36, 1.89);
  bodyGroup.add(vGrille);

  const intercooler = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.17, 0.06), mats.chrome);
  intercooler.position.set(0, 0.28, 1.91);
  bodyGroup.add(intercooler);

  const nismoLip = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.065, 0.44), mats.carbon);
  nismoLip.position.set(0, 0.15, 1.74);
  bodyGroup.add(nismoLip);
  panels.push({ mesh: nismoLip, zone: 'front' });

  const nismoTrim = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.025, 0.06), mats.accent);
  nismoTrim.position.set(0, 0.18, 1.94);
  bodyGroup.add(nismoTrim);

  // Carbon Nismo hood with recessed twin NACA ducts
  const hoodPlate = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.03, 0.96), mats.carbon);
  hoodPlate.position.set(0, 0.80, 1.18);
  hoodPlate.rotation.x = 0.18;
  bodyGroup.add(hoodPlate);
  panels.push({ mesh: hoodPlate, zone: 'front' });

  // Swept razor R35 LED headlights + fender aero vents + drift canards + side skirts
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.085, 0.44), mats.headlight);
    hl.position.set(side * 0.72, 0.62, 1.62);
    hl.rotation.y = side * 0.22;
    hl.rotation.x = 0.24;
    bodyGroup.add(hl);

    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.26), mats.carbon);
    canard.position.set(side * 0.96, 0.30, 1.72);
    canard.rotation.z = side * 0.32;
    canard.rotation.y = side * -0.20;
    bodyGroup.add(canard);

    const fenderVent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.18), mats.carbon);
    fenderVent.position.set(side * 1.01, 0.56, 0.62);
    bodyGroup.add(fenderVent);

    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.54), mats.carbon);
    sideSkirt.position.set(side * 0.99, 0.16, 0.02);
    bodyGroup.add(sideSkirt);
    panels.push({ mesh: sideSkirt, zone: side > 0 ? 'right' : 'left' });
  }

  // Tall Nismo GT3 Carbon Rear Wing + Iconic GT-R Quad Round Afterburner Taillights!
  const gtrWing = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.055, 0.40), mats.carbon);
  gtrWing.position.set(0, 1.24, -1.68);
  gtrWing.rotation.x = 0.15;
  gtrWing.castShadow = true;
  bodyGroup.add(gtrWing);
  panels.push({ mesh: gtrWing, zone: 'rear' });

  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.44, 0.24), mats.darkMetal);
    pylon.position.set(side * 0.52, 1.04, -1.62);
    bodyGroup.add(pylon);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.32, 0.50), mats.accent);
    endplate.position.set(side * 1.04, 1.22, -1.68);
    bodyGroup.add(endplate);
  }

  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.32, 0.08), mats.glossBlack);
  rearPanel.position.set(0, 0.66, -1.88);
  bodyGroup.add(rearPanel);

  const outerRing = new THREE.TorusGeometry(0.11, 0.032, 8, 16);
  const innerRing = new THREE.TorusGeometry(0.088, 0.028, 8, 16);
  for (const side of [-1, 1]) {
    const rOut = new THREE.Mesh(outerRing, mats.taillight);
    rOut.position.set(side * 0.66, 0.68, -1.92);
    bodyGroup.add(rOut);

    const rIn = new THREE.Mesh(innerRing, mats.taillight);
    rIn.position.set(side * 0.40, 0.68, -1.92);
    bodyGroup.add(rIn);
  }

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.92,
    windscreenZ: 0.22,
    radiusBottom: 0.60,
    radiusTop: 0.53,
    height: 0.28,
    rake: 0.38,
    pillarColorMat: mats.glossBlack,
    seatZ: -0.46,
    seatY: 0.82,
    mirrorX: 0.98,
    mirrorY: 0.88,
    mirrorZ: 0.44,
    buttressTopY: 1.12,
    buttressRearZ: -1.58,
    buttressX: 0.50,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, true);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, false);
  return { hullMesh: hull, panels };
}

// ============================================================================
// 4. LAMBORGHINI REVUELTO V12 — Stealth Wedge Hypercar (Mina Turbo)
// ============================================================================
function buildLamborghiniRevuelto(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.92, bottomY: 0.24, lowerHalfW: 0.94, midY: 0.56, midHalfW: 1.02, shoulderY: 0.84, shoulderHalfW: 0.96, deckY: 0.85, deckHalfW: 0.70, centerDeckY: 0.82 },
    { z: -1.46, bottomY: 0.18, lowerHalfW: 1.02, midY: 0.56, midHalfW: 1.08, shoulderY: 0.90, shoulderHalfW: 0.98, deckY: 0.88, deckHalfW: 0.66, centerDeckY: 0.82 },
    { z: -0.92, bottomY: 0.17, lowerHalfW: 1.02, midY: 0.54, midHalfW: 1.08, shoulderY: 0.92, shoulderHalfW: 0.96, deckY: 0.86, deckHalfW: 0.60, centerDeckY: 0.80 },
    { z: -0.28, bottomY: 0.16, lowerHalfW: 0.92, midY: 0.48, midHalfW: 0.96, shoulderY: 0.80, shoulderHalfW: 0.86, deckY: 0.66, deckHalfW: 0.54, centerDeckY: 0.58 },
    { z: 0.38, bottomY: 0.15, lowerHalfW: 0.92, midY: 0.48, midHalfW: 0.96, shoulderY: 0.78, shoulderHalfW: 0.86, deckY: 0.68, deckHalfW: 0.56, centerDeckY: 0.60 },
    { z: 0.92, bottomY: 0.15, lowerHalfW: 0.98, midY: 0.54, midHalfW: 1.05, shoulderY: 0.82, shoulderHalfW: 0.95, deckY: 0.76, deckHalfW: 0.66, centerDeckY: 0.65 },
    { z: 1.40, bottomY: 0.15, lowerHalfW: 0.97, midY: 0.50, midHalfW: 1.03, shoulderY: 0.74, shoulderHalfW: 0.92, deckY: 0.68, deckHalfW: 0.64, centerDeckY: 0.57 },
    { z: 1.78, bottomY: 0.15, lowerHalfW: 0.88, midY: 0.42, midHalfW: 0.92, shoulderY: 0.56, shoulderHalfW: 0.82, deckY: 0.50, deckHalfW: 0.58, centerDeckY: 0.44 },
    { z: 1.98, bottomY: 0.18, lowerHalfW: 0.72, midY: 0.32, midHalfW: 0.74, shoulderY: 0.40, shoulderHalfW: 0.64, deckY: 0.36, deckHalfW: 0.46, centerDeckY: 0.33 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // Shark-nose carbon splitter + orange aero trim + sharp hexagonal side intake blades
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.06, 0.48), mats.carbon);
  splitter.position.set(0, 0.14, 1.78);
  bodyGroup.add(splitter);
  panels.push({ mesh: splitter, zone: 'front' });

  const noseTrim = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.024, 0.07), mats.accent);
  noseTrim.position.set(0, 0.17, 2.00);
  bodyGroup.add(noseTrim);

  // Unmistakable LAMBORGHINI REVUELTO Y-SHAPED LED DRL HEADLIGHTS seated flush on the stealth wedge fascia!
  for (const side of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.07), mats.glossBlack);
    pocket.position.set(side * 0.54, 0.40, 1.84);
    pocket.rotation.y = side * -0.20;
    pocket.rotation.x = 0.36;
    bodyGroup.add(pocket);

    // Front Y-DRL arms seated cleanly flush along the pocket
    const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.04), mats.drl);
    yStem.position.set(side * 0.49, 0.41, 1.87);
    yStem.rotation.y = side * -0.20;
    yStem.rotation.x = 0.34;
    bodyGroup.add(yStem);

    const yUpper = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.024, 0.04), mats.drl);
    yUpper.position.set(side * 0.60, 0.445, 1.84);
    yUpper.rotation.z = side * 0.38;
    yUpper.rotation.y = side * -0.22;
    bodyGroup.add(yUpper);

    const yLower = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.024, 0.04), mats.drl);
    yLower.position.set(side * 0.60, 0.38, 1.86);
    yLower.rotation.z = side * -0.38;
    yLower.rotation.y = side * -0.22;
    bodyGroup.add(yLower);

    // Dramatic angled Lamborghini hexagonal sidepod air blade
    const hexBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.92), mats.carbon);
    hexBlade.position.set(side * 0.98, 0.50, -0.20);
    hexBlade.rotation.y = side * 0.18;
    bodyGroup.add(hexBlade);
    panels.push({ mesh: hexBlade, zone: side > 0 ? 'right' : 'left' });

    const bladeAccent = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 1.46), mats.sideLed);
    bladeAccent.position.set(side * 1.04, 0.20, 0.02);
    bodyGroup.add(bladeAccent);

    // Rear Y-shaped Red LED Taillights flanking the high hexagonal center exhausts!
    const ryStem = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.06), mats.taillight);
    ryStem.position.set(side * 0.56, 0.62, -1.94);
    bodyGroup.add(ryStem);

    const ryUp = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.040, 0.06), mats.taillight);
    ryUp.position.set(side * 0.74, 0.68, -1.93);
    ryUp.rotation.z = side * 0.52;
    bodyGroup.add(ryUp);

    const ryDown = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.040, 0.06), mats.taillight);
    ryDown.position.set(side * 0.74, 0.56, -1.93);
    ryDown.rotation.z = side * -0.52;
    bodyGroup.add(ryDown);
  }

  // Exposed Sculpted V12 Engine Bay + Active Stealth Rear Wing + Recessed Black Fascia
  buildVisibleMidEngineBay(bodyGroup, mats, -1.12, 0.84);

  const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.38, 0.08), mats.grille);
  rearPanel.position.set(0, 0.56, -1.91);
  bodyGroup.add(rearPanel);

  const activeAero = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.05, 0.32), mats.carbon);
  activeAero.position.set(0, 0.98, -1.78);
  activeAero.rotation.x = 0.20;
  bodyGroup.add(activeAero);
  panels.push({ mesh: activeAero, zone: 'rear' });

  const activeAccent = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.025, 0.07), mats.accent);
  activeAccent.position.set(0, 1.01, -1.90);
  bodyGroup.add(activeAccent);
  panels.push({ mesh: activeAccent, zone: 'rear' });

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.85,
    windscreenZ: 0.34,
    radiusBottom: 0.55,
    radiusTop: 0.45,
    height: 0.25,
    rake: 0.54,
    pillarColorMat: mats.glossBlack,
    seatZ: -0.34,
    seatY: 0.77,
    mirrorX: 0.94,
    mirrorY: 0.80,
    mirrorZ: 0.50,
    buttressTopY: 1.05,
    buttressRearZ: -1.66,
    buttressX: 0.48,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, false);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, true);
  return { hullMesh: hull, panels };
}

// ============================================================================
// 5. McLAREN 765LT SPIDER — Modern British Hyper-Aero Supercar (Ráfaga GT)
// ============================================================================
function buildMcLaren765Lt(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.88, bottomY: 0.22, lowerHalfW: 0.86, midY: 0.56, midHalfW: 0.96, shoulderY: 0.82, shoulderHalfW: 0.88, deckY: 0.84, deckHalfW: 0.62, centerDeckY: 0.83 },
    { z: -1.42, bottomY: 0.17, lowerHalfW: 0.96, midY: 0.54, midHalfW: 1.02, shoulderY: 0.88, shoulderHalfW: 0.92, deckY: 0.88, deckHalfW: 0.62, centerDeckY: 0.84 },
    { z: -0.88, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.52, midHalfW: 1.02, shoulderY: 0.90, shoulderHalfW: 0.90, deckY: 0.86, deckHalfW: 0.56, centerDeckY: 0.80 },
    { z: -0.28, bottomY: 0.15, lowerHalfW: 0.86, midY: 0.48, midHalfW: 0.90, shoulderY: 0.80, shoulderHalfW: 0.82, deckY: 0.66, deckHalfW: 0.52, centerDeckY: 0.58 },
    { z: 0.36, bottomY: 0.15, lowerHalfW: 0.86, midY: 0.48, midHalfW: 0.90, shoulderY: 0.80, shoulderHalfW: 0.82, deckY: 0.68, deckHalfW: 0.54, centerDeckY: 0.60 },
    { z: 0.88, bottomY: 0.15, lowerHalfW: 0.96, midY: 0.54, midHalfW: 1.02, shoulderY: 0.83, shoulderHalfW: 0.92, deckY: 0.78, deckHalfW: 0.64, centerDeckY: 0.68 },
    { z: 1.36, bottomY: 0.15, lowerHalfW: 0.95, midY: 0.50, midHalfW: 1.00, shoulderY: 0.75, shoulderHalfW: 0.89, deckY: 0.70, deckHalfW: 0.62, centerDeckY: 0.58 },
    { z: 1.72, bottomY: 0.15, lowerHalfW: 0.86, midY: 0.42, midHalfW: 0.90, shoulderY: 0.56, shoulderHalfW: 0.78, deckY: 0.52, deckHalfW: 0.56, centerDeckY: 0.46 },
    { z: 1.92, bottomY: 0.17, lowerHalfW: 0.72, midY: 0.32, midHalfW: 0.74, shoulderY: 0.42, shoulderHalfW: 0.64, deckY: 0.38, deckHalfW: 0.46, centerDeckY: 0.36 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // Extended 765LT carbon front splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.055, 0.48), mats.carbon);
  splitter.position.set(0, 0.14, 1.76);
  bodyGroup.add(splitter);
  panels.push({ mesh: splitter, zone: 'front' });

  // Signature McLaren sculpted teardrop "Eye-Socket" intakes seated FLUSH inside the front fenders + thin LED blades!
  for (const side of [-1, 1]) {
    const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), mats.glossBlack);
    eyeSocket.scale.set(1.05, 0.48, 0.88);
    eyeSocket.position.set(side * 0.58, 0.52, 1.69);
    eyeSocket.rotation.y = side * -0.22;
    eyeSocket.rotation.x = 0.30;
    bodyGroup.add(eyeSocket);

    const mcLed = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.032, 0.06), mats.headlight);
    mcLed.position.set(side * 0.58, 0.54, 1.77);
    mcLed.rotation.y = side * -0.22;
    mcLed.rotation.x = 0.24;
    bodyGroup.add(mcLed);

    // Sculpted dihedral-door lower carbon side blade & upper air channel
    const aeroDoorBlade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 1.24), mats.carbon);
    aeroDoorBlade.position.set(side * 0.92, 0.36, 0.02);
    bodyGroup.add(aeroDoorBlade);
    panels.push({ mesh: aeroDoorBlade, zone: side > 0 ? 'right' : 'left' });

    const ltSideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1.20), mats.sideLed);
    ltSideTrim.position.set(side * 0.99, 0.22, 0.02);
    bodyGroup.add(ltSideTrim);

    // Razor-thin curved McLaren 765LT LED rear tail ribbons
    const tailRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.036, 0.06), mats.taillight);
    tailRibbon.position.set(side * 0.62, 0.72, -1.91);
    tailRibbon.rotation.z = side * 0.08;
    bodyGroup.add(tailRibbon);
  }

  // Visible twin-turbo V8 engine bay + full-width open rear mesh + active sculpted hydraulic airbrake wing!
  buildVisibleMidEngineBay(bodyGroup, mats, -1.10, 0.84);

  const rearMesh = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.38, 0.08), mats.grille);
  rearMesh.position.set(0, 0.58, -1.89);
  bodyGroup.add(rearMesh);

  const activeAirbrake = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.055, 0.38), mats.hull);
  activeAirbrake.position.set(0, 0.98, -1.74);
  activeAirbrake.rotation.x = 0.24;
  activeAirbrake.castShadow = true;
  bodyGroup.add(activeAirbrake);
  panels.push({ mesh: activeAirbrake, zone: 'rear' });

  const ltWingLip = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.026, 0.09), mats.carbon);
  ltWingLip.position.set(0, 1.02, -1.88);
  bodyGroup.add(ltWingLip);
  panels.push({ mesh: ltWingLip, zone: 'rear' });

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.86,
    windscreenZ: 0.30,
    radiusBottom: 0.54,
    radiusTop: 0.45,
    height: 0.25,
    rake: 0.50,
    pillarColorMat: mats.glossBlack,
    seatZ: -0.36,
    seatY: 0.78,
    mirrorX: 0.92,
    mirrorY: 0.82,
    mirrorZ: 0.48,
    buttressTopY: 1.06,
    buttressRearZ: -1.58,
    buttressX: 0.45,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, false);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, false);
  return { hullMesh: hull, panels };
}

// ============================================================================
// 6. FORD MUSTANG GTD (2025) — Modern Widebody Track GT3 Supercar (Martillo V8)
// ============================================================================
function buildFordMustangGtd(
  bodyGroup: THREE.Group,
  mats: SharedMaterials,
  spec: VehicleSpec,
): BuiltBodyDeformParts {
  const panels: BuiltBodyDeformParts['panels'] = [];
  const bodyGeo = createLoftedBodyGeometry([
    { z: -1.90, bottomY: 0.22, lowerHalfW: 0.96, midY: 0.60, midHalfW: 1.04, shoulderY: 0.90, shoulderHalfW: 0.96, deckY: 0.92, deckHalfW: 0.70, centerDeckY: 0.91 },
    { z: -1.42, bottomY: 0.18, lowerHalfW: 1.02, midY: 0.60, midHalfW: 1.08, shoulderY: 0.95, shoulderHalfW: 0.98, deckY: 0.95, deckHalfW: 0.72, centerDeckY: 0.94 },
    { z: -0.88, bottomY: 0.17, lowerHalfW: 1.02, midY: 0.58, midHalfW: 1.08, shoulderY: 0.95, shoulderHalfW: 0.96, deckY: 0.92, deckHalfW: 0.66, centerDeckY: 0.88 },
    { z: -0.38, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.56, midHalfW: 1.00, shoulderY: 0.88, shoulderHalfW: 0.90, deckY: 0.76, deckHalfW: 0.60, centerDeckY: 0.66 },
    { z: 0.30, bottomY: 0.16, lowerHalfW: 0.96, midY: 0.56, midHalfW: 1.00, shoulderY: 0.88, shoulderHalfW: 0.90, deckY: 0.78, deckHalfW: 0.62, centerDeckY: 0.70 },
    { z: 0.86, bottomY: 0.16, lowerHalfW: 0.98, midY: 0.58, midHalfW: 1.04, shoulderY: 0.89, shoulderHalfW: 0.92, deckY: 0.85, deckHalfW: 0.62, centerDeckY: 0.89 },
    { z: 1.38, bottomY: 0.16, lowerHalfW: 0.97, midY: 0.56, midHalfW: 1.02, shoulderY: 0.84, shoulderHalfW: 0.88, deckY: 0.78, deckHalfW: 0.58, centerDeckY: 0.81 },
    { z: 1.78, bottomY: 0.16, lowerHalfW: 0.89, midY: 0.48, midHalfW: 0.92, shoulderY: 0.68, shoulderHalfW: 0.80, deckY: 0.65, deckHalfW: 0.54, centerDeckY: 0.66 },
    { z: 1.94, bottomY: 0.18, lowerHalfW: 0.78, midY: 0.40, midHalfW: 0.80, shoulderY: 0.56, shoulderHalfW: 0.72, deckY: 0.54, deckHalfW: 0.50, centerDeckY: 0.54 },
  ]);
  const hull = new THREE.Mesh(bodyGeo, mats.hullDeform);
  hull.castShadow = true;
  bodyGroup.add(hull);

  // 2025 Mustang GTD Wide Trapezoidal Honeycomb Grille + Carbon Track Splitter
  const gtdGrille = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.30, 0.08), mats.grille);
  gtdGrille.position.set(0, 0.44, 1.93);
  bodyGroup.add(gtdGrille);

  const chinSplitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.07, 0.46), mats.carbon);
  chinSplitter.position.set(0, 0.15, 1.76);
  bodyGroup.add(chinSplitter);
  panels.push({ mesh: chinSplitter, zone: 'front' });

  // Vented Carbon Power-Dome Hood with Recessed Twin Heat-Extractor Vents (modern 2025 GTD!)
  const powerDome = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 1.08), mats.carbon);
  powerDome.position.set(0, 0.86, 1.14);
  powerDome.rotation.x = 0.14;
  bodyGroup.add(powerDome);
  panels.push({ mesh: powerDome, zone: 'front' });

  for (const side of [-1, 1]) {
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.44), mats.grille);
    hoodVent.position.set(side * 0.24, 0.88, 1.24);
    hoodVent.rotation.x = 0.14;
    bodyGroup.add(hoodVent);

    // Modern S650 Mustang Triple-Segment LED DRL Headlights!
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.10), mats.glossBlack);
    hlHousing.position.set(side * 0.64, 0.56, 1.88);
    hlHousing.rotation.y = side * -0.18;
    bodyGroup.add(hlHousing);

    for (let s = 0; s < 3; s++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.06), mats.headlight);
      seg.position.set(side * (0.54 + s * 0.10), 0.57, 1.92);
      seg.rotation.y = side * -0.18;
      bodyGroup.add(seg);
    }

    // GTD Behind-Wheel Carbon Aero Extraction Fender Louvers + Carbon Side Skirts
    const fenderCut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.26), mats.carbon);
    fenderCut.position.set(side * 1.01, 0.54, 0.58);
    bodyGroup.add(fenderCut);

    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.085, 1.56), mats.carbon);
    sideSkirt.position.set(side * 1.00, 0.16, 0.02);
    bodyGroup.add(sideSkirt);
    panels.push({ mesh: sideSkirt, zone: side > 0 ? 'right' : 'left' });

    // Iconic Modern S650 Angled Triple-Bar Sequential Red Mustang LED Taillights!
    for (let b = 0; b < 3; b++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.22, 0.06), mats.taillight);
      bar.position.set(side * (0.42 + b * 0.15), 0.68, -1.94);
      bar.rotation.z = side * -0.16;
      bodyGroup.add(bar);
    }
  }

  // Gloss-Black Rear Mustang Fascia + Signature C-Pillar Suspended Carbon GTD Active GT3 Wing!
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.34, 0.08), mats.glossBlack);
  rearFascia.position.set(0, 0.68, -1.90);
  bodyGroup.add(rearFascia);

  const gtdWing = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.06, 0.42), mats.carbon);
  gtdWing.position.set(0, 1.28, -1.60);
  gtdWing.rotation.x = 0.14;
  gtdWing.castShadow = true;
  bodyGroup.add(gtdWing);
  panels.push({ mesh: gtdWing, zone: 'rear' });

  for (const side of [-1, 1]) {
    // Swept C-pillar suspended wing strut unique to the 2025 Mustang GTD!
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.34), mats.carbon);
    strut.position.set(side * 0.56, 1.08, -1.32);
    strut.rotation.x = 0.42;
    bodyGroup.add(strut);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.52), mats.carbon);
    endplate.position.set(side * 1.06, 1.26, -1.60);
    bodyGroup.add(endplate);
  }

  buildModernGreenhouse(bodyGroup, mats, {
    windscreenY: 0.94,
    windscreenZ: 0.20,
    radiusBottom: 0.60,
    radiusTop: 0.54,
    height: 0.28,
    rake: 0.36,
    pillarColorMat: mats.carbon,
    seatZ: -0.48,
    seatY: 0.83,
    mirrorX: 0.98,
    mirrorY: 0.90,
    mirrorZ: 0.42,
    buttressTopY: 1.15,
    buttressRearZ: -1.56,
    buttressX: 0.52,
  });
  buildWheelWellCutouts(bodyGroup, mats, spec, true);
  buildDiffuserAndNozzles(bodyGroup, mats, spec, false);
  return { hullMesh: hull, panels };
}

/**
 * Builds each character's modern, realistic, lofted 3D supercar rig with
 * real-time deformable unibody geometry, multi-nozzle Mach-diamond nitro flames,
 * real screen-space exhaust heat-distortion plumes, glowing exhaust interiors,
 * concave forged multi-spoke wheels, and articulated 3D pilot.
 */
export function buildCharacterVehicleRig(
  primaryColor: number,
  accentColor: number,
  contactShadowMap: THREE.Texture,
  pilotVisualId: string,
  buildPilot3DRigFn: (pilot: PilotVisualSpec) => Pilot3DRig,
  underglowMap?: THREE.Texture,
): KartRig {
  const spec = getVehicleSpecForPilot(pilotVisualId);
  const pilotSpec = getPilotSpec(pilotVisualId);
  const mats = createVehicleMaterials(primaryColor, accentColor, spec);

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.name = `vehicle_${spec.archetype}`;
  root.add(bodyGroup);

  const baseColor = new THREE.Color(primaryColor);

  // Flat carbon racing underbody floor pan
  const floorPan = new THREE.Mesh(
    new THREE.BoxGeometry(spec.chassisWidth * 0.84, 0.08, spec.chassisLength * 0.90),
    mats.carbon,
  );
  floorPan.position.set(0, 0.16, 0.0);
  floorPan.castShadow = true;
  bodyGroup.add(floorPan);

  // Dispatch modern sculpted 3D real supercar body & capture deformable unibody + bendable aero panels
  let deformParts: BuiltBodyDeformParts;
  switch (spec.archetype) {
    case 'ferrari_sf90_xx':
      deformParts = buildFerrariSf90Xx(bodyGroup, mats, spec);
      break;
    case 'nissan_gtr_nismo':
      deformParts = buildNissanGtrNismo(bodyGroup, mats, spec);
      break;
    case 'lamborghini_revuelto':
      deformParts = buildLamborghiniRevuelto(bodyGroup, mats, spec);
      break;
    case 'mclaren_765lt':
      deformParts = buildMcLaren765Lt(bodyGroup, mats, spec);
      break;
    case 'ford_mustang_gtd':
      deformParts = buildFordMustangGtd(bodyGroup, mats, spec);
      break;
    case 'porsche_911_gt3rs':
    default:
      deformParts = buildPorsche911Gt3Rs(bodyGroup, mats, spec);
      break;
  }

  const deformation = createVehicleDeformationRig([deformParts.hullMesh], deformParts.panels);

  // Optional Google Drive custom livery wrap decals (hidden unless applied)
  const customDecalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    roughness: 0.28,
    metalness: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const hoodDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.02), customDecalMat);
  hoodDecal.rotation.set(-Math.PI * 0.5 + spec.hoodDecalPitch, 0, Math.PI);
  hoodDecal.position.set(0, spec.hoodDecalY, spec.hoodDecalZ);
  hoodDecal.visible = false;
  bodyGroup.add(hoodDecal);

  const rearBadgeDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.68), customDecalMat);
  rearBadgeDecal.rotation.set(-Math.PI * 0.5 + spec.rearDecalPitch, 0, Math.PI);
  rearBadgeDecal.position.set(0, spec.rearDecalY, spec.rearDecalZ);
  rearBadgeDecal.visible = false;
  bodyGroup.add(rearBadgeDecal);
  const customDecalMeshes: THREE.Mesh[] = [hoodDecal, rearBadgeDecal];

  // Articulated 3D Pilot seated inside modern targa cockpit
  const pilotRig = buildPilot3DRigFn(pilotSpec);
  pilotRig.root.position.set(0, spec.pilotOffsetY, spec.pilotOffsetZ);
  bodyGroup.add(pilotRig.root);

  // Multi-Nozzle Volumetric Mach-Diamond Afterburner Shader Cones (2 or 4 real exhaust pipes!)
  const flameGeo = getSharedFlameGeometry();
  const flameMat = createTurboFlameShaderMaterial();
  const flameMeshes: THREE.Mesh[] = [];
  const exhaustNozzles: ExhaustNozzleSpec[] = spec.exhaustNozzles.map((n) => ({ ...n }));

  for (const nozzle of exhaustNozzles) {
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.visible = false;
    flame.renderOrder = 11;
    flame.position.set(nozzle.x, nozzle.y, nozzle.z - 0.06);
    bodyGroup.add(flame);
    flameMeshes.push(flame);
  }

  const flameLeft = flameMeshes[0];
  const flameRight = flameMeshes[flameMeshes.length - 1];

  // Real Screen-Space Exhaust Heat-Distortion Plumes (rendered in dedicated heatScene pass after framebuffer copy)
  const heatPlumeGeo = getSharedHeatPlumeGeometry();
  const heatPlumeMat = createHeatDistortionShaderMaterial(null);
  const heatPlumeGroup = new THREE.Group();
  heatPlumeGroup.matrixAutoUpdate = false;
  const heatPlumeMeshes: THREE.Mesh[] = [];

  // Place 1–2 volumetric heat distortion cones spanning the car's exhaust cluster
  const heatOffsets: ExhaustNozzleSpec[] =
    exhaustNozzles.length === 4 && Math.abs(exhaustNozzles[0].x) > 0.45
      ? [
          { x: -spec.exhaustX, y: spec.exhaustY, z: spec.exhaustZ },
          { x: spec.exhaustX, y: spec.exhaustY, z: spec.exhaustZ },
        ]
      : exhaustNozzles.length === 4
        ? [
            { x: -0.22, y: spec.exhaustY, z: spec.exhaustZ },
            { x: 0.22, y: spec.exhaustY, z: spec.exhaustZ },
          ]
        : exhaustNozzles;

  for (const ho of heatOffsets) {
    const plume = new THREE.Mesh(heatPlumeGeo, heatPlumeMat);
    plume.visible = false;
    plume.position.set(ho.x, ho.y, ho.z - 0.05);
    plume.renderOrder = 14;
    heatPlumeGroup.add(plume);
    heatPlumeMeshes.push(plume);
  }

  // 4 Sculpted Forged Multi-Spoke Wheels grounded strictly flush at y = 0
  const frontWheels: THREE.Group[] = [];
  const allTireMeshes: THREE.Mesh[] = [];

  const wheelDefs: Array<{
    side: -1 | 1;
    x: number;
    z: number;
    radius: number;
    width: number;
    front: boolean;
  }> = [
    {
      side: -1,
      x: -spec.trackWidthFront,
      z: spec.wheelbaseFrontZ,
      radius: spec.frontWheelRadius,
      width: spec.tireWidthFront,
      front: true,
    },
    {
      side: 1,
      x: spec.trackWidthFront,
      z: spec.wheelbaseFrontZ,
      radius: spec.frontWheelRadius,
      width: spec.tireWidthFront,
      front: true,
    },
    {
      side: -1,
      x: -spec.trackWidthRear,
      z: spec.wheelbaseRearZ,
      radius: spec.rearWheelRadius,
      width: spec.tireWidthRear,
      front: false,
    },
    {
      side: 1,
      x: spec.trackWidthRear,
      z: spec.wheelbaseRearZ,
      radius: spec.rearWheelRadius,
      width: spec.tireWidthRear,
      front: false,
    },
  ];

  for (const wd of wheelDefs) {
    const built = buildSculptedWheel(
      wd.radius,
      wd.width,
      wd.side,
      wd.front,
      spec.rimStyle,
      mats,
    );
    built.pivot.position.set(wd.x, wd.radius, wd.z);
    root.add(built.pivot);
    allTireMeshes.push(built.spinningMesh);
    if (wd.front) {
      frontWheels.push(built.pivot);
    }
  }

  // Ground Contact Shadow Disc flush with road normal
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.chassisWidth + 0.56, spec.chassisLength + 0.72),
    new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
    }),
  );
  shadowPlane.rotation.x = -Math.PI * 0.5;
  shadowPlane.position.y = 0.035;
  root.add(shadowPlane);

  // Analytical GPU Shader Ground-Projected Boost/Drift/Overdrive Underglow Halo
  void underglowMap;
  const underglowMat = createUnderglowShaderMaterial();
  const underglowMesh = new THREE.Mesh(getSharedUnderglowGeometry(), underglowMat);
  underglowMesh.position.y = 0.055;
  underglowMesh.visible = false;
  underglowMesh.renderOrder = 6;
  root.add(underglowMesh);

  // Translucent Armor Shield / Overdrive Energy Shell
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.14, 18, 14),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.24,
      roughness: 0.12,
      metalness: 0.2,
      depthWrite: false,
    }),
  );
  shieldMesh.position.y = 0.78;
  shieldMesh.visible = false;
  bodyGroup.add(shieldMesh);

  return {
    root,
    bodyGroup,
    pilotRig,
    frontWheels,
    allTireMeshes,
    flameLeft,
    flameRight,
    flameMeshes,
    flameMat,
    exhaustNozzles,
    exhaustGlowMat: mats.exhaustGlow,
    heatPlumeGroup,
    heatPlumeMeshes,
    heatPlumeMat,
    shieldMesh,
    underglowMesh,
    underglowMat,
    hullMaterial: mats.hullDeform,
    tailBarMat: mats.taillight,
    baseColor,
    customDecalMat,
    customDecalMeshes,
    deformation,
  };
}
