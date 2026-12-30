import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { PauseAndCodeStudio, StudioTab } from './components/PauseAndCodeStudio';
import { RaceFinishModal } from './components/RaceFinishModal';
import { TitleScreen } from './components/TitleScreen';
import { CameraTelemetry, RacingViewportController } from './engine/RacingViewport';
import { CameraMode } from './engine/cameraAndControls';
import {
  CareerProfile,
  getNextTrackId,
  loadCareerProfile,
  MedalTier,
  recordRaceInProfile,
  saveCareerProfile,
} from './engine/progression';
import {
  DEFAULT_ENGINE_TUNING,
  EngineTuning,
  GamePhase,
  HudSnapshot,
  InputState,
  RaceResult,
  TrackId,
} from './engine/types';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  gear: 1,
  rpm: 0.2,
  rank: 1,
  totalRacers: 6,
  lap: 1,
  totalLaps: 3,
  nitro: 60,
  nitroMax: 100,
  boostLevel: 1,
  isBoosting: false,
  isDrafting: false,
  isOncoming: false,
  aftertouchActive: false,
  driftTier: 0,
  driftProgress: 0,
  heldItem: 'none',
  itemRouletteActive: false,
  roulettePreviewItem: 'none',
  shieldActive: false,
  overdriveActive: false,
  takedowns: 0,
  nearMissCount: 0,
  miniTurbos: 0,
  airTricksCount: 0,
  airborne: false,
  airTrickReady: false,
  comboCount: 0,
  comboTimerPct: 0,
  styleScore: 0,
  countdown: 0,
  countdownRevPct: 0,
  rocketStartResult: 'none',
  incomingShellWarning: false,
  closestRivalDeltaM: null,
  raceTime: 0,
  statusTag: '',
  statusTone: 'nitro',
  wrecking: false,
  pilotId: 'player',
  pilotAnimState: 'idle_drive',
  kartsMinimap: [],
};

const INITIAL_CAMERA: CameraTelemetry = {
  mode: 'mario_far',
  label: 'Mario Kart (Amplia)',
  shortLabel: 'MK AMPLIA',
  spectatingRivalName: null,
  spectatingRivalRank: null,
  rearview: false,
  autoCinematicCorners: true,
  cinematicActive: false,
  cinematicShotLabel: null,
  cinematicCornerNumber: null,
  cinematicIsAutoCorner: false,
};

