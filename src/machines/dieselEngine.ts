/**
 * Motor diesel simplificado.
 *
 * - liga/desliga pela chave de ignição;
 * - consome combustível proporcional ao uso (marcha lenta gasta pouco, trabalho pesado gasta muito);
 * - a pressão hidráulica sobe com o motor ligado e cai quando ele desliga ou o tanque seca;
 * - sem pressão, os atuadores perdem força (mas não travam de vez: a gravidade vence).
 */
import type { EngineState } from '../core/gameState';

/** Litros por segundo na marcha lenta e no esforço máximo. */
const IDLE_BURN = 0.02;
const LOAD_BURN = 0.09;
/** Velocidade de subida e de queda da pressão (por segundo). */
const PRESSURE_RISE = 0.9;
const PRESSURE_FALL = 1.6;

export class DieselEngine {
  readonly state: EngineState;
  private readonly tankLiters: number;

  constructor(state: EngineState, tankLiters: number) {
    this.state = state;
    this.tankLiters = tankLiters;
  }

  get running(): boolean {
    return this.state.running;
  }

  get pressure(): number {
    return this.state.hydraulicPressure;
  }

  /**
   * Fator aplicado à força máxima dos atuadores.
   * Nunca chega a zero para a máquina não ficar "congelada" no ar.
   */
  get powerFactor(): number {
    return 0.14 + 0.86 * this.state.hydraulicPressure;
  }

  toggleIgnition(): void {
    if (this.state.ignition && this.state.running) {
      this.state.ignition = false;
      this.state.running = false;
      return;
    }
    this.state.ignition = true;
    if (this.state.fuel > 0.001) this.state.running = true;
  }

  stop(): void {
    this.state.ignition = false;
    this.state.running = false;
  }

  /** Recarrega o tanque (usado ao rebocar/restaurar a máquina). */
  refuel(): void {
    this.state.fuel = 1;
  }

  /** `load` vai de 0 (parado) a 1 (trabalho pesado). */
  update(dt: number, load: number): void {
    const s = this.state;
    if (s.fuel <= 0) {
      s.fuel = 0;
      s.running = false;
    }
    const clampedLoad = Math.min(1, Math.max(0, load));

    if (s.running) {
      const litersPerSecond = IDLE_BURN + LOAD_BURN * clampedLoad;
      const delta = (litersPerSecond / this.tankLiters) * dt;
      s.fuel = Math.max(0, s.fuel - delta);
      s.fuelUsedLiters += litersPerSecond * dt;
      if (s.fuel <= 0) {
        s.running = false;
        s.ignition = false;
      }
    }

    const target = s.running ? 1 : 0;
    const rate = target > s.hydraulicPressure ? PRESSURE_RISE : PRESSURE_FALL;
    const difference = target - s.hydraulicPressure;
    const step = Math.sign(difference) * Math.min(Math.abs(difference), rate * dt);
    s.hydraulicPressure = Math.min(1, Math.max(0, s.hydraulicPressure + step));
  }
}
