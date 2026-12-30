import { sampleTrackAt, signedTrackDelta, wrapTrackS } from './trackMath';
import { TrackDefinition, Vec3 } from './types';

export type TvShotStyle = 'apex_low' | 'outer_crane' | 'exit_telephoto';

export interface TightCornerZone {
  id: string;
  index: number;
  entryS: number;
  apexS: number;
  exitS: number;
  turnDir: -1 | 1; // +1 right turn, -1 left turn
  peakCurvature: number;
  shotStyle: TvShotStyle;
  cameraPos: Vec3;
  baseFov: number;
}

export interface TvShotMeta {
  style: TvShotStyle;
  label: string;
  shortLabel: string;
}

export const TV_SHOT_META: Record<TvShotStyle, TvShotMeta> = {
  apex_low: {
    style: 'apex_low',
    label: 'Cámara de Ápice (Baja)',
    shortLabel: 'CÁM. ÁPICE',
  },
  outer_crane: {
    style: 'outer_crane',
    label: 'Grúa Exterior TV',
    shortLabel: 'GRÚA TV',
  },
  exit_telephoto: {
    style: 'exit_telephoto',
    label: 'Teleobjetivo de Salida',
    shortLabel: 'TELEOBJETIVO',
  },
};

const SHOT_STYLE_CYCLE: TvShotStyle[] = ['apex_low', 'outer_crane', 'exit_telephoto'];

/**
 * Computes a safe trackside broadcast camera anchor strictly outside the road ribbon
 * so TV cameras never clip inside the road surface or obstruct the racing line.
 */
export function computeBroadcastCameraPos(
  track: TrackDefinition,
  apexS: number,
  turnDir: -1 | 1,
  style: TvShotStyle,
): { cameraPos: Vec3; baseFov: number } {
  const halfRoad = track.roadWidth * 0.5;

  if (style === 'apex_low') {
    // Low-angle tripod perched just outside the inner apex kerb looking into approach & slide
    const smp = sampleTrackAt(track, apexS + 10);
    const lateralDist = turnDir * (halfRoad + 3.4);
    const height = 2.6;
    return {
      cameraPos: {
        x: smp.pos.x + smp.bankedRight.x * lateralDist + smp.bankedUp.x * height,
        y: smp.pos.y + smp.bankedRight.y * lateralDist + smp.bankedUp.y * height,
        z: smp.pos.z + smp.bankedRight.z * lateralDist + smp.bankedUp.z * height,
      },
      baseFov: 46,
    };
  }

  if (style === 'outer_crane') {
    // Sweeping broadcast jib crane perched high on the outside of the corner
    const smp = sampleTrackAt(track, apexS + 16);
    const lateralDist = -turnDir * (halfRoad + 6.0);
    const height = 8.2;
    return {
      cameraPos: {
        x: smp.pos.x + smp.bankedRight.x * lateralDist + smp.bankedUp.x * height,
        y: smp.pos.y + smp.bankedRight.y * lateralDist + smp.bankedUp.y * height,
        z: smp.pos.z + smp.bankedRight.z * lateralDist + smp.bankedUp.z * height,
      },
      baseFov: 48,
    };
  }

  // exit_telephoto: classic F1 / Mario Kart TV long-lens camera ahead on corner exit
  const smp = sampleTrackAt(track, apexS + 30);
  const lateralDist = turnDir * (halfRoad + 3.8);
  const height = 3.8;
  return {
    cameraPos: {
      x: smp.pos.x + smp.bankedRight.x * lateralDist + smp.bankedUp.x * height,
      y: smp.pos.y + smp.bankedRight.y * lateralDist + smp.bankedUp.y * height,
      z: smp.pos.z + smp.bankedRight.z * lateralDist + smp.bankedUp.z * height,
    },
    baseFov: 42,
  };
}

/**
 * Analyzes any closed track spline and extracts its sharpest corner zones
 * for automatic TV-replay cinematic broadcast coverage.
 */
