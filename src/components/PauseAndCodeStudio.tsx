import { useEffect, useMemo, useState } from 'react';
import { Camera, Check, Code2, Copy, Download, Gamepad2, Gauge, HardDrive, Play, RotateCcw, Sliders, Sparkles, Tv, X } from 'lucide-react';
import { buildUnifiedCSharpBundle, generateCSharpEngineFiles } from '../csharp/engineFiles';
import { CAMERA_MODES, CameraMode } from '../engine/cameraAndControls';
import { DEFAULT_ENGINE_TUNING, EngineTuning } from '../engine/types';
import { DriveFramesStudio } from './DriveFramesStudio';
import { PilotFramesStudio } from './PilotFramesStudio';

export type StudioTab = 'code' | 'tuning' | 'pilots' | 'drive';

interface PauseAndCodeStudioProps {
  initialTab: StudioTab;
  fromTitle: boolean;
  tuning: EngineTuning;
  autoGas: boolean;
  showProGamepad: boolean;
  autoCinematicCorners: boolean;
  cameraMode: CameraMode;
  onToggleAutoGas: () => void;
  onToggleProGamepad: () => void;
  onToggleAutoCinematic: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onUpdateTuning: (next: EngineTuning) => void;
  onClose: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

const CSHARP_KEYWORDS = new Set([
  'using',
  'namespace',
  'public',
  'private',
  'sealed',
  'readonly',
  'class',
  'struct',
  'enum',
  'void',
  'float',
  'int',
  'double',
  'bool',
  'string',
  'return',
  'if',
  'else',
  'for',
  'foreach',
  'in',
  'switch',
  'case',
  'break',
  'continue',
  'new',
  'get',
  'set',
  'init',
  'true',
  'false',
  'null',
  'var',
  'static',
  'event',
]);

function renderHighlightedCSharpLine(line: string, lineIdx: number) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('///')) {
    return (
      <span key={lineIdx} className="text-emerald-400/85">
        {line}
      </span>
    );
  }

  const tokens = line.split(/(\s+|[{}()[\];,.<>?:+-=*\/!]|"[^"]*")/g).filter(Boolean);
  return (
    <span key={lineIdx}>
      {tokens.map((tok, i) => {
        if (tok.startsWith('"') && tok.endsWith('"')) {
          return (
            <span key={i} className="text-amber-300">
              {tok}
            </span>
          );
        }
        if (CSHARP_KEYWORDS.has(tok)) {
          return (
            <span key={i} className="text-sky-400 font-medium">
              {tok}
            </span>
          );
        }
        if (/^[0-9]+(\.[0-9]+)?f?$/.test(tok)) {
          return (
            <span key={i} className="text-orange-300">
              {tok}
            </span>
          );
        }
        if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
          return (
            <span key={i} className="text-cyan-200">
              {tok}
            </span>
          );
        }
        return (
          <span key={i} className="text-slate-200">
            {tok}
          </span>
        );
      })}
    </span>
  );
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PauseAndCodeStudio({
  initialTab,
  fromTitle,
  tuning,
  autoGas,
  showProGamepad,
  autoCinematicCorners,
  cameraMode,
  onToggleAutoGas,
  onToggleProGamepad,
  onToggleAutoCinematic,
  onSelectCameraMode,
  onUpdateTuning,
  onClose,
  onRestart,
  onReturnTitle,
}: PauseAndCodeStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);
  const files = useMemo(() => generateCSharpEngineFiles(tuning), [tuning]);
  const [selectedFileId, setSelectedFileId] = useState<string>(files[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const selectedFile = files.find((f) => f.id === selectedFileId) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.code);
      setCopiedId(selectedFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadFile = () => {
    downloadTextFile(selectedFile.fileName, selectedFile.code);
  };

  const handleDownloadAll = () => {
    downloadTextFile('ApexBurnoutKart_Engine_CSharp.cs', buildUnifiedCSharpBundle(tuning));
  };

  const setField = <K extends keyof EngineTuning>(key: K, value: EngineTuning[K]) => {
    onUpdateTuning({ ...tuning, [key]: value });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(6, 9, 16, 0.86)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Pausa y Estudio del Motor C#"
    >
      <div className="w-full max-w-5xl max-h-[90vh] bg-[#0d121d] border border-slate-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 py-3 border-b border-slate-800 bg-[#090d16]">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('drive')}
              data-testid="tab-drive-frames"
              className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-display font-bold flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'drive'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>Google Drive</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pilots')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-display font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'pilots'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Frames Pilotos</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-display font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'code'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="w-4 h-4" />
              <span>Motor C# ({files.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tuning')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-display font-bold flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'tuning'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>{fromTitle ? 'Ajustes Físicos' : 'Pausa y Física'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!fromTitle && (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Reanudar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel"
              className="w-9 h-9 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TAB: GOOGLE DRIVE GAME VERSIONS & FRAMES STUDIO */}
        {activeTab === 'drive' ? (
          <DriveFramesStudio />
        ) : activeTab === 'pilots' ? (
          <PilotFramesStudio onOpenDriveStudio={() => setActiveTab('drive')} />
        ) : activeTab === 'code' ? (
          <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            {/* File Explorer List */}
            <aside className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-800 bg-[#0a0f1a] p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto">
              {files.map((file) => {
                const active = file.id === selectedFile.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors shrink-0 md:shrink cursor-pointer ${
                      active
                        ? 'bg-slate-800/90 border-amber-400/70 text-white'
                        : 'bg-transparent border-transparent text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-mono-code text-xs font-semibold truncate">
                      {file.fileName}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {file.category} · {file.title}
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Code Viewer Area */}
            <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0b101b]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-[#0d1321]">
                <div className="min-w-0">
                  <div className="font-mono-code text-sm font-semibold text-amber-300 truncate">
                    {selectedFile.fileName}
                  </div>
                  <div className="text-xs text-slate-400 truncate">{selectedFile.summary}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {copiedId === selectedFile.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar .cs</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadFile}
                    className="px-3 py-1.5 rounded-md border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar .cs</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadAll}
                    className="px-3 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Todo (.cs)</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto code-scroll p-4 font-mono-code text-xs leading-6">
                <pre className="m-0">
                  <code data-testid="csharp-code-viewer">
                    {selectedFile.code.split('\n').map((line, idx) => (
                      <div key={idx} className="flex gap-4 hover:bg-white/[0.03] px-1 rounded">
                        <span className="w-7 text-right text-slate-600 select-none shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="whitespace-pre">{renderHighlightedCSharpLine(line, idx)}</span>
                      </div>
                    ))}
                  </code>
                </pre>
              </div>
            </div>
          </div>
        ) : (
          /* TAB 2: PAUSE ACTIONS & LIVE PHYSICS SLIDERS SYNCED WITH C# */
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 flex flex-col gap-5">
            {/* Quick Controls & Direct 5-Camera Selector */}
            <div className="p-4 rounded-xl bg-[#090d16] border border-slate-800 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-display font-bold tracking-wider text-slate-300">
                  <Camera className="w-4 h-4 text-cyan-400" />
                  <span>CÁMARA Y MANDO DE CONDUCCIÓN</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleAutoGas}
                    className={`px-3 py-1.5 rounded-md border text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      autoGas
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>Auto-Gas: {autoGas ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAutoCinematic}
                    className={`px-3 py-1.5 rounded-md border text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      autoCinematicCorners
                        ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5" />
                    <span>TV Curvas: {autoCinematicCorners ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleProGamepad}
                    className={`px-3 py-1.5 rounded-md border text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showProGamepad
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>Mando Pro: {showProGamepad ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {CAMERA_MODES.map((cam) => {
                  const active = cam.id === cameraMode;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onSelectCameraMode(cam.id)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-display font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {cam.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Ajustes Físicos en Vivo (Sincronizados con EngineTuningConfig.cs)
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Cada cambio ajusta la simulación 3D al instante y actualiza los valores reales en el código C#.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onUpdateTuning({ ...DEFAULT_ENGINE_TUNING })}
                className="px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Valores por Defecto</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Velocidad Base (MaxBaseSpeed)</span>
                  <span className="font-mono-code text-amber-400 tabular-nums">
                    {tuning.maxBaseSpeed.toFixed(0)} m/s ({Math.round(tuning.maxBaseSpeed * 3.6)} km/h)
                  </span>
                </div>
                <input
                  type="range"
                  min={42}
                  max={78}
                  step={1}
                  value={tuning.maxBaseSpeed}
                  onChange={(e) => setField('maxBaseSpeed', Number(e.target.value))}
                  className="accent-amber-500"
                />
              </label>

              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Multiplicador Nitro Burnout</span>
                  <span className="font-mono-code text-cyan-400 tabular-nums">
                    x{tuning.nitroSpeedMultiplier.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={1.15}
                  max={1.75}
                  step={0.05}
                  value={tuning.nitroSpeedMultiplier}
                  onChange={(e) => setField('nitroSpeedMultiplier', Number(e.target.value))}
                  className="accent-cyan-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Impulso Mini-Turbo (Mario Kart)</span>
                  <span className="font-mono-code text-purple-300 tabular-nums">
                    +{tuning.miniTurboBonus.toFixed(0)} m/s
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={1}
                  value={tuning.miniTurboBonus}
                  onChange={(e) => setField('miniTurboBonus', Number(e.target.value))}
                  className="accent-purple-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Umbral Derribo (TakedownImpulse)</span>
                  <span className="font-mono-code text-orange-400 tabular-nums">
                    {tuning.takedownImpulseThreshold.toFixed(1)} N·s
                  </span>
                </div>
                <input
                  type="range"
                  min={9}
                  max={22}
                  step={0.5}
                  value={tuning.takedownImpulseThreshold}
                  onChange={(e) => setField('takedownImpulseThreshold', Number(e.target.value))}
                  className="accent-orange-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Agarre en Derrape (DriftGripFactor)</span>
                  <span className="font-mono-code text-amber-300 tabular-nums">
                    {tuning.driftGripFactor.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.6}
                  step={0.05}
                  value={tuning.driftGripFactor}
                  onChange={(e) => setField('driftGripFactor', Number(e.target.value))}
                  className="accent-amber-500"
                />
              </label>

              <label className="flex flex-col gap-1.5 p-3.5 rounded-lg bg-[#090d16] border border-slate-800">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-slate-200">Agresividad de IA (AiAggression)</span>
                  <span className="font-mono-code text-rose-400 tabular-nums">
                    {tuning.aiAggression.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.4}
                  step={0.05}
                  value={tuning.aiAggression}
                  onChange={(e) => setField('aiAggression', Number(e.target.value))}
                  className="accent-rose-400"
                />
              </label>
            </div>

            {!fromTitle && (
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer"
                >
                  Reanudar Carrera
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 font-display font-bold text-sm cursor-pointer"
                >
                  Reiniciar Carrera
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 font-display font-bold text-sm cursor-pointer"
                >
                  Cambiar Circuito
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
