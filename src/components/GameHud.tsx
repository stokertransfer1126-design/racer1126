import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Code2,
  Eye,
  Flame,
  Gamepad2,
  Gauge,
  Pause,
  RotateCcw,
  Shield,
  Sparkles,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CameraTelemetry } from '../engine/RacingViewport';
import { formatRaceClock } from '../engine/progression';
import { HudSnapshot, InputState, ItemType } from '../engine/types';
import { getItemMeta, ItemSvgIcon } from './ItemIcons';
import { PilotSpriteAvatar } from './PilotSpriteAvatar';
import { ProGamepad } from './ProGamepad';

interface GameHudProps {
  hud: HudSnapshot;
  cameraTelemetry: CameraTelemetry;
  minimapPoints: Array<{ x: number; y: number }>;
  muted: boolean;
  showProGamepad: boolean;
  autoGas: boolean;
  onToggleMute: () => void;
  onToggleProGamepad: () => void;
  onToggleAutoGas: () => void;
  onCycleCamera: () => void;
  onCycleRivalCamera: () => void;
  onToggleAutoCinematic: () => void;
  onRearview: (active: boolean) => void;
  onOpenPause: () => void;
  onOpenCodeStudio: () => void;
  onRestart: () => void;
  onUseItem: () => void;
  onAnalogSteer: (axis: number) => void;
  onTouchControl: (control: keyof InputState, active: boolean) => void;
}

const DRIFT_ACCENTS = [
  'bg-white/10',
  'bg-cyan-400',
  'bg-amber-400',
  'bg-fuchsia-400',
];

const RPM_SEGMENTS = 12;

