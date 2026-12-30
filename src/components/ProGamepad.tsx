import { useCallback, useEffect, useRef, useState } from 'react';
import { computeAnalogStickResponse, computeGamepadScale } from '../engine/cameraAndControls';
import { HudSnapshot, InputState } from '../engine/types';
import { getItemMeta, ItemSvgIcon } from './ItemIcons';

interface ProGamepadProps {
  hud: HudSnapshot;
  autoGas: boolean;
  onAnalogSteer: (axis: number) => void;
  onTouchControl: (control: keyof InputState, active: boolean) => void;
  onUseItem: () => void;
}

function hapticPulse(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported environments
  }
}

export function ProGamepad({
  hud,
  autoGas,
  onAnalogSteer,
  onTouchControl,
  onUseItem,
}: ProGamepadProps) {
  const [scale, setScale] = useState<number>(() =>
    typeof window !== 'undefined'
      ? computeGamepadScale(window.innerWidth, window.innerHeight)
      : 0.92,
  );

  // Analog Joystick state
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number; axis: number; active: boolean }>({
    x: 0,
    y: 0,
    axis: 0,
    active: false,
  });

  // Active pressed visual feedback per action button
  const [pressed, setPressed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onResize = () => {
      setScale(computeGamepadScale(window.innerWidth, window.innerHeight));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Ensure clean release on unmount
  useEffect(() => {
    return () => {
      onAnalogSteer(0);
      onTouchControl('throttle', false);
      onTouchControl('brake', false);
      onTouchControl('drift', false);
      onTouchControl('nitro', false);
    };
  }, [onAnalogSteer, onTouchControl]);

  const baseDiameter = Math.round(124 * scale);
  const maxTravel = Math.round(40 * scale);
  const knobSize = Math.round(52 * scale);

  const updateStickFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = stickBaseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const res = computeAnalogStickResponse(clientX - cx, clientY - cy, maxTravel, 0.08);
      setKnobOffset({
        x: res.x * maxTravel,
        y: res.y * maxTravel * 0.55,
        axis: res.steerAxis,
        active: true,
      });
      onAnalogSteer(res.steerAxis);
    },
    [maxTravel, onAnalogSteer],
  );

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    hapticPulse(8);
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0, axis: 0, active: false });
    onAnalogSteer(0);
  };

  const bindActionButton = (key: keyof InputState, alsoThrottle = false) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      hapticPulse(10);
      setPressed((p) => ({ ...p, [key]: true }));
      onTouchControl(key, true);
      if (alsoThrottle) onTouchControl('throttle', true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      setPressed((p) => ({ ...p, [key]: false }));
      onTouchControl(key, false);
      if (alsoThrottle && !pressed.throttle) onTouchControl('throttle', false);
    },
    onPointerCancel: () => {
      setPressed((p) => ({ ...p, [key]: false }));
      onTouchControl(key, false);
      if (alsoThrottle && !pressed.throttle) onTouchControl('throttle', false);
    },
  });

  const nitroPct = Math.min(100, Math.max(0, (hud.nitro / hud.nitroMax) * 100));
  const ringRadius = 24;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - nitroPct / 100);

  const displayItem = hud.itemRouletteActive ? hud.roulettePreviewItem : hud.heldItem;
  const itemMeta = getItemMeta(displayItem);
  const hasItem = hud.heldItem !== 'none' || hud.itemRouletteActive;

  const driftBorderColor =
    hud.driftTier === 3
      ? '#c084fc'
      : hud.driftTier === 2
        ? '#f97316'
        : hud.driftTier === 1
          ? '#38bdf8'
          : 'rgba(56, 189, 248, 0.55)';

  // Scaled right-cluster sizes
  const gasSize = Math.round(68 * scale);
  const secSize = Math.round(54 * scale);
  const smallSize = Math.round(46 * scale);

  return (
    <div
      className="pointer-events-none select-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-4"
      data-testid="pro-gamepad"
      aria-label="Mando Pro de carreras"
    >
      {/* LEFT THUMB ZONE: Pro Auto-Scaling Analog Joystick */}
      <div className="pointer-events-auto flex flex-col items-start gap-1.5">
        <div
          ref={stickBaseRef}
          role="slider"
          aria-label="Joystick analógico de dirección"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={Math.round(knobOffset.axis * 100)}
          tabIndex={-1}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickEnd}
          onPointerCancel={handleStickEnd}
          className="relative rounded-full touch-none flex items-center justify-center border-2 transition-colors"
          style={{
            width: `${baseDiameter}px`,
            height: `${baseDiameter}px`,
            backgroundColor: 'rgba(9, 13, 23, 0.72)',
            borderColor: knobOffset.active
              ? 'rgba(56, 189, 248, 0.85)'
              : 'rgba(255, 255, 255, 0.22)',
            boxShadow: 'inset 0 0 18px rgba(0, 0, 0, 0.7), 0 8px 20px rgba(0, 0, 0, 0.45)',
          }}
        >
          {/* Concentric precision guide ring */}
          <div
            className="rounded-full border border-white/10 pointer-events-none"
            style={{
              width: `${Math.round(baseDiameter * 0.62)}px`,
              height: `${Math.round(baseDiameter * 0.62)}px`,
            }}
          />

          {/* Directional chevrons on rim */}
          <span
            className="absolute left-2.5 text-[10px] font-display font-bold pointer-events-none transition-colors"
            style={{ color: knobOffset.axis < -0.15 ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)' }}
          >
            ◀
          </span>
          <span
            className="absolute right-2.5 text-[10px] font-display font-bold pointer-events-none transition-colors"
            style={{ color: knobOffset.axis > 0.15 ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)' }}
          >
            ▶
          </span>

          {/* Tactile metallic analog thumbstick puck */}
          <div
            className="absolute rounded-full pointer-events-none flex items-center justify-center border-2"
            style={{
              width: `${knobSize}px`,
              height: `${knobSize}px`,
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              background: knobOffset.active
                ? 'radial-gradient(circle at 35% 30%, #38bdf8, #0369a1 70%, #082f49)'
                : 'radial-gradient(circle at 35% 30%, #64748b, #1e293b 70%, #0f172a)',
              borderColor: knobOffset.active ? '#bae6fd' : 'rgba(226, 232, 240, 0.4)',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div className="w-3.5 h-3.5 rounded-full border border-white/30 bg-white/10" />
          </div>
        </div>
      </div>

      {/* RIGHT THUMB ZONE: Ergonomic Auto-Scaled Racing Cluster (clears speedometer cleanly on all viewports) */}
      <div
        className="pointer-events-auto flex flex-col items-end gap-2"
        style={{ marginBottom: `${Math.max(118, Math.round(126 * scale))}px` }}
      >
        {/* Top Row of Right Arc: ITEM + DRIFT + BOOST */}
        <div className="flex items-center gap-2">
          {/* Prismatic Crystal Power-Up Trigger */}
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Activar poder: ${itemMeta.name}`}
            onPointerDown={(e) => {
              e.preventDefault();
              hapticPulse(14);
              onUseItem();
            }}
            className="touch-none rounded-full border-2 flex flex-col items-center justify-center transition-transform active:scale-90"
            style={{
              width: `${smallSize}px`,
              height: `${smallSize}px`,
              backgroundColor: hasItem ? 'rgba(15, 23, 42, 0.92)' : 'rgba(9, 13, 23, 0.72)',
              borderColor: hud.itemRouletteActive
                ? '#f472b6'
                : hasItem
                  ? itemMeta.accent
                  : 'rgba(255,255,255,0.2)',
              boxShadow: hasItem ? `0 0 14px ${itemMeta.accent}66` : 'none',
            }}
          >
            <ItemSvgIcon item={displayItem} className="w-6 h-6" />
          </button>

          {/* DRIFT / HOP Button with live 3-tier spark glow */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Derrape y salto Hop"
            {...bindActionButton('drift', true)}
            className="touch-none rounded-full border-2 flex flex-col items-center justify-center font-display font-bold text-[11px] tracking-wide transition-transform active:scale-92"
            style={{
              width: `${secSize}px`,
              height: `${secSize}px`,
              backgroundColor: pressed.drift
                ? 'rgba(14, 165, 233, 0.38)'
                : 'rgba(9, 13, 23, 0.82)',
              borderColor: hud.airTrickReady ? '#c084fc' : driftBorderColor,
              color: '#e0f2fe',
              boxShadow: pressed.drift || hud.airTrickReady ? `0 0 16px ${hud.airTrickReady ? '#c084fc' : driftBorderColor}` : 'none',
            }}
          >
            <span>{hud.airTrickReady ? 'TRUCO!' : 'DRIFT'}</span>
            {hud.driftTier > 0 && !hud.airTrickReady && (
              <span className="text-[9px] text-amber-300 leading-none">NV{hud.driftTier}</span>
            )}
          </button>

          {/* BURNOUT BOOST / NITRO Button with live SVG radial charge ring */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Burnout Boost Nitro"
            {...bindActionButton('nitro', true)}
            className="relative touch-none rounded-full flex items-center justify-center font-display font-bold text-[11px] tracking-wide transition-transform active:scale-92"
            style={{
              width: `${secSize}px`,
              height: `${secSize}px`,
              backgroundColor:
                pressed.nitro || hud.isBoosting
                  ? 'rgba(2, 132, 199, 0.55)'
                  : 'rgba(9, 13, 23, 0.85)',
              color: '#fef08a',
            }}
          >
            <svg
              viewBox="0 0 56 56"
              className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
              aria-hidden="true"
            >
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="3.5"
              />
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke={hud.isBoosting ? '#38bdf8' : '#f97316'}
                strokeWidth="3.5"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                strokeLinecap="round"
              />
            </svg>
            <span className="relative z-10 leading-none text-center">
              NITRO
              <span className="block text-[9px] text-cyan-300">x{hud.boostLevel}</span>
            </span>
          </button>
        </div>

        {/* Bottom Row of Right Arc: BRAKE + Primary GAS Pedal */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Frenar"
            {...bindActionButton('brake', false)}
            className="touch-none rounded-full border-2 flex items-center justify-center font-display font-bold text-[10px] tracking-wider transition-transform active:scale-92"
            style={{
              width: `${smallSize}px`,
              height: `${smallSize}px`,
              backgroundColor: pressed.brake
                ? 'rgba(220, 38, 38, 0.55)'
                : 'rgba(9, 13, 23, 0.82)',
              borderColor: pressed.brake ? '#fca5a5' : 'rgba(248, 113, 113, 0.55)',
              color: '#fecaca',
            }}
          >
            FRENO
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Acelerar Gas"
            {...bindActionButton('throttle', false)}
            className="touch-none rounded-full border-2 flex flex-col items-center justify-center font-display font-bold text-xs tracking-wider transition-transform active:scale-92"
            style={{
              width: `${gasSize}px`,
              height: `${gasSize}px`,
              background:
                pressed.throttle || autoGas
                  ? 'linear-gradient(145deg, #fbbf24, #d97706)'
                  : 'linear-gradient(145deg, rgba(245,158,11,0.9), rgba(180,83,9,0.9))',
              borderColor: '#fef08a',
              color: '#090d16',
              boxShadow: '0 6px 18px rgba(245, 158, 11, 0.35)',
            }}
          >
            <span>GAS</span>
            {autoGas && <span className="text-[8px] font-extrabold leading-none">AUTO</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
