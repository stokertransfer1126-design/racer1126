import { Code2, Film, HardDrive, Play, Trophy } from 'lucide-react';
import { getPilotSpec, PILOT_ROSTER } from '../engine/pilotAnimationLogic';
import { getPilotPortrait } from '../engine/pilotPortraits';
import { CareerProfile, formatRaceClock, MedalTier } from '../engine/progression';
import { getTrackList } from '../engine/trackMath';
import { TrackId } from '../engine/types';
import { getVehicleSpecForPilot } from '../engine/vehicleCatalog';
import { PilotSpriteAvatar } from './PilotSpriteAvatar';

interface TitleScreenProps {
  selectedTrack: TrackId;
  selectedPilot: string;
  career: CareerProfile;
  onSelectTrack: (track: TrackId) => void;
  onSelectPilot: (pilotId: string) => void;
  onStartRace: () => void;
  onOpenCodeStudio: () => void;
  onOpenPilotFrames: () => void;
  onOpenDriveFrames: () => void;
  codeStudioOpen: boolean;
}

const MEDAL_LABEL: Record<MedalTier, { text: string; color: string }> = {
  gold: { text: 'ORO', color: 'text-amber-300' },
  silver: { text: 'PLATA', color: 'text-slate-200' },
  bronze: { text: 'BRONCE', color: 'text-orange-300' },
  none: { text: '', color: '' },
};

const TRACKS = getTrackList();

