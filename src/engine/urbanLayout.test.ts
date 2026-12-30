import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackDefinition } from './trackMath';
import { OccupiedFootprint, planUrbanScenery } from './urbanLayout';

describe('urbanLayout roadside houses, buildings, and trees planner', () => {
  it('places both residential houses and multi-story buildings along Calzada Olímpica without invading the road', () => {
    const track = buildTrackDefinition('calzada-olimpica');
    const reserved: OccupiedFootprint[] = [
      { x: 58, z: -85, radius: 42 }, // Estadio Tecnológico
      { x: 162, z: -135, radius: 34 }, // Velódromo CODE
    ];

    const plan = planUrbanScenery(track, reserved);

    assert.ok(plan.houses.length >= 16, `Expected at least 16 houses, got ${plan.houses.length}`);
    assert.ok(
      plan.buildings.length >= 14,
      `Expected at least 14 urban buildings, got ${plan.buildings.length}`,
    );
    assert.ok(plan.trees.length >= 40, `Expected at least 40 trees, got ${plan.trees.length}`);

    // Verify zero overlap with road corridor
    const halfW = track.roadWidth * 0.5;
    for (const h of plan.houses) {
      const minRoadClear = halfW + h.depth * 0.5 + 4.5;
      for (let i = 0; i < track.samples.length; i += 2) {
        const sp = track.samples[i].pos;
        const dist = Math.hypot(h.x - sp.x, h.z - sp.z);
        assert.ok(dist >= minRoadClear - 0.1, `House too close to road: ${dist.toFixed(2)}m`);
      }
    }

    for (const b of plan.buildings) {
      const minRoadClear = halfW + b.depth * 0.5 + 5.5;
      for (let i = 0; i < track.samples.length; i += 2) {
        const sp = track.samples[i].pos;
        const dist = Math.hypot(b.x - sp.x, b.z - sp.z);
        assert.ok(dist >= minRoadClear - 0.1, `Building too close to road: ${dist.toFixed(2)}m`);
      }
    }

    for (const t of plan.trees) {
      for (let i = 0; i < track.samples.length; i += 2) {
        const sp = track.samples[i].pos;
        const dist = Math.hypot(t.x - sp.x, t.z - sp.z);
        assert.ok(dist >= halfW + 4.5, `Tree intruded on road: ${dist.toFixed(2)}m`);
      }
    }
  });

  it('guarantees houses and buildings never intersect reserved landmarks or each other', () => {
    const track = buildTrackDefinition('calzada-olimpica');
    const reserved: OccupiedFootprint[] = [{ x: 58, z: -85, radius: 42 }];
    const plan = planUrbanScenery(track, reserved);

    const allStructures = [
      ...plan.houses.map((h) => ({
        x: h.x,
        z: h.z,
        r: Math.hypot(h.width * 0.5, h.depth * 0.5),
      })),
      ...plan.buildings.map((b) => ({
        x: b.x,
        z: b.z,
        r: Math.hypot(b.width * 0.5, b.depth * 0.5),
      })),
    ];

    for (let i = 0; i < allStructures.length; i++) {
      // Clear of stadium landmark
      const dLandmark = Math.hypot(
        allStructures[i].x - reserved[0].x,
        allStructures[i].z - reserved[0].z,
      );
      assert.ok(dLandmark >= reserved[0].radius + allStructures[i].r);

      for (let j = i + 1; j < allStructures.length; j++) {
        const d = Math.hypot(
          allStructures[i].x - allStructures[j].x,
          allStructures[i].z - allStructures[j].z,
        );
        assert.ok(
          d >= allStructures[i].r + allStructures[j].r,
          `Structures ${i} and ${j} overlap (${d.toFixed(2)}m)`,
        );
      }
    }
  });

  it('includes both blooming jacarandas and green trees with architectural roof variety', () => {
    const track = buildTrackDefinition('calzada-olimpica');
    const plan = planUrbanScenery(track);

    const jacCount = plan.trees.filter((t) => t.isJacaranda).length;
    const greenCount = plan.trees.filter((t) => !t.isJacaranda).length;
    assert.ok(jacCount > 5, 'Should include blooming jacaranda trees');
    assert.ok(greenCount > 10, 'Should include green foliage trees');

    const roofStyles = new Set(plan.houses.map((h) => h.roofStyle));
    assert.ok(roofStyles.size >= 2, 'Houses should have multiple roof styles');

    for (const h of plan.houses) {
      assert.ok(Number.isFinite(h.wallTint) && h.wallTint > 0, 'House wallTint must be valid hex');
      assert.ok(Number.isFinite(h.roofTint) && h.roofTint > 0, 'House roofTint must be valid hex');
      assert.ok(h.width > 5 && h.depth > 5, 'House dimensions must be positive');
    }
    for (const b of plan.buildings) {
      assert.ok(Number.isFinite(b.wallTint) && b.wallTint > 0, 'Building wallTint must be valid hex');
      assert.ok(Number.isFinite(b.awningTint) && b.awningTint > 0, 'Building awningTint must be valid hex');
      assert.ok(b.width > 8 && b.depth > 8 && b.floors >= 4, 'Building dimensions and floors must be valid');
    }
  });
});

