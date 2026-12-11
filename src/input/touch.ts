/**
 * Controles de toque (celular): joystick virtual, painel de atuadores, botões de
 * sistema, botões de câmera e gestos na cena (arrastar = orbitar, pinça = zoom).
 *
 * Alvos de toque têm no mínimo 44 px (a maioria tem 52–64 px) e todos os botões
 * usam `touch-action: none` para não brigar com o scroll da página.
 */
import { ptBR } from '../i18n/pt-BR';
import type { InputState } from './inputState';
import type { ActionId } from './bindings';
import type { MachineId } from '../core/gameState';

const DEADZONE = 0.16;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

interface PadButton {
  node: HTMLButtonElement;
  action: ActionId;
}

export interface TouchCameraHandlers {
  orbit: (dx: number, dy: number) => void;
  zoom: (delta: number) => void;
}

export class TouchControls {
  readonly root: HTMLDivElement;
  private readonly joystick: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly padButtons: PadButton[] = [];
  private readonly sysButtons: HTMLButtonElement[] = [];
  private joystickPointer: number | null = null;
  private readonly cameraPointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private readonly cameraHandlers: TouchCameraHandlers;

  constructor(
    parent: HTMLElement,
    canvas: HTMLCanvasElement,
    private readonly input: InputState,
    cameraHandlers: TouchCameraHandlers,
  ) {
    this.cameraHandlers = cameraHandlers;
    this.root = el('div', 'touch-ui');
    this.root.setAttribute('aria-hidden', 'false');

    // ---------- joystick ----------
    this.joystick = el('div', 'joystick');
    this.joystick.setAttribute('role', 'application');
    this.joystick.setAttribute('aria-label', ptBR.aria.joystick);
    this.knob = el('div', 'joystick-knob');
    this.joystick.appendChild(this.knob);
    this.root.appendChild(this.joystick);

    // ---------- painel de atuadores ----------
    const pad = el('div', 'action-pad');
    const padDefs: Array<{ action: ActionId; icon: string; label: string; group: 'excavator' | 'truck' }> = [
      { action: 'boomUp', icon: '▲', label: ptBR.hud.boom, group: 'excavator' },
      { action: 'armUp', icon: '▲', label: ptBR.hud.arm, group: 'excavator' },
      { action: 'bucketCurl', icon: '⟲', label: ptBR.hud.bucket, group: 'excavator' },
      { action: 'slewLeft', icon: '◀', label: ptBR.hud.slew, group: 'excavator' },
      { action: 'boomDown', icon: '▼', label: ptBR.hud.boom, group: 'excavator' },
      { action: 'armDown', icon: '▼', label: ptBR.hud.arm, group: 'excavator' },
      { action: 'bucketDump', icon: '⟳', label: ptBR.hud.bucket, group: 'excavator' },
      { action: 'slewRight', icon: '▶', label: ptBR.hud.slew, group: 'excavator' },
      { action: 'bedUp', icon: '▲', label: ptBR.hud.bedUp, group: 'truck' },
      { action: 'bedDown', icon: '▼', label: ptBR.hud.bedDown, group: 'truck' },
    ];
    for (const def of padDefs) {
      const button = el('button', 'pad-button', def.icon);
      button.type = 'button';
      button.dataset.action = def.action;
      button.dataset.group = def.group;
      button.title = def.label;
      button.setAttribute('aria-label', def.label);
      this.bindHold(button, def.action);
      pad.appendChild(button);
      this.padButtons.push({ node: button, action: def.action });
    }
    this.root.appendChild(pad);

    // ---------- botões de sistema ----------
    const sys = el('div', 'sys-buttons');
    // "Trocar" fica sempre visível, em qualquer máquina: é o único jeito de
    // alternar entre caminhão e escavadeira no celular.
    const sysDefs: Array<{ action: ActionId; label: string; className?: string }> = [
      { action: 'switchMachine', label: ptBR.hud.switchMachine, className: 'sys-switch' },
      { action: 'ignition', label: ptBR.hud.ignition, className: 'sys-ignition' },
      { action: 'tow', label: ptBR.hud.tow },
      { action: 'menu', label: ptBR.hud.menu },
    ];
    for (const def of sysDefs) {
      const button = el('button', `sys-button ${def.className ?? ''}`.trim(), def.label);
      button.type = 'button';
      button.dataset.action = def.action;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.input.queueAction(def.action);
      });
      sys.appendChild(button);
      this.sysButtons.push(button);
    }
    this.root.appendChild(sys);

    // ---------- câmera ----------
    const cam = el('div', 'cam-buttons');
    const followButton = el('button', 'cam-button', ptBR.hud.follow);
    followButton.type = 'button';
    followButton.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.input.queueAction('follow');
    });
    const cabinButton = el('button', 'cam-button', ptBR.hud.cabin);
    cabinButton.type = 'button';
    cabinButton.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.input.queueAction('cabin');
    });
    cam.append(followButton, cabinButton);
    this.root.appendChild(cam);

    parent.appendChild(this.root);

    this.bindJoystick();
    this.bindCameraGestures(canvas);
    this.setMachine('truck');
  }

  private bindHold(button: HTMLButtonElement, action: ActionId): void {
    const down = (event: PointerEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      button.setPointerCapture?.(event.pointerId);
      button.classList.add('is-down');
      this.input.setTouchAction(action, true);
    };
    const up = (event: PointerEvent): void => {
      event.preventDefault();
      button.classList.remove('is-down');
      this.input.setTouchAction(action, false);
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
    button.addEventListener('pointerleave', up);
  }

  private bindJoystick(): void {
    const radius = 58;
    const move = (clientX: number, clientY: number): void => {
      const rect = this.joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = (clientX - cx) / radius;
      let dy = (clientY - cy) / radius;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      const drive = length < DEADZONE ? 0 : -dy;
      const steer = length < DEADZONE ? 0 : -dx;
      this.input.setJoystick(clamp(drive), clamp(steer));
      this.knob.style.transform = `translate(${dx * radius * 0.62}px, ${dy * radius * 0.62}px)`;
    };
    const reset = (): void => {
      this.joystickPointer = null;
      this.input.setJoystick(0, 0);
      this.knob.style.transform = 'translate(0px, 0px)';
    };

    this.joystick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.joystickPointer = event.pointerId;
      this.joystick.setPointerCapture?.(event.pointerId);
      move(event.clientX, event.clientY);
    });
    this.joystick.addEventListener('pointermove', (event) => {
      if (this.joystickPointer !== event.pointerId) return;
      event.preventDefault();
      move(event.clientX, event.clientY);
    });
    const end = (event: PointerEvent): void => {
      if (this.joystickPointer !== event.pointerId) return;
      event.preventDefault();
      reset();
    };
    this.joystick.addEventListener('pointerup', end);
    this.joystick.addEventListener('pointercancel', end);
  }

  /** Arrastar na cena gira a câmera; dois dedos dão pinça. */
  private bindCameraGestures(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture?.(event.pointerId);
      this.cameraPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.cameraPointers.size === 2) this.pinchDistance = this.currentPinchDistance();
    });

    canvas.addEventListener('pointermove', (event) => {
      const previous = this.cameraPointers.get(event.pointerId);
      if (!previous) return;
      event.preventDefault();
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      previous.x = event.clientX;
      previous.y = event.clientY;

      if (this.cameraPointers.size === 1) {
        this.cameraHandlers.orbit(dx, dy);
      } else if (this.cameraPointers.size === 2) {
        const distance = this.currentPinchDistance();
        if (this.pinchDistance > 0) this.cameraHandlers.zoom((distance - this.pinchDistance) * 2.4);
        this.pinchDistance = distance;
      }
    });

    const release = (event: PointerEvent): void => {
      this.cameraPointers.delete(event.pointerId);
      if (this.cameraPointers.size < 2) this.pinchDistance = 0;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', release);
  }

  private currentPinchDistance(): number {
    const points = [...this.cameraPointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  /** Mostra só os botões da máquina ativa. */
  setMachine(machine: MachineId): void {
    this.root.dataset.machine = machine;
  }

  setIgnition(on: boolean): void {
    const button = this.sysButtons.find((b) => b.dataset.action === 'ignition');
    button?.classList.toggle('is-on', on);
  }

  show(): void {
    this.root.classList.add('is-visible');
  }

  hide(): void {
    this.root.classList.remove('is-visible');
  }

  get visible(): boolean {
    return this.root.classList.contains('is-visible');
  }
}

function clamp(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
