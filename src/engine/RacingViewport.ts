import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  createSimulation,
  extractHudSnapshot,
  extractRaceResult,
  stepSimulation,
} from './hybridPhysics';
import {
  buildTrackWorld,
  createKartRig,
  createMineRig,
  createProjectileRig,
  createTrafficRig,
  KartRig,
  PetalParticle,
} from './sceneBuilders';
import { RacingSoundEngine } from './soundEngine';
import { getVehicleSpecForPilot } from './vehicleCatalog';
import { createTrackTextures } from './textures';
import { sampleTrackAt } from './trackMath';
import {
  buildCarDecalCanvas,
  getCarOverride,
  subscribeCustomFrames,
} from './customFramesStore';
import {
  CameraMode,
  computeAnalogStickResponse,
  getCameraModeMeta,
  getNextCameraMode,
  getNextRivalIndex,
} from './cameraAndControls';
import {
  EngineTuning,
  GamePhase,
  HudSnapshot,
  InputState,
  RaceResult,
  SimulationState,
  TrackId,
} from './types';
import { RacingVfxParticleSystem } from './vfxParticles';
import {
  CinematicDirectorState,
  createCinematicDirectorState,
  detectTightCorners,
  stepCinematicDirector,
  TightCornerZone,
} from './cinematicCameraDirector';
import {
  createShockwaveShaderMaterial,
  getSharedShockwaveGeometry,
  resolveDriftSparkColor,
  resolveHeatDistortionVisuals,
  resolveTurboFlameVisuals,
  resolveUnderglowVisuals,
} from './vfxShaders';
import {
  applyVehicleDeformation,
  buildDamageImpact,
  resetVehicleDeformation,
  resolveContinuousDamageVfx,
} from './collisionDamage';

interface ShardSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  color: THREE.Color;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export interface CameraTelemetry {
  mode: CameraMode;
  label: string;
  shortLabel: string;
  spectatingRivalName: string | null;
  spectatingRivalRank: number | null;
  rearview: boolean;
  autoCinematicCorners: boolean;
  cinematicActive: boolean;
  cinematicShotLabel: string | null;
  cinematicCornerNumber: number | null;
  cinematicIsAutoCorner: boolean;
}

