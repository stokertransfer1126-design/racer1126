import { useEffect, useRef, useState } from 'react';
import {
  drawCustomPilotOverrideFrame,
  getPilotOverride,
  subscribeCustomFrames,
} from '../engine/customFramesStore';
import {
  computePilotFrameIndex,
  getPilotAnimationSpec,
  getPilotSpec,
  PILOT_ANIMATION_SPECS,
  PilotAnimState,
} from '../engine/pilotAnimationLogic';
import { getPilotPortrait } from '../engine/pilotPortraits';
import { drawPilotPixelFrame } from '../engine/pilotSpriteFrames';

interface PilotSpriteAvatarProps {
  pilotId: string;
  animState?: PilotAnimState;
  size?: number;
  fixedFrame?: number | null;
  paused?: boolean;
  includeBackdrop?: boolean;
  mode?: 'portrait' | 'pixel';
  className?: string;
  ariaLabel?: string;
}

function getPortraitMotionStyle(animState: PilotAnimState): {
  imgClass: string;
  overlayClass: string;
} {
  switch (animState) {
    case 'turn_left':
      return {
        imgClass: '-rotate-2 -translate-x-[1.5px] scale-[1.04]',
        overlayClass: '',
      };
    case 'turn_right':
      return {
        imgClass: 'rotate-2 translate-x-[1.5px] scale-[1.04]',
        overlayClass: '',
      };
    case 'boost_fist':
      return {
        imgClass: 'scale-110 brightness-110 contrast-115 saturate-115',
        overlayClass: 'ring-1 ring-inset ring-cyan-300/70 bg-cyan-400/10',
      };
    case 'jump_trick':
      return {
        imgClass: '-translate-y-[2px] scale-108 brightness-110',
        overlayClass: 'ring-1 ring-inset ring-fuchsia-400/70 bg-fuchsia-500/10',
      };
    case 'item_throw':
      return {
        imgClass: 'scale-106 contrast-110',
        overlayClass: 'ring-1 ring-inset ring-amber-400/65',
      };
    case 'hit_spin':
      return {
        imgClass: 'scale-95 saturate-75 brightness-90',
        overlayClass: 'ring-1 ring-inset ring-rose-500/80 bg-rose-600/30',
      };
    case 'victory_cheer':
      return {
        imgClass: 'scale-106 brightness-110 saturate-110',
        overlayClass: 'ring-1 ring-inset ring-amber-300/75 bg-amber-400/12',
      };
    default:
      return {
        imgClass: 'scale-100',
        overlayClass: '',
      };
  }
}

export function PilotSpriteAvatar({
  pilotId,
  animState = 'idle_drive',
  size = 48,
  fixedFrame = null,
  paused = false,
  includeBackdrop = true,
  mode = 'portrait',
  className = '',
  ariaLabel,
}: PilotSpriteAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [overrideTick, setOverrideTick] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  const pilot = getPilotSpec(pilotId);
  const portrait = getPilotPortrait(pilot.id);
  const customOverride = getPilotOverride(pilot.id);

  // Use pixel canvas if explicitly requested, inspecting a fixed sprite frame (PilotFramesStudio),
  // or when a custom Google Drive sprite override is active for this pilot.
  const usePixelCanvas =
    mode === 'pixel' || fixedFrame !== null || Boolean(customOverride);

  useEffect(() => {
    setImgFailed(false);
  }, [pilot.id, portrait.src]);

  useEffect(() => {
    return subscribeCustomFrames(() => setOverrideTick((v) => v + 1));
  }, []);

  useEffect(() => {
    if (!usePixelCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const animSpec = getPilotAnimationSpec(animState);
    const rowHint = Math.max(
      0,
      PILOT_ANIMATION_SPECS.findIndex((spec) => spec.id === animState),
    );

    const drawFrame = (frameIdx: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (customOverride) {
        drawCustomPilotOverrideFrame(
          ctx,
          customOverride,
          rowHint,
          frameIdx,
          0,
          0,
          canvas.width,
          includeBackdrop,
        );
        return;
      }
      drawPilotPixelFrame(
        ctx,
        pilot,
        animState,
        frameIdx,
        0,
        0,
        canvas.width,
        includeBackdrop,
      );
    };

    if (fixedFrame !== null || paused) {
      drawFrame(fixedFrame ?? 0);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    let lastFrame = -1;

    const tick = (now: number) => {
      const elapsedSec = (now - start) / 1000;
      const frame = computePilotFrameIndex(
        elapsedSec,
        animSpec.defaultFps,
        animSpec.frameCount,
      );
      if (frame !== lastFrame) {
        lastFrame = frame;
        drawFrame(frame);
      }
      rafId = requestAnimationFrame(tick);
    };

    drawFrame(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    usePixelCanvas,
    pilot,
    animState,
    size,
    fixedFrame,
    paused,
    includeBackdrop,
    customOverride,
    overrideTick,
  ]);

  if (usePixelCanvas) {
    return (
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        role="img"
        aria-label={ariaLabel ?? `${pilot.name} (${animState})`}
        data-pilot={pilot.id}
        data-anim={animState}
        className={`block ${className}`}
        style={{
          width: size,
          height: size,
          imageRendering: customOverride && !customOverride.pixelated ? 'auto' : 'pixelated',
        }}
      />
    );
  }

  const motion = getPortraitMotionStyle(animState);

  return (
    <div
      role="img"
      aria-label={ariaLabel ?? `${pilot.name} — ${portrait.inmateCode}`}
      data-pilot={pilot.id}
      data-anim={animState}
      className={`relative overflow-hidden bg-[#0c111b] select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {!imgFailed ? (
        <img
          src={portrait.src}
          alt={ariaLabel ?? `${pilot.name} (${portrait.inmateCode})`}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover object-top transition-transform duration-150 will-change-transform ${motion.imgClass}`}
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center text-white font-display font-bold"
          style={{ background: portrait.fallbackGradient }}
        >
          <span className="text-sm leading-none tracking-tight">{portrait.initials}</span>
          <span className="text-[8px] font-mono-code opacity-80 mt-0.5">{portrait.inmateCode}</span>
        </div>
      )}
      {motion.overlayClass && (
        <div
          className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${motion.overlayClass}`}
        />
      )}
    </div>
  );
}