export function detectTightCorners(track: TrackDefinition): TightCornerZone[] {
  const samples = track.samples;
  const n = samples.length;
  if (n < 16) return [];

  let maxAbsCurv = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(samples[i].curvature);
    if (a > maxAbsCurv) maxAbsCurv = a;
  }

  // Threshold scales cleanly with each track's geometry (always targets sharp bends, not gentle straights)
  const threshold = Math.max(0.032, maxAbsCurv * 0.5);

  // Collect contiguous sample index runs exceeding threshold
  const rawSegments: Array<{ startIdx: number; endIdx: number; turnDir: -1 | 1 }> = [];
  let inRun = false;
  let runStart = 0;
  let runDir: -1 | 1 = 1;

  for (let i = 0; i < n; i++) {
    const c = samples[i].curvature;
    const absC = Math.abs(c);
    const dir: -1 | 1 = c >= 0 ? 1 : -1;

    if (absC >= threshold) {
      if (!inRun) {
        inRun = true;
        runStart = i;
        runDir = dir;
      } else if (dir !== runDir) {
        rawSegments.push({ startIdx: runStart, endIdx: i - 1, turnDir: runDir });
        runStart = i;
        runDir = dir;
      }
    } else if (inRun) {
      rawSegments.push({ startIdx: runStart, endIdx: i - 1, turnDir: runDir });
      inRun = false;
    }
  }
  if (inRun) {
    rawSegments.push({ startIdx: runStart, endIdx: n - 1, turnDir: runDir });
  }

  // Merge wrap-around segment if last touches index 0 with same turn direction
  if (
    rawSegments.length > 1 &&
    rawSegments[0].startIdx === 0 &&
    rawSegments[rawSegments.length - 1].endIdx === n - 1 &&
    rawSegments[0].turnDir === rawSegments[rawSegments.length - 1].turnDir
  ) {
    const first = rawSegments.shift()!;
    rawSegments[rawSegments.length - 1].endIdx = first.endIdx + n;
  }

  const zones: TightCornerZone[] = [];
  const minSpacingMeters = 95;

  for (const seg of rawSegments) {
    const spanCount = seg.endIdx - seg.startIdx + 1;
    if (spanCount < 4) continue;

    // Locate curvature apex peak inside this corner segment
    let peakIdx = seg.startIdx % n;
    let peakCurv = 0;
    for (let idx = seg.startIdx; idx <= seg.endIdx; idx++) {
      const wrapped = idx % n;
      const absC = Math.abs(samples[wrapped].curvature);
      if (absC > peakCurv) {
        peakCurv = absC;
        peakIdx = wrapped;
      }
    }

    const apexS = samples[peakIdx].s;

    // Never fire automatic corner TV cameras on the start/finish launch grid corridor
    const distFromStart = Math.abs(signedTrackDelta(0, apexS, track.totalLength));
    if (distFromStart < 65) continue;

    // Avoid overlapping back-to-back zones too close together
    const tooClose = zones.some(
      (z) => Math.abs(signedTrackDelta(z.apexS, apexS, track.totalLength)) < minSpacingMeters,
    );
    if (tooClose) continue;

    const entryLead = 26;
    const exitTrail = 24;
    const index = zones.length;
    const shotStyle = SHOT_STYLE_CYCLE[index % SHOT_STYLE_CYCLE.length];
    const { cameraPos, baseFov } = computeBroadcastCameraPos(track, apexS, seg.turnDir, shotStyle);

    zones.push({
      id: `${track.id}-corner-${index + 1}`,
      index,
      entryS: wrapTrackS(apexS - entryLead, track.totalLength),
      apexS,
      exitS: wrapTrackS(apexS + exitTrail, track.totalLength),
      turnDir: seg.turnDir,
      peakCurvature: peakCurv,
      shotStyle,
      cameraPos,
      baseFov,
    });
  }

  return zones;
}

/**
 * Checks whether track distance `s` falls inside a corner zone [entryS .. exitS] handling wrap-around.
 */
export function isWithinCornerZone(
  s: number,
  zone: TightCornerZone,
  totalLength: number,
): boolean {
  const fromEntry = signedTrackDelta(zone.entryS, s, totalLength);
  const zoneSpan = wrapTrackS(zone.exitS - zone.entryS, totalLength);
  return fromEntry >= 0 && fromEntry <= zoneSpan;
}

export interface CinematicDirectorState {
  activeZone: TightCornerZone | null;
  activeStyle: TvShotStyle | null;
  /** Smooth transition blend [0..1]: 0 = normal chase cam, 1 = full TV broadcast shot */
  blend: number;
  /** Elapsed time inside current shot (seconds) */
  shotElapsed: number;
  /** Cooldown before next automatic corner trigger (seconds) */
  cooldown: number;
  /** True when active via automatic corner detection vs continuous TV Replay mode */
  triggeredByCorner: boolean;
  /** Fixed world anchor used by continuous TV Replay mode on straights */
  continuousAnchorPos: Vec3 | null;
  continuousAnchorS: number;
  continuousShotIndex: number;
}

export function createCinematicDirectorState(): CinematicDirectorState {
  return {
    activeZone: null,
    activeStyle: null,
    blend: 0,
    shotElapsed: 0,
    cooldown: 0,
    triggeredByCorner: false,
    continuousAnchorPos: null,
    continuousAnchorS: -999,
    continuousShotIndex: 0,
  };
}

