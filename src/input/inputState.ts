/**
 * Estado de entrada unificado (teclado + toque).
 *
 * As máquinas só enxergam eixos (-1..1) e ações de borda. Assim é indiferente se
 * o comando veio de uma tecla, de um joystick virtual ou de um botão na tela.
 */
import type { MachineControls } from '../machines/machine';
import type { ActionId } from './bindings';

export class InputState {
  /** Eixos já combinados (teclado + toque). */
  drive = 0;
  steer = 0;
  boom = 0;
  arm = 0;
  bucket = 0;
  slew = 0;
  bed = 0;
  brake = false;

  private readonly keyboard = new Set<ActionId>();
  private readonly touchHeld = new Set<ActionId>();
  private readonly edgeQueue = new Set<ActionId>();
  private analogDrive = 0;
  private analogSteer = 0;

  /** Chamado pelo teclado a cada keydown/keyup. */
  setKeyboardAction(action: ActionId, down: boolean): void {
    if (down) {
      if (!this.keyboard.has(action)) this.edgeQueue.add(action);
      this.keyboard.add(action);
    } else {
      this.keyboard.delete(action);
    }
  }

  /** Botões de toque que ficam pressionados (lança, braço, caçamba...). */
  setTouchAction(action: ActionId, down: boolean): void {
    if (down) {
      if (!this.touchHeld.has(action)) this.edgeQueue.add(action);
      this.touchHeld.add(action);
    } else {
      this.touchHeld.delete(action);
    }
  }

  /** Eixos analógicos do joystick virtual. */
  setJoystick(drive: number, steer: number): void {
    this.analogDrive = drive;
    this.analogSteer = steer;
  }

  /** Ações disparadas por botão na tela (ignição, menu, reboque...). */
  queueAction(action: ActionId): void {
    this.edgeQueue.add(action);
  }

  /** Consome uma ação de borda (retorna true uma única vez por toque/tecla). */
  consume(action: ActionId): boolean {
    if (!this.edgeQueue.has(action)) return false;
    this.edgeQueue.delete(action);
    return true;
  }

  /** Recalcula os eixos. Chamado a cada quadro, antes do passo de física. */
  update(): void {
    const held = (action: ActionId): boolean => this.keyboard.has(action) || this.touchHeld.has(action);
    const axis = (positive: ActionId, negative: ActionId): number =>
      (held(positive) ? 1 : 0) - (held(negative) ? 1 : 0);

    this.drive = clamp(axis('forward', 'backward') + this.analogDrive);
    // Positivo = esquerda, igual ao sinal usado na direção física do caminhão.
    this.steer = clamp(axis('left', 'right') + this.analogSteer);
    this.boom = clamp(axis('boomUp', 'boomDown'));
    this.arm = clamp(axis('armUp', 'armDown'));
    this.bucket = clamp(axis('bucketCurl', 'bucketDump'));
    this.slew = clamp(axis('slewLeft', 'slewRight'));
    this.bed = clamp(axis('bedUp', 'bedDown'));
    this.brake = held('brake');
  }

  toControls(): MachineControls {
    return {
      drive: this.drive,
      steer: this.steer,
      boom: this.boom,
      arm: this.arm,
      bucket: this.bucket,
      slew: this.slew,
      bed: this.bed,
    };
  }

  get isTouching(): boolean {
    return this.analogDrive !== 0 || this.analogSteer !== 0 || this.touchHeld.size > 0;
  }

  /** Limpa tudo (usado ao abrir menu/portrait overlay para não travar comandos). */
  releaseAll(): void {
    this.keyboard.clear();
    this.touchHeld.clear();
    this.analogDrive = 0;
    this.analogSteer = 0;
    this.drive = 0;
    this.steer = 0;
    this.boom = 0;
    this.arm = 0;
    this.bucket = 0;
    this.slew = 0;
    this.bed = 0;
    this.brake = false;
  }
}

function clamp(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