function StatSegments({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'amber' | 'cyan' | 'orange';
}) {
  const filledColor =
    tone === 'amber'
      ? 'bg-amber-400'
      : tone === 'cyan'
        ? 'bg-cyan-400'
        : 'bg-orange-400';

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[8.5px] font-mono-code font-semibold tracking-wider text-slate-400 leading-none">
        <span>{label}</span>
        <span className="text-slate-300 tabular-nums">{value}/5</span>
      </div>
      <div className="grid grid-cols-5 gap-0.5">
        {[1, 2, 3, 4, 5].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-[1px] ${step <= value ? filledColor : 'bg-white/10'}`}
          />
        ))}
      </div>
    </div>
  );
}

export function TitleScreen({
  selectedTrack,
  selectedPilot,
  career,
  onSelectTrack,
  onSelectPilot,
  onStartRace,
  onOpenCodeStudio,
  onOpenPilotFrames,
  onOpenDriveFrames,
  codeStudioOpen,
}: TitleScreenProps) {
  if (codeStudioOpen) return null;

  const activePilot = getPilotSpec(selectedPilot);
  const activePortrait = getPilotPortrait(activePilot.id);
  const activeVehicle = getVehicleSpecForPilot(activePilot.id);
  const totalMedals = Object.values(career.records).filter((t) => t.medal !== 'none').length;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex items-end sm:items-center justify-start p-3 sm:p-4 lg:p-5">
      <div className="pointer-events-auto w-full max-w-[318px] sm:max-w-[328px] rounded-xl bg-[#090d15]/88 backdrop-blur-md border border-white/12 p-3.5 shadow-2xl flex flex-col gap-2.5 max-h-[calc(100vh-1.5rem)] overflow-y-auto">
        {/* Compact Brand Lockup */}
        <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-white/10">
          <div>
            <div className="font-mono-code text-[9px] tracking-[0.18em] text-amber-400/90 uppercase">
              LEGENDS OF PRISON · C#
            </div>
            <h1 className="font-display text-2xl font-bold italic tracking-tight text-white leading-none mt-0.5">
              APEX BURNOUT
            </h1>
          </div>
          {(career.totalWins > 0 || totalMedals > 0) && (
            <div className="flex items-center gap-1 text-[10px] font-mono-code text-amber-300 shrink-0 tabular-nums">
              <Trophy className="w-3 h-3" />
              <span>
                {totalMedals}/3 · {career.totalWins}V
              </span>
            </div>
          )}
        </div>

        {/* Realistic Legends of Prison Pilot Grid */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[9.5px] font-mono-code">
            <span className="tracking-wider text-slate-400 uppercase">PILOTO DE FUGA</span>
            <span className="text-amber-300 truncate max-w-[175px]">
              {activePortrait.inmateCode} · {activePortrait.callsign}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {PILOT_ROSTER.map((pilot) => {
              const active = pilot.id === selectedPilot;
              const portrait = getPilotPortrait(pilot.id);
              return (
                <button
                  key={pilot.id}
                  type="button"
                  data-testid={`pilot-btn-${pilot.id}`}
                  aria-pressed={active}
                  onClick={() => onSelectPilot(pilot.id)}
                  className={`group relative rounded-lg overflow-hidden border text-left transition-all cursor-pointer focus:outline-none ${
                    active
                      ? 'border-amber-400 ring-1 ring-amber-400/70'
                      : 'border-white/10 hover:border-white/30 opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="relative w-full aspect-[4/3] bg-[#0d121d]">
                    <PilotSpriteAvatar
                      pilotId={pilot.id}
                      animState={active ? 'boost_fist' : 'idle_drive'}
                      size={112}
                      className="w-full! h-full!"
                      ariaLabel={`${pilot.name} (${portrait.inmateCode})`}
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/92 via-black/55 to-transparent pt-4 pb-1 px-1.5">
                      <div
                        className={`font-display text-[10.5px] font-bold leading-none truncate ${
                          active ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {pilot.shortName}
                      </div>
                      <div className="font-mono-code text-[8px] text-slate-300/85 leading-tight truncate mt-0.5">
                        {portrait.inmateCode}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Compact Vehicle & Real 5-Segment Stats Readout */}
          <div className="rounded-lg bg-white/[0.03] border border-white/8 px-2.5 py-2 flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-xs font-bold text-white truncate">
                {activePilot.name}
              </span>
              <span
                className="font-mono-code text-[10px] font-semibold text-cyan-300 truncate"
                data-testid="active-vehicle-model"
              >
                {activeVehicle.modelName}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <StatSegments label="VEL" value={activePilot.statSpeed} tone="amber" />
              <StatSegments label="DRIFT" value={activePilot.statDrift} tone="cyan" />
              <StatSegments label="PESO" value={activePilot.statWeight} tone="orange" />
            </div>
          </div>
        </div>

        {/* Ultra-Compact Circuit Selector */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9.5px] font-mono-code text-slate-400">
            <span className="tracking-wider uppercase">CIRCUITO</span>
            <span>3 VUELTAS</span>
          </div>
          <div className="flex flex-col gap-1">
            {TRACKS.map((track) => {
              const active = track.id === selectedTrack;
              const rec = career.records[track.id];
              const medal = rec ? MEDAL_LABEL[rec.medal] : MEDAL_LABEL.none;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-400/80 bg-amber-500/12 text-white'
                      : 'border-white/8 bg-white/[0.02] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span className="font-display text-xs font-bold tracking-wide truncate">
                    {track.name}
                  </span>
                  <span className="font-mono-code text-[10px] shrink-0 tabular-nums flex items-center gap-1.5">
                    {medal.text && <span className={`font-bold ${medal.color}`}>{medal.text}</span>}
                    {rec?.bestTime !== null && rec?.bestTime !== undefined ? (
                      <span className="text-slate-300">{formatRaceClock(rec.bestTime)}</span>
                    ) : (
                      <span className={active ? 'text-amber-300/90' : 'text-slate-500'}>
                        {active ? 'ACTIVO' : '—'}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA + Compact Studio Dock */}
        <div className="flex flex-col gap-1.5 pt-0.5">
          <button
            type="button"
            data-start="true"
            onClick={onStartRace}
            className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-display font-bold text-sm tracking-wider uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-amber-500/15"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Iniciar Carrera</span>
          </button>

          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={onOpenDriveFrames}
              className="py-1.5 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 font-display font-semibold text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Drive</span>
            </button>
            <button
              type="button"
              onClick={onOpenPilotFrames}
              className="py-1.5 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 font-display font-semibold text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Film className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Frames</span>
            </button>
            <button
              type="button"
              onClick={onOpenCodeStudio}
              className="py-1.5 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-200 font-display font-semibold text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span>C#</span>
            </button>
          </div>

          <div className="text-center font-mono-code text-[9px] text-slate-400 pt-0.5">
            WASD · Shift Drift · Esp Nitro · E Ítem · C Cám
          </div>
        </div>
      </div>
    </div>
  );
}