export interface CinematicDirectorInput {
  track: TrackDefinition;
  zones: TightCornerZone[];
  subjectS: number;
  subjectPos: Vec3;
  subjectSpeed: number;
  subjectCurvature: number;
  isDrifting: boolean;
  countdownActive: boolean;
  rearviewHeld: boolean;
  /** Dedicated continuous TV Replay camera mode selected by player */
  forceTvReplayMode: boolean;
  /** Automatic tight-corner TV shots toggle (works alongside normal chase cameras) */
  autoCornerCinematicEnabled: boolean;
  dt: number;
}

export interface CinematicCameraPose {
  active: boolean;
  blend: number;
  cameraPos: Vec3;
  lookAtPos: Vec3;
  targetFov: number;
  shotStyle: TvShotStyle | null;
  shotShortLabel: string | null;
  cornerNumber: number | null;
  isAutoCornerShot: boolean;
}

/**
 * Pure state-machine step for the Automatic Tight-Corner TV Replay Director.
 * Produces smooth broadcast tripod/crane/telephoto framing and dynamic zoom without snapping.
 */
export function stepCinematicDirector(
  state: CinematicDirectorState,
  input: CinematicDirectorInput,
): CinematicCameraPose {
  const {
    track,
    zones,
    subjectS,
    subjectPos,
    subjectSpeed,
    countdownActive,
    rearviewHeld,
    forceTvReplayMode,
    autoCornerCinematicEnabled,
    dt,
  } = input;

  const safeDt = Math.max(0, Math.min(0.1, dt));
  if (state.cooldown > 0) {
    state.cooldown = Math.max(0, state.cooldown - safeDt);
  }

  // Never override rearview mirror or pre-race 3-2-1 countdown grid
  if (rearviewHeld || countdownActive) {
    state.blend = Math.max(0, state.blend - safeDt * 6);
    if (state.blend <= 0.01) {
      state.activeZone = null;
      state.activeStyle = null;
      state.triggeredByCorner = false;
    }
    return {
      active: false,
      blend: 0,
      cameraPos: subjectPos,
      lookAtPos: subjectPos,
      targetFov: 60,
      shotStyle: null,
      shotShortLabel: null,
      cornerNumber: null,
      isAutoCornerShot: false,
    };
  }

  // Check if subject is currently inside any tight corner zone
  const matchedZone =
    zones.find((z) => isWithinCornerZone(subjectS, z, track.totalLength)) ?? null;

  if (forceTvReplayMode) {
    // Full Mario Kart TV / F1 Broadcast Replay mode: uses tight-corner zones when inside one,
    // and places dynamic trackside TV cameras every ~85m along straights.
    state.triggeredByCorner = matchedZone !== null;
    if (matchedZone) {
      if (state.activeZone?.id !== matchedZone.id) {
        state.activeZone = matchedZone;
        state.activeStyle = matchedZone.shotStyle;
        state.shotElapsed = 0;
      }
      state.shotElapsed += safeDt;
      state.blend = Math.min(1, state.blend + safeDt * 4.5);
      return buildPoseForAnchor(
        matchedZone.cameraPos,
        matchedZone.baseFov,
        matchedZone.shotStyle,
        matchedZone.index + 1,
        false,
        subjectPos,
        track,
        subjectS,
        state.blend,
        state.shotElapsed,
      );
    }

    // Outside tight corner in continuous TV Replay mode: refresh trackside tripod when kart passes 34m past it
    const deltaFromAnchor =
      state.continuousAnchorPos === null
        ? 999
        : signedTrackDelta(state.continuousAnchorS, subjectS, track.totalLength);
    if (state.continuousAnchorPos === null || deltaFromAnchor > 34 || deltaFromAnchor < -80) {
      state.continuousShotIndex = (state.continuousShotIndex + 1) % SHOT_STYLE_CYCLE.length;
      const anchorS = wrapTrackS(subjectS + 46, track.totalLength);
      const side: -1 | 1 = state.continuousShotIndex % 2 === 0 ? 1 : -1;
      const style = SHOT_STYLE_CYCLE[state.continuousShotIndex];
      const { cameraPos } = computeBroadcastCameraPos(track, anchorS - 12, side, style);
      state.continuousAnchorPos = cameraPos;
      state.continuousAnchorS = anchorS;
      state.activeStyle = style;
      state.activeZone = null;
      state.shotElapsed = 0;
    }

    state.shotElapsed += safeDt;
    state.blend = Math.min(1, state.blend + safeDt * 4.5);
    const activeStyle = state.activeStyle ?? 'outer_crane';
    return buildPoseForAnchor(
      state.continuousAnchorPos,
      activeStyle === 'exit_telephoto' ? 43 : 48,
      activeStyle,
      null,
      false,
      subjectPos,
      track,
      subjectS,
      state.blend,
      state.shotElapsed,
    );
  }

  // Automatic Tight-Corner TV Replay Mode (overlayed smoothly over normal chase cameras)
  const canAutoTrigger = autoCornerCinematicEnabled && subjectSpeed >= 26;

  if (canAutoTrigger && matchedZone) {
    // Only initiate a new shot before passing far past the apex (never trigger late on exit straight)
    const deltaToApex = signedTrackDelta(subjectS, matchedZone.apexS, track.totalLength);
    if (!state.activeZone && state.cooldown <= 0 && deltaToApex >= -8) {
      state.activeZone = matchedZone;
      state.activeStyle = matchedZone.shotStyle;
      state.shotElapsed = 0;
      state.triggeredByCorner = true;
    } else if (state.activeZone && state.activeZone.id === matchedZone.id) {
      state.shotElapsed += safeDt;
    }
  } else if (state.activeZone) {
    // Exited the tight corner zone (or user disabled auto TV shots) -> release smoothly
    state.activeZone = null;
    state.cooldown = 1.8;
  }

  const targetBlend = state.activeZone && autoCornerCinematicEnabled ? 1 : 0;
  const blendSpeed = targetBlend > state.blend ? 3.8 : 3.2;
  if (targetBlend > state.blend) {
    state.blend = Math.min(1, state.blend + safeDt * blendSpeed);
  } else {
    state.blend = Math.max(0, state.blend - safeDt * blendSpeed);
  }

  if (state.blend <= 0.01) {
    state.activeStyle = null;
    state.triggeredByCorner = false;
    return {
      active: false,
      blend: 0,
      cameraPos: subjectPos,
      lookAtPos: subjectPos,
      targetFov: 60,
      shotStyle: null,
      shotShortLabel: null,
      cornerNumber: null,
      isAutoCornerShot: false,
    };
  }

  // Keep last active zone anchor during the smooth exit fade-out
  const zoneForPose = state.activeZone ?? matchedZone ?? zones[0];
  if (!zoneForPose) {
    return {
      active: false,
      blend: 0,
      cameraPos: subjectPos,
      lookAtPos: subjectPos,
      targetFov: 60,
      shotStyle: null,
      shotShortLabel: null,
      cornerNumber: null,
      isAutoCornerShot: false,
    };
  }

  return buildPoseForAnchor(
    zoneForPose.cameraPos,
    zoneForPose.baseFov,
    zoneForPose.shotStyle,
    zoneForPose.index + 1,
    true,
    subjectPos,
    track,
    subjectS,
    state.blend,
    state.shotElapsed,
  );
}