export function GameHud({
  hud,
  cameraTelemetry,
  minimapPoints,
  muted,
  showProGamepad,
  autoGas,
  onToggleMute,
  onToggleProGamepad,
  onToggleAutoGas,
  onCycleCamera,
  onCycleRivalCamera,
  onToggleAutoCinematic,
  onRearview,
  onOpenPause,
  onOpenCodeStudio,
  onRestart,
  onUseItem,
  onAnalogSteer,
  onTouchControl,
}: GameHudProps) {
  const [nitroGhost, setNitroGhost] = useState(hud.nitro);
  const ghostRef = useRef(hud.nitro);

  useEffect(() => {
    if (hud.nitro >= ghostRef.current) {
      ghostRef.current = hud.nitro;
      setNitroGhost(hud.nitro);
      return;
    }
    const timer = window.setTimeout(() => {
      ghostRef.current = hud.nitro;
      setNitroGhost(hud.nitro);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [hud.nitro]);

  const displayedItem: ItemType = hud.itemRouletteActive
    ? hud.roulettePreviewItem
    : hud.heldItem;
  const itemMeta = getItemMeta(displayedItem);
  const hasUsableItem = !hud.itemRouletteActive && hud.heldItem !== 'none';
  const nitroPct = Math.max(0, Math.min(100, (hud.nitro / Math.max(1, hud.nitroMax)) * 100));
  const nitroGhostPct = Math.max(
    nitroPct,
    Math.min(100, (nitroGhost / Math.max(1, hud.nitroMax)) * 100),
  );
  const activeRpmSegments = Math.max(
    1,
    Math.min(RPM_SEGMENTS, Math.round(hud.rpm * RPM_SEGMENTS)),
  );

  const pathD =
    minimapPoints.length > 2
      ? `M ${minimapPoints
          .map((p) => `${(p.x * 84 + 8).toFixed(1)},${(p.y * 84 + 8).toFixed(1)}`)
          .join(' L ')} Z`
      : '';

  const showTopLeftSubStatus =
    hud.incomingShellWarning ||
    hud.comboCount >= 2 ||
    hud.shieldActive ||
    hud.overdriveActive ||
    hud.airTrickReady ||
    cameraTelemetry.spectatingRivalName !== null ||
    cameraTelemetry.cinematicActive ||
    hud.aftertouchActive;

  const speedStatusTag = hud.isOncoming
    ? { text: 'CONTRAMANO', cls: 'text-rose-400' }
    : hud.isDrafting
      ? { text: 'REBUFO', cls: 'text-cyan-300' }
      : hud.isBoosting
        ? { text: 'NITRO', cls: 'text-amber-300' }
        : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Subtle tactical edge wash during high-speed Boost / Aftertouch */}
      {(hud.isBoosting || hud.overdriveActive || hud.aftertouchActive) && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: hud.aftertouchActive
              ? 'inset 0 0 80px rgba(244, 63, 94, 0.34)'
              : hud.overdriveActive
                ? 'inset 0 0 70px rgba(251, 146, 60, 0.32)'
                : 'inset 0 0 60px rgba(6, 182, 212, 0.24)',
          }}
        />
      )}

      {/* TOP-LEFT: Compact Realistic Driver Portrait + Telemetry Strip */}
      <div className="fixed top-2.5 left-2.5 flex flex-col gap-1 pointer-events-none">
        <div className="flex items-center gap-2 px-2 py-1 rounded-lg bg-[#080c14]/84 backdrop-blur-md border border-white/12 shadow-lg">
          <div
            className="shrink-0 rounded-md overflow-hidden border border-white/20 bg-[#0b101b]"
            data-testid="hud-pilot-frame"
            data-pilot={hud.pilotId}
            data-anim={hud.pilotAnimState}
          >
            <PilotSpriteAvatar
              pilotId={hud.pilotId}
              animState={hud.pilotAnimState}
              size={40}
            />
          </div>

          <div className="flex items-baseline gap-0.5 pr-0.5">
            <span
              className="font-display text-2xl font-bold text-amber-400 leading-none tabular-nums"
              data-testid="hud-rank"
            >
              {hud.rank}º
            </span>
            <span className="font-mono-code text-[10px] text-slate-400 leading-none">
              /{hud.totalRacers}
            </span>
          </div>

          <div className="w-px h-6 bg-white/10" />

          <div className="flex flex-col leading-none">
            <span className="font-mono-code text-[8px] tracking-wider text-slate-400">VUELTA</span>
            <span
              className="font-display text-sm font-bold text-white tabular-nums mt-0.5"
              data-testid="hud-lap"
            >
              {hud.lap}/{hud.totalLaps}
            </span>
          </div>

          <div className="w-px h-6 bg-white/10" />

          <div className="flex flex-col leading-none">
            <span className="font-mono-code text-[8px] tracking-wider text-slate-400">KO</span>
            <span
              className="font-display text-sm font-bold text-orange-400 tabular-nums mt-0.5 flex items-center gap-0.5"
              data-testid="hud-takedowns"
            >
              <Flame className="w-3 h-3" />
              {hud.takedowns}
            </span>
          </div>

          <div className="w-px h-6 bg-white/10 hidden sm:block" />

          <div className="hidden sm:flex flex-col leading-none pr-0.5">
            <span className="font-mono-code text-[8px] tracking-wider text-slate-400">
              {hud.closestRivalDeltaM !== null
                ? hud.closestRivalDeltaM > 0
                  ? `RIVAL +${hud.closestRivalDeltaM}m`
                  : `ATRÁS ${Math.abs(hud.closestRivalDeltaM)}m`
                : 'CRONO'}
            </span>
            <span className="font-mono-code text-xs font-semibold text-slate-100 tabular-nums mt-0.5">
              {formatRaceClock(hud.raceTime)}
            </span>
          </div>
        </div>

        {/* Dynamic Live Status Strip (unboxed, only visible when active) */}
        {showTopLeftSubStatus && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-2 py-0.5 rounded bg-[#080c14]/78 backdrop-blur-sm border border-white/8 text-[10px] font-mono-code font-semibold tracking-wide">
            {hud.incomingShellWarning && (
              <span className="text-rose-400">! CAPARAZÓN ENTRANDO</span>
            )}
            {hud.aftertouchActive && (
              <span className="text-rose-300">AFTERTOUCH · DIRIGE A/D</span>
            )}
            {cameraTelemetry.spectatingRivalName && (
              <span className="text-amber-300">
                SIGUIENDO: {cameraTelemetry.spectatingRivalName.toUpperCase()} (
                {cameraTelemetry.spectatingRivalRank}º)
              </span>
            )}
            {cameraTelemetry.cinematicActive && !cameraTelemetry.spectatingRivalName && (
              <span className="text-emerald-300">
                TV{cameraTelemetry.cinematicCornerNumber ? ` C${cameraTelemetry.cinematicCornerNumber}` : ''}
                {cameraTelemetry.cinematicShotLabel ? ` · ${cameraTelemetry.cinematicShotLabel}` : ''}
              </span>
            )}
            {hud.airTrickReady && (
              <span className="text-fuchsia-300 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> SHIFT TRUCO 360°
              </span>
            )}
            {hud.comboCount >= 2 && (
              <span className="text-amber-300 tabular-nums">
                COMBO ×{hud.comboCount} · {hud.styleScore.toLocaleString('es-MX')}
              </span>
            )}
            {hud.shieldActive && (
              <span className="text-cyan-300 flex items-center gap-1">
                <Shield className="w-3 h-3" /> ESCUDO
              </span>
            )}
            {hud.overdriveActive && (
              <span className="text-orange-300 flex items-center gap-1">
                <Zap className="w-3 h-3" /> OVERDRIVE
              </span>
            )}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Compact Item Socket + Streamlined Control Dock */}
      <div className="fixed top-2.5 right-2.5 flex items-center gap-1.5 pointer-events-auto">
        {/* Compact Item Socket */}
        <button
          type="button"
          onClick={onUseItem}
          disabled={!hasUsableItem}
          aria-label="Usar ítem (tecla E)"
          data-testid="hud-item-slot"
          className={`h-9 px-2 rounded-lg backdrop-blur-md border flex items-center gap-1.5 transition-all shadow-lg ${
            hasUsableItem
              ? 'bg-[#080c14]/90 border-amber-400/80 cursor-pointer hover:bg-amber-500/15'
              : hud.itemRouletteActive
                ? 'bg-[#080c14]/88 border-cyan-400/70'
                : 'bg-[#080c14]/75 border-white/10 opacity-85 cursor-default'
          }`}
        >
          <ItemSvgIcon
            item={displayedItem}
            className={`w-4 h-4 shrink-0 ${hud.itemRouletteActive ? 'animate-spin' : ''}`}
          />
          <span className="font-display text-[11px] font-bold text-white leading-none max-w-[74px] truncate">
            {hud.itemRouletteActive ? 'RULETA' : itemMeta.name}
          </span>
          {hasUsableItem && (
            <span className="font-mono-code text-[9px] font-bold text-amber-300 leading-none">
              [E]
            </span>
          )}
        </button>

        {/* Unified Compact Action Strip */}
        <div className="h-9 px-1 rounded-lg bg-[#080c14]/84 backdrop-blur-md border border-white/12 shadow-lg flex items-center gap-0.5">
          <button
            type="button"
            onClick={onCycleCamera}
            aria-label={`Cambiar cámara: ${cameraTelemetry.label} (tecla C)`}
            data-testid="btn-camera-mode"
            title={`Cámara: ${cameraTelemetry.label} (C)`}
            className="h-7 px-2 rounded-md hover:bg-white/10 text-cyan-300 font-mono-code text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline max-w-[66px] truncate">
              {cameraTelemetry.shortLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoCinematic}
            aria-label="Cámara TV automática en curvas (tecla T)"
            data-testid="btn-tv-auto"
            title="Cámara TV automática en curvas cerradas (T)"
            className={`h-7 px-1.5 rounded-md font-mono-code text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
              cameraTelemetry.cinematicActive
                ? 'bg-emerald-500/25 text-emerald-200'
                : cameraTelemetry.autoCinematicCorners
                  ? 'text-emerald-400 hover:bg-white/10'
                  : 'text-slate-500 hover:bg-white/10 hover:text-slate-300'
            }`}
          >
            <Tv className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">TV</span>
          </button>

          <button
            type="button"
            onClick={onCycleRivalCamera}
            aria-label="Seguir otro auto en pista"
            data-testid="btn-rival-cam"
            title="Seguir cámara en autos rivales"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              cameraTelemetry.spectatingRivalName
                ? 'bg-amber-500/25 text-amber-300'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onRearview(!cameraTelemetry.rearview)}
            aria-label="Espejo retrovisor (tecla B)"
            title="Espejo retrovisor (B)"
            className={`w-7 h-7 rounded-md hidden sm:flex items-center justify-center transition-colors cursor-pointer ${
              cameraTelemetry.rearview
                ? 'bg-amber-500/25 text-amber-300'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleProGamepad}
            aria-label={showProGamepad ? 'Ocultar mando en pantalla' : 'Mostrar mando en pantalla'}
            data-testid="btn-toggle-gamepad"
            title="Mando en pantalla"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              showProGamepad
                ? 'bg-cyan-500/25 text-cyan-300'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
          </button>

          {showProGamepad && (
            <button
              type="button"
              onClick={onToggleAutoGas}
              aria-label="Alternar aceleración automática"
              title="Aceleración automática"
              className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                autoGas
                  ? 'bg-emerald-500/25 text-emerald-300'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCodeStudio}
            aria-label="Abrir Estudio de Código C#"
            title="Estudio de Código C#"
            className="w-7 h-7 rounded-md hidden sm:flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-cyan-300 transition-colors cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar audio' : 'Silenciar audio'}
            title={muted ? 'Activar audio' : 'Silenciar audio'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Reiniciar carrera"
            title="Reiniciar carrera (R)"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenPause}
            aria-label="Pausar y ajustes"
            title="Pausa / Ajustes (Esc)"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-amber-300 transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* CENTER: Countdown & Rocket Start Gauge */}
      {hud.countdown > 0 && (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="font-display text-7xl sm:text-8xl font-bold italic text-amber-400 drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)]">
            {hud.countdown}
          </div>
          <div className="w-48 px-2.5 py-1.5 rounded-lg bg-[#080c14]/86 backdrop-blur-md border border-white/12 flex flex-col gap-1">
            <div className="flex items-center justify-between text-[9px] font-mono-code text-slate-300">
              <span>SALIDA COHETE (W)</span>
              <span className="text-amber-300 tabular-nums">
                {Math.round(hud.countdownRevPct * 100)}%
              </span>
            </div>
            <div className="relative h-2 rounded bg-white/10 overflow-hidden">
              <div
                className="absolute inset-y-0 bg-emerald-400/35 border-x border-emerald-400/80"
                style={{ left: '58%', width: '30%' }}
              />
              <div
                className={`h-full transition-all duration-75 ${
                  hud.countdownRevPct >= 0.58 && hud.countdownRevPct <= 0.88
                    ? 'bg-emerald-400'
                    : hud.countdownRevPct > 0.88
                      ? 'bg-rose-500'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${Math.round(hud.countdownRevPct * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* CENTER-UPPER: Burnout / Mario Event Flash */}
      {hud.statusTag && hud.countdown === 0 && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 pointer-events-none">
          <div
            className={`px-3.5 py-1 rounded-md border font-display text-xs sm:text-sm font-bold italic tracking-wider shadow-xl backdrop-blur-md ${
              hud.statusTone === 'takedown'
                ? 'bg-orange-600/90 border-amber-300/80 text-white'
                : hud.statusTone === 'item'
                  ? 'bg-fuchsia-700/88 border-fuchsia-300/80 text-white'
                  : hud.statusTone === 'lap'
                    ? 'bg-amber-500/90 border-amber-200/80 text-slate-950'
                    : 'bg-[#080c14]/90 border-cyan-400/70 text-cyan-200'
            }`}
          >
            {hud.statusTag}
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT: Compact Tactical Minimap */}
      {!showProGamepad && (
        <div className="fixed bottom-2.5 left-2.5 w-20 h-20 sm:w-24 sm:h-24 rounded-lg bg-[#080c14]/82 backdrop-blur-md border border-white/12 p-1.5 shadow-lg">
          <svg viewBox="0 0 100 100" className="w-full h-full">
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke="#334155"
                strokeWidth="6.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {hud.kartsMinimap.map((k, idx) => (
              <circle
                key={idx}
                cx={k.x * 84 + 8}
                cy={k.y * 84 + 8}
                r={k.isPlayer ? 4.3 : 2.8}
                fill={k.isPlayer ? '#f59e0b' : k.color}
                stroke={k.isPlayer ? '#ffffff' : '#0b0e14'}
                strokeWidth={k.isPlayer ? 1.4 : 0.9}
              />
            ))}
          </svg>
        </div>
      )}

      {/* BOTTOM-RIGHT: Compact Speedometer, Shift-Light RPM, Drift & Boost x4 */}
      {!showProGamepad && (
        <div className="fixed bottom-2.5 right-2.5 w-44 sm:w-52 rounded-lg bg-[#080c14]/84 backdrop-blur-md border border-white/12 px-2.5 py-2 shadow-lg flex flex-col gap-1.5">
          {/* Speed + Gear + Live Mode Tag */}
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-1">
              <span
                className="font-display text-2xl sm:text-[28px] font-bold italic text-white leading-none tabular-nums"
                data-testid="hud-speed"
              >
                {hud.speedKmh}
              </span>
              <span className="font-mono-code text-[9px] text-slate-400">KM/H</span>
            </div>

            <div className="flex items-center gap-1.5">
              {speedStatusTag && (
                <span
                  className={`font-mono-code text-[9px] font-bold tracking-wider ${speedStatusTag.cls}`}
                >
                  {speedStatusTag.text}
                </span>
              )}
              <span
                className="font-display text-xs font-bold text-amber-400 tabular-nums"
                data-testid="hud-gear"
              >
                M{hud.gear}
              </span>
            </div>
          </div>

          {/* 12-Segment RPM Shift Bar */}
          <div className="grid grid-cols-12 gap-0.5 h-1">
            {Array.from({ length: RPM_SEGMENTS }, (_, idx) => {
              const lit = idx < activeRpmSegments;
              const segColor =
                idx >= 10 ? 'bg-rose-500' : idx >= 7 ? 'bg-amber-400' : 'bg-cyan-400';
              return (
                <div
                  key={idx}
                  className={`rounded-[1px] ${lit ? segColor : 'bg-white/10'}`}
                />
              );
            })}
          </div>

          {/* Compact 3-Tier Drift Indicator */}
          <div className="grid grid-cols-3 gap-1 h-1">
            {[1, 2, 3].map((tier) => (
              <div
                key={tier}
                className={`rounded-[1px] transition-colors ${
                  hud.driftTier >= tier ? DRIFT_ACCENTS[tier] : 'bg-white/8'
                }`}
              />
            ))}
          </div>

          {/* Burnout Boost x1..x4 Bar */}
          <div className="flex flex-col gap-0.5" data-testid="hud-nitro">
            <div className="flex items-center justify-between text-[9px] font-mono-code">
              <span className="font-bold text-cyan-300 tracking-wider">
                BOOST ×{hud.boostLevel}
              </span>
              <span className="text-slate-300 tabular-nums">
                {Math.round(hud.nitro)}/{hud.nitroMax}
              </span>
            </div>
            <div className="relative h-2 rounded bg-white/10 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-white/25 transition-all duration-300"
                style={{ width: `${nitroGhostPct}%` }}
              />
              <div
                className={`relative h-full transition-all duration-75 ${
                  hud.overdriveActive
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                    : hud.isBoosting
                      ? 'bg-gradient-to-r from-cyan-400 to-amber-300'
                      : 'bg-gradient-to-r from-cyan-600 to-cyan-400'
                }`}
                style={{ width: `${nitroPct}%` }}
              />
              {[25, 50, 75].map((pct) => (
                <div
                  key={pct}
                  className="pointer-events-none absolute inset-y-0 w-px bg-[#080c14]/70"
                  style={{ left: `${pct}%` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Optional On-Screen Pro Gamepad */}
      {showProGamepad && (
        <ProGamepad
          hud={hud}
          autoGas={autoGas}
          onAnalogSteer={onAnalogSteer}
          onTouchControl={onTouchControl}
          onUseItem={onUseItem}
        />
      )}
    </div>
  );
}