export interface RacingViewportCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onRaceFinish: (result: RaceResult) => void;
  onTogglePause: () => void;
  onCameraChange?: (telemetry: CameraTelemetry) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RacingViewportController {
  private container: HTMLElement;
  private callbacks: RacingViewportCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sound = new RacingSoundEngine();

  private sim: SimulationState;
  private phase: GamePhase = 'title';
  private trackId: TrackId = 'calzada-olimpica';
  private playerPilotId = 'player';
  private tuning: EngineTuning;

  private worldGroup: THREE.Group | null = null;
  private itemBoxMeshes: THREE.Mesh[] = [];
  private gantryLightMats: THREE.MeshStandardMaterial[] = [];
  private animatedTrain: THREE.Group | null = null;
  private petalsMesh: THREE.InstancedMesh | null = null;
  private petalsData: PetalParticle[] = [];
  private groundTexture: THREE.CanvasTexture | null = null;
  private kartRigs = new Map<string, KartRig>();
  private trafficRigs = new Map<string, THREE.Group>();
  private projectileMeshes = new Map<string, THREE.Object3D>();
  private hazardMeshes = new Map<string, THREE.Object3D>();

  // Zero-GC GPU-simulated drift sparks, turbo plasma & volumetric tire smoke engine
  private vfxParticles: RacingVfxParticleSystem;
  private prevKartBoostState = new Map<string, boolean>();
  private prevKartShiftState = new Map<string, boolean>();

  // Real Screen-Space Exhaust Heat-Distortion Overlay Pass (FramebufferTexture blit, zero extra world renders)
  private readonly heatScene = new THREE.Scene();
  private heatBgTexture: THREE.FramebufferTexture | null = null;
  private anyHeatPlumeActive = false;
  private readonly _drawBufSize = new THREE.Vector2();
  private readonly _nozzleWorld = new THREE.Vector3();
  private readonly _impactWorld = new THREE.Vector3();
  private readonly _impactCenterWorld = new THREE.Vector3();
  private readonly _impactDirWorld = new THREE.Vector3();
  private readonly _smokeOriginWorld = new THREE.Vector3();

  // Pooled 3D Crystal Shatter Shards + Expanding Chromatic Shockwave Rings
  private readonly MAX_SHARDS = 120;
  private shards: ShardSlot[] = [];
  private shardCursor = 0;
  private shardInstMesh: THREE.InstancedMesh;
  private shockwaves: ShockwaveSlot[] = [];

  // Pooled 3D Banked Asphalt Tire Skid-Marks (zero-GC ring buffer)
  private readonly MAX_SKIDS = 240;
  private skidCursor = 0;
  private skidInstMesh: THREE.InstancedMesh;
  private skidStampAccum = 0;

  private readonly _dummy = new THREE.Object3D();
  private readonly _camDesired = new THREE.Vector3();
  private readonly _camLook = new THREE.Vector3();
  private readonly _camCurrentLook = new THREE.Vector3();
  private readonly _tvDesired = new THREE.Vector3();
  private readonly _tvLook = new THREE.Vector3();
  private readonly _colorTmp = new THREE.Color();
  private readonly _basisMat = new THREE.Matrix4();
  private readonly _basisX = new THREE.Vector3();
  private readonly _basisY = new THREE.Vector3();
  private readonly _basisZ = new THREE.Vector3();
  private readonly _localQuat = new THREE.Quaternion();
  private readonly _localEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Key, Analog Virtual Gamepad & Hardware Gamepad input state
  private keys = new Set<string>();
  private touchInput: Partial<InputState> = {};
  private analogSteer = 0;
  private autoGas = false;
  private itemEdgePending = false;
  private prevGamepadItemBtn = false;
  private prevGamepadCamBtn = false;

  // Multi-Camera Director (Mario Kart Far, Burnout Close, Helicopter, Rival Cam, Pack Battle, TV Replay + Auto Tight-Corner TV Shots)
  private cameraMode: CameraMode = 'mario_far';
  private rivalCamIndex = 1;
  private rearviewHeld = false;
  private autoCinematicCorners = true;
  private tightCorners: TightCornerZone[] = [];
  private cinematicState: CinematicDirectorState = createCinematicDirectorState();
  private activeCinematicActive = false;
  private activeCinematicLabel: string | null = null;
  private activeCinematicCornerNumber: number | null = null;
  private activeCinematicIsAutoCorner = false;

  // Loop state
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private hudThrottleAccum = 0;
  private attractOrbitT = 0;

  private resizeObserver: ResizeObserver;
  private dirLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private contactShadowMap: THREE.CanvasTexture | null = null;
  private underglowMap: THREE.CanvasTexture | null = null;
  private worldAnimTime = 0;
  private cameraBankRoll = 0;
  private customCarTexture: THREE.CanvasTexture | null = null;
  private unsubscribeCustomFrames: (() => void) | null = null;

  constructor(
    container: HTMLElement,
    initialTrack: TrackId,
    initialTuning: EngineTuning,
    callbacks: RacingViewportCallbacks,
  ) {
    this.container = container;
    this.trackId = initialTrack;
    this.tuning = { ...initialTuning };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Mandatory studio environment reflection via RoomEnvironment on EVERY device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.3, 1200);

    // Warm key directional light + cool hemisphere sky/ground contrast
    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.dirLight.position.set(110, 160, 80);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 420;
    const d = 140;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight);

    this.hemiLight = new THREE.HemisphereLight(0x9bd7ff, 0x2c3547, 1.05);
    this.scene.add(this.hemiLight);

    // Zero-GC GPU-simulated Spark/Turbo Plasma/Vortex Embers & Volumetric Drift Tire Smoke pools
    this.vfxParticles = new RacingVfxParticleSystem(
      this.scene,
      this.renderer.getPixelRatio(),
      640,
      200,
    );
    this.syncHeatFramebufferTexture();

    // Pooled Prismatic Crystal Shatter Shards (faceted glassy fragments)
    const shardGeo = new THREE.OctahedronGeometry(0.32, 0);
    const shardMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.06,
      metalness: 0.2,
      clearcoat: 1.0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.92,
    });
    this.shardInstMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.MAX_SHARDS);
    this.shardInstMesh.frustumCulled = false;
    for (let i = 0; i < this.MAX_SHARDS; i++) {
      this.shards.push({
        active: false,
        life: 0,
        maxLife: 0.75,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        scale: 0,
        color: new THREE.Color(0x38bdf8),
      });
      this._dummy.position.set(0, -999, 0);
      this._dummy.scale.set(0.0001, 0.0001, 0.0001);
      this._dummy.updateMatrix();
      this.shardInstMesh.setMatrixAt(i, this._dummy.matrix);
      this.shardInstMesh.setColorAt(i, this._colorTmp.setHex(0x38bdf8));
    }
    this.scene.add(this.shardInstMesh);

    // Pooled Analytical GLSL Chromatic Shockwave Rings (2 triangles each!)
    const waveGeo = getSharedShockwaveGeometry();
    for (let i = 0; i < 6; i++) {
      const waveMat = createShockwaveShaderMaterial();
      const mesh = new THREE.Mesh(waveGeo, waveMat);
      mesh.visible = false;
      mesh.renderOrder = 13;
      this.scene.add(mesh);
      this.shockwaves.push({
        active: false,
        life: 0,
        maxLife: 0.44,
        maxScale: 4.8,
        mesh,
        material: waveMat,
      });
    }

    // Pooled 3D Tire Skid-Marks flush on banked asphalt
    const skidGeo = new THREE.PlaneGeometry(0.36, 1.48);
    skidGeo.rotateX(-Math.PI * 0.5);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b1120,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.skidInstMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.MAX_SKIDS);
    this.skidInstMesh.frustumCulled = false;
    this.clearSkidMarks();
    this.scene.add(this.skidInstMesh);

    this.sim = createSimulation(this.trackId, this.tuning);
    this.rebuildWorldAndRigs();
    this.unsubscribeCustomFrames = subscribeCustomFrames(() => {
      this.syncPlayerCarCustomTexture();
    });
    this.emitCameraTelemetry();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Listeners
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Paint immediate frame 0 so mobile/desktop never flash a blank canvas before first rAF/afterDraw
    this.syncMeshesToSim(0);
    this.updateCamera(0);
    this.renderer.render(this.scene, this.camera);

    // Kick off loop
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private rebuildWorldAndRigs(): void {
    if (this.worldGroup) {
      this.scene.remove(this.worldGroup);
      this.worldGroup = null;
    }
    for (const rig of this.kartRigs.values()) {
      rig.flameMat.dispose();
      rig.underglowMat.dispose();
      rig.heatPlumeMat.dispose();
      this.heatScene.remove(rig.heatPlumeGroup);
      this.scene.remove(rig.root);
    }
    this.kartRigs.clear();
    this.prevKartBoostState.clear();
    this.prevKartShiftState.clear();
    for (const tMesh of this.trafficRigs.values()) {
      this.scene.remove(tMesh);
    }
    this.trafficRigs.clear();

    for (const m of this.projectileMeshes.values()) this.scene.remove(m);
    this.projectileMeshes.clear();
    for (const m of this.hazardMeshes.values()) this.scene.remove(m);
    this.hazardMeshes.clear();
    this.clearSkidMarks();
    this.vfxParticles.clear();
    this.tightCorners = detectTightCorners(this.sim.track);
    this.cinematicState = createCinematicDirectorState();
    this.activeCinematicActive = false;
    this.activeCinematicLabel = null;
    this.activeCinematicCornerNumber = null;
    this.activeCinematicIsAutoCorner = false;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const textures = createTrackTextures(this.trackId, maxAniso);
    this.contactShadowMap = textures.contactShadowMap;
    this.underglowMap = textures.underglowMap;

    const built = buildTrackWorld(this.sim.track, textures);
    this.worldGroup = built.worldGroup;
    this.itemBoxMeshes = built.itemBoxMeshes;
    this.gantryLightMats = built.gantryLightMats;
    this.animatedTrain = built.animatedTrain;
    this.petalsMesh = built.petalsMesh;
    this.petalsData = built.petalsData;
    this.groundTexture = built.groundTexture;
    this.scene.add(this.worldGroup);

    this.scene.background = new THREE.Color(built.skyColor);
    this.scene.fog = new THREE.FogExp2(
      built.fogColor,
      this.trackId === 'volcanic-overpass'
        ? 0.0021
        : this.trackId === 'calzada-olimpica'
          ? 0.00125
          : 0.0015,
    );

    // Rich golden-hour Jalisco afternoon lighting vs Volcanic Night vs Coastal
    if (this.trackId === 'volcanic-overpass') {
      this.dirLight.color.setHex(0xffb470);
      this.dirLight.intensity = 1.95;
      this.hemiLight.color.setHex(0x6366f1);
      this.hemiLight.groundColor.setHex(0x2a1410);
      this.hemiLight.intensity = 1.18;
    } else if (this.trackId === 'calzada-olimpica') {
      this.dirLight.color.setHex(0xffe0b2);
      this.dirLight.intensity = 2.45;
      this.dirLight.position.set(140, 120, -160);
      this.hemiLight.color.setHex(0x8ecaff);
      this.hemiLight.groundColor.setHex(0x4a5543);
      this.hemiLight.intensity = 1.2;
    } else {
      this.dirLight.color.setHex(0xfff1d6);
      this.dirLight.intensity = 2.3;
      this.hemiLight.color.setHex(0x9bd7ff);
      this.hemiLight.groundColor.setHex(0x3a4a5e);
      this.hemiLight.intensity = 1.15;
    }

    for (const kart of this.sim.karts) {
      const rig = createKartRig(
        kart.primaryColor,
        kart.accentColor,
        this.contactShadowMap,
        kart.pilotVisualId,
        this.underglowMap ?? undefined,
      );
      this.scene.add(rig.root);
      this.heatScene.add(rig.heatPlumeGroup);
      if (this.heatBgTexture) {
        rig.heatPlumeMat.uniforms.uSceneColor.value = this.heatBgTexture;
        rig.heatPlumeMat.uniforms.uHasSceneTex.value = 1.0;
        rig.heatPlumeMat.uniforms.uResolution.value.copy(this._drawBufSize);
      }
      this.kartRigs.set(kart.id, rig);
    }

    for (const tv of this.sim.traffic) {
      const tRig = createTrafficRig(tv.kind, tv.color, this.contactShadowMap);
      this.scene.add(tRig);
      this.trafficRigs.set(tv.id, tRig);
    }

    this.syncPlayerCarCustomTexture();
    this.syncMeshesToSim(0);
    this.snapCameraToPlayer();
    this.callbacks.onHudUpdate(extractHudSnapshot(this.sim));
  }

  private syncPlayerCarCustomTexture(): void {
    const playerRig = this.kartRigs.get('player');
    if (!playerRig) return;

    if (this.customCarTexture) {
      this.customCarTexture.dispose();
      this.customCarTexture = null;
    }

    const override = getCarOverride();
    if (!override) {
      playerRig.customDecalMat.map = null;
      playerRig.customDecalMat.needsUpdate = true;
      for (const m of playerRig.customDecalMeshes) {
        m.visible = false;
      }
      return;
    }

    const canvas = buildCarDecalCanvas(override);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.customCarTexture = tex;
    playerRig.customDecalMat.map = tex;
    playerRig.customDecalMat.needsUpdate = true;
    for (const m of playerRig.customDecalMeshes) {
      m.visible = true;
    }
  }

  public setPhase(phase: GamePhase, skipCountdown = false): void {
    const prev = this.phase;
    this.phase = phase;
    if (phase === 'playing') {
      this.sound.setVehicleArchetype(getVehicleSpecForPilot(this.playerPilotId).archetype);
      this.sound.unlock();
      if (prev === 'title' || prev === 'gameover') {
        this.resetRace(!skipCountdown);
      }
      this.keys.clear();
      this.touchInput = {};
    } else {
      this.keys.clear();
      this.touchInput = {};
      this.sound.updateContinuous(0, 0.2, 1, false, false, false);
    }
  }

  public setTrack(trackId: TrackId): void {
    if (this.trackId === trackId) return;
    this.trackId = trackId;
    this.sim = createSimulation(this.trackId, this.tuning, {
      playerPilotId: this.playerPilotId,
      withCountdown: false,
    });
    this.rebuildWorldAndRigs();
  }

  public setPlayerPilot(pilotId: string): void {
    if (this.playerPilotId === pilotId) return;
    this.playerPilotId = pilotId;
    this.sound.setVehicleArchetype(getVehicleSpecForPilot(this.playerPilotId).archetype);
    this.sim = createSimulation(this.trackId, this.tuning, {
      playerPilotId: this.playerPilotId,
      withCountdown: false,
    });
    this.rebuildWorldAndRigs();
  }

  public updateTuning(tuning: EngineTuning): void {
    this.tuning = { ...tuning };
    this.sim.tuning = { ...tuning };
  }

  public resetRace(withCountdown = true): void {
    this.sim = createSimulation(this.trackId, this.tuning, {
      playerPilotId: this.playerPilotId,
      withCountdown: this.phase === 'playing' && withCountdown,
    });
    this.rebuildWorldAndRigs();
  }

  public setTouchControl(control: keyof InputState, active: boolean): void {
    if (control === 'useItem' && active) {
      this.itemEdgePending = true;
      return;
    }
    if (control === 'steerAxis') return;
    this.touchInput[control] = active;
  }

  public setAnalogSteer(axis: number): void {
    this.analogSteer = Math.max(-1, Math.min(1, axis));
  }

  public setAutoGas(enabled: boolean): void {
    this.autoGas = enabled;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitCameraTelemetry();
  }

  public cycleCameraMode(): CameraMode {
    this.cameraMode = getNextCameraMode(this.cameraMode);
    this.emitCameraTelemetry();
    return this.cameraMode;
  }

  public cycleRivalCameraTarget(): void {
    this.rivalCamIndex = getNextRivalIndex(this.rivalCamIndex, this.sim.karts.length);
    if (this.cameraMode !== 'rival_cam') {
      this.cameraMode = 'rival_cam';
    }
    this.emitCameraTelemetry();
  }

  public setRearview(active: boolean): void {
    if (this.rearviewHeld === active) return;
    this.rearviewHeld = active;
    this.emitCameraTelemetry();
  }

  public setAutoCinematicCorners(enabled: boolean): void {
    if (this.autoCinematicCorners === enabled) return;
    this.autoCinematicCorners = enabled;
    if (!enabled && this.cameraMode !== 'tv_replay') {
      this.cinematicState.activeZone = null;
      this.cinematicState.blend = 0;
      this.activeCinematicActive = false;
      this.activeCinematicLabel = null;
      this.activeCinematicCornerNumber = null;
      this.activeCinematicIsAutoCorner = false;
    }
    this.emitCameraTelemetry();
  }

  public toggleAutoCinematicCorners(): boolean {
    this.setAutoCinematicCorners(!this.autoCinematicCorners);
    return this.autoCinematicCorners;
  }

  public getCameraTelemetry(): CameraTelemetry {
    const meta = getCameraModeMeta(this.cameraMode);
    const rival =
      this.cameraMode === 'rival_cam' ? this.sim.karts[this.rivalCamIndex] ?? this.sim.karts[1] : null;
    return {
      mode: this.cameraMode,
      label: meta.label,
      shortLabel: meta.shortLabel,
      spectatingRivalName: rival ? rival.name : null,
      spectatingRivalRank: rival ? rival.rank : null,
      rearview: this.rearviewHeld,
      autoCinematicCorners: this.autoCinematicCorners,
      cinematicActive: this.activeCinematicActive,
      cinematicShotLabel: this.activeCinematicLabel,
      cinematicCornerNumber: this.activeCinematicCornerNumber,
      cinematicIsAutoCorner: this.activeCinematicIsAutoCorner,
    };
  }

  private emitCameraTelemetry(): void {
    this.callbacks.onCameraChange?.(this.getCameraTelemetry());
  }

  public toggleMute(): boolean {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    return next;
  }

  public getTrackMinimapPoints(): Array<{ x: number; y: number }> {
    return this.sim.track.minimapPoints;
  }

  private syncHeatFramebufferTexture(): void {
    this.renderer.getDrawingBufferSize(this._drawBufSize);
    const bw = Math.max(1, Math.floor(this._drawBufSize.x));
    const bh = Math.max(1, Math.floor(this._drawBufSize.y));
    this._drawBufSize.set(bw, bh);

    if (
      !this.heatBgTexture ||
      this.heatBgTexture.image.width !== bw ||
      this.heatBgTexture.image.height !== bh
    ) {
      this.heatBgTexture?.dispose();
      const tex = new THREE.FramebufferTexture(bw, bh);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      this.heatBgTexture = tex;
    }

    for (const rig of this.kartRigs.values()) {
      rig.heatPlumeMat.uniforms.uSceneColor.value = this.heatBgTexture;
      rig.heatPlumeMat.uniforms.uHasSceneTex.value = 1.0;
      rig.heatPlumeMat.uniforms.uResolution.value.copy(this._drawBufSize);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.syncHeatFramebufferTexture();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'playing') {
      this.sound.unlock();
    }
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab'
    ) {
      if (this.phase === 'playing') e.preventDefault();
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault();
        this.callbacks.onTogglePause();
      }
      return;
    }
    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }
    if (code === 'KeyC' && !e.repeat && this.phase === 'playing') {
      this.cycleCameraMode();
      return;
    }
    if (code === 'KeyT' && !e.repeat && this.phase === 'playing') {
      this.toggleAutoCinematicCorners();
      return;
    }
    if ((code === 'KeyV' || code === 'Tab') && !e.repeat && this.phase === 'playing') {
      this.cycleRivalCameraTarget();
      return;
    }
    if ((code === 'KeyB' || code === 'KeyR') && this.phase === 'playing') {
      this.setRearview(true);
    }
    if ((code === 'KeyE' || code === 'KeyX') && !e.repeat && this.phase === 'playing') {
      this.itemEdgePending = true;
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'KeyB' || e.code === 'KeyR') {
      this.setRearview(false);
    }
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.touchInput = {};
    this.analogSteer = 0;
    this.setRearview(false);
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.touchInput = {};
      this.analogSteer = 0;
      this.setRearview(false);
    }
  };

  private pollHardwareGamepad(): Partial<InputState> & { rearview?: boolean } {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return {};
    }
    const pads = navigator.getGamepads();
    const gp = pads?.find((p) => p && p.connected);
    if (!gp) return {};

    const stick = computeAnalogStickResponse(gp.axes[0] ?? 0, gp.axes[1] ?? 0, 1, 0.12);
    const rt = gp.buttons[7]?.value ?? 0;
    const lt = gp.buttons[6]?.value ?? 0;
    const throttle = rt > 0.15 || Boolean(gp.buttons[0]?.pressed);
    const brake = lt > 0.15 || Boolean(gp.buttons[1]?.pressed);
    const drift = Boolean(gp.buttons[5]?.pressed || gp.buttons[2]?.pressed);
    const nitro = Boolean(gp.buttons[4]?.pressed || gp.buttons[3]?.pressed);
    const itemBtn = Boolean(gp.buttons[2]?.pressed && gp.buttons[4]?.pressed) || Boolean(gp.buttons[9]?.pressed);
    const camBtn = Boolean(gp.buttons[8]?.pressed);
    const rearview = Boolean(gp.buttons[10]?.pressed || gp.buttons[11]?.pressed);

    if (itemBtn && !this.prevGamepadItemBtn) {
      this.itemEdgePending = true;
    }
    this.prevGamepadItemBtn = itemBtn;

    if (camBtn && !this.prevGamepadCamBtn) {
      this.cycleCameraMode();
    }
    this.prevGamepadCamBtn = camBtn;

    return {
      throttle,
      brake,
      left: Boolean(gp.buttons[14]?.pressed),
      right: Boolean(gp.buttons[15]?.pressed),
      drift,
      nitro,
      steerAxis: Math.abs(stick.steerAxis) > 0.001 ? stick.steerAxis : undefined,
      rearview,
    };
  }

  private collectPlayerInput(): InputState {
    const useItem = this.itemEdgePending;
    this.itemEdgePending = false;
    const hw = this.pollHardwareGamepad();

    const brake =
      this.keys.has('KeyS') ||
      this.keys.has('ArrowDown') ||
      Boolean(this.touchInput.brake) ||
      Boolean(hw.brake);

    const throttle =
      (this.autoGas && !brake) ||
      this.keys.has('KeyW') ||
      this.keys.has('ArrowUp') ||
      Boolean(this.touchInput.throttle) ||
      Boolean(hw.throttle);

    const combinedAnalog =
      Math.abs(this.analogSteer) > 0.001
        ? this.analogSteer
        : hw.steerAxis !== undefined && Math.abs(hw.steerAxis) > 0.001
          ? hw.steerAxis
          : undefined;

    return {
      throttle,
      brake,
      left:
        this.keys.has('KeyA') ||
        this.keys.has('ArrowLeft') ||
        Boolean(this.touchInput.left) ||
        Boolean(hw.left),
      right:
        this.keys.has('KeyD') ||
        this.keys.has('ArrowRight') ||
        Boolean(this.touchInput.right) ||
        Boolean(hw.right),
      drift:
        this.keys.has('Space') ||
        Boolean(this.touchInput.drift) ||
        Boolean(hw.drift),
      nitro:
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.keys.has('KeyF') ||
        Boolean(this.touchInput.nitro) ||
        Boolean(hw.nitro),
      useItem,
      steerAxis: combinedAnalog,
    };
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    spreadSpeed: number,
    scale = 1,
    groundY = y - 0.5,
  ): void {
    this.vfxParticles.emitBurst(x, y, z, count, colorHex, spreadSpeed, scale, groundY);
  }

  private clearSkidMarks(): void {
    this.skidCursor = 0;
    for (let i = 0; i < this.MAX_SKIDS; i++) {
      this._dummy.position.set(0, -999, 0);
      this._dummy.scale.set(0.0001, 0.0001, 0.0001);
      this._dummy.updateMatrix();
      this.skidInstMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.skidInstMesh.instanceMatrix.needsUpdate = true;
  }

  private stampRearTireSkids(
    kartWorld: { x: number; y: number; z: number },
    bankedRight: { x: number; y: number; z: number },
    bankedUp: { x: number; y: number; z: number },
    tangent: { x: number; y: number; z: number },
    headingOffset: number,
  ): void {
    this._basisX.set(-bankedRight.x, -bankedRight.y, -bankedRight.z);
    this._basisY.set(bankedUp.x, bankedUp.y, bankedUp.z);
    this._basisZ.set(tangent.x, tangent.y, tangent.z);
    this._basisMat.makeBasis(this._basisX, this._basisY, this._basisZ);
    this._dummy.quaternion.setFromRotationMatrix(this._basisMat);
    this._localEuler.set(0, -headingOffset, 0, 'YXZ');
    this._localQuat.setFromEuler(this._localEuler);
    this._dummy.quaternion.multiply(this._localQuat);

    for (const wheelSide of [-0.74, 0.74]) {
      this._dummy.position.set(
        kartWorld.x + bankedRight.x * wheelSide - tangent.x * 1.15 + bankedUp.x * 0.055,
        kartWorld.y + bankedRight.y * wheelSide - tangent.y * 1.15 + bankedUp.y * 0.055,
        kartWorld.z + bankedRight.z * wheelSide - tangent.z * 1.15 + bankedUp.z * 0.055,
      );
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      this.skidInstMesh.setMatrixAt(this.skidCursor, this._dummy.matrix);
      this.skidCursor = (this.skidCursor + 1) % this.MAX_SKIDS;
    }
    this.skidInstMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnCrystalShatter(x: number, y: number, z: number): void {
    const rainbow = [0x38bdf8, 0xf472b6, 0xfacc15, 0xa855f7, 0x34d399, 0xffffff];
    for (let i = 0; i < 28; i++) {
      const slot = this.shards[this.shardCursor];
      this.shardCursor = (this.shardCursor + 1) % this.MAX_SHARDS;
      const theta = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const speed = 6.5 + Math.random() * 14.5;
      slot.active = true;
      slot.maxLife = 0.58 + Math.random() * 0.42;
      slot.life = slot.maxLife;
      slot.x = x + (Math.random() - 0.5) * 0.85;
      slot.y = y + (Math.random() - 0.5) * 0.85;
      slot.z = z + (Math.random() - 0.5) * 0.85;
      slot.vx = Math.cos(theta) * speed;
      slot.vy = 4.2 + Math.random() * 9.5;
      slot.vz = Math.sin(theta) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.vrx = (Math.random() - 0.5) * 18;
      slot.vry = (Math.random() - 0.5) * 18;
      slot.vrz = (Math.random() - 0.5) * 18;
      slot.scale = 0.65 + Math.random() * 0.95;
      slot.color.setHex(rainbow[i % rainbow.length]);
    }
    this.spawnShockwave(x, y, z, 0x38bdf8);
    this.spawnParticles(x, y, z, 14, 0xfef08a, 14, 1.15);
  }

  private spawnShockwave(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    maxScale = 4.8,
  ): void {
    const slot = this.shockwaves.find((s) => !s.active) ?? this.shockwaves[0];
    slot.active = true;
    slot.maxLife = 0.42;
    slot.life = slot.maxLife;
    slot.maxScale = maxScale;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.setScalar(maxScale);
    slot.material.uniforms.uColor.value.setHex(colorHex);
    slot.material.uniforms.uProgress.value = 0;
    slot.material.uniforms.uOpacity.value = 0.96;
  }

  private stepCrystalEffects(dt: number): void {
    let dirtyShards = false;
    for (let i = 0; i < this.MAX_SHARDS; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      dirtyShards = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this._dummy.position.set(0, -999, 0);
        this._dummy.scale.set(0.0001, 0.0001, 0.0001);
        this._dummy.updateMatrix();
        this.shardInstMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      s.vy -= 21 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;
      s.rz += s.vrz * dt;
      const ratio = s.life / s.maxLife;
      this._dummy.position.set(s.x, s.y, s.z);
      this._dummy.rotation.set(s.rx, s.ry, s.rz);
      this._dummy.scale.set(s.scale * ratio * 1.15, s.scale * ratio * 0.68, s.scale * ratio);
      this._dummy.updateMatrix();
      this.shardInstMesh.setMatrixAt(i, this._dummy.matrix);
      this.shardInstMesh.setColorAt(i, s.color);
    }
    if (dirtyShards) {
      this.shardInstMesh.instanceMatrix.needsUpdate = true;
      if (this.shardInstMesh.instanceColor) {
        this.shardInstMesh.instanceColor.needsUpdate = true;
      }
    }

    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      sw.material.uniforms.uProgress.value = progress;
      sw.material.uniforms.uOpacity.value = 0.96;
    }
  }

  private computeTitleShowroomPose(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const hero = this.sim.karts[0];
    const smp = sampleTrackAt(this.sim.track, hero.s);
    // Low dramatic front-3/4 showroom angle (orbiting gently across front-right quadrant)
    const angle = 0.68 + Math.sin(this.attractOrbitT) * 0.36;
    const radius = 6.9;
    outPos.set(
      hero.worldPos.x + smp.tangent.x * Math.cos(angle) * radius + smp.right.x * Math.sin(angle) * radius,
      hero.worldPos.y + 2.05 + Math.sin(this.attractOrbitT * 1.2) * 0.22,
      hero.worldPos.z + smp.tangent.z * Math.cos(angle) * radius + smp.right.z * Math.sin(angle) * radius,
    );
    // Compute exact camera screen-right vector so shifting lookTarget left frames the hero car cleanly in the right 65% viewport
    this._basisZ.subVectors(hero.worldPos, outPos).normalize();
    this._basisY.set(0, 1, 0);
    this._basisX.crossVectors(this._basisZ, this._basisY).normalize();
    outLook.set(
      hero.worldPos.x - this._basisX.x * 1.32,
      hero.worldPos.y + 0.72,
      hero.worldPos.z - this._basisX.z * 1.32,
    );
  }

  private snapCameraToPlayer(): void {
    if (this.phase === 'title') {
      this.computeTitleShowroomPose(this.camera.position, this._camCurrentLook);
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this._camCurrentLook);
      return;
    }
    const p = this.sim.karts[0];
    const smp = sampleTrackAt(this.sim.track, p.s);
    const meta = getCameraModeMeta(this.cameraMode);
    this.camera.position.set(
      p.worldPos.x - smp.tangent.x * meta.followDist,
      p.worldPos.y + meta.followHeight,
      p.worldPos.z - smp.tangent.z * meta.followDist,
    );
    this._camCurrentLook.set(
      p.worldPos.x + smp.tangent.x * meta.lookAhead,
      p.worldPos.y + 1.8,
      p.worldPos.z + smp.tangent.z * meta.lookAhead,
    );
    this.camera.lookAt(this._camCurrentLook);
  }

  private syncMeshesToSim(dt: number): void {
    this.worldAnimTime += dt;
    const t = this.sim.raceTime;

    // 0. Animate World Living Details: Gantry Countdown Lights, Mi Tren Train, Jacaranda Petals, Ocean/Magma Shimmer
    if (this.gantryLightMats.length === 3) {
      const stage = this.phase === 'playing' ? this.sim.countdownStage : 0;
      for (let idx = 0; idx < 3; idx++) {
        const mat = this.gantryLightMats[idx];
        if (stage === 0) {
          mat.color.setHex(0x22c55e);
          mat.emissive.setHex(0x22c55e);
          mat.emissiveIntensity = 2.4;
        } else {
          // Stage 3 = 1st pod red, Stage 2 = 2 pods amber/red, Stage 1 = all 3 blazing amber!
          const litCount = 4 - stage; // 1, 2, 3
          const isLit = idx < litCount;
          const hex = stage === 1 ? 0xfacc15 : 0xef4444;
          mat.color.setHex(isLit ? hex : 0x1e293b);
          mat.emissive.setHex(isLit ? hex : 0x000000);
          mat.emissiveIntensity = isLit ? 2.6 : 0.1;
        }
      }
    }

    if (this.animatedTrain) {
      this.animatedTrain.position.z = Math.sin(this.worldAnimTime * 0.28) * 52;
    }

    if (this.petalsMesh && this.petalsData.length > 0) {
      for (let i = 0; i < this.petalsData.length; i++) {
        const p = this.petalsData[i];
        const ph = this.worldAnimTime * p.speed + p.phase;
        this._dummy.position.set(
          p.x + Math.sin(ph) * p.radius,
          p.y + Math.sin(ph * 1.4) * 1.15,
          p.z + Math.cos(ph * 0.85) * p.radius,
        );
        this._dummy.rotation.set(ph * 1.2, ph * 0.9, ph * 0.7);
        this._dummy.scale.set(1, 1, 1);
        this._dummy.updateMatrix();
        this.petalsMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.petalsMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.groundTexture && this.trackId !== 'calzada-olimpica') {
      this.groundTexture.offset.x = (this.worldAnimTime * (this.trackId === 'coastal-solar' ? 0.045 : 0.015)) % 1;
      this.groundTexture.offset.y = (this.worldAnimTime * 0.02) % 1;
    }

    // Rotate, bob, & iridescently shimmer Mario Kart Rainbow Crystal Item Boxes
    for (let i = 0; i < this.sim.itemBoxes.length; i++) {
      const box = this.sim.itemBoxes[i];
      const mesh = this.itemBoxMeshes[i];
      if (!mesh) continue;
      mesh.visible = box.respawnTimer <= 0;
      if (mesh.visible) {
        mesh.rotation.y += dt * 2.1;
        mesh.rotation.x += dt * 1.25;
        const baseY = (mesh.userData.baseY as number | undefined) ?? mesh.position.y;
        mesh.position.y = baseY + Math.sin(t * 3.4 + i * 0.9) * 0.24;
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        const hue = (t * 0.26 + i * 0.11) % 1;
        mat.color.setHSL(hue, 0.92, 0.62);
        mat.emissive.setHSL((hue + 0.15) % 1, 0.95, 0.5);
      }
    }

    // Update Kart Rigs with EXACT orthonormal banked road-surface quaternion alignment (zero sinking!)
    this.anyHeatPlumeActive = false;
    for (const kart of this.sim.karts) {
      const rig = this.kartRigs.get(kart.id);
      if (!rig) continue;

      const smp = sampleTrackAt(this.sim.track, kart.s);
      rig.root.position.set(kart.worldPos.x, kart.worldPos.y, kart.worldPos.z);
      this._basisX.set(-smp.bankedRight.x, -smp.bankedRight.y, -smp.bankedRight.z);
      this._basisY.set(smp.bankedUp.x, smp.bankedUp.y, smp.bankedUp.z);
      this._basisZ.set(smp.tangent.x, smp.tangent.y, smp.tangent.z);
      this._basisMat.makeBasis(this._basisX, this._basisY, this._basisZ);
      rig.root.quaternion.setFromRotationMatrix(this._basisMat);
      // Apply drift/steering yaw, 360° air-trick spin & wreck pitch cleanly in local road-surface frame
      const airPitch = kart.airborne ? -Math.max(-0.24, Math.min(0.28, kart.hopVel * 0.022)) : 0;
      this._localEuler.set(-kart.wreckPitch + airPitch, -kart.headingOffset + kart.airTrickSpin, 0, 'YXZ');
      this._localQuat.setFromEuler(this._localEuler);
      rig.root.quaternion.multiply(this._localQuat);

      rig.bodyGroup.rotation.z = kart.bodyRoll;
      rig.bodyGroup.rotation.x = kart.bodyPitch;
      rig.bodyGroup.position.y = kart.suspensionBounce * 0.45;
      const squashY = 1 + kart.suspensionBounce * 0.45;
      const squashXZ = 1 - kart.suspensionBounce * 0.22;
      rig.bodyGroup.scale.set(squashXZ, squashY, squashXZ);

      // Dynamic rear brake lights
      rig.tailBarMat.emissiveIntensity = kart.isBraking ? 4.2 : 1.4;

      // Analytical GLSL Ground-Projected Boost / Drift / Overdrive Underglow
      const underglowVis = resolveUnderglowVisuals(kart, this.worldAnimTime);
      rig.underglowMesh.visible = underglowVis.active;
      if (underglowVis.active) {
        const u = rig.underglowMat.uniforms;
        u.uTime.value = this.worldAnimTime;
        u.uColor.value.setHex(underglowVis.hex);
        u.uIntensity.value = underglowVis.intensity;
        u.uPulseSpeed.value = underglowVis.pulseSpeed;
        u.uFlowSpeed.value = underglowVis.flowSpeed;
      }

      for (const fw of rig.frontWheels) {
        fw.rotation.y = -kart.steerAngle;
      }
      for (const tire of rig.allTireMeshes) {
        tire.rotation.x = kart.wheelSpin;
      }

      // Articulated 3D Mario-Bros-Style Pilot Animation inside Open Cockpit
      const pr = rig.pilotRig;
      const pState = kart.pilotAnimState;
      const animDt = Math.max(dt, 0.016);
      const dampA = 1 - Math.exp(-14 * animDt);
      const waveFast = Math.sin(t * 16 + kart.primaryColor * 0.01);
      const waveBounce = Math.abs(Math.sin(t * 11));

      // Steering wheel spins directly with steering
      pr.steeringWheel.rotation.z = THREE.MathUtils.lerp(
        pr.steeringWheel.rotation.z,
        kart.steerSmoothed * 0.95,
        dampA,
      );

      let targetTorsoY = waveBounce * 0.035;
      let targetTorsoRoll = -kart.steerSmoothed * 0.24;
      let targetTorsoYaw = 0;
      let targetHeadYaw = -kart.steerSmoothed * 0.36;
      let targetHeadPitch = 0;
      let leftArmX = 0.08 + kart.steerSmoothed * 0.22;
      let leftArmZ = 0.16;
      let rightArmX = 0.08 - kart.steerSmoothed * 0.22;
      let rightArmZ = -0.16;

      if (pState === 'hit_spin') {
        targetTorsoYaw = t * 14;
        targetTorsoY = 0.06 + Math.abs(waveFast) * 0.06;
        leftArmX = -0.9 + waveFast * 0.4;
        leftArmZ = 0.85;
        rightArmX = -0.9 - waveFast * 0.4;
        rightArmZ = -0.85;
        pr.dizzyStarsGroup.visible = true;
        pr.dizzyStarsGroup.rotation.y = t * 7.5;
      } else {
        pr.dizzyStarsGroup.visible = false;
        if (pState === 'victory_cheer') {
          // Double white-gloved fists pumping skyward (Mario Bros celebration!)
          targetTorsoY = 0.07 + waveBounce * 0.12;
          targetHeadPitch = -0.14;
          leftArmX = -2.25 + waveFast * 0.28;
          leftArmZ = 0.34;
          rightArmX = -2.25 - waveFast * 0.28;
          rightArmZ = -0.34;
        } else if (pState === 'jump_trick') {
          // Classic Super Mario Bros jump pose: right fist straight up, left arm back!
          targetTorsoY = 0.16 + Math.min(0.18, kart.hopHeight * 0.35);
          targetHeadPitch = -0.18;
          rightArmX = -2.55;
          rightArmZ = -0.18;
          leftArmX = 0.72;
          leftArmZ = 0.42;
        } else if (pState === 'boost_fist') {
          // Mario Kart / Mario Bros "WAHOO!" right fist pump on Nitro / Mini-Turbo!
          targetTorsoY = 0.04 + waveBounce * 0.06;
          targetHeadPitch = -0.10;
          rightArmX = -2.35 + waveFast * 0.24;
          rightArmZ = -0.22;
          leftArmX = 0.05;
          leftArmZ = 0.15;
        } else if (pState === 'item_throw') {
          // Forward right-arm power-up throw!
          targetTorsoYaw = -0.22;
          rightArmX = -0.65 + waveFast * 0.35;
          rightArmZ = -0.05;
        } else if (pState === 'turn_left') {
          targetTorsoRoll = 0.32;
          targetHeadYaw = 0.42;
          leftArmX = 0.26;
          rightArmX = -0.18;
        } else if (pState === 'turn_right') {
          targetTorsoRoll = -0.32;
          targetHeadYaw = -0.42;
          leftArmX = -0.18;
          rightArmX = 0.26;
        }
      }

      pr.torsoGroup.position.y = THREE.MathUtils.lerp(pr.torsoGroup.position.y, targetTorsoY, dampA);
      pr.torsoGroup.rotation.z = THREE.MathUtils.lerp(pr.torsoGroup.rotation.z, targetTorsoRoll, dampA);
      pr.torsoGroup.rotation.y =
        pState === 'hit_spin'
          ? targetTorsoYaw
          : THREE.MathUtils.lerp(pr.torsoGroup.rotation.y, targetTorsoYaw, dampA);
      pr.headGroup.rotation.y = THREE.MathUtils.lerp(pr.headGroup.rotation.y, targetHeadYaw, dampA);
      pr.headGroup.rotation.x = THREE.MathUtils.lerp(pr.headGroup.rotation.x, targetHeadPitch, dampA);
      pr.leftArmPivot.rotation.x = THREE.MathUtils.lerp(pr.leftArmPivot.rotation.x, leftArmX, dampA);
      pr.leftArmPivot.rotation.z = THREE.MathUtils.lerp(pr.leftArmPivot.rotation.z, leftArmZ, dampA);
      pr.rightArmPivot.rotation.x = THREE.MathUtils.lerp(pr.rightArmPivot.rotation.x, rightArmX, dampA);
      pr.rightArmPivot.rotation.z = THREE.MathUtils.lerp(pr.rightArmPivot.rotation.z, rightArmZ, dampA);

      // Hit flash feedback
      if (kart.hitFlashTimer > 0) {
        rig.hullMaterial.emissive.setHex(0xffffff);
        rig.hullMaterial.emissiveIntensity = 0.85;
      } else if (kart.overdriveTimer > 0) {
        const hue = (this.sim.raceTime * 2.2) % 1;
        rig.hullMaterial.emissive.setHSL(hue, 0.95, 0.55);
        rig.hullMaterial.emissiveIntensity = 0.7;
      } else {
        rig.hullMaterial.emissive.setHex(0x000000);
        rig.hullMaterial.emissiveIntensity = 0;
      }

      // Shield bubble visibility
      rig.shieldMesh.visible = kart.shieldTimer > 0 || kart.overdriveTimer > 0;
      if (rig.shieldMesh.visible) {
        const mat = rig.shieldMesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(kart.overdriveTimer > 0 ? 0xfacc15 : 0x38bdf8);
        mat.emissive.setHex(kart.overdriveTimer > 0 ? 0xf59e0b : 0x0ea5e9);
        rig.shieldMesh.rotation.y += dt * 3.0;
      }

      // Multi-Nozzle Volumetric Mach-Diamond GLSL Exhaust Flames (2 or 4 real exhaust pipes!)
      const flameVis = resolveTurboFlameVisuals(kart);
      for (const fm of rig.flameMeshes) {
        fm.visible = flameVis.active;
        if (flameVis.active) {
          fm.scale.set(
            flameVis.radiusScale,
            flameVis.radiusScale,
            flameVis.lengthScale,
          );
        }
      }
      if (flameVis.active) {
        const fu = rig.flameMat.uniforms;
        fu.uTime.value = this.worldAnimTime;
        fu.uIntensity.value = flameVis.intensity;
        fu.uPulseSpeed.value = flameVis.pulseSpeed;
        fu.uCoreColor.value.setHex(flameVis.coreHex);
        fu.uOuterColor.value.setHex(flameVis.outerHex);
      }

      // Real Screen-Space Exhaust Heat Distortion + Incandescent Tailpipe Bore Glow
      const heatVis = resolveHeatDistortionVisuals(kart);
      rig.exhaustGlowMat.emissive.setHex(heatVis.tintHex);
      rig.exhaustGlowMat.emissiveIntensity = heatVis.pipeGlow * 3.4;

      rig.root.updateMatrixWorld(true);
      const showHeat = heatVis.active && kart.wreckTimer <= 0;
      if (showHeat) {
        this.anyHeatPlumeActive = true;
        rig.heatPlumeGroup.matrix.copy(rig.bodyGroup.matrixWorld);
        rig.heatPlumeGroup.matrixWorldNeedsUpdate = true;
        const hu = rig.heatPlumeMat.uniforms;
        hu.uTime.value = this.worldAnimTime;
        hu.uStrength.value = heatVis.strength;
        hu.uShimmerSpeed.value = heatVis.shimmerSpeed;
        hu.uTintColor.value.setHex(heatVis.tintHex);
        hu.uTintAmount.value = heatVis.tintAmount;
        hu.uResolution.value.copy(this._drawBufSize);
        for (const plume of rig.heatPlumeMeshes) {
          plume.visible = true;
          plume.scale.set(
            heatVis.radiusScale,
            heatVis.radiusScale,
            heatVis.lengthScale,
          );
        }
      } else {
        for (const plume of rig.heatPlumeMeshes) {
          plume.visible = false;
        }
      }

      // Trigger chromatic shockwave pulse & backfire ember pop on Burnout Nitro ignition or gear upshift!
      const wasBoosting = this.prevKartBoostState.get(kart.id) ?? false;
      this.prevKartBoostState.set(kart.id, kart.isBoosting);
      const shiftPopNow = kart.shiftKickTimer > 0.14;
      const wasShiftPop = this.prevKartShiftState.get(kart.id) ?? false;
      this.prevKartShiftState.set(kart.id, shiftPopNow);

      if (dt > 0 && kart.isBoosting && !wasBoosting && kart.wreckTimer <= 0) {
        this.spawnShockwave(
          kart.worldPos.x - smp.tangent.x * 1.6,
          kart.worldPos.y + 0.35,
          kart.worldPos.z - smp.tangent.z * 1.6,
          0x38bdf8,
          4.8,
        );
      }

      // Continuous rising black smoke & intermittent sizzling sparks from severely damaged / wrecking cars
      if (dt > 0 && (kart.damageLevel >= 0.25 || kart.wreckTimer > 0)) {
        const dmgVfx = resolveContinuousDamageVfx(
          kart.damageLevel,
          kart.wreckTimer,
          kart.lastImpactZone,
        );
        const groundY = kart.worldPos.y - kart.hopHeight;
        this._smokeOriginWorld
          .set(dmgVfx.originLocal.x, dmgVfx.originLocal.y, dmgVfx.originLocal.z)
          .applyMatrix4(rig.bodyGroup.matrixWorld);

        const cosH = Math.cos(kart.headingOffset);
        const sinH = Math.sin(kart.headingOffset);
        const fwdX = smp.tangent.x * cosH + smp.bankedRight.x * sinH;
        const fwdZ = smp.tangent.z * cosH + smp.bankedRight.z * sinH;
        // Smoke trails cohesively directly out of the crushed hood/fender over the car's body
        const smokeDrift = Math.min(kart.speed * 0.42, 16.0) - (3.0 + Math.random() * 2.2);

        if (dmgVfx.emitBlackSmoke && Math.random() < dmgVfx.smokeProbability) {
          const puffCount = kart.wreckTimer > 0 || kart.damageLevel >= 0.65 ? 3 : 2;
          const sootPalette = [0x090b0f, 0x13161e, 0x1c202a];
          for (let p = 0; p < puffCount; p++) {
            const hex =
              dmgVfx.smokeDarkness > 0.78
                ? sootPalette[p % 2]
                : sootPalette[1 + (p % 2)];
            this.vfxParticles.emitSmoke(
              this._smokeOriginWorld.x + (Math.random() - 0.5) * 0.28 - fwdX * p * 0.22,
              this._smokeOriginWorld.y + 0.08 + Math.random() * 0.16,
              this._smokeOriginWorld.z + (Math.random() - 0.5) * 0.28 - fwdZ * p * 0.22,
              fwdX * smokeDrift + (Math.random() - 0.5) * 1.9,
              0.75 + Math.random() * 1.05,
              fwdZ * smokeDrift + (Math.random() - 0.5) * 1.9,
              hex,
              dmgVfx.smokeSize * (0.92 + Math.random() * 0.42),
              0.68 + Math.random() * 0.36,
            );
          }
        }

        if (dmgVfx.emitSparks && Math.random() < dmgVfx.sparkProbability) {
          const sparkPalette = [0xffffff, 0xfef08a, 0xfacc15, 0xfb923c, 0xf97316];
          const sparkCount = kart.wreckTimer > 0 || kart.damageLevel >= 0.72 ? 3 : 2;
          for (let s = 0; s < sparkCount; s++) {
            const hex = sparkPalette[Math.floor(Math.random() * sparkPalette.length)];
            this.vfxParticles.emitSpark(
              this._smokeOriginWorld.x + (Math.random() - 0.5) * 0.26,
              this._smokeOriginWorld.y + (Math.random() - 0.3) * 0.2,
              this._smokeOriginWorld.z + (Math.random() - 0.5) * 0.26,
              -fwdX * (5 + kart.speed * 0.16) + (Math.random() - 0.5) * 10.5,
              2.6 + Math.random() * 5.6,
              -fwdZ * (5 + kart.speed * 0.16) + (Math.random() - 0.5) * 10.5,
              hex,
              1.35 + Math.random() * 0.75,
              0.32 + Math.random() * 0.32,
              groundY,
              0,
            );
          }
        }
      }

      // Stamp 3D asphalt rubber skid-marks & emit GPU-simulated drift sparks, tire smoke & turbo plasma
      if (dt > 0 && kart.wreckTimer <= 0) {
        // Kart-aligned horizontal forward & right basis in world space (zero allocations)
        const cosH = Math.cos(kart.headingOffset);
        const sinH = Math.sin(kart.headingOffset);
        const fwdX = smp.tangent.x * cosH + smp.bankedRight.x * sinH;
        const fwdY = smp.tangent.y * cosH + smp.bankedRight.y * sinH;
        const fwdZ = smp.tangent.z * cosH + smp.bankedRight.z * sinH;
        const rgtX = smp.bankedRight.x * cosH - smp.tangent.x * sinH;
        const rgtY = smp.bankedRight.y * cosH - smp.tangent.y * sinH;
        const rgtZ = smp.bankedRight.z * cosH - smp.tangent.z * sinH;
        const groundY = kart.worldPos.y - kart.hopHeight;

        if (kart.tireSlip > 0.36 && kart.hopHeight <= 0.05 && kart.speed > 16) {
          this.skidStampAccum += dt;
          if (this.skidStampAccum >= 0.024) {
            this.skidStampAccum = 0;
            this.stampRearTireSkids(
              kart.worldPos,
              smp.bankedRight,
              smp.bankedUp,
              smp.tangent,
              kart.headingOffset,
            );
          }
        }

        // 1. Directional Drift Sparks + Volumetric Rear-Tire Drift Smoke
        if (kart.isDrifting && !kart.airborne && kart.speed > 14) {
          const outDir = kart.driftDir !== 0 ? -kart.driftDir : 1;

          // Billowing sunlit tire smoke from both rear slicks
          if (Math.random() < 0.72) {
            const side = Math.random() < 0.5 ? -0.96 : 0.96;
            const sx = kart.worldPos.x + rgtX * side - fwdX * 1.18;
            const sy = kart.worldPos.y + 0.22;
            const sz = kart.worldPos.z + rgtZ * side - fwdZ * 1.18;
            const backSpd = 3.2 + Math.random() * 2.8;
            const outSpd = outDir * (2.0 + Math.random() * 2.4);
            this.vfxParticles.emitSmoke(
              sx,
              sy,
              sz,
              -fwdX * backSpd + rgtX * outSpd,
              0.7 + Math.random() * 1.1,
              -fwdZ * backSpd + rgtZ * outSpd,
              kart.driftTier >= 2 ? 0xe2e8f0 : 0xd5dde8,
              1.35 + kart.driftTier * 0.22,
              0.52 + Math.random() * 0.28,
            );
          }

          // Velocity-aligned glowing spark ribbons streaming off rear tires for Drift Tiers 1-3
          if (kart.driftTier > 0) {
            const sparkHex = resolveDriftSparkColor(kart.driftTier);
            const sparksPerTire = kart.driftTier >= 3 ? 2 : 1;
            const backBase = 10.5 + kart.speed * 0.22 + kart.driftTier * 2.0;

            for (const wheelSide of [-0.98, 0.98]) {
              const wx = kart.worldPos.x + rgtX * wheelSide - fwdX * 1.14;
              const wy = kart.worldPos.y + 0.16;
              const wz = kart.worldPos.z + rgtZ * wheelSide - fwdZ * 1.14;
              for (let sIdx = 0; sIdx < sparksPerTire; sIdx++) {
                if (Math.random() > 0.88) continue;
                const backVel = backBase * (0.78 + Math.random() * 0.45);
                const fanVel = outDir * (3.2 + Math.random() * 5.2) + (Math.random() - 0.5) * 2.4;
                this.vfxParticles.emitSpark(
                  wx + (Math.random() - 0.5) * 0.16,
                  wy + Math.random() * 0.12,
                  wz + (Math.random() - 0.5) * 0.16,
                  -fwdX * backVel + rgtX * fanVel,
                  2.4 + Math.random() * (3.2 + kart.driftTier * 1.1),
                  -fwdZ * backVel + rgtZ * fanVel,
                  sparkHex,
                  0.92 + kart.driftTier * 0.24 + Math.random() * 0.35,
                  0.24 + Math.random() * 0.22,
                  groundY,
                  0,
                );
              }
            }
          }
        } else if (kart.isBraking && !kart.airborne && kart.speed > 24 && Math.random() < 0.58) {
          // Hard braking tire smoke behind rear wheels
          const side = Math.random() < 0.5 ? -0.92 : 0.92;
          this.vfxParticles.emitSmoke(
            kart.worldPos.x + rgtX * side - fwdX * 1.16,
            kart.worldPos.y + 0.2,
            kart.worldPos.z + rgtZ * side - fwdZ * 1.16,
            -fwdX * 3.5 + (Math.random() - 0.5) * 1.4,
            0.9 + Math.random() * 0.8,
            -fwdZ * 3.5 + (Math.random() - 0.5) * 1.4,
            0x94a3b8,
            1.25,
            0.48,
          );
        }

        // 2. Dynamic Multi-Nozzle Nitro Plasma Stream, Helical Vortex Embers & Backfire Pop Bursts
        const turboActive =
          kart.isBoosting || kart.miniTurboTimer > 0 || kart.overdriveTimer > 0;
        const backfireEdge = (kart.isBoosting && !wasBoosting) || (shiftPopNow && !wasShiftPop);

        if (backfireEdge) {
          const burstHex = kart.isBoosting ? 0x38bdf8 : 0xfb923c;
          for (const nozzle of rig.exhaustNozzles) {
            this._nozzleWorld.set(nozzle.x, nozzle.y, nozzle.z - 0.10).applyMatrix4(rig.bodyGroup.matrixWorld);
            this.vfxParticles.emitNitroBackfireBurst(
              this._nozzleWorld.x,
              this._nozzleWorld.y,
              this._nozzleWorld.z,
              fwdX,
              fwdY,
              fwdZ,
              rgtX,
              rgtY,
              rgtZ,
              burstHex,
              groundY,
              kart.isBoosting ? 10 : 6,
              18 + kart.speed * 0.25,
            );
          }
        }

        if (turboActive) {
          const plasmaHex =
            kart.overdriveTimer > 0
              ? 0xfef08a
              : kart.isBoosting
                ? 0x38bdf8
                : 0xf97316;
          const emberHex =
            kart.overdriveTimer > 0
              ? 0xfacc15
              : kart.isBoosting
                ? 0x60a5fa
                : 0xfb923c;
          const nozzleStep = rig.exhaustNozzles.length >= 4 && !kart.isPlayer ? 2 : 1;

          for (let nIdx = 0; nIdx < rig.exhaustNozzles.length; nIdx += nozzleStep) {
            const nozzle = rig.exhaustNozzles[nIdx];
            this._nozzleWorld
              .set(nozzle.x, nozzle.y, nozzle.z - 0.16)
              .applyMatrix4(rig.bodyGroup.matrixWorld);
            const px = this._nozzleWorld.x;
            const py = this._nozzleWorld.y;
            const pz = this._nozzleWorld.z;

            // Realistic wake velocity: embers trail strictly behind the moving car's exhaust diffuser
            const wakeSpeed = Math.min(kart.speed * 0.20, 6.0) - (5.0 + Math.random() * 4.5);

            // Mach-core ionized plasma stream (kind=1)
            if (Math.random() < 0.96) {
              const lateral = (Math.random() - 0.5) * 1.8;
              this.vfxParticles.emitSpark(
                px,
                py,
                pz,
                fwdX * wakeSpeed + rgtX * lateral,
                fwdY * wakeSpeed + 0.15 + (Math.random() - 0.5) * 0.6,
                fwdZ * wakeSpeed + rgtZ * lateral,
                plasmaHex,
                1.55 + Math.random() * 0.75,
                0.22 + Math.random() * 0.14,
                groundY,
                1,
              );
            }

            // Dynamic helical vortex swirling nitro embers (2 per player nozzle for dramatic fiery wake!)
            const emberCount = kart.isPlayer ? 2 : 1;
            for (let eIdx = 0; eIdx < emberCount; eIdx++) {
              if (!kart.isPlayer && Math.random() > 0.65) continue;
              const emberWake = Math.min(kart.speed * 0.16, 4.5) - (4.0 + Math.random() * 5.0);
              const swirlSpread = (Math.random() - 0.5) * 4.8;
              this.vfxParticles.emitSpark(
                px + (Math.random() - 0.5) * 0.16,
                py + (Math.random() - 0.5) * 0.10,
                pz + (Math.random() - 0.5) * 0.16,
                fwdX * emberWake + rgtX * swirlSpread,
                fwdY * emberWake + 0.25 + Math.random() * 0.75,
                fwdZ * emberWake + rgtZ * swirlSpread,
                eIdx === 0 ? emberHex : 0xfb923c,
                1.35 + Math.random() * 0.85,
                0.34 + Math.random() * 0.26,
                groundY,
                3,
              );
            }
          }

          // Ionized nitro heat-vapor wake wisps trailing behind the diffuser
          if (kart.isPlayer && Math.random() < 0.65) {
            const centerNozzle = rig.exhaustNozzles[0];
            this._nozzleWorld
              .set(0, centerNozzle.y + 0.05, centerNozzle.z - 0.45)
              .applyMatrix4(rig.bodyGroup.matrixWorld);
            const vaporWake = kart.speed * 0.32 - 5;
            this.vfxParticles.emitSmoke(
              this._nozzleWorld.x,
              this._nozzleWorld.y,
              this._nozzleWorld.z,
              fwdX * vaporWake + (Math.random() - 0.5) * 2.6,
              0.8 + Math.random() * 1.1,
              fwdZ * vaporWake + (Math.random() - 0.5) * 2.6,
              kart.isBoosting ? 0xbae6fd : 0xfed7aa,
              1.35,
              0.42,
            );
          }
        }

        // 3. Slipstream / Oncoming High-Risk Aerodynamic Glints
        if ((kart.isDrafting || kart.isOncoming) && Math.random() < 0.46) {
          const side = (Math.random() - 0.5) * 2.2;
          this.vfxParticles.emitSpark(
            kart.worldPos.x + rgtX * side + fwdX * 1.2,
            kart.worldPos.y + 0.72 + Math.random() * 0.45,
            kart.worldPos.z + rgtZ * side + fwdZ * 1.2,
            -fwdX * (16 + kart.speed * 0.25),
            0.2,
            -fwdZ * (16 + kart.speed * 0.25),
            kart.isOncoming ? 0xfde047 : 0xe0f2fe,
            0.95,
            0.22,
            groundY,
            2,
          );
        }

        // 4. Peripheral High-Speed Flank Streaks for Burnout Sense of Velocity (never blocks center)
        if (kart.isPlayer && (kart.speed > 54 || kart.isBoosting) && Math.random() < 0.48) {
          const flank = (Math.random() < 0.5 ? -1 : 1) * (3.1 + Math.random() * 1.2);
          const streakSpd = 24 + kart.speed * 0.35;
          this.vfxParticles.emitSpark(
            kart.worldPos.x + rgtX * flank + fwdX * 6.5,
            kart.worldPos.y + 1.0 + Math.random() * 0.85,
            kart.worldPos.z + rgtZ * flank + fwdZ * 6.5,
            -fwdX * streakSpd,
            0,
            -fwdZ * streakSpd,
            kart.isBoosting ? 0x7dd3fc : 0xe2e8f0,
            1.15,
            0.24,
            groundY,
            2,
          );
        }
      }
    }

    // Sync Burnout 3 Urban Boulevard Traffic Rigs flush to exact banked surface
    for (const tv of this.sim.traffic) {
      const tRig = this.trafficRigs.get(tv.id);
      if (!tRig) continue;
      const tSmp = sampleTrackAt(this.sim.track, tv.s);
      tRig.position.set(tv.worldPos.x, tv.worldPos.y, tv.worldPos.z);
      this._basisX.set(-tSmp.bankedRight.x, -tSmp.bankedRight.y, -tSmp.bankedRight.z);
      this._basisY.set(tSmp.bankedUp.x, tSmp.bankedUp.y, tSmp.bankedUp.z);
      this._basisZ.set(tSmp.tangent.x, tSmp.tangent.y, tSmp.tangent.z);
      this._basisMat.makeBasis(this._basisX, this._basisY, this._basisZ);
      tRig.quaternion.setFromRotationMatrix(this._basisMat);
      this._localEuler.set(0, (tv.isOncoming ? Math.PI : 0) + tv.spinAngle, 0, 'YXZ');
      this._localQuat.setFromEuler(this._localEuler);
      tRig.quaternion.multiply(this._localQuat);

      if (tv.checkedTimer > 0 && dt > 0 && Math.random() < 0.55) {
        this.spawnParticles(tv.worldPos.x, tv.worldPos.y + 0.6, tv.worldPos.z, 1, 0xf97316, 9, 0.9);
      }
    }

    // Sync Projectiles (composite 3D spiked Homing Shell rigs!)
    const activeProjIds = new Set<string>();
    for (const p of this.sim.projectiles) {
      activeProjIds.add(p.id);
      let mesh = this.projectileMeshes.get(p.id);
      if (!mesh) {
        mesh = createProjectileRig();
        this.scene.add(mesh);
        this.projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.worldPos.x, p.worldPos.y, p.worldPos.z);
      mesh.rotation.y += dt * 14;
      if (dt > 0 && Math.random() < 0.5) {
        this.spawnParticles(p.worldPos.x, p.worldPos.y, p.worldPos.z, 1, 0xf97316, 4.5, 0.6);
      }
    }
    for (const [id, mesh] of this.projectileMeshes) {
      if (!activeProjIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }

    // Sync Scrap Mine Hazards (composite spiky mine + warning ring)
    const activeHazIds = new Set<string>();
    for (const h of this.sim.hazards) {
      activeHazIds.add(h.id);
      let mesh = this.hazardMeshes.get(h.id);
      if (!mesh) {
        mesh = createMineRig();
        this.scene.add(mesh);
        this.hazardMeshes.set(h.id, mesh);
      }
      mesh.position.set(h.worldPos.x, h.worldPos.y + 0.36, h.worldPos.z);
      mesh.rotation.y += dt * 3.5;
    }
    for (const [id, mesh] of this.hazardMeshes) {
      if (!activeHazIds.has(id)) {
        this.scene.remove(mesh);
        this.hazardMeshes.delete(id);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      // Live Motorsport Showroom 3/4 Orbit around player's selected 3D car framed cleanly right of menu
      this.attractOrbitT += dt * 0.24;
      this.computeTitleShowroomPose(this._camDesired, this._camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 6, dt);
      this.camera.updateProjectionMatrix();
      const k = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this._camDesired, k);
      this._camCurrentLook.lerp(this._camLook, k);
      this.camera.lookAt(this._camCurrentLook);
      return;
    }

    const player = this.sim.karts[0];
    const meta = getCameraModeMeta(this.cameraMode);

    // Determine camera subject (player or targeted rival for Mario Kart TV Rival Cam)
    const subject =
      this.cameraMode === 'rival_cam'
        ? this.sim.karts[this.rivalCamIndex] ?? this.sim.karts[1] ?? player
        : player;

    const smp = sampleTrackAt(this.sim.track, subject.s);
    const boosting = subject.isBoosting || subject.miniTurboTimer > 0 || subject.overdriveTimer > 0;
    const speedWarp = Math.min(7.5, (subject.speed / 65) * 6.0);

    // Instant Mario Kart Rearview Mirror look-back
    if (this.rearviewHeld) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 66, 12, dt);
      this.camera.updateProjectionMatrix();
      this._camDesired.set(
        player.worldPos.x + smp.tangent.x * 8.2,
        player.worldPos.y + 3.8,
        player.worldPos.z + smp.tangent.z * 8.2,
      );
      this._camLook.set(
        player.worldPos.x - smp.tangent.x * 24,
        player.worldPos.y + 1.5,
        player.worldPos.z - smp.tangent.z * 24,
      );
      const rk = 1 - Math.exp(-20 * dt);
      this.camera.position.lerp(this._camDesired, rk);
      this._camCurrentLook.lerp(this._camLook, rk);
      this.camera.lookAt(this._camCurrentLook);
      return;
    }

    const baseTargetFov = subject.aftertouchActive
      ? 56
      : boosting
        ? meta.baseFov + 15
        : subject.isDrifting
          ? meta.baseFov + 5 + speedWarp * 0.35
          : meta.baseFov + speedWarp * 0.8;

    if (this.cameraMode === 'pack_battle') {
      // Dynamic Mario Kart TV Battle Cam: frames both player and nearest rival simultaneously!
      let nearest = this.sim.karts[1] ?? player;
      let bestDistSq = Infinity;
      for (let i = 1; i < this.sim.karts.length; i++) {
        const k = this.sim.karts[i];
        const dx = k.worldPos.x - player.worldPos.x;
        const dz = k.worldPos.z - player.worldPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = k;
        }
      }
      const midX = player.worldPos.x * 0.65 + nearest.worldPos.x * 0.35;
      const midY = player.worldPos.y * 0.65 + nearest.worldPos.y * 0.35;
      const midZ = player.worldPos.z * 0.65 + nearest.worldPos.z * 0.35;
      const sideOffset = nearest.lateral >= player.lateral ? -4.2 : 4.2;

      this._camDesired.set(
        midX - smp.tangent.x * meta.followDist + smp.right.x * sideOffset,
        midY + meta.followHeight,
        midZ - smp.tangent.z * meta.followDist + smp.right.z * sideOffset,
      );
      this._camLook.set(
        midX + smp.tangent.x * 16,
        midY + 1.7,
        midZ + smp.tangent.z * 16,
      );
    } else {
      const followDist = subject.aftertouchActive
        ? meta.followDist + 2.2
        : boosting
          ? meta.followDist - 1.1
          : meta.followDist;
      const followHeight = subject.aftertouchActive
        ? meta.followHeight + 1.1
        : boosting
          ? meta.followHeight - 0.35
          : meta.followHeight;
      const lateralSwing = subject.isDrifting
        ? subject.driftDir * 1.55 + subject.steerSmoothed * 0.45
        : subject.steerSmoothed * 0.78;
      // Curve preview lead for Mario Kart wide visibility
      const curveLead = smp.curvature * (this.cameraMode === 'mario_far' || this.cameraMode === 'helicopter' ? 32 : 16);

      this._camDesired.set(
        subject.worldPos.x - smp.tangent.x * followDist + smp.right.x * lateralSwing,
        subject.worldPos.y + followHeight,
        subject.worldPos.z - smp.tangent.z * followDist + smp.right.z * lateralSwing,
      );
      this._camLook.set(
        subject.worldPos.x + smp.tangent.x * meta.lookAhead + smp.right.x * (subject.steerSmoothed * 1.1 + curveLead),
        subject.worldPos.y + (this.cameraMode === 'helicopter' ? 1.1 : 1.7),
        subject.worldPos.z + smp.tangent.z * meta.lookAhead + smp.right.z * (subject.steerSmoothed * 1.1 + curveLead),
      );
    }

    // Automatic Tight-Corner TV Replay Director & Continuous TV Broadcast mode
    const tvPose = stepCinematicDirector(this.cinematicState, {
      track: this.sim.track,
      zones: this.tightCorners,
      subjectS: subject.s,
      subjectPos: subject.worldPos,
      subjectSpeed: subject.speed,
      subjectCurvature: smp.curvature,
      isDrifting: subject.isDrifting,
      countdownActive: this.sim.countdown > 0,
      rearviewHeld: this.rearviewHeld,
      forceTvReplayMode: this.cameraMode === 'tv_replay',
      autoCornerCinematicEnabled:
        this.autoCinematicCorners && this.cameraMode !== 'helicopter',
      dt,
    });

    const cinematicEase = tvPose.active
      ? tvPose.blend * tvPose.blend * (3 - 2 * tvPose.blend)
      : 0;

    if (cinematicEase > 0.005) {
      this._tvDesired.set(tvPose.cameraPos.x, tvPose.cameraPos.y, tvPose.cameraPos.z);
      this._tvLook.set(tvPose.lookAtPos.x, tvPose.lookAtPos.y, tvPose.lookAtPos.z);
      this._camDesired.lerp(this._tvDesired, cinematicEase);
      this._camLook.lerp(this._tvLook, cinematicEase);
    }

    const targetFov = THREE.MathUtils.lerp(baseTargetFov, tvPose.targetFov, cinematicEase);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7.5, dt);
    this.camera.updateProjectionMatrix();

    // Sync TV Replay telemetry to React HUD only on state changes (zero 60Hz thrash)
    const nextCinematicActive = tvPose.active && cinematicEase > 0.18;
    const nextCinematicLabel = nextCinematicActive ? tvPose.shotShortLabel : null;
    const nextCinematicCorner = nextCinematicActive ? tvPose.cornerNumber : null;
    const nextCinematicAuto = nextCinematicActive ? tvPose.isAutoCornerShot : false;
    if (
      nextCinematicActive !== this.activeCinematicActive ||
      nextCinematicLabel !== this.activeCinematicLabel ||
      nextCinematicCorner !== this.activeCinematicCornerNumber ||
      nextCinematicAuto !== this.activeCinematicIsAutoCorner
    ) {
      this.activeCinematicActive = nextCinematicActive;
      this.activeCinematicLabel = nextCinematicLabel;
      this.activeCinematicCornerNumber = nextCinematicCorner;
      this.activeCinematicIsAutoCorner = nextCinematicAuto;
      this.emitCameraTelemetry();
    }

    const posLambda =
      cinematicEase > 0.75
        ? 14.5
        : this.cameraMode === 'helicopter'
          ? 7.5
          : 10.5;
    const lookLambda = cinematicEase > 0.35 ? 16.5 : 13.5;
    const posAlpha = 1 - Math.exp(-posLambda * dt);
    const lookAlpha = 1 - Math.exp(-lookLambda * dt);
    this.camera.position.lerp(this._camDesired, posAlpha);
    this._camCurrentLook.lerp(this._camLook, lookAlpha);

    // Trauma-squared Burnout 3 camera shake (subtle on gimbaled TV/helicopter/rival cams)
    const baseShakeScale =
      this.cameraMode === 'helicopter' || this.cameraMode === 'rival_cam' ? 0.35 : 1.0;
    const shakeScale = THREE.MathUtils.lerp(baseShakeScale, 0.22, cinematicEase);
    const shake = this.sim.cameraTrauma * this.sim.cameraTrauma * shakeScale;
    if (shake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.95;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.72;
    }

    this.camera.lookAt(this._camCurrentLook);

    // Subtle dynamic camera roll banking into high-speed drifts/corners (leveled smoothly during TV broadcast shots)
    const rawBank =
      this.cameraMode === 'mario_far' || this.cameraMode === 'burnout_close'
        ? Math.max(-0.055, Math.min(0.055, -subject.steerSmoothed * 0.032 - (subject.isDrifting ? subject.driftDir * 0.022 : 0)))
        : 0;
    const targetBank = rawBank * (1 - cinematicEase);
    this.cameraBankRoll = THREE.MathUtils.damp(this.cameraBankRoll, targetBank, 8.5, dt);
    if (Math.abs(this.cameraBankRoll) > 0.0005) {
      this.camera.rotateZ(this.cameraBankRoll);
    }
  }

  private applySevereCollisionImpact(
    kartId: string,
    impactLocal: { x: number; y: number; z: number },
    severity: number,
    fallbackPos: { x: number; y: number; z: number },
    sparkCount: number,
    blackSmokeCount: number,
    smokeScale: number,
  ): void {
    const rig = this.kartRigs.get(kartId);
    let ix = fallbackPos.x;
    let iy = fallbackPos.y + 0.65;
    let iz = fallbackPos.z;
    let dirX = 0;
    let dirY = 0.65;
    let dirZ = 0;
    let groundY = fallbackPos.y;

    if (rig) {
      const impact = buildDamageImpact(impactLocal.x, impactLocal.y, impactLocal.z, severity);
      applyVehicleDeformation(rig.deformation, impact);

      rig.root.updateMatrixWorld(true);
      this._impactWorld
        .set(impact.localPoint.x, impact.localPoint.y, impact.localPoint.z)
        .applyMatrix4(rig.bodyGroup.matrixWorld);
      this._impactCenterWorld.set(0, 0.5, 0).applyMatrix4(rig.bodyGroup.matrixWorld);
      this._impactDirWorld
        .subVectors(this._impactWorld, this._impactCenterWorld)
        .normalize();

      ix = this._impactWorld.x;
      iy = this._impactWorld.y;
      iz = this._impactWorld.z;
      dirX = this._impactDirWorld.x;
      dirY = Math.max(0.35, this._impactDirWorld.y + 0.45);
      dirZ = this._impactDirWorld.z;
      groundY = rig.root.position.y;
    }

    if (sparkCount > 0) {
      this.vfxParticles.emitCollisionSparkShower(
        ix,
        iy,
        iz,
        dirX,
        dirY,
        dirZ,
        groundY,
        sparkCount,
        14 + severity * 12,
      );
    }
    if (blackSmokeCount > 0) {
      this.vfxParticles.emitCollisionBlackSmokeBurst(
        ix,
        iy + 0.15,
        iz,
        dirX * 3.2,
        1.6 + severity * 1.4,
        dirZ * 3.2,
        blackSmokeCount,
        smokeScale,
      );
    }
  }

  private processSimEvents(): void {
    for (const evt of this.sim.events) {
      if (this.phase === 'playing') {
        this.sound.handleEvent(evt);
      }
      if (evt.type === 'item_pickup') {
        this.spawnCrystalShatter(evt.worldPos.x, evt.worldPos.y, evt.worldPos.z);
      } else if (evt.type === 'item_ready') {
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.8, evt.worldPos.z, 0xfacc15);
      } else if (evt.type === 'takedown' || evt.type === 'wreck') {
        const victimId = evt.deformTargetId ?? evt.targetId ?? evt.actorId;
        const localImpact = evt.impactLocal ?? { x: 0, y: 0.56, z: 1.82 };
        this.applySevereCollisionImpact(
          victimId,
          localImpact,
          Math.max(0.85, evt.intensity),
          evt.worldPos,
          38,
          14,
          2.45,
        );
        // If another kart delivered a heavy takedown slam, give the attacker minor bumper crunch too
        if (evt.type === 'takedown' && evt.actorId !== victimId) {
          const attackerLocal = {
            x: -localImpact.x,
            y: localImpact.y,
            z: Math.abs(localImpact.z) > 1.0 ? -localImpact.z : localImpact.z,
          };
          this.applySevereCollisionImpact(
            evt.actorId,
            attackerLocal,
            0.34,
            evt.worldPos,
            0,
            0,
            1.2,
          );
        }
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.8, evt.worldPos.z, 0xf97316, 5.4);
      } else if (evt.type === 'traffic_check') {
        const targetId = evt.deformTargetId ?? evt.actorId;
        const localImpact = evt.impactLocal ?? { x: 0, y: 0.5, z: 1.86 };
        this.applySevereCollisionImpact(
          targetId,
          localImpact,
          0.62,
          evt.worldPos,
          26,
          9,
          2.05,
        );
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.7, evt.worldPos.z, 8, 0x38bdf8, 12, 1.0);
      } else if (evt.type === 'kart_bump') {
        const localImpact = evt.impactLocal ?? { x: 0, y: 0.52, z: 1.8 };
        const sev = Math.max(0.35, evt.intensity);
        if (sev >= 0.45) {
          const primaryId = evt.deformTargetId ?? evt.actorId;
          this.applySevereCollisionImpact(
            primaryId,
            localImpact,
            sev * 0.72,
            evt.worldPos,
            20,
            7,
            1.8,
          );
          if (evt.targetId && evt.targetId !== primaryId) {
            const oppositeLocal = {
              x: -localImpact.x,
              y: localImpact.y,
              z: Math.abs(localImpact.z) > 1.0 ? -localImpact.z : localImpact.z,
            };
            this.applySevereCollisionImpact(
              evt.targetId,
              oppositeLocal,
              sev * 0.68,
              evt.worldPos,
              0,
              0,
              1.4,
            );
          }
        } else {
          this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.6, evt.worldPos.z, 12, 0xfef08a, 12, 1.0);
        }
      } else if (evt.type === 'wall_scrape') {
        const targetId = evt.deformTargetId ?? evt.actorId;
        const localImpact = evt.impactLocal ?? { x: -0.98, y: 0.52, z: 0.96 };
        const sev = Math.max(0.55, evt.intensity);
        this.applySevereCollisionImpact(
          targetId,
          localImpact,
          sev * 0.86,
          evt.worldPos,
          26,
          9,
          1.95,
        );
      } else if (evt.type === 'miniturbo') {
        const mtHex =
          evt.intensity >= 1.25 ? 0xc084fc : evt.intensity >= 0.9 ? 0xf97316 : 0x38bdf8;
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.4, evt.worldPos.z, 18, mtHex, 12, 1.15);
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.35, evt.worldPos.z, mtHex, 4.5);
      } else if (evt.type === 'boost_pad') {
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.4, evt.worldPos.z, 16, 0x38bdf8, 12, 1.1);
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.32, evt.worldPos.z, 0x38bdf8, 4.2);
      } else if (evt.type === 'ramp_launch') {
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.3, evt.worldPos.z, 16, 0xfacc15, 12, 1.15);
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.4, evt.worldPos.z, 0xf59e0b);
      } else if (evt.type === 'air_trick') {
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.9, evt.worldPos.z, 20, 0x38bdf8, 13, 1.2);
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 1.0, evt.worldPos.z, 10, 0xc084fc, 11, 1.0);
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.8, evt.worldPos.z, 0xa855f7);
      } else if (evt.type === 'rocket_start') {
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.4, evt.worldPos.z, 24, 0x38bdf8, 15, 1.35);
        this.spawnParticles(evt.worldPos.x, evt.worldPos.y + 0.5, evt.worldPos.z, 12, 0xfacc15, 12, 1.1);
        this.spawnShockwave(evt.worldPos.x, evt.worldPos.y + 0.5, evt.worldPos.z, 0x38bdf8);
      } else if (evt.type === 'race_finish' && this.phase === 'playing') {
        this.phase = 'gameover';
        this.callbacks.onRaceFinish(extractRaceResult(this.sim));
      }
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const frameElapsed = Math.min(Math.max((now - this.lastTimeMs) / 1000, 0), 0.25);
    this.lastTimeMs = now;

    // Safe fixed-max substepping (<= 0.045s per step) preserves determinism & real-time pacing on slow devices
    const maxStep = 0.045;
    const steps = Math.max(1, Math.ceil(frameElapsed / maxStep));
    const stepDt = frameElapsed / steps;

    if (this.phase === 'playing') {
      const input = this.collectPlayerInput();
      for (let s = 0; s < steps; s++) {
        stepSimulation(this.sim, input, stepDt, false);
        this.processSimEvents();
      }
      const p = this.sim.karts[0];
      this.sound.updateContinuous(
        p.speed * 3.6,
        p.rpm,
        p.gear,
        p.isBoosting || p.miniTurboTimer > 0,
        p.isDrifting,
        true,
        p.tireSlip,
        p.turboSpool,
        p.throttleSmoothed,
        p.isBraking ? 1 : 0,
        p.longitudinalAccel,
      );
    } else if (this.phase === 'title') {
      const attractInput = {
        throttle: true,
        brake: false,
        left: false,
        right: false,
        drift: false,
        nitro: false,
        useItem: false,
      };
      for (let s = 0; s < steps; s++) {
        stepSimulation(this.sim, attractInput, stepDt, true);
        this.processSimEvents();
      }
    }

    if (this.phase !== 'paused') {
      this.syncMeshesToSim(frameElapsed);
      this.vfxParticles.update(this.worldAnimTime, this.renderer.getPixelRatio());
      this.stepCrystalEffects(frameElapsed);
      this.updateCamera(frameElapsed);
    }

    this.renderer.render(this.scene, this.camera);

    // Real Screen-Space Exhaust Heat-Distortion Pass (copies rendered color buffer without re-rendering world!)
    if (this.anyHeatPlumeActive && this.heatBgTexture) {
      this.renderer.copyFramebufferToTexture(this.heatBgTexture);
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.render(this.heatScene, this.camera);
      this.renderer.autoClear = prevAutoClear;
    }

    // Throttle React HUD updates to <= 12Hz so React never thrashes the 60fps loop
    this.hudThrottleAccum += frameElapsed;
    if (this.hudThrottleAccum >= 0.085 && this.phase === 'playing') {
      this.hudThrottleAccum = 0;
      const snap = extractHudSnapshot(this.sim);
      if (this.cameraMode === 'rival_cam') {
        const specKart = this.sim.karts[this.rivalCamIndex];
        if (specKart) {
          snap.pilotId = specKart.pilotVisualId;
          snap.pilotAnimState = specKart.pilotAnimState;
        }
        this.emitCameraTelemetry();
      }
      this.callbacks.onHudUpdate(snap);
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.unsubscribeCustomFrames?.();
    this.unsubscribeCustomFrames = null;
    this.customCarTexture?.dispose();
    this.customCarTexture = null;
    for (const rig of this.kartRigs.values()) {
      resetVehicleDeformation(rig.deformation);
      rig.hullMaterial.dispose();
      rig.flameMat.dispose();
      rig.underglowMat.dispose();
      rig.heatPlumeMat.dispose();
      this.heatScene.remove(rig.heatPlumeGroup);
    }
    this.heatBgTexture?.dispose();
    this.heatBgTexture = null;
    this.kartRigs.clear();
    for (const sw of this.shockwaves) {
      sw.material.dispose();
    }
    this.vfxParticles.dispose();
    this.shardInstMesh.geometry.dispose();
    (this.shardInstMesh.material as THREE.Material).dispose();
    this.skidInstMesh.geometry.dispose();
    (this.skidInstMesh.material as THREE.Material).dispose();
    this.resizeObserver.disconnect();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