function buildPoseForAnchor(
  anchorPos: Vec3,
  baseFov: number,
  style: TvShotStyle,
  cornerNumber: number | null,
  isAutoCornerShot: boolean,
  subjectPos: Vec3,
  track: TrackDefinition,
  subjectS: number,
  blend: number,
  shotElapsed: number,
): CinematicCameraPose {
  const smp = sampleTrackAt(track, subjectS);

  // Subtle crane/dolly drift so the broadcast camera feels alive (operated by a live TV crew)
  const craneSweep = Math.sin(shotElapsed * 0.9) * (style === 'outer_crane' ? 2.2 : 0.75);
  const cameraPos: Vec3 = {
    x: anchorPos.x + smp.right.x * craneSweep,
    y: anchorPos.y + (style === 'outer_crane' ? Math.cos(shotElapsed * 0.7) * 0.45 : 0),
    z: anchorPos.z + smp.right.z * craneSweep,
  };

  // Keep the player's kart centered in the broadcast frame with subtle forward look lead
  const leadAhead = style === 'outer_crane' ? 2.6 : 2.0;
  const lookAtPos: Vec3 = {
    x: subjectPos.x + smp.tangent.x * leadAhead,
    y: subjectPos.y + 1.25,
    z: subjectPos.z + smp.tangent.z * leadAhead,
  };

  // Authentic TV broadcast telephoto auto-zoom based on distance to kart
  const dist = Math.hypot(
    subjectPos.x - cameraPos.x,
    subjectPos.y - cameraPos.y,
    subjectPos.z - cameraPos.z,
  );
  // Zoom in slightly when far away, widen gently as kart rockets past the lens
  const zoomAdjust = Math.max(-7, Math.min(8, (24 - dist) * 0.32));
  const targetFov = Math.max(36, Math.min(58, baseFov + zoomAdjust));

  return {
    active: true,
    blend,
    cameraPos,
    lookAtPos,
    targetFov,
    shotStyle: style,
    shotShortLabel: TV_SHOT_META[style].shortLabel,
    cornerNumber,
    isAutoCornerShot,
  };
}
