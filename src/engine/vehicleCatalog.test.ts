import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PILOT_ROSTER } from './pilotAnimationLogic';
import {
  getAllVehiclePilotIds,
  getVehicleSpecForPilot,
  VEHICLE_CATALOG,
} from './vehicleCatalog';
import { createKartRig } from './sceneBuilders';

describe('vehicleCatalog & modern 3D character supercar rigs', () => {
  it('assigns a unique modern real-world supercar, model name, rim style, and exhaust layout to every pilot', () => {
    const pilotIds = getAllVehiclePilotIds();
    assert.equal(pilotIds.length, PILOT_ROSTER.length);
    assert.equal(VEHICLE_CATALOG.length, PILOT_ROSTER.length);

    const archetypes = new Set<string>();
    const modelNames = new Set<string>();
    const rimStyles = new Set<string>();

    for (const pilot of PILOT_ROSTER) {
      const spec = getVehicleSpecForPilot(pilot.id);
      assert.equal(spec.pilotId, pilot.id);
      archetypes.add(spec.archetype);
      modelNames.add(spec.modelName);
      rimStyles.add(spec.rimStyle);

      assert.ok(spec.chassisLength >= 3.6 && spec.chassisLength <= 4.1);
      assert.ok(spec.chassisWidth >= 1.95 && spec.chassisWidth <= 2.2);
      assert.ok(spec.wheelbaseFrontZ > 1.0 && spec.wheelbaseRearZ < -1.0);
      assert.ok(spec.frontWheelRadius >= 0.36 && spec.rearWheelRadius >= 0.38);
      assert.ok(spec.exhaustNozzles.length === 2 || spec.exhaustNozzles.length === 4);
      for (const n of spec.exhaustNozzles) {
        assert.ok(n.z < spec.wheelbaseRearZ);
      }
    }

    assert.equal(archetypes.size, PILOT_ROSTER.length, 'Each character must have a unique modern car archetype');
    assert.equal(modelNames.size, PILOT_ROSTER.length, 'Each character must have a unique real car model name');
    assert.equal(rimStyles.size, PILOT_ROSTER.length, 'Each character must have a unique forged rim style');
  });

  it('builds a grounded lofted 3D modern supercar with multi-nozzle flames and heat distortion plumes for all 6 characters', () => {
    const dummyShadowTex = new THREE.Texture();

    for (const pilot of PILOT_ROSTER) {
      const spec = getVehicleSpecForPilot(pilot.id);
      const rig = createKartRig(
        pilot.kartPrimaryNum,
        pilot.kartAccentNum,
        dummyShadowTex,
        pilot.id,
      );

      assert.equal(rig.bodyGroup.name, `vehicle_${spec.archetype}`);
      assert.equal(rig.frontWheels.length, 2, `${pilot.id} must have 2 steerable front wheels`);
      assert.equal(rig.allTireMeshes.length, 4, `${pilot.id} must have 4 spinning tires`);

      // Verify exact y = 0 wheel contact grounding
      for (const frontPivot of rig.frontWheels) {
        assert.ok(
          Math.abs(frontPivot.position.y - spec.frontWheelRadius) < 1e-6,
          `${pilot.id} front wheel must rest flush at y=0`,
        );
      }

      // Count distinct 3D meshes in bodyGroup (lofted unibody + greenhouse + LED optics + aero + interior)
      let bodyMeshCount = 0;
      rig.bodyGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          bodyMeshCount++;
        }
      });
      assert.ok(
        bodyMeshCount >= 35,
        `${pilot.id} (${spec.modelName}) must be a richly detailed 3D supercar (found ${bodyMeshCount} meshes)`,
      );

      // Verify multi-nozzle flames & screen-space heat distortion plumes
      assert.equal(rig.flameMeshes.length, spec.exhaustNozzles.length);
      assert.equal(rig.exhaustNozzles.length, spec.exhaustNozzles.length);
      assert.ok(rig.heatPlumeMeshes.length >= 2);
      assert.ok(rig.flameMat instanceof THREE.ShaderMaterial);
      assert.ok(rig.heatPlumeMat instanceof THREE.ShaderMaterial);
      assert.ok(rig.underglowMat instanceof THREE.ShaderMaterial);
      assert.ok(rig.exhaustGlowMat instanceof THREE.MeshStandardMaterial);
      assert.equal(rig.customDecalMeshes.length, 2);
      assert.ok(rig.pilotRig.root.parent === rig.bodyGroup);

      rig.flameMat.dispose();
      rig.heatPlumeMat.dispose();
      rig.underglowMat.dispose();
    }
    dummyShadowTex.dispose();
  });
});
