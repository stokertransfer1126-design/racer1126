import * as THREE from 'three';
import { TrackTextureBundle } from './textures';
import {
  BuildingPlacement,
  HousePlacement,
  OrganicTreePlacement,
  UrbanSceneryPlan,
} from './urbanLayout';

/**
 * Builds a BoxGeometry whose 4 vertical wall faces have real-world scaled UVs
 * so photographic architectural windows, balconies, and masonry stay properly proportioned
 * regardless of building width, depth, or story count.
 */
function createTiledFacadeBox(
  width: number,
  height: number,
  depth: number,
  tileW: number,
  tileH: number,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const normal = geo.attributes.normal as THREE.BufferAttribute;

  const uFront = Math.max(0.5, width / tileW);
  const uSide = Math.max(0.5, depth / tileW);
  const vWall = Math.max(0.5, height / tileH);

  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    const u = uv.getX(i);
    const v = uv.getY(i);

    if (ny > 0.5) {
      // Roof / bottom cap
      uv.setXY(i, u * 0.25, v * 0.25);
    } else if (nz > 0.5) {
      // Front & Back facades (+Z / -Z)
      uv.setXY(i, u * uFront, v * vWall);
    } else if (nx > 0.5) {
      // Left & Right side facades (+X / -X)
      uv.setXY(i, u * uSide, v * vWall);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Builds an organic, naturally irregular botanical foliage clump by displacing
 * vertices of a subdivided icosahedron with smooth multi-frequency harmonic ripples.
 */
function createOrganicFoliageGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();
    const bump =
      1.0 +
      0.14 * Math.sin(dir.x * 5.2 + dir.y * 3.7) +
      0.11 * Math.cos(dir.z * 6.1 - dir.x * 4.3) +
      0.07 * Math.sin(dir.y * 8.3 + dir.z * 5.5);
    v.multiplyScalar(bump);
    // Slightly flatten bottom of foliage cluster like real sunlit broad-leaf crowns
    if (v.y < 0) v.y *= 0.78;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a pitched triangular prism gable roof geometry centered at bottom-middle.
 */
function createGableRoofGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(width * 0.5, 0);
  shape.lineTo(0, height);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -depth * 0.5);
  // Normalize UVs cleanly for roof tile wrapping
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    uv.setXY(i, (pz + depth * 0.5) * 0.28, (px + py) * 0.28);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Assembles realistic textured houses, multi-story urban buildings, and multi-cluster organic trees
 * into a single Three.js Group with shared cached PBR materials and batched InstancedMeshes.
 */
export function buildRealisticUrbanScenery(
  plan: UrbanSceneryPlan,
  textures: TrackTextureBundle,
  isVolcanic: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Shared architectural accent materials (reused across all structures for lean draw calls)
  const concreteFoundationMat = new THREE.MeshStandardMaterial({
    color: 0xb9b4a8,
    map: textures.sidewalkMap,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.03,
  });

  const roofParapetMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.88,
    metalness: 0.05,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x262f3c,
    roughness: 0.52,
    metalness: 0.35,
  });

  const woodDoorMat = new THREE.MeshStandardMaterial({
    color: 0x5c361e,
    roughness: 0.72,
    metalness: 0.06,
  });

  const garageDoorMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce2,
    roughness: 0.48,
    metalness: 0.28,
  });

  const porchLightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde68a,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const lobbyStoneMat = new THREE.MeshStandardMaterial({
    color: 0x626b78,
    map: textures.sidewalkMap,
    bumpMap: textures.sidewalkBump,
    bumpScale: 0.08,
    roughness: 0.72,
    metalness: 0.14,
  });

  const storefrontGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x16293d,
    roughness: 0.14,
    metalness: 0.62,
    clearcoat: 0.9,
  });

  const hvacMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.52,
  });

  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0x8fb880,
    map: textures.foliageMap,
    bumpMap: textures.foliageBumpMap,
    bumpScale: 0.14,
    roughness: 0.86,
    metalness: 0.02,
  });

  const tinacoMat = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.42,
    metalness: 0.18,
  });

  // Cached per-tint facade & roof materials
  const houseWallMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getHouseWallMat = (tintHex: number) => {
    let m = houseWallMatCache.get(tintHex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: tintHex,
        map: textures.houseFacadeMap,
        bumpMap: textures.houseFacadeBumpMap,
        bumpScale: 0.1,
        roughness: 0.84,
        metalness: 0.03,
      });
      houseWallMatCache.set(tintHex, m);
    }
    return m;
  };

  const houseRoofMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getHouseRoofMat = (tintHex: number) => {
    let m = houseRoofMatCache.get(tintHex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: tintHex,
        map: textures.roofTileMap,
        roughness: 0.82,
        metalness: 0.05,
      });
      houseRoofMatCache.set(tintHex, m);
    }
    return m;
  };

  const buildingWallMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getBuildingWallMat = (tintHex: number) => {
    let m = buildingWallMatCache.get(tintHex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: tintHex,
        map: textures.buildingFacadeMap,
        bumpMap: textures.buildingFacadeBumpMap,
        bumpScale: 0.12,
        roughness: 0.56,
        metalness: 0.14,
      });
      buildingWallMatCache.set(tintHex, m);
    }
    return m;
  };

  const awningMatCache = new Map<number, THREE.MeshStandardMaterial>();
  const getAwningMat = (tintHex: number) => {
    let m = awningMatCache.get(tintHex);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: tintHex,
        roughness: 0.78,
        metalness: 0.08,
      });
      awningMatCache.set(tintHex, m);
    }
    return m;
  };

  // =========================================================================
  // 1. REALISTIC COMPOSITE RESIDENTIAL HOUSES (7-10 PART GROUPS)
  // =========================================================================
  for (const h of plan.houses) {
    const houseGroup = new THREE.Group();
    houseGroup.position.set(h.x, h.y, h.z);
    houseGroup.rotation.y = h.yaw;

    const wallH = h.stories === 2 ? 6.4 : 3.7;
    const wallMat = getHouseWallMat(h.wallTint);
    const roofMat = getHouseRoofMat(h.roofTint);

    // 1. Grounded concrete foundation plinth + front garden patio
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(h.width + 1.0, 0.55, h.depth + 1.6),
      concreteFoundationMat,
    );
    plinth.position.set(0, 0.275, 0.35);
    houseGroup.add(plinth);

    // 2. Main textured masonry / stucco residential volume (+Z faces the street)
    const bodyGeo = createTiledFacadeBox(h.width, wallH, h.depth, 7.6, 3.6);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.set(0, 0.55 + wallH * 0.5, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    houseGroup.add(body);

    // 3. Authentic Roof System (Gable clay-tile, Hip clay-tile, or Mexican flat Azotea + Tinaco)
    const roofBaseY = 0.55 + wallH;
    if (h.roofStyle === 'gable') {
      const roofH = h.stories === 2 ? 2.4 : 2.1;
      const roofGeo = createGableRoofGeometry(h.width + 1.1, roofH, h.depth + 1.0);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(0, roofBaseY - 0.05, 0);
      houseGroup.add(roof);

      // Small masonry chimney
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.8, 0.85), roofParapetMat);
      chimney.position.set(h.width * 0.24, roofBaseY + roofH * 0.6, -h.depth * 0.12);
      houseGroup.add(chimney);
    } else if (h.roofStyle === 'hip') {
      const roofH = 2.3;
      const hipGeo = new THREE.ConeGeometry(1, roofH, 4);
      hipGeo.rotateY(Math.PI * 0.25);
      const roof = new THREE.Mesh(hipGeo, roofMat);
      roof.scale.set((h.width + 1.2) * 0.72, 1, (h.depth + 1.2) * 0.72);
      roof.position.set(0, roofBaseY + roofH * 0.5 - 0.05, 0);
      houseGroup.add(roof);
    } else {
      // Mexican urban flat azotea parapet + classic rooftop tinaco water tank + AC unit
      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(h.width + 0.35, 0.72, h.depth + 0.35),
        roofParapetMat,
      );
      parapet.position.set(0, roofBaseY + 0.32, 0);
      houseGroup.add(parapet);

      const tinaco = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 1.15, 10), tinacoMat);
      tinaco.position.set(-h.width * 0.22, roofBaseY + 1.15, -h.depth * 0.18);
      houseGroup.add(tinaco);

      const acUnit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.58), hvacMat);
      acUnit.position.set(h.width * 0.2, roofBaseY + 0.9, -h.depth * 0.2);
      houseGroup.add(acUnit);
    }

    // 4. Front wooden entrance door + porch overhang canopy + warm entry lamp
    const doorX = h.hasGarage ? -h.width * 0.24 : 0;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.35, 0.18), woodDoorMat);
    door.position.set(doorX, 0.55 + 1.175, h.depth * 0.5 + 0.06);
    houseGroup.add(door);

    if (h.hasPorch) {
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 1.55), darkTrimMat);
      canopy.position.set(doorX, 0.55 + 2.55, h.depth * 0.5 + 0.75);
      houseGroup.add(canopy);

      for (const sx of [-1.35, 1.35]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 6), darkTrimMat);
        post.position.set(doorX + sx, 0.55 + 1.25, h.depth * 0.5 + 1.38);
        houseGroup.add(post);
      }

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.16), porchLightMat);
      lamp.position.set(doorX + 0.95, 0.55 + 2.15, h.depth * 0.5 + 0.14);
      houseGroup.add(lamp);
    }

    // 5. Recessed garage door on wider family houses
    if (h.hasGarage) {
      const garage = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.3, 0.18), garageDoorMat);
      garage.position.set(h.width * 0.24, 0.55 + 1.15, h.depth * 0.5 + 0.06);
      houseGroup.add(garage);
    }

    // 6. Front garden low boundary wall + lush textured hedge
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(h.width * 0.42, 0.95, 0.65), hedgeMat);
    hedge.position.set(-h.width * 0.26, 0.5 + 0.45, h.depth * 0.5 + 1.85);
    houseGroup.add(hedge);

    group.add(houseGroup);
  }

  // =========================================================================
  // 2. REALISTIC COMPOSITE MULTI-STORY URBAN BUILDINGS & APARTMENT TOWERS
  // =========================================================================
  for (const b of plan.buildings) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, b.y, b.z);
    bGroup.rotation.y = b.yaw;

    const lobbyH = b.hasStorefront ? 3.8 : 2.2;
    const floorH = 3.25;
    const upperFloors = Math.max(2, b.floors - 1);
    const shaftH = upperFloors * floorH;
    const totalH = lobbyH + shaftH;

    // 1. Ground-floor stone lobby / commercial storefront base
    const lobby = new THREE.Mesh(
      new THREE.BoxGeometry(b.width + 0.3, lobbyH, b.depth + 0.3),
      lobbyStoneMat,
    );
    lobby.position.y = lobbyH * 0.5;
    bGroup.add(lobby);

    if (b.hasStorefront) {
      const glassFront = new THREE.Mesh(
        new THREE.BoxGeometry(b.width * 0.84, lobbyH * 0.64, 0.22),
        storefrontGlassMat,
      );
      glassFront.position.set(0, lobbyH * 0.46, b.depth * 0.5 + 0.14);
      bGroup.add(glassFront);

      // Wrap-around commercial storefront display windows on both side elevations
      const sideGlass = new THREE.Mesh(
        new THREE.BoxGeometry(b.width + 0.36, lobbyH * 0.56, b.depth * 0.72),
        storefrontGlassMat,
      );
      sideGlass.position.set(0, lobbyH * 0.48, 0);
      bGroup.add(sideGlass);

      // Subtle architectural belt cornice separating ground-floor retail from upper floors
      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(b.width + 0.52, 0.28, b.depth + 0.52),
        roofParapetMat,
      );
      belt.position.set(0, lobbyH - 0.06, 0);
      bGroup.add(belt);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(b.width * 0.88, 0.24, 1.55),
        getAwningMat(b.awningTint),
      );
      awning.position.set(0, lobbyH - 0.35, b.depth * 0.5 + 0.82);
      awning.rotation.x = 0.14;
      bGroup.add(awning);
    }

    // 2. Main photographic architectural facade tower shaft with true-scale window UV tiling
    const shaftGeo = createTiledFacadeBox(b.width, shaftH, b.depth, 12.2, 12.8);
    const shaft = new THREE.Mesh(shaftGeo, getBuildingWallMat(b.wallTint));
    shaft.position.y = lobbyH + shaftH * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    bGroup.add(shaft);

    // 3. Stepped concrete rooftop cornice parapet
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(b.width + 0.75, 0.85, b.depth + 0.75),
      roofParapetMat,
    );
    cornice.position.y = totalH + 0.35;
    bGroup.add(cornice);

    // 4. Rooftop mechanical elevator penthouse, HVAC chillers & slim steel mast
    if (b.hasPenthouse) {
      const pentW = b.width * 0.36;
      const pentD = b.depth * 0.36;
      const pentH = 2.8;
      const penthouse = new THREE.Mesh(
        new THREE.BoxGeometry(pentW, pentH, pentD),
        lobbyStoneMat,
      );
      penthouse.position.set(-b.width * 0.14, totalH + 0.7 + pentH * 0.5, -b.depth * 0.1);
      bGroup.add(penthouse);

      const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 1.8), hvacMat);
      hvac.position.set(b.width * 0.22, totalH + 1.35, b.depth * 0.12);
      bGroup.add(hvac);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.6, 5), darkTrimMat);
      mast.position.set(-b.width * 0.14, totalH + 0.7 + pentH + 2.3, -b.depth * 0.1);
      bGroup.add(mast);
    }

    group.add(bGroup);
  }

  // =========================================================================
  // 3. REALISTIC MULTI-PART TEXTURED ORGANIC TREES (BARK + LIMBS + 4 LEAF CLUSTERS)
  // =========================================================================
  const trees = plan.trees;
  if (trees.length > 0) {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: isVolcanic ? 0x5c4a46 : 0xffffff,
      map: textures.barkMap,
      bumpMap: textures.barkBumpMap,
      bumpScale: 0.2,
      roughness: 0.94,
      metalness: 0.02,
    });

    const greenLeafMat = new THREE.MeshStandardMaterial({
      color: isVolcanic ? 0xd97706 : 0xffffff,
      map: textures.foliageMap,
      bumpMap: textures.foliageBumpMap,
      bumpScale: 0.22,
      roughness: 0.84,
      metalness: 0.02,
    });

    const jacarandaLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.jacarandaFoliageMap,
      bumpMap: textures.foliageBumpMap,
      bumpScale: 0.22,
      roughness: 0.82,
      metalness: 0.02,
    });

    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // Flared organic tree trunk + 2 angled primary branches
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.52, 5.0, 8);
    const branchGeo = new THREE.CylinderGeometry(0.11, 0.22, 2.7, 6);
    const foliageGeo = createOrganicFoliageGeometry(2.35);
    const shadowGeo = new THREE.PlaneGeometry(7.2, 7.2);
    shadowGeo.rotateX(-Math.PI * 0.5);

    const greenTrees = trees.filter((t) => !t.isJacaranda);
    const jacTrees = trees.filter((t) => t.isJacaranda);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const branchInst = new THREE.InstancedMesh(branchGeo, trunkMat, trees.length * 2);
    const shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, trees.length);

    trees.forEach((t, idx) => {
      // Main flared bark trunk rooted cleanly into ground
      dummy.position.set(t.x, t.y + 2.35 * t.scale, t.z);
      dummy.rotation.set(0, t.yaw, t.lean);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      // 2 angled bark limbs emerging from upper trunk into canopy
      for (let bIdx = 0; bIdx < 2; bIdx++) {
        const ang = t.yaw + (bIdx === 0 ? 0.6 : 3.5);
        dummy.position.set(
          t.x + Math.cos(ang) * 0.65 * t.scale,
          t.y + 4.7 * t.scale,
          t.z + Math.sin(ang) * 0.65 * t.scale,
        );
        dummy.rotation.set(
          Math.sin(ang) * 0.55,
          ang,
          -Math.cos(ang) * 0.55,
        );
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        branchInst.setMatrixAt(idx * 2 + bIdx, dummy.matrix);
      }

      // Grounded soft contact shadow disc beneath trunk
      dummy.position.set(t.x, t.y + 0.06, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.scale, 1, t.scale);
      dummy.updateMatrix();
      shadowInst.setMatrixAt(idx, dummy.matrix);
    });

    trunkInst.computeBoundingSphere();
    branchInst.computeBoundingSphere();
    shadowInst.computeBoundingSphere();
    group.add(trunkInst, branchInst, shadowInst);

    const populateCanopy = (
      list: OrganicTreePlacement[],
      mat: THREE.MeshStandardMaterial,
      isJac: boolean,
    ) => {
      if (list.length === 0) return;
      // 4 asymmetric overlapping botanical crown clusters per tree for natural silhouette
      const clustersPerTree = 4;
      const inst = new THREE.InstancedMesh(foliageGeo, mat, list.length * clustersPerTree);
      const offsets: Array<[number, number, number, number, number]> = [
        [0.0, 6.2, 0.0, 1.32, 0.92], // Main lower-center broad crown
        [1.35, 5.75, 0.55, 0.96, 0.84], // Right-front bough cluster
        [-1.25, 5.95, -0.6, 1.0, 0.88], // Left-rear bough cluster
        [0.25, 7.65, -0.2, 0.92, 0.82], // Sunlit upper crown dome
      ];

      list.forEach((t, tIdx) => {
        const cosY = Math.cos(t.yaw);
        const sinY = Math.sin(t.yaw);
        offsets.forEach(([ox, oy, oz, sXZ, sY], cIdx) => {
          const rx = ox * cosY - oz * sinY;
          const rz = ox * sinY + oz * cosY;
          dummy.position.set(
            t.x + rx * t.scale,
            t.y + oy * t.scale,
            t.z + rz * t.scale,
          );
          dummy.rotation.set(cIdx * 0.4, t.yaw + cIdx * 1.1, cIdx * 0.2);
          dummy.scale.set(t.scale * sXZ, t.scale * sY, t.scale * sXZ);
          dummy.updateMatrix();
          const slot = tIdx * clustersPerTree + cIdx;
          inst.setMatrixAt(slot, dummy.matrix);

          // Upper cluster slightly brighter sunlit tint; lower slightly deeper shaded canopy
          const crownBoost = cIdx === 3 ? 1.08 : cIdx === 0 ? 0.94 : 1.0;
          if (isJac) {
            tint.setRGB(
              Math.min(1, 0.96 * t.shade * crownBoost),
              Math.min(1, 0.92 * t.shade * crownBoost),
              Math.min(1, 1.0 * t.shade * crownBoost),
            );
          } else {
            tint.setRGB(
              Math.min(1, 0.92 * t.shade * crownBoost),
              Math.min(1, 0.98 * t.shade * crownBoost),
              Math.min(1, 0.86 * t.shade * crownBoost),
            );
          }
          inst.setColorAt(slot, tint);
        });
      });

      inst.computeBoundingSphere();
      group.add(inst);
    };

    populateCanopy(greenTrees, greenLeafMat, false);
    populateCanopy(jacTrees, jacarandaLeafMat, true);
  }

  return group;
}
