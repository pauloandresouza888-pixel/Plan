/**
 * Gerador pseudoaleatório com semente (mulberry32). Determinístico e rápido:
 * o mesmo seed gera sempre o mesmo terreno e o mesmo conjunto de rochas.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    // Normaliza qualquer número para um inteiro de 32 bits não nulo.
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  /** Próximo número em [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Número em [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Inteiro em [min, max]. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Sinal aleatório: -1 ou 1. */
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/** Semente padrão do canteiro livre desta rodada. */
export const DEFAULT_SEED = 1337;
