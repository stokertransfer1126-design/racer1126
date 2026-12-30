import { ArrowRight, Code2, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { formatRaceClock, MedalTier } from '../engine/progression';
import { RaceResult } from '../engine/types';

interface RaceFinishModalProps {
  result: RaceResult;
  isNewBestTime: boolean;
  earnedMedal: MedalTier;
  onPlayAgain: () => void;
  onNextTrack: () => void;
  onReturnTitle: () => void;
  onOpenCodeStudio: () => void;
}

const MEDAL_DISPLAY: Record<MedalTier, { label: string; style: string }> = {
  gold: { label: 'MEDALLA DE ORO', style: 'text-amber-300 border-amber-400/50 bg-amber-500/15' },
  silver: { label: 'MEDALLA DE PLATA', style: 'text-slate-100 border-slate-300/45 bg-slate-400/15' },
  bronze: { label: 'MEDALLA DE BRONCE', style: 'text-orange-300 border-orange-400/45 bg-orange-500/15' },
  none: { label: 'CARRERA COMPLETADA', style: 'text-slate-300 border-slate-600/50 bg-slate-700/20' },
};

const STYLE_RANK_COLORS: Record<'S' | 'A' | 'B' | 'C', string> = {
  S: 'text-amber-300 border-amber-400/70 bg-amber-500/20',
  A: 'text-cyan-300 border-cyan-400/60 bg-cyan-500/15',
  B: 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15',
  C: 'text-slate-300 border-slate-500/50 bg-slate-700/20',
};

export function RaceFinishModal({
  result,
  isNewBestTime,
  earnedMedal,
  onPlayAgain,
  onNextTrack,
  onReturnTitle,
  onOpenCodeStudio,
}: RaceFinishModalProps) {
  const medal = MEDAL_DISPLAY[earnedMedal];
  const styleRank = result.styleRank ?? 'B';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 16, 0.85)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Resultados de carrera"
    >
      <div className="w-full max-w-md bg-[#0d121d] border border-slate-700 rounded-xl p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold tracking-wider text-slate-400">
              {result.trackName}
            </div>
            <h2 className="font-display text-3xl font-bold text-white mt-0.5 leading-tight">
              {result.isVictory ? 'PODIO COMPLETADO' : 'CARRERA FINALIZADA'}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-display font-bold tracking-wider ${medal.style}`}
              >
                {medal.label}
              </span>
              {isNewBestTime && (
                <span className="px-2 py-0.5 rounded border border-cyan-400/50 bg-cyan-500/15 text-cyan-300 text-[10px] font-display font-bold tracking-wider">
                  NUEVO RÉCORD
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`w-12 h-12 rounded-lg border flex flex-col items-center justify-center ${STYLE_RANK_COLORS[styleRank]}`}
              title="Rango de Estilo Burnout"
            >
              <span className="text-[8px] font-mono-code font-bold leading-none opacity-80">RANGO</span>
              <span className="font-display text-2xl font-bold leading-none">{styleRank}</span>
            </div>
            <div className="w-12 h-12 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400">
              <Trophy className="w-6 h-6" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-[#090d16] border border-slate-800">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">POSICIÓN</div>
            <div className="font-display text-2xl font-bold text-amber-400 tabular-nums mt-0.5">
              {result.rank}º/{result.totalRacers}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#090d16] border border-slate-800">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">DERRIBOS</div>
            <div className="font-display text-2xl font-bold text-orange-400 tabular-nums mt-0.5">
              {result.takedowns}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#090d16] border border-slate-800">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">TIEMPO</div>
            <div className="font-mono-code text-lg font-bold text-white tabular-nums mt-1">
              {formatRaceClock(result.raceTime)}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-800 pt-3 text-xs text-slate-300">
          <div className="flex items-center justify-between gap-2">
            <span>
              Mejor Vuelta:{' '}
              <strong className="font-mono-code text-cyan-300">
                {result.bestLapTime !== null ? formatRaceClock(result.bestLapTime) : '--:--.-'}
              </strong>
            </span>
            <span className="flex items-center gap-1 text-amber-300 font-mono-code font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              {(result.styleScore ?? 0).toLocaleString('es-MX')} PTS
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Mini-Turbos: <strong className="text-slate-200">{result.miniTurbos}</strong></span>
            <span>Trucos 360°: <strong className="text-purple-300">{result.airTricks ?? 0}</strong></span>
            <span>Roces: <strong className="text-slate-200">{result.nearMisses}</strong></span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Repetir</span>
            </button>

            <button
              type="button"
              onClick={onNextTrack}
              className="py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Siguiente Circuito</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenCodeStudio}
              className="py-2.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/15 font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Code2 className="w-4 h-4" />
              <span>Ver Motor C#</span>
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="py-2.5 rounded-lg border border-slate-700 text-slate-200 hover:border-slate-500 font-display font-bold text-xs cursor-pointer"
            >
              Menú Principal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
