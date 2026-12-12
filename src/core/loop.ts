/**
 * Laço principal com passo de física fixo (60 Hz) e acumulador, desacoplado
 * do desenho. O tempo real é sempre usado: não existe pausa, câmera lenta
 * nem avanço quadro a quadro.
 */
export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1; // evita "espiral da morte" ao voltar de uma aba em segundo plano

export interface LoopStats {
  fps: number;
  frameMs: number;
  physicsMs: number;
  stepsLastFrame: number;
}

export class GameLoop {
  private running = false;
  private lastTime = 0;
  private accumulator = 0;
  private rafId = 0;
  private fpsAccum = 0;
  private fpsCount = 0;

  readonly stats: LoopStats = { fps: 0, frameMs: 0, physicsMs: 0, stepsLastFrame: 0 };

  private readonly stepFn: (dt: number) => void;
  private readonly renderFn: (alpha: number) => void;
  private readonly maxSubSteps: () => number;

  constructor(
    stepFn: (dt: number) => void,
    renderFn: (alpha: number) => void,
    maxSubSteps: () => number,
  ) {
    this.stepFn = stepFn;
    this.renderFn = renderFn;
    this.maxSubSteps = maxSubSteps;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const frameDt = Math.min(rawDt, MAX_FRAME_DT);
    this.stats.frameMs = rawDt * 1000;

    // FPS suavizado em janelas de ~0.5 s.
    this.fpsAccum += rawDt;
    this.fpsCount++;
    if (this.fpsAccum >= 0.5) {
      this.stats.fps = this.fpsCount / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsCount = 0;
    }

    this.accumulator += frameDt;
    const maxSteps = this.maxSubSteps();
    let steps = 0;
    const physicsStart = performance.now();
    while (this.accumulator >= FIXED_DT && steps < maxSteps) {
      this.stepFn(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    // Se o aparelho não deu conta, descarta o resto do tempo em vez de acumular atraso.
    if (this.accumulator > FIXED_DT * maxSteps) this.accumulator = 0;
    this.stats.physicsMs = performance.now() - physicsStart;
    this.stats.stepsLastFrame = steps;

    this.renderFn(this.accumulator / FIXED_DT);
  };
}
