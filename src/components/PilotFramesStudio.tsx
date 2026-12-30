import { useEffect, useState } from 'react';
import { Download, HardDrive, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import {
  clearPilotOverride,
  getPilotOverride,
  subscribeCustomFrames,
} from '../engine/customFramesStore';
import {
  getPilotAnimationSpec,
  getPilotSpec,
  PILOT_ANIMATION_SPECS,
  PILOT_ROSTER,
  PilotAnimState,
} from '../engine/pilotAnimationLogic';
import { downloadPilotSpriteSheetPng } from '../engine/pilotSpriteFrames';
import { PilotSpriteAvatar } from './PilotSpriteAvatar';

const FPS_OPTIONS = [6, 10, 14] as const;

interface PilotFramesStudioProps {
  onOpenDriveStudio?: () => void;
}

export function PilotFramesStudio({ onOpenDriveStudio }: PilotFramesStudioProps) {
  const [selectedPilotId, setSelectedPilotId] = useState<string>(PILOT_ROSTER[0].id);
  const [selectedAnim, setSelectedAnim] = useState<PilotAnimState>('boost_fist');
  const [fps, setFps] = useState<number>(10);
  const [playing, setPlaying] = useState<boolean>(true);
  const [activeFrame, setActiveFrame] = useState<number>(0);
  const [, setOverrideTick] = useState(0);

  useEffect(() => {
    return subscribeCustomFrames(() => setOverrideTick((v) => v + 1));
  }, []);

  const pilot = getPilotSpec(selectedPilotId);
  const animSpec = getPilotAnimationSpec(selectedAnim);
  const activeDriveOverride = getPilotOverride(selectedPilotId);

  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.max(60, Math.round(1000 / fps));
    const id = window.setInterval(() => {
      setActiveFrame((prev) => (prev + 1) % animSpec.frameCount);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, fps, animSpec.frameCount]);

  return (
    <div
      className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-[#0b101b]"
      data-testid="pilot-frames-studio"
    >
      {/* Left Sidebar: 6-Pilot Roster & Live Animated Preview */}
      <aside className="lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0a0f1a] p-4 flex flex-col gap-3.5 overflow-y-auto">
        <div>
          <div className="text-[10px] font-semibold tracking-wider text-slate-400 mb-2">
            PILOTOS (6 × 32 FRAMES = 192 SPRITES)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
            {PILOT_ROSTER.map((p) => {
              const active = p.id === selectedPilotId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPilotId(p.id)}
                  className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <PilotSpriteAvatar
                    pilotId={p.id}
                    animState="idle_drive"
                    size={32}
                    fixedFrame={0}
                    className="rounded shrink-0 border border-white/15"
                  />
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold truncate leading-tight">
                      {p.shortName}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Gorra {p.emblemLetter}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Animated Mario Bros Stage Preview */}
        <div className="rounded-xl border border-slate-800 bg-[#0d1322] p-3.5 flex flex-col items-center gap-3">
          <div className="w-full flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate">
                {pilot.name}
              </div>
              <div className="text-[11px] text-slate-400 truncate">{pilot.styleTag}</div>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 font-mono-code text-[10px] font-bold text-amber-300 shrink-0 tabular-nums">
              F{activeFrame + 1}/{animSpec.frameCount}
            </span>
          </div>

          <div
            className="p-2 rounded-xl border border-cyan-400/35 bg-[#070b14] flex items-center justify-center"
            data-testid="pilot-live-preview"
          >
            <PilotSpriteAvatar
              pilotId={pilot.id}
              animState={selectedAnim}
              size={128}
              fixedFrame={activeFrame}
              paused
              includeBackdrop
              className="rounded-lg"
            />
          </div>

          <div className="text-center">
            <div className="font-display text-xs font-bold text-cyan-300">
              {animSpec.label}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">{animSpec.marioRef}</div>
          </div>

          {/* Playback + FPS Controls */}
          <div className="w-full flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-display font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? 'Pausar' : 'Animar'}</span>
            </button>

            <div className="flex items-center gap-1">
              {FPS_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFps(opt)}
                  className={`px-2 py-1 rounded text-[11px] font-mono-code font-bold border cursor-pointer ${
                    fps === opt
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {opt}fps
                </button>
              ))}
            </div>
          </div>

          {activeDriveOverride && (
            <div className="w-full px-2.5 py-2 rounded-lg bg-cyan-500/15 border border-cyan-400/45 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-cyan-200 truncate">
                Drive: {activeDriveOverride.sourceName}
              </span>
              <button
                type="button"
                onClick={() => clearPilotOverride(selectedPilotId)}
                aria-label="Restaurar sprite original del piloto"
                className="text-slate-300 hover:text-rose-300 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {onOpenDriveStudio && (
            <button
              type="button"
              onClick={onOpenDriveStudio}
              className="w-full py-2 px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Buscar Frames en Google Drive</span>
            </button>
          )}

          {/* Export Transparent 4x8 PNG Sprite Sheet */}
          <button
            type="button"
            onClick={() => downloadPilotSpriteSheetPng(pilot)}
            className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar Sprite Sheet PNG (4×8)</span>
          </button>
        </div>
      </aside>

      {/* Right Panel: Full 8 Animations x 4 Frames Filmstrip Sheet */}
      <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Hoja de Frames Estilo Mario Bros — {pilot.name}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Toca cualquier fila o frame (F1–F4) para previsualizar. Todas estas animaciones corren en vivo en la pista 3D y en el HUD.
            </p>
          </div>
          <span className="font-mono-code text-[11px] text-cyan-300 bg-slate-900 border border-slate-700 px-2.5 py-1 rounded-md">
            32×32 px · 4×8 Grid
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
          {PILOT_ANIMATION_SPECS.map((spec) => {
            const isRowActive = spec.id === selectedAnim;
            return (
              <div
                key={spec.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  isRowActive
                    ? 'border-amber-400/75 bg-amber-500/10'
                    : 'border-slate-800 bg-[#0d1322] hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAnim(spec.id);
                      setPlaying(true);
                    }}
                    className="text-left min-w-0 cursor-pointer"
                  >
                    <div className="font-display text-xs font-bold text-white truncate">
                      {spec.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{spec.marioRef}</div>
                  </button>
                  <span className="font-mono-code text-[10px] text-slate-400 shrink-0">
                    {spec.defaultFps} FPS
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1, 2, 3].map((frameIdx) => {
                    const isCellActive = isRowActive && activeFrame === frameIdx;
                    return (
                      <button
                        key={frameIdx}
                        type="button"
                        onClick={() => {
                          setSelectedAnim(spec.id);
                          setActiveFrame(frameIdx);
                          setPlaying(false);
                        }}
                        aria-label={`${spec.label} Frame ${frameIdx + 1}`}
                        className={`rounded-md p-1.5 flex flex-col items-center gap-1 border transition-colors cursor-pointer ${
                          isCellActive
                            ? 'border-cyan-400 bg-cyan-500/20'
                            : 'border-slate-800 bg-[#070b14] hover:border-slate-600'
                        }`}
                      >
                        <PilotSpriteAvatar
                          pilotId={pilot.id}
                          animState={spec.id}
                          size={56}
                          fixedFrame={frameIdx}
                          paused
                          includeBackdrop
                          className="rounded"
                        />
                        <span className="font-mono-code text-[9px] font-bold text-slate-300">
                          F{frameIdx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
