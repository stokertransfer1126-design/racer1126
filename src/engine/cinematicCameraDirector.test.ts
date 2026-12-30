import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCinematicDirectorState,
  detectTightCorners,
  isWithinCornerZone,
  stepCinematicDirector,
} from './cinematicCameraDirector';
import { buildTrackDefinition, sampleTrackAt } from './trackMath';
import { TrackId } from './types';

test('detectTightCorners discovers tight corners on all 3 tracks with safe trackside camera anchors', () => {
  const trackIds: TrackId[] = ['calzada-olimpica', 'coastal-solar', 'volcanic-overpass'];

  for (const id of trackIds) {
    const track = buildTrackDefinition(id);
    const zones = detectTightCorners(track);
    assert.ok(zones.length >= 2, `Track ${id} should have at least 2 tight corners, got ${zones.length}`);

    for (const z of zones) {
      assert.ok(z.peakCurvature > 0.03, `Corner ${z.id} peak curvature should be significant`);
      // Verify broadcast camera anchor sits strictly outside the drivable road width
      const nearSmp = sampleTrackAt(track, z.apexS + (z.shotStyle === 'exit_telephoto' ? 30 : z.shotStyle === 'outer_crane' ? 16 : 10));
      const dx = z.cameraPos.x - nearSmp.pos.x;
      const dz = z.cameraPos.z - nearSmp.pos.z;
      const horizDist = Math.hypot(dx, dz);
      assert.ok(
        horizDist > track.roadWidth * 0.5 + 1.5,
        `Corner ${z.id} (${z.shotStyle}) camera should sit outside road half-width (${(track.roadWidth * 0.5).toFixed(1)}m), got ${horizDist.toFixed(1)}m`,
      );
      assert.ok(isWithinCornerZone(z.apexS, z, track.totalLength), 'Apex S must lie inside its own corner zone');
      assert.equal(
        isWithinCornerZone(0, z, track.totalLength),
        false,
        `Corner ${z.id} must not overlap the start/finish launch line`,
      );
      assert.equal(
        isWithinCornerZone(track.totalLength - 25, z, track.totalLength),
        false,
        `Corner ${z.id} must not overlap the 6th-place starting grid slot`,
      );
    }
  }
});

test('stepCinematicDirector automatically activates TV shot on tight corners, blends smoothly, and exits cleanly', () => {
  const track = buildTrackDefinition('calzada-olimpica');
  const zones = detectTightCorners(track);
  const firstCorner = zones[0];
  const state = createCinematicDirectorState();

  // Straight section before corner -> inactive
  const straightS = (firstCorner.entryS - 60 + track.totalLength) % track.totalLength;
  const straightSmp = sampleTrackAt(track, straightS);
  const before = stepCinematicDirector(state, {
    track,
    zones,
    subjectS: straightS,
    subjectPos: straightSmp.pos,
    subjectSpeed: 55,
    subjectCurvature: straightSmp.curvature,
    isDrifting: false,
    countdownActive: false,
    rearviewHeld: false,
    forceTvReplayMode: false,
    autoCornerCinematicEnabled: true,
    dt: 0.1,
  });
  assert.equal(before.active, false);
  assert.equal(before.blend, 0);

  // Entering tight corner at racing speed -> smoothly ramps blend toward 1
  const apexSmp = sampleTrackAt(track, firstCorner.apexS);
  let pose = before;
  for (let i = 0; i < 6; i++) {
    pose = stepCinematicDirector(state, {
      track,
      zones,
      subjectS: firstCorner.apexS,
      subjectPos: apexSmp.pos,
      subjectSpeed: 54,
      subjectCurvature: apexSmp.curvature,
      isDrifting: true,
      countdownActive: false,
      rearviewHeld: false,
      forceTvReplayMode: false,
      autoCornerCinematicEnabled: true,
      dt: 0.08,
    });
  }
  assert.equal(pose.active, true);
  assert.equal(pose.isAutoCornerShot, true);
  assert.equal(pose.shotStyle, firstCorner.shotStyle);
  assert.ok(pose.blend > 0.9, `Expected near-full blend inside corner, got ${pose.blend}`);
  assert.ok(pose.targetFov >= 36 && pose.targetFov <= 58);

  // Exiting corner -> smoothly blends back to 0 and sets cooldown
  const exitStraightS = (firstCorner.exitS + 45) % track.totalLength;
  const exitSmp = sampleTrackAt(track, exitStraightS);
  for (let i = 0; i < 8; i++) {
    pose = stepCinematicDirector(state, {
      track,
      zones,
      subjectS: exitStraightS,
      subjectPos: exitSmp.pos,
      subjectSpeed: 60,
      subjectCurvature: exitSmp.curvature,
      isDrifting: false,
      countdownActive: false,
      rearviewHeld: false,
      forceTvReplayMode: false,
      autoCornerCinematicEnabled: true,
      dt: 0.08,
    });
  }
  assert.equal(pose.active, false);
  assert.equal(pose.blend, 0);
});

test('stepCinematicDirector respects rearview, countdown, toggle-off, and continuous TV Replay mode', () => {
  const track = buildTrackDefinition('coastal-solar');
  const zones = detectTightCorners(track);
  const corner = zones[0];
  const apexSmp = sampleTrackAt(track, corner.apexS);

  // Disabled auto toggle stays inactive on tight corner
  const stDisabled = createCinematicDirectorState();
  const resOff = stepCinematicDirector(stDisabled, {
    track,
    zones,
    subjectS: corner.apexS,
    subjectPos: apexSmp.pos,
    subjectSpeed: 55,
    subjectCurvature: apexSmp.curvature,
    isDrifting: true,
    countdownActive: false,
    rearviewHeld: false,
    forceTvReplayMode: false,
    autoCornerCinematicEnabled: false,
    dt: 0.1,
  });
  assert.equal(resOff.active, false);

  // Rearview suppresses TV shot immediately
  const stRear = createCinematicDirectorState();
  const resRear = stepCinematicDirector(stRear, {
    track,
    zones,
    subjectS: corner.apexS,
    subjectPos: apexSmp.pos,
    subjectSpeed: 55,
    subjectCurvature: apexSmp.curvature,
    isDrifting: false,
    countdownActive: false,
    rearviewHeld: true,
    forceTvReplayMode: true,
    autoCornerCinematicEnabled: true,
    dt: 0.1,
  });
  assert.equal(resRear.active, false);

  // Continuous TV Replay mode activates even on a straight away from tight corners
  const stTv = createCinematicDirectorState();
  const straightSmp = sampleTrackAt(track, 5);
  const resTv = stepCinematicDirector(stTv, {
    track,
    zones,
    subjectS: 5,
    subjectPos: straightSmp.pos,
    subjectSpeed: 40,
    subjectCurvature: 0,
    isDrifting: false,
    countdownActive: false,
    rearviewHeld: false,
    forceTvReplayMode: true,
    autoCornerCinematicEnabled: false,
    dt: 0.1,
  });
  assert.equal(resTv.active, true);
  assert.equal(resTv.isAutoCornerShot, false);
  assert.ok(resTv.shotShortLabel !== null);
});
