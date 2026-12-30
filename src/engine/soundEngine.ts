import { SimEvent } from './types';
import {
  computeProceduralAudioFrame,
  createExhaustSaturationCurve,
  getEngineAcousticProfile,
} from './proceduralAudioDsp';
import { VehicleArchetypeId } from './vehicleCatalog';

export class RacingSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Multi-harmonic Engine Roar DSP chain
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineOvertoneOsc: OscillatorNode | null = null;
  private engineSubGain: GainNode | null = null;
  private engineOvertoneGain: GainNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Shared looping noise buffer + Acceleration Intake Air-Rush & Braking/Tire DSP chains
  private noiseBuffer: AudioBuffer | null = null;
  private intakeNoise: AudioBufferSourceNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private tireNoise: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private brakeGrindNoise: AudioBufferSourceNode | null = null;
  private brakeGrindFilter: BiquadFilterNode | null = null;
  private brakeGrindGain: GainNode | null = null;

  private brakeSquealOsc: OscillatorNode | null = null;
  private brakeSquealFilter: BiquadFilterNode | null = null;
  private brakeSquealGain: GainNode | null = null;

  private archetype: VehicleArchetypeId = 'porsche_911_gt3rs';
  private nextOverrunPopAt = 0;
  private muted = false;
  private initialized = false;

  public setVehicleArchetype(archetype: VehicleArchetypeId): void {
    this.archetype = archetype;
    if (this.engineShaper) {
      const profile = getEngineAcousticProfile(archetype);
      this.engineShaper.curve = createExhaustSaturationCurve(
        profile.saturationDrive,
      ) as Float32Array<ArrayBuffer>;
    }
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 1. MULTI-HARMONIC ENGINE ROAR + NONLINEAR EXHAUST WAVESHAPER
      const profile = getEngineAcousticProfile(this.archetype);
      const shaper = ctx.createWaveShaper();
      shaper.curve = createExhaustSaturationCurve(
        profile.saturationDrive,
      ) as Float32Array<ArrayBuffer>;
      shaper.oversample = '2x';

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 2.4;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.0001;
      shaper.connect(filter);
      filter.connect(engGain);
      engGain.connect(master);

      const coreOsc = ctx.createOscillator();
      coreOsc.type = 'sawtooth';
      coreOsc.frequency.value = profile.idleFreqHz;
      coreOsc.connect(shaper);
      coreOsc.start();

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = profile.idleFreqHz * 0.5;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.55;
      subOsc.connect(subGain);
      subGain.connect(shaper);
      subOsc.start();

      const overOsc = ctx.createOscillator();
      overOsc.type = 'sawtooth';
      overOsc.frequency.value = profile.idleFreqHz * profile.harmonic2Ratio;
      const overGain = ctx.createGain();
      overGain.gain.value = 0.32;
      overOsc.connect(overGain);
      overGain.connect(shaper);
      overOsc.start();

      this.engineOsc = coreOsc;
      this.engineSubOsc = subOsc;
      this.engineOvertoneOsc = overOsc;
      this.engineSubGain = subGain;
      this.engineOvertoneGain = overGain;
      this.engineShaper = shaper;
      this.engineFilter = filter;
      this.engineGain = engGain;

      // Shared white-noise buffer for intake air-rush, tire screech, brake grind & backfire pops
      const sampleRate = ctx.sampleRate || 44100;
      const noiseBuf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      // 2. ACCELERATION INTAKE AIR-RUSH LAYER
      const intakeSrc = ctx.createBufferSource();
      intakeSrc.buffer = noiseBuf;
      intakeSrc.loop = true;
      const iFilter = ctx.createBiquadFilter();
      iFilter.type = 'bandpass';
      iFilter.frequency.value = profile.intakeResonanceHz;
      iFilter.Q.value = 1.8;
      const iGain = ctx.createGain();
      iGain.gain.value = 0.0001;
      intakeSrc.connect(iFilter);
      iFilter.connect(iGain);
      iGain.connect(master);
      intakeSrc.start();
      this.intakeNoise = intakeSrc;
      this.intakeFilter = iFilter;
      this.intakeGain = iGain;

      // 3. FORCED INDUCTION (TURBO / SUPERCHARGER SPOOL WHINE)
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'triangle';
      turboOsc.frequency.value = profile.inductionPitchBaseHz;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0.0001;
      turboOsc.connect(turboGain);
      turboGain.connect(master);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      // 4. TIRE RUBBER SCREECH BANDPASS LAYER
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tFilter = ctx.createBiquadFilter();
      tFilter.type = 'bandpass';
      tFilter.frequency.value = 1180;
      tFilter.Q.value = 4.2;
      const tGain = ctx.createGain();
      tGain.gain.value = 0.0001;
      tireSrc.connect(tFilter);
      tFilter.connect(tGain);
      tGain.connect(master);
      tireSrc.start();
      this.tireNoise = tireSrc;
      this.tireFilter = tFilter;
      this.tireGain = tGain;

      // 5. CARBON-CERAMIC BRAKE DISC SQUEAL + ASPHALT BRAKE BITE LAYER
      const grindSrc = ctx.createBufferSource();
      grindSrc.buffer = noiseBuf;
      grindSrc.loop = true;
      const gFilter = ctx.createBiquadFilter();
      gFilter.type = 'bandpass';
      gFilter.frequency.value = 560;
      gFilter.Q.value = 2.1;
      const gGain = ctx.createGain();
      gGain.gain.value = 0.0001;
      grindSrc.connect(gFilter);
      gFilter.connect(gGain);
      gGain.connect(master);
      grindSrc.start();
      this.brakeGrindNoise = grindSrc;
      this.brakeGrindFilter = gFilter;
      this.brakeGrindGain = gGain;

      const squealOsc = ctx.createOscillator();
      squealOsc.type = 'sine';
      squealOsc.frequency.value = profile.brakeSquealFreqHz;
      const sFilter = ctx.createBiquadFilter();
      sFilter.type = 'bandpass';
      sFilter.frequency.value = profile.brakeSquealFreqHz;
      sFilter.Q.value = 9.0;
      const sGain = ctx.createGain();
      sGain.gain.value = 0.0001;
      squealOsc.connect(sFilter);
      sFilter.connect(sGain);
      sGain.connect(master);
      squealOsc.start();
      this.brakeSquealOsc = squealOsc;
      this.brakeSquealFilter = sFilter;
      this.brakeSquealGain = sGain;

      this.initialized = true;
    } catch {
      // Ignore Web Audio errors in headless environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    speedKmh: number,
    rpm: number,
    gear: number,
    isBoosting: boolean,
    isDrifting: boolean,
    active: boolean,
    tireSlip = 0,
    turboSpool = 0,
    throttle = 0.75,
    brake = 0,
    longitudinalAccel = 0,
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.intakeGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.tireGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.turboGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.brakeGrindGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.brakeSquealGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      return;
    }

    const frame = computeProceduralAudioFrame({
      speedKmh,
      rpm,
      gear,
      throttle,
      brake,
      longitudinalAccel,
      isBoosting,
      isDrifting,
      tireSlip,
      turboSpool,
      timeSec: now,
      archetype: this.archetype,
    });

    // 1. Multi-harmonic Engine Roar
    this.engineOsc.frequency.setTargetAtTime(frame.coreFreqHz, now, 0.035);
    this.engineSubOsc.frequency.setTargetAtTime(frame.subFreqHz, now, 0.035);
    this.engineOvertoneOsc?.frequency.setTargetAtTime(frame.overtoneFreqHz, now, 0.035);
    this.engineFilter.frequency.setTargetAtTime(frame.engineFilterHz, now, 0.045);
    this.engineFilter.Q.setTargetAtTime(frame.engineFilterQ, now, 0.05);
    this.engineGain.gain.setTargetAtTime(frame.engineGain, now, 0.045);
    this.engineSubGain?.gain.setTargetAtTime(
      Math.max(0.2, frame.subGain / Math.max(0.04, frame.engineGain)),
      now,
      0.05,
    );
    this.engineOvertoneGain?.gain.setTargetAtTime(
      Math.max(0.12, frame.overtoneGain / Math.max(0.04, frame.engineGain)),
      now,
      0.05,
    );

    // 2. Acceleration Intake Air-Rush & Forced Induction Whine
    if (this.intakeFilter && this.intakeGain) {
      this.intakeFilter.frequency.setTargetAtTime(frame.intakeFreqHz, now, 0.05);
      this.intakeGain.gain.setTargetAtTime(frame.intakeGain, now, 0.05);
    }
    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(frame.inductionFreqHz, now, 0.055);
      this.turboGain.gain.setTargetAtTime(frame.inductionGain, now, 0.055);
    }

    // 3. Carbon-Ceramic Braking Squeal, Brake Bite Grind & Dual-Band Tire Screech
    if (this.tireFilter && this.tireGain) {
      this.tireFilter.frequency.setTargetAtTime(frame.tireScreechFreqHz, now, 0.045);
      this.tireGain.gain.setTargetAtTime(frame.tireScreechGain, now, 0.04);
    }
    if (this.brakeGrindFilter && this.brakeGrindGain) {
      this.brakeGrindFilter.frequency.setTargetAtTime(frame.brakeGrindFreqHz, now, 0.04);
      this.brakeGrindGain.gain.setTargetAtTime(frame.brakeGrindGain, now, 0.035);
    }
    if (this.brakeSquealOsc && this.brakeSquealFilter && this.brakeSquealGain) {
      this.brakeSquealOsc.frequency.setTargetAtTime(frame.brakeSquealFreqHz, now, 0.03);
      this.brakeSquealFilter.frequency.setTargetAtTime(frame.brakeSquealFreqHz, now, 0.03);
      this.brakeSquealGain.gain.setTargetAtTime(frame.brakeSquealGain, now, 0.03);
    }

    // 4. Exhaust Decel Overrun Burble / Crackle Pops when lifting off throttle or braking hard
    if (
      frame.overrunBurbleLevel > 0.25 &&
      this.ctx.state === 'running' &&
      now >= this.nextOverrunPopAt
    ) {
      const interval = 0.065 + Math.random() * (0.14 - frame.overrunBurbleLevel * 0.06);
      this.nextOverrunPopAt = now + interval;
      this.playExhaustPop(0.05 + frame.overrunBurbleLevel * 0.075, now);
    }
  }

  public handleEvent(evt: SimEvent): void {
    if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    switch (evt.type) {
      case 'hop':
        this.playTone(220, 340, 0.09, 'triangle', 0.14, now);
        break;
      case 'miniturbo':
        this.playTone(320, 740, 0.24, 'sawtooth', 0.22, now);
        this.playTone(480, 960, 0.18, 'triangle', 0.16, now + 0.04);
        break;
      case 'boost_pad':
        this.playTone(400, 920, 0.22, 'sawtooth', 0.2, now);
        break;
      case 'near_miss':
        this.playTone(580, 360, 0.14, 'sine', 0.16, now);
        break;
      case 'item_pickup':
        this.playTone(1760, 2640, 0.08, 'sine', 0.16, now);
        this.playTone(2349, 1180, 0.11, 'triangle', 0.15, now + 0.02);
        this.playTone(1318, 2093, 0.12, 'sine', 0.14, now + 0.05);
        this.playTone(659.25, 1046.5, 0.16, 'triangle', 0.16, now + 0.08);
        break;
      case 'item_ready':
        this.playTone(783.99, 1046.5, 0.11, 'triangle', 0.2, now);
        this.playTone(1046.5, 1567.98, 0.18, 'sine', 0.2, now + 0.08);
        break;
      case 'item_fire':
        this.playTone(640, 210, 0.2, 'square', 0.18, now);
        break;
      case 'takedown':
        this.playTone(135, 34, 0.42, 'sawtooth', 0.4, now);
        this.playTone(540, 110, 0.24, 'square', 0.24, now);
        this.playTone(880, 1320, 0.22, 'triangle', 0.18, now + 0.14);
        break;
      case 'wreck':
        this.playTone(180, 42, 0.36, 'sawtooth', 0.34, now);
        break;
      case 'wall_scrape':
        this.playTone(260, 140, 0.12, 'sawtooth', 0.15, now);
        break;
      case 'kart_bump':
        this.playTone(170, 72, 0.14, 'square', 0.24, now);
        this.playTone(420, 190, 0.09, 'sawtooth', 0.16, now);
        break;
      case 'traffic_check':
        this.playTone(155, 52, 0.24, 'sawtooth', 0.32, now);
        this.playTone(480, 780, 0.16, 'triangle', 0.18, now + 0.04);
        break;
      case 'gear_shift':
        // Punchy motorsport upshift ignition cut + exhaust backfire crack
        this.playExhaustPop(0.11 + evt.intensity * 0.08, now);
        this.playTone(152, 72, 0.075, 'triangle', 0.15, now);
        break;
      case 'downshift_blip':
        // Crisp heel-toe rev-match exhaust bark + double overrun crackle
        this.playTone(165, 290, 0.09, 'sawtooth', 0.15 * evt.intensity, now);
        this.playExhaustPop(0.085 * evt.intensity, now + 0.04);
        this.playExhaustPop(0.065 * evt.intensity, now + 0.095);
        break;
      case 'brake_lockup':
        // Instant carbon-ceramic caliper bite + short rubber threshold lock chirp
        this.playNoiseBurst(1650, 4.8, 0.13, 0.14 * evt.intensity, now);
        this.playTone(3120, 2680, 0.11, 'sine', 0.075 * evt.intensity, now);
        break;
      case 'turbo_blowoff':
        // Wastegate compressor surge flutter ("pssh-tutu-tu")
        this.playNoiseBurst(2600, 3.4, 0.07, 0.11 * evt.intensity, now);
        this.playNoiseBurst(2150, 4.2, 0.06, 0.085 * evt.intensity, now + 0.075);
        this.playNoiseBurst(1780, 4.8, 0.065, 0.06 * evt.intensity, now + 0.14);
        break;
      case 'countdown_beep':
        this.playTone(440, 430, 0.16, 'triangle', 0.24, now);
        break;
      case 'countdown_go':
        this.playTone(880, 1175, 0.3, 'sawtooth', 0.28, now);
        this.playTone(587.33, 880, 0.26, 'triangle', 0.22, now + 0.03);
        break;
      case 'rocket_start':
        this.playTone(300, 1180, 0.34, 'sawtooth', 0.3, now);
        this.playTone(620, 1560, 0.26, 'triangle', 0.22, now + 0.05);
        this.playExhaustPop(0.18, now + 0.02);
        break;
      case 'ramp_launch':
        this.playTone(240, 680, 0.24, 'triangle', 0.22, now);
        this.playTone(380, 920, 0.18, 'sine', 0.16, now + 0.04);
        break;
      case 'air_trick':
        this.playTone(587.33, 880, 0.12, 'triangle', 0.22, now);
        this.playTone(880, 1318.5, 0.2, 'sine', 0.24, now + 0.07);
        break;
      case 'combo_up':
        this.playTone(
          740 + Math.min(600, evt.intensity * 180),
          980 + Math.min(600, evt.intensity * 180),
          0.11,
          'sine',
          0.14,
          now,
        );
        break;
      case 'lap_complete':
      case 'race_finish':
        this.playTone(523.25, 523.25, 0.12, 'triangle', 0.22, now);
        this.playTone(659.25, 659.25, 0.12, 'triangle', 0.22, now + 0.11);
        this.playTone(783.99, 1046.5, 0.28, 'triangle', 0.26, now + 0.22);
        break;
    }
  }

  private playExhaustPop(volume: number, startTime: number): void {
    this.playNoiseBurst(260 + Math.random() * 140, 1.4, 0.055, volume, startTime);
    this.playTone(118, 46, 0.06, 'triangle', volume * 0.85, startTime);
  }

  private playNoiseBurst(
    centerFreq: number,
    q: number,
    duration: number,
    volume: number,
    startTime: number,
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime, Math.random() * 0.8);
    src.stop(startTime + duration + 0.02);
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    startTime: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    const jitter = 0.94 + Math.random() * 0.12;
    osc.frequency.setValueAtTime(startFreq * jitter, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq * jitter), startTime + duration);

    gain.gain.setValueAtTime(Math.max(0.001, volume), startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.engineOvertoneOsc?.stop();
      this.intakeNoise?.stop();
      this.tireNoise?.stop();
      this.turboOsc?.stop();
      this.brakeGrindNoise?.stop();
      this.brakeSquealOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