function detectDefaultProGamepad(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 900 || window.matchMedia?.('(pointer: coarse)').matches === true;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<RacingViewportController | null>(null);

  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [selectedTrack, setSelectedTrack] = useState<TrackId>('calzada-olimpica');
  const [selectedPilot, setSelectedPilot] = useState<string>('player');
  const [tuning, setTuning] = useState<EngineTuning>(DEFAULT_ENGINE_TUNING);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [cameraTelemetry, setCameraTelemetry] = useState<CameraTelemetry>(INITIAL_CAMERA);
  const [minimapPoints, setMinimapPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [muted, setMuted] = useState(false);
  const [showProGamepad, setShowProGamepad] = useState<boolean>(detectDefaultProGamepad);
  const [autoGas, setAutoGas] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('code');
  const [raceResult, setRaceResult] = useState<RaceResult | null>(null);
  const [career, setCareer] = useState<CareerProfile>(() => loadCareerProfile());
  const [lastRaceMeta, setLastRaceMeta] = useState<{
    isNewBestTime: boolean;
    earnedMedal: MedalTier;
  }>({ isNewBestTime: false, earnedMedal: 'none' });

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  // Auto-enable Pro Gamepad if viewport resizes into mobile/tablet range
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 640) {
        setShowProGamepad(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Mirror game state machine directly onto document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  const handleTogglePause = useCallback(() => {
    setPhase((curr) => {
      if (curr === 'playing') {
        setStudioTab('tuning');
        setStudioOpen(true);
        controllerRef.current?.setPhase('paused');
        return 'paused';
      }
      if (curr === 'paused') {
        setStudioOpen(false);
        controllerRef.current?.setPhase('playing');
        return 'playing';
      }
      return curr;
    });
  }, []);

  // Mount WebGLRenderer & Three.js Racing Scene ONCE so React HUD updates never tear down canvas
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const controller = new RacingViewportController(el, 'calzada-olimpica', DEFAULT_ENGINE_TUNING, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRaceFinish: (result) => {
        setCareer((prev) => {
          const updated = recordRaceInProfile(prev, result.trackId, result);
          saveCareerProfile(updated.profile);
          setLastRaceMeta({
            isNewBestTime: updated.isNewBestTime,
            earnedMedal: updated.earnedMedal,
          });
          return updated.profile;
        });
        setRaceResult(result);
        setPhase('gameover');
      },
      onTogglePause: () => handleTogglePause(),
      onCameraChange: (telemetry) => setCameraTelemetry(telemetry),
    });

    controllerRef.current = controller;
    setMinimapPoints(controller.getTrackMinimapPoints());

    if (autostart) {
      controller.setPhase('playing', true);
    }

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [autostart, handleTogglePause]);

  const handleSelectTrack = useCallback((trackId: TrackId) => {
    setSelectedTrack(trackId);
    const ctrl = controllerRef.current;
    if (ctrl) {
      ctrl.setTrack(trackId);
      setMinimapPoints(ctrl.getTrackMinimapPoints());
    }
  }, []);

  const handleSelectPilot = useCallback((pilotId: string) => {
    setSelectedPilot(pilotId);
    controllerRef.current?.setPlayerPilot(pilotId);
  }, []);

  const handleStartRace = useCallback(() => {
    setStudioOpen(false);
    setRaceResult(null);
    document.body.dataset.state = 'playing';
    setPhase('playing');
    controllerRef.current?.setPhase('playing', false);
  }, []);

  const handleRestartRace = useCallback(() => {
    setStudioOpen(false);
    setRaceResult(null);
    document.body.dataset.state = 'playing';
    setPhase('playing');
    controllerRef.current?.setPhase('playing', false);
    controllerRef.current?.resetRace(true);
  }, []);

  const handleReturnTitle = useCallback(() => {
    setStudioOpen(false);
    setRaceResult(null);
    document.body.dataset.state = 'title';
    setPhase('title');
    controllerRef.current?.setPhase('title');
  }, []);

  const handleNextTrack = useCallback(() => {
    const nextTrack = getNextTrackId(selectedTrack);
    setSelectedTrack(nextTrack);
    setStudioOpen(false);
    setRaceResult(null);
    const ctrl = controllerRef.current;
    if (ctrl) {
      ctrl.setTrack(nextTrack);
      setMinimapPoints(ctrl.getTrackMinimapPoints());
      ctrl.setPhase('playing');
    }
    document.body.dataset.state = 'playing';
    setPhase('playing');
  }, [selectedTrack]);

  const handleOpenStudio = useCallback((tab: StudioTab) => {
    setStudioTab(tab);
    setStudioOpen(true);
    if (phaseRef.current === 'playing') {
      setPhase('paused');
      controllerRef.current?.setPhase('paused');
    }
  }, []);

  const handleCloseStudio = useCallback(() => {
    setStudioOpen(false);
    if (phaseRef.current === 'paused') {
      setPhase('playing');
      controllerRef.current?.setPhase('playing');
    }
  }, []);

  const handleUpdateTuning = useCallback((next: EngineTuning) => {
    setTuning(next);
    controllerRef.current?.updateTuning(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = controllerRef.current?.toggleMute() ?? false;
    setMuted(next);
  }, []);

  const handleToggleProGamepad = useCallback(() => {
    setShowProGamepad((prev) => !prev);
  }, []);

  const handleToggleAutoGas = useCallback(() => {
    setAutoGas((prev) => {
      const next = !prev;
      controllerRef.current?.setAutoGas(next);
      return next;
    });
  }, []);

  const handleCycleCamera = useCallback(() => {
    controllerRef.current?.cycleCameraMode();
  }, []);

  const handleSelectCameraMode = useCallback((mode: CameraMode) => {
    controllerRef.current?.setCameraMode(mode);
  }, []);

  const handleCycleRivalCamera = useCallback(() => {
    controllerRef.current?.cycleRivalCameraTarget();
  }, []);

  const handleRearview = useCallback((active: boolean) => {
    controllerRef.current?.setRearview(active);
  }, []);

  const handleToggleAutoCinematic = useCallback(() => {
    controllerRef.current?.toggleAutoCinematicCorners();
  }, []);

  const handleAnalogSteer = useCallback((axis: number) => {
    controllerRef.current?.setAnalogSteer(axis);
  }, []);

  const handleTouchControl = useCallback((control: keyof InputState, active: boolean) => {
    controllerRef.current?.setTouchControl(control, active);
  }, []);

  const handleUseItem = useCallback(() => {
    controllerRef.current?.setTouchControl('useItem', true);
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0e14]">
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        className="fixed inset-0 z-0"
        data-testid="webgl-viewport"
        aria-label="Simulador 3D de carreras Apex Burnout Kart"
      />

      {/* Title Screen over Live 3D Camera Tour */}
      {phase === 'title' && (
        <TitleScreen
          selectedTrack={selectedTrack}
          selectedPilot={selectedPilot}
          career={career}
          onSelectTrack={handleSelectTrack}
          onSelectPilot={handleSelectPilot}
          onStartRace={handleStartRace}
          onOpenCodeStudio={() => handleOpenStudio('code')}
          onOpenPilotFrames={() => handleOpenStudio('pilots')}
          onOpenDriveFrames={() => handleOpenStudio('drive')}
          codeStudioOpen={studioOpen}
        />
      )}

      {/* Perimeter Playing HUD (unobstructed playfield) */}
      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          cameraTelemetry={cameraTelemetry}
          minimapPoints={minimapPoints}
          muted={muted}
          showProGamepad={showProGamepad}
          autoGas={autoGas}
          onToggleMute={handleToggleMute}
          onToggleProGamepad={handleToggleProGamepad}
          onToggleAutoGas={handleToggleAutoGas}
          onCycleCamera={handleCycleCamera}
          onCycleRivalCamera={handleCycleRivalCamera}
          onToggleAutoCinematic={handleToggleAutoCinematic}
          onRearview={handleRearview}
          onOpenPause={() => handleOpenStudio('tuning')}
          onOpenCodeStudio={() => handleOpenStudio('code')}
          onRestart={handleRestartRace}
          onUseItem={handleUseItem}
          onAnalogSteer={handleAnalogSteer}
          onTouchControl={handleTouchControl}
        />
      )}

      {/* Pause & C# Source Code Studio Modal */}
      {studioOpen && (
        <PauseAndCodeStudio
          initialTab={studioTab}
          fromTitle={phase === 'title'}
          tuning={tuning}
          autoGas={autoGas}
          showProGamepad={showProGamepad}
          autoCinematicCorners={cameraTelemetry.autoCinematicCorners}
          cameraMode={cameraTelemetry.mode}
          onToggleAutoGas={handleToggleAutoGas}
          onToggleProGamepad={handleToggleProGamepad}
          onToggleAutoCinematic={handleToggleAutoCinematic}
          onSelectCameraMode={handleSelectCameraMode}
          onUpdateTuning={handleUpdateTuning}
          onClose={handleCloseStudio}
          onRestart={handleRestartRace}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Race Finish / Podium Modal */}
      {phase === 'gameover' && raceResult && !studioOpen && (
        <RaceFinishModal
          result={raceResult}
          isNewBestTime={lastRaceMeta.isNewBestTime}
          earnedMedal={lastRaceMeta.earnedMedal}
          onPlayAgain={handleRestartRace}
          onNextTrack={handleNextTrack}
          onReturnTitle={handleReturnTitle}
          onOpenCodeStudio={() => handleOpenStudio('code')}
        />
      )}
    </main>
  );
}
