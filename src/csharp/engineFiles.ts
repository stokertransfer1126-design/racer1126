import { EngineTuning } from '../engine/types';

export interface CSharpModuleFile {
  id: string;
  fileName: string;
  title: string;
  summary: string;
  category: 'Núcleo' | 'Mario Kart' | 'Burnout' | 'Pista e IA' | 'Audio DSP';
  code: string;
}

function fmtF(val: number): string {
  return `${val.toFixed(2)}f`;
}

export function generateCSharpEngineFiles(tuning: EngineTuning): CSharpModuleFile[] {
  return [
    {
      id: 'tuning',
      fileName: 'EngineTuningConfig.cs',
      title: 'Configuración Física Sincronizada',
      summary: 'Parámetros live del motor híbrido (se actualiza en tiempo real con los controles).',
      category: 'Núcleo',
      code: `using System;

namespace ApexBurnoutKart.Core
{
    /// <summary>
    /// Configuración serializable del motor híbrido Mario Kart + Burnout.
    /// Compatible con Unity (ScriptableObject/Inspector), Godot C# y .NET 8.
    /// </summary>
    [Serializable]
    public sealed class EngineTuningConfig
    {
        // Velocidad y aceleración base (m/s)
        public float MaxBaseSpeed { get; set; } = ${fmtF(tuning.maxBaseSpeed)};
        public float NitroSpeedMultiplier { get; set; } = ${fmtF(tuning.nitroSpeedMultiplier)};
        public float MiniTurboBonus { get; set; } = ${fmtF(tuning.miniTurboBonus)};

        // Dinámica de derrape estilo Mario Kart
        public float DriftGripFactor { get; set; } = ${fmtF(tuning.driftGripFactor)};
        public float DriftTier1Seconds { get; set; } = 0.75f; // Mini-Turbo Azul
        public float DriftTier2Seconds { get; set; } = 1.65f; // Super Mini-Turbo Naranja
        public float DriftTier3Seconds { get; set; } = 2.65f; // Ultra Mini-Turbo Morado

        // Combate, riesgo y derribos estilo Burnout
        public float TakedownImpulseThreshold { get; set; } = ${fmtF(tuning.takedownImpulseThreshold)};
        public float NitroChargeRate { get; set; } = ${fmtF(tuning.nitroChargeRate)};
        public float TakedownNitroReward { get; set; } = 50.0f;
        public float TakedownMaxBarExtension { get; set; } = 12.5f;
        public float MaxExtendedNitroCapacity { get; set; } = 150.0f;

        // Carrera e Inteligencia Artificial
        public float AiAggression { get; set; } = ${fmtF(tuning.aiAggression)};
        public int TotalLaps { get; set; } = ${tuning.totalLaps};

        // Audio Procedural DSP (rugido de motor, aceleración/turbo y frenada)
        public float ExhaustRoarGain { get; set; } = 1.00f;
        public float AccelerationIntakeGain { get; set; } = 0.85f;
        public float BrakeSquealGain { get; set; } = 0.90f;
        public float OverrunCrackleIntensity { get; set; } = 0.82f;
    }
}`,
    },
    {
      id: 'core',
      fileName: 'HybridRacingEngine.cs',
      title: 'Motor Principal Fixed-Timestep',
      summary: 'Bucle determinista, hitstop de impacto, cámara lenta Takedown y bus de eventos.',
      category: 'Núcleo',
      code: `using System;
using System.Collections.Generic;
using System.Numerics;

namespace ApexBurnoutKart.Core
{
    public enum RacePhase { Title, Playing, Paused, Finished }

    public enum CameraDirectorMode { MarioKartFar, BurnoutClose, Helicopter, RivalCam, PackBattle }

    public struct DriverInput
    {
        public bool Throttle;
        public bool Brake;
        public bool SteerLeft;
        public bool SteerRight;
        /// <summary>Eje analógico continuo [-1..+1] desde Joystick táctil o Gamepad físico.</summary>
        public float SteerAxis;
        public bool DriftHop;
        public bool BurnoutNitro;
        public bool UseItem;
    }

    /// <summary>
    /// Orquestador central que fusiona derrape arcade + ítems (Mario Kart)
    /// con nitro por riesgo + derribos físicos con hitstop (Burnout).
    /// </summary>
    public sealed class HybridRacingEngine
    {
        public EngineTuningConfig Config { get; }
        public SplineCircuitTrack Track { get; }
        public List<KartEntity> Karts { get; } = new();
        public PowerUpCombatSystem Combat { get; }
        public BurnoutBoostAndTakedown TakedownSystem { get; }
        public KartDriftController DriftController { get; }
        public RivalAIBrain AiBrain { get; }
        public ProceduralAudioSynth AudioSynth { get; }

        public float RaceTime { get; private set; }
        public float HitstopTimer { get; private set; }
        public float SlowMoTimer { get; private set; }
        public float CameraTrauma { get; private set; }
        public RacePhase Phase { get; private set; } = RacePhase.Playing;

        public event Action<KartEntity, KartEntity, string>? OnTakedown;
        public event Action<KartEntity, DriftTier>? OnMiniTurbo;
        public event Action<KartEntity>? OnNearMiss;
        public event Action<KartEntity, int>? OnLapCompleted;
        public event Action<KartEntity, int>? OnGearShift;
        public event Action<KartEntity, float>? OnDownshiftBlip;
        public event Action<KartEntity, float>? OnBrakeLockup;
        public event Action<KartEntity, float>? OnTurboBlowoff;

        public HybridRacingEngine(SplineCircuitTrack track, EngineTuningConfig config)
        {
            Track = track;
            Config = config;
            DriftController = new KartDriftController(config);
            TakedownSystem = new BurnoutBoostAndTakedown(config);
            Combat = new PowerUpCombatSystem(track, config);
            AiBrain = new RivalAIBrain(track, config);
            AudioSynth = new ProceduralAudioSynth(EngineAcousticProfile.PorscheGt3RsFlat6, config);

            DriftController.OnMiniTurboReleased += (k, tier) =>
            {
                if (k.IsPlayer) CameraTrauma = MathF.Min(1f, CameraTrauma + 0.18f + (int)tier * 0.08f);
                OnMiniTurbo?.Invoke(k, tier);
            };

            TakedownSystem.OnTakedownTriggered += (attacker, victim, label) =>
            {
                if (attacker.IsPlayer)
                {
                    HitstopTimer = 0.065f; // Congelación táctil estilo Burnout
                    SlowMoTimer = 0.32f;   // Impact-Time en cámara lenta
                    CameraTrauma = MathF.Min(1f, CameraTrauma + 0.88f);
                }
                OnTakedown?.Invoke(attacker, victim, label);
            };

            TakedownSystem.OnNearMissScored += (k) => OnNearMiss?.Invoke(k);
        }

        public void FixedStep(DriverInput playerInput, float rawDeltaTime)
        {
            if (Phase != RacePhase.Playing) return;

            float dt = Math.Clamp(rawDeltaTime, 0f, 0.05f);
            CameraTrauma = MathF.Max(0f, CameraTrauma - dt * 1.9f);

            // Hitstop congela la física pero mantiene vivo el render y la vibración de cámara
            if (HitstopTimer > 0f)
            {
                HitstopTimer = MathF.Max(0f, HitstopTimer - dt);
                return;
            }

            float timeScale = 1f;
            if (SlowMoTimer > 0f)
            {
                SlowMoTimer = MathF.Max(0f, SlowMoTimer - dt);
                timeScale = 0.42f;
            }

            float simDt = dt * timeScale;
            RaceTime += simDt;

            for (int i = 0; i < Karts.Count; i++)
            {
                var kart = Karts[i];
                DriverInput input = kart.IsPlayer && !kart.Finished
                    ? playerInput
                    : AiBrain.Evaluate(kart, Karts, Combat.ItemBoxes, RaceTime, simDt);

                if (input.UseItem)
                    Combat.UseHeldItem(kart, Karts, RaceTime);

                float prevSpeed = kart.Speed;
                int prevGear = kart.Gear;
                float prevSpool = kart.TurboSpool;
                bool wasBraking = kart.IsBraking;

                DriftController.StepKartKinematics(kart, input, Track, simDt);
                TakedownSystem.StepNitroAndGuardrail(kart, input, Track, simDt);
                CheckLapAndPads(kart, simDt);

                // Sincronizar telemetría longitudinal y transitorios acústicos con ProceduralAudioSynth
                if (kart.IsPlayer)
                {
                    float longAccel = (kart.Speed - prevSpeed) / MathF.Max(0.005f, simDt);
                    (int gear, float rpm, _) = DriftController.ComputeGearAndTorque(kart.Speed);
                    kart.Gear = gear;
                    kart.Rpm = rpm;
                    kart.IsBraking = input.Brake && kart.Speed > 2f && !kart.IsBoosting;

                    if (gear > prevGear && kart.Speed > 12f)
                    {
                        AudioSynth.TriggerGearShiftBackfire(0.45f + kart.TurboSpool * 0.45f);
                        OnGearShift?.Invoke(kart, gear);
                    }
                    else if (gear < prevGear && kart.Speed > 14f && (kart.IsBraking || !input.Throttle))
                    {
                        float intensity = MathF.Min(1f, 0.45f + kart.Speed / 70f);
                        AudioSynth.TriggerDownshiftBlip(intensity);
                        OnDownshiftBlip?.Invoke(kart, intensity);
                    }

                    if (!wasBraking && kart.IsBraking && kart.Speed > 26f)
                    {
                        float lockIntensity = MathF.Min(1f, kart.Speed / 65f);
                        AudioSynth.TriggerBrakeLockupChirp(lockIntensity);
                        OnBrakeLockup?.Invoke(kart, lockIntensity);
                    }

                    if (prevSpool > 0.62f && !input.Throttle && !kart.IsBoosting && kart.Speed > 20f)
                    {
                        AudioSynth.TriggerWastegateFlutter(prevSpool);
                        OnTurboBlowoff?.Invoke(kart, prevSpool);
                    }

                    AudioSynth.UpdateTelemetry(new ProceduralAudioTelemetry
                    {
                        SpeedKmh = kart.Speed * 3.6f,
                        Rpm = kart.Rpm,
                        Gear = kart.Gear,
                        Throttle = input.Throttle || kart.IsBoosting ? 1f : 0f,
                        Brake = kart.IsBraking ? 1f : 0f,
                        LongitudinalAccel = longAccel,
                        TireSlip = kart.TireSlip,
                        TurboSpool = kart.TurboSpool,
                        IsBoosting = kart.IsBoosting || kart.MiniTurboTimer > 0f,
                        IsDrifting = kart.IsDrifting
                    });
                }
            }

            // Resolver choques kart-vs-kart, roces Near-Miss y derribos Takedown
            TakedownSystem.ResolvePackCollisions(Karts, Track);

            // Actualizar proyectiles buscadores y minas de chatarra
            Combat.StepProjectilesAndHazards(Karts, TakedownSystem, simDt);

            UpdateLeaderboardRanks();
        }

        private void CheckLapAndPads(KartEntity kart, float dt)
        {
            float prevS = kart.TrackS;
            float ds = kart.Speed * dt;
            kart.TrackS = Track.WrapS(kart.TrackS + ds);
            kart.TotalDistance += ds;

            if (prevS > Track.TotalLength * 0.75f && kart.TrackS < Track.TotalLength * 0.25f)
            {
                kart.Lap++;
                if (kart.Lap > Config.TotalLaps && !kart.Finished)
                {
                    kart.Finished = true;
                    kart.FinishTime = RaceTime;
                    if (kart.IsPlayer) Phase = RacePhase.Finished;
                }
                else
                {
                    OnLapCompleted?.Invoke(kart, kart.Lap);
                }
            }
        }

        private void UpdateLeaderboardRanks()
        {
            Karts.Sort((a, b) => b.TotalDistance.CompareTo(a.TotalDistance));
            for (int i = 0; i < Karts.Count; i++) Karts[i].Rank = i + 1;
        }
    }
}`,
    },
    {
      id: 'drift',
      fileName: 'KartDriftController.cs',
      title: 'Derrape y Mini-Turbo (Mario Kart)',
      summary: 'Salto hop, contra-volanteo en curva, 3 niveles de chispas y recarga simultánea de Nitro.',
      category: 'Mario Kart',
      code: `using System;

namespace ApexBurnoutKart.Core
{
    public enum DriftTier { None = 0, Blue = 1, Orange = 2, Purple = 3 }

    /// <summary>
    /// Controlador de conducción arcade con salto Hop y derrape de 3 niveles.
    /// Fusiona la liberación de Mini-Turbo con recarga directa a la barra Burnout.
    /// </summary>
    public sealed class KartDriftController
    {
        private readonly EngineTuningConfig _cfg;

        public event Action<KartEntity, DriftTier>? OnMiniTurboReleased;

        public KartDriftController(EngineTuningConfig config) => _cfg = config;

        public void StepKartKinematics(
            KartEntity kart,
            DriverInput input,
            SplineCircuitTrack track,
            float dt)
        {
            if (kart.WreckTimer > 0f)
            {
                kart.StepWreckRecovery(dt);
                return;
            }

            // 1. Dirección analógica real (Joystick/Gamepad) + counter-steer snap y autocentrante
            bool hasAnalog = MathF.Abs(input.SteerAxis) > 0.001f;
            float rawSteer = hasAnalog
                ? Math.Clamp(input.SteerAxis, -1f, 1f)
                : (input.SteerRight ? 1f : 0f) - (input.SteerLeft ? 1f : 0f);
            if (rawSteer != 0f)
            {
                bool isCounterSteer = kart.SteerSmoothed != 0f && MathF.Sign(rawSteer) != MathF.Sign(kart.SteerSmoothed);
                float steerRate = hasAnalog ? 26.0f : (isCounterSteer ? 22.5f : 14.2f);
                kart.SteerSmoothed += (rawSteer - kart.SteerSmoothed) * MathF.Min(1f, dt * steerRate);
            }
            else
            {
                kart.SteerSmoothed += (0f - kart.SteerSmoothed) * MathF.Min(1f, dt * 15.5f);
            }
            float steer = kart.SteerSmoothed;
            TrackSample sample = track.SampleAt(kart.TrackS);

            // 2. Iniciar salto Hop + bloqueo de dirección de derrape
            bool canDrift = input.DriftHop && kart.Speed > 18f;
            if (canDrift && !kart.IsDrifting)
            {
                kart.HopVelocity = 5.6f;
                kart.IsDrifting = true;
                kart.DriftDirection = rawSteer != 0f
                    ? MathF.Sign(rawSteer)
                    : (sample.Curvature >= 0f ? 1 : -1);
                kart.DriftChargeSeconds = 0f;
                kart.CurrentDriftTier = DriftTier.None;
            }
            else if (!canDrift && kart.IsDrifting)
            {
                ReleaseDriftAndTriggerMiniTurbo(kart);
            }

            // 3. Física vertical del salto Hop + rebote elástico de suspensión
            if (kart.HopHeight > 0f || kart.HopVelocity != 0f)
            {
                kart.HopHeight += kart.HopVelocity * dt;
                kart.HopVelocity -= 28f * dt;
                if (kart.HopHeight <= 0f)
                {
                    kart.HopHeight = 0f;
                    kart.HopVelocity = 0f;
                    kart.SuspensionBounce = -0.22f; // Compresión al aterrizar
                }
            }
            kart.SuspensionBounce *= MathF.Max(0f, 1f - 9.5f * dt);

            // 4. Carga progresiva de 3 niveles + alimentación a barra Burnout
            if (kart.IsDrifting)
            {
                float apexBonus = MathF.Sign(rawSteer) == kart.DriftDirection ? 1.38f
                    : (rawSteer == 0f ? 1.0f : 0.68f);

                kart.DriftChargeSeconds += dt * apexBonus;
                kart.CurrentDriftTier = EvaluateTier(kart.DriftChargeSeconds);

                // Fusión Burnout: mantener un derrape limpio llena el Boost
                kart.AddNitro(14.0f * _cfg.NitroChargeRate * dt);
            }

            // 5. Curva asistida por peralte real + Trail-Braking Turn-In y cálculo de TireSlip
            float lowSpeedRamp = MathF.Min(1f, kart.Speed / 12f);
            float highSpeedStability = 1.0f - MathF.Min(0.14f, MathF.Max(0f, (kart.Speed - 48f) * 0.0035f));
            float trailBrakeTurnIn = (input.Brake && kart.Speed > 20f && !kart.IsDrifting) ? 1.18f : 1.0f;
            float targetLatVel = kart.IsDrifting
                ? (kart.DriftDirection * 13.8f + steer * 12.0f) * _cfg.DriftGripFactor * lowSpeedRamp
                : steer * 22.0f * lowSpeedRamp * highSpeedStability * trailBrakeTurnIn;

            float rawCentrifugal = -sample.Curvature * kart.Speed * 0.62f;
            float bankAssist = -MathF.Sin(sample.BankAngle) * 14.0f;
            float netCentrifugal = Math.Clamp(rawCentrifugal + bankAssist, -7.2f, 7.2f);
            float lateralGripRate = kart.IsDrifting ? 9.8f : 15.0f;
            kart.LateralVelocity += ((targetLatVel + netCentrifugal) - kart.LateralVelocity) * MathF.Min(1f, dt * lateralGripRate);
            kart.LateralOffset += kart.LateralVelocity * dt;
            float targetRoll = Math.Clamp(-(kart.LateralVelocity * 0.0034f + steer * 0.022f), -0.078f, 0.078f);
            kart.BodyRoll += (targetRoll - kart.BodyRoll) * MathF.Min(1f, dt * 14.0f);

            // Deslizamiento de llantas (para marcas 3D de caucho y chirrido bandpass)
            float rawSlip = kart.IsDrifting
                ? 0.68f + MathF.Min(0.32f, MathF.Abs(steer) * 0.35f)
                : (input.Brake && kart.Speed > 24f ? 0.58f : MathF.Max(0f, (MathF.Abs(kart.LateralVelocity) - 10.5f) * 0.07f));
            kart.TireSlip = Math.Clamp(rawSlip, 0f, 1f);

            // Presión de turbocompresor progresiva (TurboSpool) al acelerar
            float targetSpool = (input.Throttle || kart.IsBoosting) ? 1f : 0f;
            kart.TurboSpool += (targetSpool - kart.TurboSpool) * MathF.Min(1f, dt * (targetSpool > kart.TurboSpool ? 2.4f : 4.2f));
        }

        /// <summary>
        /// Caja de 6 velocidades con curva de torque progresiva realista (0-100 km/h suave) y cálculo de RPM.
        /// </summary>
        public (int Gear, float Rpm, float TorqueMult) ComputeGearAndTorque(float speed)
        {
            ReadOnlySpan<float> bounds = stackalloc float[] { 0f, 0.19f, 0.35f, 0.53f, 0.73f, 0.94f, 1.55f };
            ReadOnlySpan<float> torque = stackalloc float[] { 1.38f, 1.24f, 1.12f, 1.00f, 0.90f, 0.82f };
            float ratio = MathF.Max(0f, speed / MathF.Max(30f, _cfg.MaxBaseSpeed * 1.38f));
            int gear = 1;
            for (int g = 1; g <= 6; g++)
                if (ratio >= bounds[g - 1]) gear = g;

            float norm = Math.Clamp((ratio - bounds[gear - 1]) / MathF.Max(0.05f, bounds[gear] - bounds[gear - 1]), 0f, 1f);
            float rpm = MathF.Min(1f, gear == 1 ? 0.22f + norm * 0.78f : 0.44f + norm * 0.56f);
            return (gear, rpm, torque[gear - 1]);
        }

        /// <summary>
        /// Succión aerodinámica (Rebufo): seguir entre 4.5 m y 27 m detrás de un rival
        /// dentro de un corredor lateral de 2.45 m acelera y recarga Nitro Burnout.
        /// </summary>
        public void UpdateSlipstreamDrafting(KartEntity kart, List<KartEntity> karts, SplineCircuitTrack track, float dt)
        {
            if (kart.WreckTimer > 0f || kart.Speed < 24f)
            {
                kart.SlipstreamCharge = MathF.Max(0f, kart.SlipstreamCharge - dt * 2.2f);
                kart.IsDrafting = false;
                return;
            }

            bool inSlipstream = false;
            foreach (var other in karts)
            {
                if (other == kart || other.WreckTimer > 0f) continue;
                float ds = track.SignedDeltaS(kart.TrackS, other.TrackS);
                if (ds > 4.5f && ds < 27f && MathF.Abs(other.LateralOffset - kart.LateralOffset) < 2.45f)
                {
                    inSlipstream = true;
                    break;
                }
            }

            kart.SlipstreamCharge = inSlipstream
                ? MathF.Min(1f, kart.SlipstreamCharge + dt * 0.95f)
                : MathF.Max(0f, kart.SlipstreamCharge - dt * 1.45f);
            kart.IsDrafting = kart.SlipstreamCharge > 0.35f;

            if (kart.IsDrafting)
                kart.AddNitro(10.5f * _cfg.NitroChargeRate * dt);
        }

        private void ReleaseDriftAndTriggerMiniTurbo(KartEntity kart)
        {
            DriftTier tier = kart.CurrentDriftTier;
            if (tier != DriftTier.None)
            {
                float mult = tier switch
                {
                    DriftTier.Blue => 0.60f,
                    DriftTier.Orange => 1.00f,
                    DriftTier.Purple => 1.45f,
                    _ => 0f
                };

                kart.MiniTurboTimer = 0.70f + (int)tier * 0.45f;
                kart.MiniTurboPower = _cfg.MiniTurboBonus * mult;
                kart.AddNitro((8f + (int)tier * 7f) * _cfg.NitroChargeRate);
                OnMiniTurboReleased?.Invoke(kart, tier);
            }

            kart.IsDrifting = false;
            kart.DriftDirection = 0;
            kart.DriftChargeSeconds = 0f;
            kart.CurrentDriftTier = DriftTier.None;
        }

        public DriftTier EvaluateTier(float seconds)
        {
            if (seconds >= _cfg.DriftTier3Seconds) return DriftTier.Purple;
            if (seconds >= _cfg.DriftTier2Seconds) return DriftTier.Orange;
            if (seconds >= _cfg.DriftTier1Seconds) return DriftTier.Blue;
            return DriftTier.None;
        }
    }
}`,
    },
    {
      id: 'takedown',
      fileName: 'BurnoutBoostAndTakedown.cs',
      title: 'Nitro Burnout y Sistema Takedown',
      summary: 'Impulso cinético lateral, Wall Takedowns, roces Near-Miss y expansión de barra de Nitro.',
      category: 'Burnout',
      code: `using System;
using System.Collections.Generic;

namespace ApexBurnoutKart.Core
{
    /// <summary>
    /// Gestiona la barra de Nitro de riesgo/recompensa, detección de Near-Miss,
    /// rozamiento contra guardarraíles y resolución física de Derribos (Takedowns).
    /// </summary>
    public sealed class BurnoutBoostAndTakedown
    {
        private readonly EngineTuningConfig _cfg;

        public event Action<KartEntity, KartEntity, string>? OnTakedownTriggered;
        public event Action<KartEntity>? OnNearMissScored;

        public BurnoutBoostAndTakedown(EngineTuningConfig config) => _cfg = config;

        public void StepNitroAndGuardrail(
            KartEntity kart,
            DriverInput input,
            SplineCircuitTrack track,
            float dt)
        {
            if (kart.WreckTimer > 0f) return;

            // Quema de Nitro Burnout (permite superar la velocidad máxima base)
            kart.IsBoosting = input.BurnoutNitro && kart.Nitro > 1.5f && (input.Throttle || kart.Speed > 12f);
            if (kart.IsBoosting)
                kart.Nitro = MathF.Max(0f, kart.Nitro - 22f * dt);

            float topSpeed = _cfg.MaxBaseSpeed;
            if (kart.IsBoosting) topSpeed *= _cfg.NitroSpeedMultiplier;
            if (kart.OverdriveTimer > 0f) topSpeed *= 1.32f;
            if (kart.MiniTurboTimer > 0f) topSpeed += kart.MiniTurboPower;
            if (kart.IsDrafting) topSpeed += 12f * kart.SlipstreamCharge;

            // Aceleración progresiva realista con fricción sutil de llanta en curva y empuje Burnout Boost
            float launchCurve = kart.Speed < 12f ? 0.78f + (kart.Speed / 12f) * 0.22f : 1.0f;
            float cornerScrub = MathF.Abs(kart.SteerSmoothed) * (kart.IsDrifting ? 0.06f : 0.04f);
            float baseAccel = (kart.IsBoosting || kart.OverdriveTimer > 0f) ? 56f : 27.5f;
            float accel = baseAccel * launchCurve * (1f - cornerScrub);
            if (input.Throttle || kart.IsBoosting || kart.OverdriveTimer > 0f)
                kart.Speed = kart.Speed < topSpeed
                    ? MathF.Min(topSpeed, kart.Speed + accel * dt)
                    : MathF.Max(topSpeed, kart.Speed - 22f * dt);
            else if (input.Brake)
                kart.Speed = MathF.Max(0f, kart.Speed - 46f * dt);
            else
                kart.Speed = MathF.Max(0f, kart.Speed - 9.5f * dt);

            // Guarnición de Calzada: roce suave vs impacto fuerte con chispa y rebote elástico
            float halfRoad = track.RoadWidth * 0.5f - 1.35f;
            if (MathF.Abs(kart.LateralOffset) > halfRoad)
            {
                float side = MathF.Sign(kart.LateralOffset);
                float impactLat = MathF.Abs(kart.LateralVelocity);
                kart.LateralOffset = side * halfRoad;

                if (impactLat > 9.5f)
                {
                    kart.LateralVelocity = -side * MathF.Min(9.5f, impactLat * 0.52f);
                    kart.Speed = MathF.Max(14f, kart.Speed * (1f - MathF.Min(0.18f, impactLat * 0.012f)));
                    kart.SuspensionBounce = -0.20f;
                }
                else
                {
                    kart.LateralVelocity = -side * MathF.Min(3.5f, impactLat * 0.25f);
                    kart.Speed = MathF.Max(16f, kart.Speed * (1f - 0.32f * dt));
                }
            }
        }

        /// <summary>
        /// Solver de colisiones 2D con separación por ejes normalizados (SAT):
        /// distingue alcances traseros longitudinales (sin teletransporte lateral)
        /// de embestidas laterales Slam y derribos contra guarnición.
        /// </summary>
        public void ResolvePackCollisions(List<KartEntity> karts, SplineCircuitTrack track)
        {
            const float KartLength = 3.55f;
            const float KartWidth = 2.15f;
            float halfRoad = track.RoadWidth * 0.5f - 1.35f;

            for (int i = 0; i < karts.Count; i++)
            {
                for (int j = i + 1; j < karts.Count; j++)
                {
                    var a = karts[i];
                    var b = karts[j];
                    if (a.WreckTimer > 0f || b.WreckTimer > 0f) continue;

                    float ds = track.SignedDeltaS(a.TrackS, b.TrackS);
                    float absDs = MathF.Abs(ds);
                    float dl = b.LateralOffset - a.LateralOffset;
                    float absDl = MathF.Abs(dl);

                    // 1. Detección de Near-Miss (Roce al límite estilo Burnout)
                    if (absDs < 3.8f && absDl >= 2.25f && absDl < 4.5f)
                    {
                        TryAwardNearMiss(a);
                        TryAwardNearMiss(b);
                    }

                    // 2. Resolución física normalizada (Alcance Trasero vs Slam Lateral)
                    if (absDs < KartLength && absDl < KartWidth)
                    {
                        float penS = KartLength - absDs;
                        float penL = KartWidth - absDl;

                        // Normalizar por aspecto (Largo vs Ancho) evita clasificar un alcance
                        // centrado a alta velocidad como choque lateral.
                        bool isLongitudinalShunt = (penS / KartLength) < (penL / KartWidth);

                        if (isLongitudinalShunt)
                        {
                            var rear = ds >= 0f ? a : b;
                            var front = ds >= 0f ? b : a;
                            float closingSpeed = rear.Speed - front.Speed;

                            rear.TrackS = track.WrapS(rear.TrackS - penS * 0.52f);
                            front.TrackS = track.WrapS(front.TrackS + penS * 0.52f);

                            if (closingSpeed > 18f && (rear.IsBoosting || rear.OverdriveTimer > 0f || closingSpeed > 26f))
                            {
                                ApplyTakedown(attacker: rear, victim: front, label: "DERRIBO POR ALCANCE");
                            }
                            else if (closingSpeed > 1.5f)
                            {
                                float transfer = closingSpeed * 0.55f;
                                rear.Speed = MathF.Max(10f, rear.Speed - transfer * 0.65f);
                                front.Speed = MathF.Min(_cfg.MaxBaseSpeed * 1.45f, front.Speed + transfer * 0.72f);
                            }
                        }
                        else
                        {
                            float pushDir = dl >= 0f ? 1f : -1f;
                            float sep = penL * 0.54f;
                            a.LateralOffset = Math.Clamp(a.LateralOffset - pushDir * sep, -halfRoad, halfRoad);
                            b.LateralOffset = Math.Clamp(b.LateralOffset + pushDir * sep, -halfRoad, halfRoad);

                            float powerA = ComputeSlamPower(a, b);
                            float powerB = ComputeSlamPower(b, a);
                            float impulse = Math.Clamp(6.5f + MathF.Abs(a.LateralVelocity - b.LateralVelocity) * 0.45f, 6.5f, 15.5f);

                            a.LateralVelocity -= pushDir * impulse;
                            b.LateralVelocity += pushDir * impulse;

                            if (powerA >= _cfg.TakedownImpulseThreshold && powerA > powerB + 3.2f)
                            {
                                string tag = MathF.Abs(b.LateralOffset) > halfRoad - 1.6f
                                    ? "DERRIBO CONTRA GUARNICIÓN"
                                    : "DERRIBO SLAM LATERAL";
                                ApplyTakedown(attacker: a, victim: b, label: tag);
                            }
                            else if (powerB >= _cfg.TakedownImpulseThreshold && powerB > powerA + 3.2f)
                            {
                                string tag = MathF.Abs(a.LateralOffset) > halfRoad - 1.6f
                                    ? "DERRIBO CONTRA GUARNICIÓN"
                                    : "DERRIBO SLAM LATERAL";
                                ApplyTakedown(attacker: b, victim: a, label: tag);
                            }
                        }
                    }
                }
            }
        }

        public void ApplyTakedown(KartEntity attacker, KartEntity victim, string label)
        {
            if (victim.InvulnTimer > 0f || victim.OverdriveTimer > 0f) return;

            if (victim.ShieldTimer > 0f)
            {
                victim.ShieldTimer = 0f;
                victim.InvulnTimer = 0.8f;
                return;
            }

            victim.EnterWreckState(1.45f);
            victim.AftertouchActive = victim.IsPlayer;
            if (victim.BoostLevel > 1)
            {
                victim.BoostLevel--;
                victim.NitroMax = 100f + (victim.BoostLevel - 1) * 50f;
                victim.Nitro = MathF.Min(victim.Nitro, victim.NitroMax);
            }

            attacker.Takedowns++;
            // Estilo Burnout 3: cada Derribo extiende la barra Boost hasta x4 (250) y la recarga
            attacker.BoostLevel = Math.Min(4, attacker.BoostLevel + 1);
            attacker.NitroMax = 100f + (attacker.BoostLevel - 1) * 50f;
            attacker.AddNitro(MathF.Max(55f, attacker.NitroMax * 0.45f));

            OnTakedownTriggered?.Invoke(attacker, victim, label);
        }

        /// <summary>
        /// Estilo Burnout 3: en Contramano (carriles izquierdos) recarga Boost rápidamente,
        /// y Traffic Check permite proyectar vehículos del mismo sentido contra rivales.
        /// </summary>
        public void StepUrbanTraffic(KartEntity kart, float dt)
        {
            kart.IsOncoming = kart.LateralOffset < -1.1f && kart.Speed > 26f;
            if (kart.IsOncoming && !kart.IsBoosting)
                kart.AddNitro(16.5f * _cfg.NitroChargeRate * dt);
        }

        /// <summary>
        /// Burnout 3 Aftertouch: permite dirigir el chasis en cámara lenta tras un accidente
        /// para impactar a un rival y lograr un DERRIBO AFTERTOUCH.
        /// </summary>
        public void StepAftertouchWreck(KartEntity wrecked, DriverInput input, List<KartEntity> karts, SplineCircuitTrack track, float dt)
        {
            if (!wrecked.AftertouchActive || wrecked.WreckTimer <= 0f) return;
            float steer = (input.SteerRight ? 1f : 0f) - (input.SteerLeft ? 1f : 0f);
            wrecked.LateralVelocity = Math.Clamp(wrecked.LateralVelocity + steer * 42f * dt, -18f, 18f);

            foreach (var rival in karts)
            {
                if (rival == wrecked || rival.WreckTimer > 0f) continue;
                if (MathF.Abs(track.SignedDeltaS(wrecked.TrackS, rival.TrackS)) < 4.15f &&
                    MathF.Abs(wrecked.LateralOffset - rival.LateralOffset) < 2.65f)
                {
                    ApplyTakedown(wrecked, rival, "DERRIBO AFTERTOUCH");
                    wrecked.AftertouchActive = false;
                    break;
                }
            }
        }

        private float ComputeSlamPower(KartEntity attacker, KartEntity target)
        {
            float relLat = MathF.Abs(attacker.LateralVelocity - target.LateralVelocity);
            float relFwd = MathF.Abs(attacker.Speed - target.Speed);
            return relLat
                + relFwd * 0.65f
                + (attacker.IsBoosting ? 12f : 0f)
                + (attacker.MiniTurboTimer > 0f ? 7f : 0f)
                + (attacker.ShieldTimer > 0f ? 10f : 0f)
                + (attacker.OverdriveTimer > 0f ? 25f : 0f);
        }

        private void TryAwardNearMiss(KartEntity kart)
        {
            if (!kart.IsPlayer || kart.NearMissCooldown > 0f || kart.Speed < 34f) return;
            kart.NearMissCooldown = 1.6f;
            kart.AddNitro(18f * _cfg.NitroChargeRate);
            OnNearMissScored?.Invoke(kart);
        }
    }
}`,
    },
    {
      id: 'items',
      fileName: 'PowerUpCombatSystem.cs',
      title: 'Ítems de Combate Híbrido',
      summary: 'Ruleta balanceada por posición, Caparazón Buscador, Mina de Chatarra, Escudo y Sobrevoltaje.',
      category: 'Mario Kart',
      code: `using System;
using System.Collections.Generic;

namespace ApexBurnoutKart.Core
{
    public enum PowerUpType { None, HomingShell, ScrapMine, ArmorShield, StarOverdrive }

    public sealed class ItemBoxNode
    {
        public float TrackS { get; init; }
        public float LateralOffset { get; init; }
        public float RespawnTimer { get; set; }
    }

    public sealed class HomingShellProjectile
    {
        public KartEntity Owner { get; init; } = null!;
        public KartEntity? Target { get; set; }
        public float TrackS { get; set; }
        public float LateralOffset { get; set; }
        public float Speed { get; init; }
        public float Lifetime { get; set; } = 6.5f;
    }

    public sealed class ScrapMineHazard
    {
        public KartEntity Owner { get; init; } = null!;
        public float TrackS { get; init; }
        public float LateralOffset { get; init; }
        public float Lifetime { get; set; } = 24f;
    }

    /// <summary>
    /// Sistema de power-ups de Mario Kart integrados con el sistema de Derribos Burnout:
    /// cada impacto de proyectil o mina cuenta como Derribo y recarga Nitro al atacante.
    /// </summary>
    public sealed class PowerUpCombatSystem
    {
        private readonly SplineCircuitTrack _track;
        private readonly EngineTuningConfig _cfg;
        private readonly Random _rng = new();

        public List<ItemBoxNode> ItemBoxes { get; } = new();
        public List<HomingShellProjectile> Projectiles { get; } = new();
        public List<ScrapMineHazard> Hazards { get; } = new();

        public event Action<KartEntity, PowerUpType>? OnCrystalBoxShattered;

        public PowerUpCombatSystem(SplineCircuitTrack track, EngineTuningConfig config)
        {
            _track = track;
            _cfg = config;
        }

        /// <summary>
        /// Rompe un cristal prismático en pista, genera resonancia +5 Nitro y activa la ruleta Mario Kart.
        /// </summary>
        public PowerUpType SmashCrystalBox(KartEntity kart, int totalRacers)
        {
            kart.AddNitro(5f * _cfg.NitroChargeRate);
            PowerUpType rolled = RollItemByRank(kart.Rank, totalRacers);
            if (kart.HeldItem == PowerUpType.None)
                kart.HeldItem = rolled;
            OnCrystalBoxShattered?.Invoke(kart, rolled);
            return rolled;
        }

        public PowerUpType RollItemByRank(int rank, int totalRacers)
        {
            double roll = _rng.NextDouble();
            if (rank == 1)
                return roll < 0.55 ? PowerUpType.ScrapMine
                     : roll < 0.88 ? PowerUpType.ArmorShield
                     : PowerUpType.HomingShell;

            if (rank >= totalRacers - 1)
                return roll < 0.45 ? PowerUpType.StarOverdrive
                     : roll < 0.82 ? PowerUpType.HomingShell
                     : PowerUpType.ArmorShield;

            return roll < 0.42 ? PowerUpType.HomingShell
                 : roll < 0.68 ? PowerUpType.ArmorShield
                 : roll < 0.86 ? PowerUpType.ScrapMine
                 : PowerUpType.StarOverdrive;
        }

        public void UseHeldItem(KartEntity user, List<KartEntity> karts, float raceTime)
        {
            if (user.HeldItem == PowerUpType.None || user.WreckTimer > 0f) return;

            PowerUpType item = user.HeldItem;
            user.HeldItem = PowerUpType.None;

            switch (item)
            {
                case PowerUpType.ArmorShield:
                    user.ShieldTimer = 6.5f;
                    break;

                case PowerUpType.StarOverdrive:
                    user.OverdriveTimer = 5.5f;
                    user.AddNitro(35f);
                    break;

                case PowerUpType.ScrapMine:
                    Hazards.Add(new ScrapMineHazard
                    {
                        Owner = user,
                        TrackS = _track.WrapS(user.TrackS - 4.5f),
                        LateralOffset = user.LateralOffset
                    });
                    break;

                case PowerUpType.HomingShell:
                    KartEntity? target = FindNearestAhead(user, karts, maxDistance: 180f);
                    Projectiles.Add(new HomingShellProjectile
                    {
                        Owner = user,
                        Target = target,
                        TrackS = _track.WrapS(user.TrackS + 4.2f),
                        LateralOffset = user.LateralOffset,
                        Speed = MathF.Max(user.Speed + 36f, _cfg.MaxBaseSpeed * 1.65f)
                    });
                    break;
            }
        }

        public void StepProjectilesAndHazards(
            List<KartEntity> karts,
            BurnoutBoostAndTakedown takedowns,
            float dt)
        {
            for (int i = Projectiles.Count - 1; i >= 0; i--)
            {
                var p = Projectiles[i];
                p.Lifetime -= dt;
                if (p.Lifetime <= 0f) { Projectiles.RemoveAt(i); continue; }

                p.TrackS = _track.WrapS(p.TrackS + p.Speed * dt);
                if (p.Target is { WreckTimer: <= 0f })
                    p.LateralOffset += (p.Target.LateralOffset - p.LateralOffset) * MathF.Min(1f, dt * 7.5f);

                foreach (var k in karts)
                {
                    if (k == p.Owner || k.WreckTimer > 0f) continue;
                    if (MathF.Abs(_track.SignedDeltaS(p.TrackS, k.TrackS)) < 2.8f &&
                        MathF.Abs(p.LateralOffset - k.LateralOffset) < 2.2f)
                    {
                        takedowns.ApplyTakedown(p.Owner, k, "DERRIBO POR CAPARAZÓN");
                        Projectiles.RemoveAt(i);
                        break;
                    }
                }
            }
        }

        private KartEntity? FindNearestAhead(KartEntity user, List<KartEntity> karts, float maxDistance)
        {
            KartEntity? best = null;
            float bestDist = maxDistance;
            foreach (var other in karts)
            {
                if (other == user || other.WreckTimer > 0f) continue;
                float ds = _track.SignedDeltaS(user.TrackS, other.TrackS);
                if (ds > 2f && ds < bestDist)
                {
                    bestDist = ds;
                    best = other;
                }
            }
            return best;
        }
    }
}`,
    },
    {
      id: 'spline',
      fileName: 'SplineCircuitTrack.cs',
      title: 'Pista 3D Catmull-Rom y Peralte',
      summary: 'Muestreo uniforme por longitud de arco, marcos Frenet, curvatura y peralte de curvas.',
      category: 'Pista e IA',
      code: `using System;
using System.Collections.Generic;
using System.Numerics;

namespace ApexBurnoutKart.Core
{
    public readonly struct TrackSample
    {
        public float DistanceS { get; init; }
        public Vector3 Position { get; init; }
        public Vector3 Tangent { get; init; }
        public Vector3 Right { get; init; }
        public Vector3 Up { get; init; }
        public Vector3 BankedRight { get; init; }
        public Vector3 BankedUp { get; init; }
        public float Curvature { get; init; }
        public float BankAngle { get; init; }
    }

    /// <summary>
    /// Circuito cerrado 3D basado en spline Catmull-Rom remuestreado por longitud de arco.
    /// Usa marco ortonormal con peralte (BankedRight/BankedUp) para que los autos jamás se hundan en curvas.
    /// </summary>
    public sealed class SplineCircuitTrack
    {
        public string TrackName { get; }
        public float RoadWidth { get; }
        public float TotalLength { get; }
        private readonly TrackSample[] _samples;

        public SplineCircuitTrack(string name, float roadWidth, IReadOnlyList<Vector3> controlPoints, int resolution = 360)
        {
            TrackName = name;
            RoadWidth = roadWidth;
            _samples = new TrackSample[resolution];

            var raw = new Vector3[resolution];
            for (int i = 0; i < resolution; i++)
                raw[i] = EvaluateCatmullRom(controlPoints, (float)i / resolution);

            var cumDist = new float[resolution + 1];
            for (int i = 1; i <= resolution; i++)
                cumDist[i] = cumDist[i - 1] + Vector3.Distance(raw[i - 1], raw[i % resolution]);

            TotalLength = cumDist[resolution];

            // Curvatura con signo verificado (+ derecha, - izquierda) suavizada en ventana de 7 muestras
            var rawCurv = new float[resolution];
            for (int i = 0; i < resolution; i++)
            {
                Vector3 prev = raw[(i - 1 + resolution) % resolution];
                Vector3 curr = raw[i];
                Vector3 next = raw[(i + 1) % resolution];
                Vector3 dPrev = Vector3.Normalize(curr - prev);
                Vector3 dNext = Vector3.Normalize(next - curr);
                float turnRight = dPrev.X * dNext.Z - dPrev.Z * dNext.X;
                rawCurv[i] = Math.Clamp(turnRight * 5.2f, -0.15f, 0.15f);
            }

            for (int i = 0; i < resolution; i++)
            {
                Vector3 prev = raw[(i - 1 + resolution) % resolution];
                Vector3 curr = raw[i];
                Vector3 next = raw[(i + 1) % resolution];

                Vector3 tangent = Vector3.Normalize(next - prev);
                Vector3 right = Vector3.Normalize(Vector3.Cross(tangent, Vector3.UnitY));
                Vector3 up = Vector3.Normalize(Vector3.Cross(right, tangent));

                float curv = 0f;
                for (int k = -3; k <= 3; k++)
                    curv += rawCurv[(i + k + resolution) % resolution];
                curv /= 7f;

                // Peralte interior real: en curva a la derecha sube el borde izquierdo (exterior)
                float bank = Math.Clamp(-curv * 0.72f, -0.105f, 0.105f);
                float cosB = MathF.Cos(bank);
                float sinB = MathF.Sin(bank);
                Vector3 bankedRight = Vector3.Normalize(right * cosB + up * sinB);
                Vector3 bankedUp = Vector3.Normalize(up * cosB - right * sinB);

                _samples[i] = new TrackSample
                {
                    DistanceS = (float)i / resolution * TotalLength,
                    Position = curr,
                    Tangent = tangent,
                    Right = right,
                    Up = up,
                    BankedRight = bankedRight,
                    BankedUp = bankedUp,
                    Curvature = curv,
                    BankAngle = bank
                };
            }
        }

        public float WrapS(float s)
        {
            float m = s % TotalLength;
            return m < 0f ? m + TotalLength : m;
        }

        public float SignedDeltaS(float fromS, float toS)
        {
            float d = WrapS(toS) - WrapS(fromS);
            if (d > TotalLength * 0.5f) d -= TotalLength;
            if (d < -TotalLength * 0.5f) d += TotalLength;
            return d;
        }

        public TrackSample SampleAt(float s)
        {
            float wrapped = WrapS(s);
            int idx = (int)(wrapped / TotalLength * _samples.Length) % _samples.Length;
            return _samples[idx];
        }

        public Vector3 TrackToWorld(float s, float lateralOffset, float heightOffset = 0f)
        {
            TrackSample sample = SampleAt(s);
            return sample.Position + sample.BankedRight * lateralOffset + sample.BankedUp * heightOffset;
        }

        /// <summary>
        /// Detección por intervalo barrido (anti-túnel): evita que proyectiles o karts
        /// a 250+ km/h atraviesen cajas de ítems, rampas o rivales entre dos ticks.
        /// </summary>
        public bool SweptIntervalHitsTarget(float prevS, float currS, float targetS, float radius)
        {
            float travel = SignedDeltaS(prevS, currS);
            float relTarget = SignedDeltaS(prevS, targetS);
            if (travel >= 0f)
                return relTarget >= -radius && relTarget <= travel + radius;
            return relTarget <= radius && relTarget >= travel - radius;
        }

        /// <summary>
        /// Circuito insignia inspirado en Calzada Olímpica, Guadalajara, Jalisco, México:
        /// recta del Estadio Tecnológico / Olímpico UdeG, Campus CUCEI, Velódromo CODE y Viaducto Línea 3.
        /// </summary>
        public static SplineCircuitTrack CreateCalzadaOlimpicaGuadalajara()
        {
            var controlPoints = new List<Vector3>
            {
                new(0, 0, 0),       // Recta principal Calzada Olímpica · Estadio Olímpico UdeG
                new(0, 0, -165),    // Campus CUCEI UdeG
                new(46, 0.8f, -275),// Glorieta Marcelino García Barragán
                new(165, 1.4f, -315),
                new(268, 3.2f, -250),// Paso elevado Viaducto Línea 3 Mi Tren
                new(300, 1.8f, -120),
                new(245, 0.4f, 15),  // Recta Velódromo CODE Jalisco
                new(262, 0.2f, 145),
                new(178, 0.6f, 232), // Chicana Revolución
                new(64, 0.3f, 210),
                new(-6, 0, 118),     // Reincorporación a Calzada Olímpica
            };
            return new SplineCircuitTrack("Calzada Olímpica · Guadalajara", roadWidth: 23f, controlPoints);
        }

        private static Vector3 EvaluateCatmullRom(IReadOnlyList<Vector3> pts, float t)
        {
            int n = pts.Count;
            float scaled = ((t % 1f) + 1f) % 1f * n;
            int idx = (int)MathF.Floor(scaled);
            float f = scaled - idx;
            float f2 = f * f;
            float f3 = f2 * f;

            Vector3 p0 = pts[(idx - 1 + n) % n];
            Vector3 p1 = pts[idx % n];
            Vector3 p2 = pts[(idx + 1) % n];
            Vector3 p3 = pts[(idx + 2) % n];

            return 0.5f * ((2f * p1) + (-p0 + p2) * f +
                (2f * p0 - 5f * p1 + 4f * p2 - p3) * f2 +
                (-p0 + 3f * p1 - 3f * p2 + p3) * f3);
        }
    }
}`,
    },
    {
      id: 'ai',
      fileName: 'RivalAIBrain.cs',
      title: 'IA con 4 Arquetipos Tácticos',
      summary: 'Agresor Burnout, Trazador Drift, Saboteador de Ítems y Cazador de Rebufo con rubber-banding.',
      category: 'Pista e IA',
      code: `using System;
using System.Collections.Generic;

namespace ApexBurnoutKart.Core
{
    public enum RivalArchetype { Aggressor, Drifter, Saboteur, Drafter }

    /// <summary>
    /// Cerebro táctico para rivales IA: cada arquetipo toma decisiones distintas
    /// sobre carril, derrape, búsqueda de ítems y embestidas Takedown.
    /// </summary>
    public sealed class RivalAIBrain
    {
        private readonly SplineCircuitTrack _track;
        private readonly EngineTuningConfig _cfg;

        public RivalAIBrain(SplineCircuitTrack track, EngineTuningConfig config)
        {
            _track = track;
            _cfg = config;
        }

        public DriverInput Evaluate(
            KartEntity self,
            List<KartEntity> karts,
            List<ItemBoxNode> boxes,
            float raceTime,
            float dt)
        {
            float halfRoad = _track.RoadWidth * 0.5f - 1.8f;
            // Doble horizonte de anticipación (corto 22m + largo 50m)
            TrackSample nearAhead = _track.SampleAt(self.TrackS + 22f);
            TrackSample farAhead = _track.SampleAt(self.TrackS + 50f);

            self.AiLaneDecisionTimer -= dt;
            if (self.AiLaneDecisionTimer <= 0f)
            {
                self.AiLaneDecisionTimer = 0.65f;
                float? itemLane = self.HeldItem == PowerUpType.None ? AimAtNextItemBox(self, boxes) : null;
                self.AiTargetLane = itemLane ?? self.Archetype switch
                {
                    RivalArchetype.Aggressor => HuntNearestRivalLane(self, karts, halfRoad),
                    RivalArchetype.Drifter => farAhead.Curvature > 0.015f ? halfRoad * 0.62f
                        : (farAhead.Curvature < -0.015f ? -halfRoad * 0.62f : 0f),
                    RivalArchetype.Saboteur => 0f,
                    _ => FindDraftLeaderLane(self, karts)
                };
            }

            float targetLane = DodgeOncoming(self, self.AiTargetLane, halfRoad);
            float laneError = targetLane - self.LateralOffset;
            float steerAxis = Math.Clamp(laneError * 0.36f, -1f, 1f);
            bool sharpTurn = MathF.Abs(nearAhead.Curvature) > 0.028f || MathF.Abs(farAhead.Curvature) > 0.036f;

            return new DriverInput
            {
                Throttle = true,
                Brake = false,
                SteerAxis = steerAxis,
                SteerLeft = steerAxis < -0.25f,
                SteerRight = steerAxis > 0.25f,
                DriftHop = (self.Archetype == RivalArchetype.Drifter || MathF.Abs(nearAhead.Curvature) > 0.036f) && sharpTurn && self.Speed > 32f,
                BurnoutNitro = self.Nitro > 32f && !sharpTurn && _cfg.AiAggression >= 0.75f,
                UseItem = EvaluateTacticalItemUse(self, karts, raceTime)
            };
        }

        private float DodgeOncoming(KartEntity self, float desiredLane, float halfRoad)
        {
            // Evita tráfico en sentido contrario manteniendo margen seguro de carril
            if (desiredLane < -1.2f && self.Speed > 44f)
                return Math.Clamp(desiredLane + 3.4f, -halfRoad, halfRoad);
            return Math.Clamp(desiredLane, -halfRoad, halfRoad);
        }

        private bool EvaluateTacticalItemUse(KartEntity self, List<KartEntity> karts, float raceTime)
        {
            if (self.HeldItem == PowerUpType.None || raceTime < 2.2f) return false;
            return self.HeldItem switch
            {
                PowerUpType.ScrapMine => HasChaserBehind(self, karts, 28f),
                PowerUpType.HomingShell => HasTargetAhead(self, karts, 150f),
                PowerUpType.ArmorShield => HasChaserBehind(self, karts, 22f) || HasTargetAhead(self, karts, 18f),
                _ => true
            };
        }

        private bool HasChaserBehind(KartEntity self, List<KartEntity> karts, float range)
        {
            foreach (var other in karts)
            {
                if (other == self || other.WreckTimer > 0f) continue;
                float ds = _track.SignedDeltaS(other.TrackS, self.TrackS);
                if (ds > 2f && ds < range) return true;
            }
            return false;
        }

        private bool HasTargetAhead(KartEntity self, List<KartEntity> karts, float range)
        {
            foreach (var other in karts)
            {
                if (other == self || other.WreckTimer > 0f) continue;
                float ds = _track.SignedDeltaS(self.TrackS, other.TrackS);
                if (ds > 8f && ds < range) return true;
            }
            return false;
        }

        private float HuntNearestRivalLane(KartEntity self, List<KartEntity> karts, float halfRoad)
        {
            foreach (var other in karts)
            {
                if (other == self || other.WreckTimer > 0f) continue;
                if (MathF.Abs(_track.SignedDeltaS(self.TrackS, other.TrackS)) < 14f)
                    return Math.Clamp(other.LateralOffset, -halfRoad, halfRoad);
            }
            return 0f;
        }

        private float? AimAtNextItemBox(KartEntity self, List<ItemBoxNode> boxes)
        {
            foreach (var box in boxes)
            {
                if (box.RespawnTimer > 0f) continue;
                float ds = _track.SignedDeltaS(self.TrackS, box.TrackS);
                if (ds > 6f && ds < 56f) return box.LateralOffset;
            }
            return null;
        }

        private float FindDraftLeaderLane(KartEntity self, List<KartEntity> karts)
        {
            float bestDist = 45f;
            float lane = 0f;
            foreach (var other in karts)
            {
                if (other == self) continue;
                float ds = _track.SignedDeltaS(self.TrackS, other.TrackS);
                if (ds > 4f && ds < bestDist)
                {
                    bestDist = ds;
                    lane = other.LateralOffset;
                }
            }
            return lane;
        }
    }
}`,
    },
    {
      id: 'pilot-anim',
      fileName: 'PilotAnimationStateMachine.cs',
      title: 'Frames de Pilotos (Estilo Mario Bros)',
      summary: 'Máquina de estados de 8 animaciones × 4 frames (hoja 4×8) para pilotos 2D/3D.',
      category: 'Mario Kart',
      code: `using System;

namespace ApexBurnoutKart.Core
{
    public enum PilotAnimState
    {
        IdleDrive = 0,
        TurnLeft = 1,
        TurnRight = 2,
        BoostFist = 3,
        JumpTrick = 4,
        ItemThrow = 5,
        HitSpin = 6,
        VictoryCheer = 7
    }

    public readonly struct SpriteFrameRect
    {
        public float U { get; }
        public float V { get; }
        public float Width { get; }
        public float Height { get; }

        public SpriteFrameRect(float u, float v, float width, float height)
        {
            U = u;
            V = v;
            Width = width;
            Height = height;
        }
    }

    /// <summary>
    /// Máquina de estados determinista estilo Mario Bros / Mario Kart para
    /// seleccionar el estado y el frame (0..3) en un sprite sheet 4x8 (32 frames por piloto).
    /// </summary>
    public sealed class PilotAnimationStateMachine
    {
        public const int FramesPerState = 4;
        public const int TotalStates = 8;

        public PilotAnimState ResolveState(
            float wreckTimer,
            bool finished,
            int rank,
            float celebrateTimer,
            float hopHeight,
            float itemThrowTimer,
            bool isBoosting,
            float miniTurboTimer,
            float overdriveTimer,
            float steerSmoothed,
            int driftDir)
        {
            if (wreckTimer > 0f) return PilotAnimState.HitSpin;
            if ((finished && rank <= 3) || celebrateTimer > 0f) return PilotAnimState.VictoryCheer;
            if (hopHeight > 0.08f) return PilotAnimState.JumpTrick;
            if (itemThrowTimer > 0f) return PilotAnimState.ItemThrow;
            if (isBoosting || miniTurboTimer > 0f || overdriveTimer > 0f) return PilotAnimState.BoostFist;
            if (driftDir < 0 || steerSmoothed < -0.22f) return PilotAnimState.TurnLeft;
            if (driftDir > 0 || steerSmoothed > 0.22f) return PilotAnimState.TurnRight;
            return PilotAnimState.IdleDrive;
        }

        public int ComputeFrameIndex(float elapsedSeconds, float fps)
        {
            int raw = (int)MathF.Floor(MathF.Max(0f, elapsedSeconds) * MathF.Max(1f, fps));
            return raw % FramesPerState;
        }

        public SpriteFrameRect GetAtlasUvRect(PilotAnimState state, int frameIndex)
        {
            int col = ((frameIndex % FramesPerState) + FramesPerState) % FramesPerState;
            int row = (int)state;
            float cellW = 1f / FramesPerState;
            float cellH = 1f / TotalStates;
            return new SpriteFrameRect(col * cellW, 1f - (row + 1) * cellH, cellW, cellH);
        }
    }
}`,
    },
    {
      id: 'procedural-audio',
      fileName: 'ProceduralAudioSynth.cs',
      title: 'Audio Procedural (Motor, Aceleración y Frenada)',
      summary: 'Sintetizador DSP en tiempo real para rugido multi-armónico, admisión/turbo, frenos carbono-cerámicos, ABS y petardeo.',
      category: 'Audio DSP',
      code: `using System;
using System.Threading;

namespace ApexBurnoutKart.Core
{
    public enum ForcedInductionType { NaturallyAspirated, Turbo, Supercharger, HybridTurbo }

    /// <summary>
    /// Perfil acústico procedural por arquitectura de motor (Flat-6, V8 Biturbo, V6 JDM, V12, V8 Supercharged).
    /// </summary>
    public sealed class EngineAcousticProfile
    {
        public string EngineLabel { get; init; } = "Boxer Flat-6 4.0L";
        public int Cylinders { get; init; } = 6;
        public float IdleFreqHz { get; init; } = 56f;
        public float RedlineFreqHz { get; init; } = 248f;
        public float Harmonic2Ratio { get; init; } = 1.5f;
        public float Harmonic3Ratio { get; init; } = 3.0f;
        public float SubBoomGain { get; init; } = 0.42f;
        public float SaturationDrive { get; init; } = 2.35f;
        public float IntakeResonanceHz { get; init; } = 940f;
        public ForcedInductionType Induction { get; init; } = ForcedInductionType.NaturallyAspirated;
        public float InductionPitchBaseHz { get; init; } = 540f;
        public float InductionPitchSpanHz { get; init; } = 580f;
        public float InductionGain { get; init; } = 0.022f;
        public float OverrunCrackleIntensity { get; init; } = 0.72f;
        public float BrakeSquealFreqHz { get; init; } = 3180f;

        public static EngineAcousticProfile PorscheGt3RsFlat6 => new()
        {
            EngineLabel = "Boxer Flat-6 4.0L · 9,000 RPM",
            Cylinders = 6, IdleFreqHz = 56f, RedlineFreqHz = 248f,
            Harmonic2Ratio = 1.5f, Harmonic3Ratio = 3.0f, SubBoomGain = 0.42f,
            SaturationDrive = 2.35f, IntakeResonanceHz = 940f,
            Induction = ForcedInductionType.NaturallyAspirated, BrakeSquealFreqHz = 3180f
        };

        public static EngineAcousticProfile FerrariSf90HybridV8 => new()
        {
            EngineLabel = "V8 Biturbo Plano + E-Drive",
            Cylinders = 8, IdleFreqHz = 60f, RedlineFreqHz = 262f,
            Harmonic2Ratio = 2.0f, Harmonic3Ratio = 4.0f, SubBoomGain = 0.38f,
            SaturationDrive = 2.55f, IntakeResonanceHz = 1120f,
            Induction = ForcedInductionType.HybridTurbo,
            InductionPitchBaseHz = 780f, InductionPitchSpanHz = 1080f, InductionGain = 0.044f,
            OverrunCrackleIntensity = 0.85f, BrakeSquealFreqHz = 3340f
        };

        public static EngineAcousticProfile NissanGtrBiturboV6 => new()
        {
            EngineLabel = "V6 Biturbo VR38DETT",
            Cylinders = 6, IdleFreqHz = 50f, RedlineFreqHz = 214f,
            Harmonic2Ratio = 1.5f, Harmonic3Ratio = 2.5f, SubBoomGain = 0.56f,
            SaturationDrive = 2.80f, IntakeResonanceHz = 780f,
            Induction = ForcedInductionType.Turbo,
            InductionPitchBaseHz = 680f, InductionPitchSpanHz = 1160f, InductionGain = 0.052f,
            OverrunCrackleIntensity = 0.78f, BrakeSquealFreqHz = 2890f
        };

        public static EngineAcousticProfile LamborghiniRevueltoV12 => new()
        {
            EngineLabel = "V12 Atmosférico 6.5L",
            Cylinders = 12, IdleFreqHz = 66f, RedlineFreqHz = 295f,
            Harmonic2Ratio = 2.0f, Harmonic3Ratio = 3.0f, SubBoomGain = 0.36f,
            SaturationDrive = 2.45f, IntakeResonanceHz = 1260f,
            Induction = ForcedInductionType.NaturallyAspirated,
            OverrunCrackleIntensity = 0.92f, BrakeSquealFreqHz = 3420f
        };

        public static EngineAcousticProfile FordMustangGtdSuperchargedV8 => new()
        {
            EngineLabel = "V8 Supercharged 5.2L Cross-Plane",
            Cylinders = 8, IdleFreqHz = 44f, RedlineFreqHz = 196f,
            Harmonic2Ratio = 1.25f, Harmonic3Ratio = 2.0f, SubBoomGain = 0.72f,
            SaturationDrive = 3.15f, IntakeResonanceHz = 690f,
            Induction = ForcedInductionType.Supercharger,
            InductionPitchBaseHz = 860f, InductionPitchSpanHz = 1450f, InductionGain = 0.058f,
            OverrunCrackleIntensity = 0.88f, BrakeSquealFreqHz = 2740f
        };
    }

    public readonly struct ProceduralAudioTelemetry
    {
        public float SpeedKmh { get; init; }
        public float Rpm { get; init; }
        public int Gear { get; init; }
        public float Throttle { get; init; }
        public float Brake { get; init; }
        public float LongitudinalAccel { get; init; }
        public float TireSlip { get; init; }
        public float TurboSpool { get; init; }
        public bool IsBoosting { get; init; }
        public bool IsDrifting { get; init; }
    }

    /// <summary>
    /// Sintetizador DSP procedural sin asignaciones de memoria (zero-GC) para Unity OnAudioFilterRead,
    /// Godot AudioStreamGenerator o .NET NAudio.
    /// Genera en tiempo real:
    /// 1) Rugido multi-armónico de motor con saturación Tanh de escape, lope en ralentí y corte de revoluciones.
    /// 2) Aceleración dinámica con flujo de admisión (intake bandpass), turbo/supercargador y backfires al cambiar marcha.
    /// 3) Frenada realista con chillido carbono-cerámico (2.7-3.4 kHz), modulación ABS 14 Hz, mordida de disco y chirrido de caucho.
    /// </summary>
    public sealed class ProceduralAudioSynth
    {
        private EngineAcousticProfile _profile;
        private readonly EngineTuningConfig _cfg;
        private ProceduralAudioTelemetry _telemetry;

        // Acumuladores de fase (0..1) y estados de filtros DSP
        private float _corePhase, _subPhase, _overtonePhase;
        private float _inductionPhase, _brakeSquealPhase, _timeSec;
        private float _exhaustLpState;
        private float _intakeBpLow, _intakeBpBand;
        private float _brakeGrindLow, _brakeGrindBand;
        private float _tireBpLow, _tireBpBand;
        private uint _noiseState = 0x5EED1234u;

        // Envolventes de transitorios (petardeo, punta-tacón, bloqueo de freno y válvula de descarga)
        private float _backfireEnv;
        private float _downshiftBlipEnv;
        private float _brakeLockupEnv;
        private float _wastegateFlutterTimer;
        private float _wastegateIntensity;
        private float _nextOverrunPopTime;

        public float MasterVolume { get; set; } = 0.42f;

        public ProceduralAudioSynth(EngineAcousticProfile profile, EngineTuningConfig config)
        {
            _profile = profile;
            _cfg = config;
        }

        public void SetProfile(EngineAcousticProfile profile) => _profile = profile;

        public void UpdateTelemetry(ProceduralAudioTelemetry telemetry) => _telemetry = telemetry;

        public void TriggerGearShiftBackfire(float intensity)
        {
            _backfireEnv = MathF.Max(_backfireEnv, Math.Clamp(intensity, 0.2f, 1.0f));
        }

        public void TriggerDownshiftBlip(float intensity)
        {
            _downshiftBlipEnv = MathF.Max(_downshiftBlipEnv, Math.Clamp(intensity, 0.25f, 1.0f));
        }

        public void TriggerBrakeLockupChirp(float intensity)
        {
            _brakeLockupEnv = MathF.Max(_brakeLockupEnv, Math.Clamp(intensity, 0.25f, 1.0f));
        }

        public void TriggerWastegateFlutter(float intensity)
        {
            _wastegateFlutterTimer = 0.24f;
            _wastegateIntensity = Math.Clamp(intensity, 0.2f, 1.0f);
        }

        /// <summary>
        /// Rellena un buffer estéreo intercalado [L0, R0, L1, R1, ...] en tiempo real (zero-allocation).
        /// </summary>
        public void RenderAudioBlock(Span<float> interleavedStereo, int sampleRate = 48000)
        {
            float dt = 1f / MathF.Max(8000f, sampleRate);
            var tel = _telemetry;

            for (int i = 0; i + 1 < interleavedStereo.Length; i += 2)
            {
                _timeSec += dt;
                float white = NextWhiteNoise();

                float engineSample = RenderEngineRoarSample(tel, dt);
                float accelSample = RenderAccelerationAndIntakeSample(tel, white, dt);
                float brakeTireSample = RenderBrakingAndTireSample(tel, white, dt);
                float transientSample = RenderTransientAndOverrunSample(tel, white, dt);

                float monoMix = (engineSample * _cfg.ExhaustRoarGain)
                    + (accelSample * _cfg.AccelerationIntakeGain)
                    + (brakeTireSample * _cfg.BrakeSquealGain)
                    + transientSample;

                // Limitador suave analógico + ligero ensanche estéreo de llantas/frenos
                float left = MathF.Tanh((monoMix + brakeTireSample * 0.08f) * MasterVolume);
                float right = MathF.Tanh((monoMix - brakeTireSample * 0.08f) * MasterVolume);
                interleavedStereo[i] = left;
                interleavedStereo[i + 1] = right;
            }
        }

        private float RenderEngineRoarSample(in ProceduralAudioTelemetry tel, float dt)
        {
            float rpm = Math.Clamp(tel.Rpm, 0.12f, 1.0f);
            float throttle = Math.Clamp(tel.Throttle, 0f, 1f);
            float boost = tel.IsBoosting ? 1f : 0f;
            float accelSurge = Math.Clamp(tel.LongitudinalAccel / 32f, 0f, 1f);
            float accelLoad = Math.Clamp(throttle * 0.58f + accelSurge * 0.42f + boost * 0.35f, 0f, 1f);

            // Lope orgánico de árbol de levas en ralentí + corte rítmico en línea roja (rev-limiter)
            float idleFactor = Math.Clamp((0.32f - rpm) / 0.20f, 0f, 1f);
            float camLope = idleFactor * MathF.Sin(_timeSec * 38f) * 3.8f;
            bool atRedline = rpm > 0.965f && (throttle > 0.5f || tel.IsBoosting);
            float limiterCut = atRedline && MathF.Sin(_timeSec * 88f) > 0.2f ? 0.38f : 0f;

            // Pulso de punta-tacón al bajar de marcha eleva brevemente las RPM acústicas
            float blipLift = _downshiftBlipEnv * 65f;
            float rpmCurve = MathF.Pow(rpm, 1.18f);
            float coreHz = _profile.IdleFreqHz
                + rpmCurve * (_profile.RedlineFreqHz - _profile.IdleFreqHz)
                + (Math.Clamp(tel.Gear, 1, 6) - 1) * 6.5f
                + boost * 28f
                + (tel.IsDrifting ? 10f : 0f)
                + camLope + blipLift;

            _corePhase = (_corePhase + coreHz * dt) % 1f;
            _subPhase = (_subPhase + MathF.Max(24f, coreHz * 0.5f) * dt) % 1f;
            _overtonePhase = (_overtonePhase + coreHz * _profile.Harmonic2Ratio * dt) % 1f;

            float sawCore = _corePhase * 2f - 1f;
            float triSub = 1f - 4f * MathF.Abs(_subPhase - 0.5f);
            float sawOver = _overtonePhase * 2f - 1f;

            float rawCombustion = sawCore
                + triSub * (_profile.SubBoomGain * (0.75f + accelLoad * 0.55f))
                + sawOver * (0.28f + rpm * 0.42f + accelLoad * 0.28f);

            // Saturación no lineal de múltiple de escape (calidez y rugido agresivo bajo carga)
            float drive = _profile.SaturationDrive * (0.72f + accelLoad * 0.52f + boost * 0.32f);
            float saturated = MathF.Tanh((rawCombustion + 0.08f * rawCombustion * rawCombustion) * drive);

            // Filtro paso-bajo resonante acoplado a carga de aceleración
            float cutoffHz = Math.Clamp(240f + rpm * 860f + accelLoad * 720f + boost * 640f - limiterCut * 480f, 200f, 3200f);
            float alpha = Math.Clamp(2f * MathF.PI * cutoffHz * dt / (1f + 2f * MathF.PI * cutoffHz * dt), 0.005f, 0.85f);
            _exhaustLpState += alpha * (saturated - _exhaustLpState);

            float gain = (0.34f + rpm * 0.22f + accelLoad * 0.26f + boost * 0.16f) * (1f - limiterCut * 0.55f);
            return _exhaustLpState * gain;
        }

        private float RenderAccelerationAndIntakeSample(in ProceduralAudioTelemetry tel, float white, float dt)
        {
            float rpm = Math.Clamp(tel.Rpm, 0.12f, 1.0f);
            float boost = tel.IsBoosting ? 1f : 0f;
            float accelSurge = Math.Clamp(tel.LongitudinalAccel / 32f, 0f, 1f);
            float accelLoad = Math.Clamp(tel.Throttle * 0.58f + accelSurge * 0.42f + boost * 0.35f, 0f, 1f);

            // 1. Flujo de aire de admisión (intake bandpass noise) al pisar el acelerador
            float intakeHz = _profile.IntakeResonanceHz + rpm * 740f + accelLoad * 420f;
            float intakeNoise = StepStateVariableBandpass(white, intakeHz, 1.8f, dt, ref _intakeBpLow, ref _intakeBpBand);
            float intakeOut = accelLoad > 0.14f ? intakeNoise * (accelLoad - 0.14f) * (0.28f + rpm * 0.24f) : 0f;

            // 2. Silbido de turbocompresor o supercargador mecánico en aceleración / Nitro
            float indDrive = _profile.Induction == ForcedInductionType.Supercharger
                ? Math.Clamp(rpm * 0.65f + accelLoad * 0.45f + boost * 0.25f, 0f, 1.2f)
                : Math.Clamp(tel.TurboSpool * 0.78f + boost * 0.42f + accelSurge * 0.18f, 0f, 1.25f);

            float indHz = _profile.InductionPitchBaseHz + indDrive * _profile.InductionPitchSpanHz + rpm * 240f + boost * 340f;
            _inductionPhase = (_inductionPhase + indHz * dt) % 1f;
            float indWave = 1f - 4f * MathF.Abs(_inductionPhase - 0.5f);
            float indOut = indDrive > 0.22f ? indWave * (indDrive - 0.22f) * _profile.InductionGain * 3.8f : 0f;

            return intakeOut + indOut;
        }

        private float RenderBrakingAndTireSample(in ProceduralAudioTelemetry tel, float white, float dt)
        {
            float speedKmh = MathF.Max(0f, tel.SpeedKmh);
            float normSpeed = Math.Clamp(speedKmh / 220f, 0f, 1.5f);
            float decelForce = Math.Clamp(-tel.LongitudinalAccel / 45f, 0f, 1f);
            float speedWindow = Math.Clamp((speedKmh - 8f) / 45f, 0f, 1f);
            float brakeIntensity = Math.Clamp(tel.Brake * speedWindow * (0.58f + decelForce * 0.42f), 0f, 1f);

            // Modulación hidráulica ABS de 14 Hz en frenadas severas a alta velocidad
            float absPulse = (brakeIntensity > 0.42f && speedKmh > 38f)
                ? 0.5f + 0.5f * MathF.Sin(_timeSec * MathF.PI * 2f * 14f)
                : 0f;

            // 1. Chillido resonante de discos carbono-cerámicos (2.6 - 3.4 kHz)
            float squealHz = _profile.BrakeSquealFreqHz - (1f - Math.Clamp(speedKmh / 160f, 0f, 1f)) * 460f + absPulse * 110f;
            _brakeSquealPhase = (_brakeSquealPhase + squealHz * dt) % 1f;
            float squealWave = MathF.Sin(_brakeSquealPhase * MathF.PI * 2f);
            float squealOut = brakeIntensity > 0.12f
                ? squealWave * (brakeIntensity - 0.12f) * 0.16f * (0.72f + absPulse * 0.42f) * (0.55f + normSpeed * 0.6f)
                : 0f;

            // 2. Mordida grave de pastilla de freno y rodadura sobre asfalto (420 - 880 Hz)
            float grindHz = 420f + Math.Clamp(speedKmh / 180f, 0f, 1f) * 440f + brakeIntensity * 140f;
            float grindNoise = StepStateVariableBandpass(white, grindHz, 2.1f, dt, ref _brakeGrindLow, ref _brakeGrindBand);
            float grindOut = brakeIntensity > 0.08f ? grindNoise * brakeIntensity * (0.34f + absPulse * 0.14f) : 0f;

            // 3. Chirrido de caucho de llantas (derrape lateral o frenada al límite)
            float slip = Math.Clamp(MathF.Max(tel.TireSlip, brakeIntensity * 0.82f), 0f, 1f);
            float tireHz = 980f + slip * 620f + normSpeed * 220f - brakeIntensity * 140f + absPulse * 180f;
            float tireNoise = StepStateVariableBandpass(white, tireHz, 4.2f, dt, ref _tireBpLow, ref _tireBpBand);
            float tireOut = (slip > 0.20f && speedKmh > 26f)
                ? tireNoise * (slip - 0.20f) * (0.42f + brakeIntensity * 0.18f)
                : 0f;

            return squealOut + grindOut + tireOut;
        }

        private float RenderTransientAndOverrunSample(in ProceduralAudioTelemetry tel, float white, float dt)
        {
            // Petardeo automático del escape (overrun burble) al soltar acelerador o frenar a altas RPM
            bool offThrottle = tel.Throttle < 0.18f && !tel.IsBoosting;
            if (offThrottle && tel.Rpm > 0.44f && tel.SpeedKmh > 40f && _timeSec >= _nextOverrunPopTime)
            {
                float level = Math.Clamp((tel.Rpm - 0.44f) * 1.65f * _profile.OverrunCrackleIntensity * _cfg.OverrunCrackleIntensity, 0f, 1f);
                _backfireEnv = MathF.Max(_backfireEnv, 0.25f + level * 0.45f);
                _nextOverrunPopTime = _timeSec + 0.075f + (NextWhiteNoise() * 0.5f + 0.5f) * 0.12f;
            }

            float output = 0f;
            if (_backfireEnv > 0.002f)
            {
                output += white * _backfireEnv * 0.36f;
                _backfireEnv *= MathF.Exp(-dt * 28f);
            }

            if (_downshiftBlipEnv > 0.002f)
            {
                _downshiftBlipEnv *= MathF.Exp(-dt * 14f);
            }

            if (_brakeLockupEnv > 0.002f)
            {
                float chirp = MathF.Sin(_timeSec * MathF.PI * 2f * 2850f) * 0.35f + white * 0.65f;
                output += chirp * _brakeLockupEnv * 0.26f;
                _brakeLockupEnv *= MathF.Exp(-dt * 18f);
            }

            if (_wastegateFlutterTimer > 0f)
            {
                _wastegateFlutterTimer = MathF.Max(0f, _wastegateFlutterTimer - dt);
                float flutterGate = 0.5f + 0.5f * MathF.Sin(_timeSec * MathF.PI * 2f * 16f);
                output += white * flutterGate * _wastegateIntensity * (_wastegateFlutterTimer / 0.24f) * 0.28f;
            }

            return output;
        }

        private static float StepStateVariableBandpass(
            float input, float freqHz, float q, float dt, ref float low, ref float band)
        {
            float f = Math.Clamp(2f * MathF.Sin(MathF.PI * Math.Clamp(freqHz, 60f, 12000f) * dt), 0.005f, 0.92f);
            float damp = 1f / MathF.Max(0.5f, q);
            float high = input - low - damp * band;
            band += f * high;
            low += f * band;
            return band;
        }

        private float NextWhiteNoise()
        {
            uint x = _noiseState;
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            _noiseState = x;
            return (x / (float)uint.MaxValue) * 2f - 1f;
        }
    }
}`,
    },
  ];
}

export function buildUnifiedCSharpBundle(tuning: EngineTuning): string {
  const files = generateCSharpEngineFiles(tuning);
  const header = `// ============================================================================
// APEX BURNOUT KART — MOTOR HÍBRIDO MARIO KART + BURNOUT (C# 12 / .NET / Unity)
// Generado con configuración física sincronizada en tiempo real.
// ============================================================================

`;
  return (
    header +
    files
      .map(
        (f) =>
          `// ----------------------------------------------------------------------------\n` +
          `// ARCHIVO: ${f.fileName} (${f.title})\n` +
          `// ----------------------------------------------------------------------------\n\n` +
          f.code,
      )
      .join('\n\n')
  );
}
