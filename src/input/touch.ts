/**
 * Controles de toque (celular): joystick virtual e painéis.
 *
 * Layout à prova de sobreposição: à esquerda, só o joystick; à direita, **uma
 * coluna flex** (seletor de máquina → ações secundárias recolhíveis → painel de
 * articulações). Nada é posicionado em blocos absolutos independentes, então um
 * botão não pode cobrir o outro — era exatamente o defeito relatado no celular
 * (o "Trocar" cobria o seletor de máquina e a câmera cobria a caçamba).
 *
 * Alvos: mínimo de 44 × 44 CSS px em todos os botões (a maioria tem 52).
 * O tamanho acompanha o **contêiner** do jogo, não a tela do aparelho: as
 * regras de `@container` em styles.css usam a altura disponível.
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

export interface TouchHandlers {
  orbit: (dx: number, dy: number) => void;
  zoom: (delta: number) => void;
  onSelectMachine: (machine: MachineId) => void;
}

export class TouchControls {
  readonly root: HTMLDivElement;
  private readonly joystick: HTMLDivElement;
  private readonly knob: HTMLDivElement;
  private readonly padButtons: PadButton[] = [];
  private readonly sysButtons: HTMLButtonElement[] = [];
  private readonly machineButtons = new Map<MachineId, HTMLButtonElement>();
  private readonly drawer: HTMLDivElement;
  private readonly drawerToggle: HTMLButtonElement;
  private joystickPointer: number | null = null;
  private readonly cameraPointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private readonly cameraHandlers: TouchHandlers;

  constructor(
    parent: HTMLElement,
    canvas: HTMLCanvasElement,
    private readonly input: InputState,
    cameraHandlers: TouchHandlers,
  ) {
    this.cameraHandlers = cameraHandlers;
    this.root = el('div', 'touch-ui');
    this.root.setAttribute('aria-hidden', 'false');

    // ---------- joystick (esquerda) ----------
    const stickZone = el('div', 'stick-zone');
    this.joystick = el('div', 'joystick');
    this.joystick.setAttribute('role', 'application');
    this.joystick.setAttribute('aria-label', ptBR.aria.joystick);
    this.knob = el('div', 'joystick-knob');
    this.joystick.appendChild(this.knob);
    const stickLabel = el('div', 'stick-label', ptBR.controls.drive);
    stickZone.append(this.joystick, stickLabel);
    this.root.appendChild(stickZone);

    // ---------- coluna direita ----------
    const dock = el('div', 'dock');

    // Seletor de máquina: os dois botões ocupam uma faixa própria no topo.
    const machineRow = el('div', 'dock-machines');
    for (const id of ['truck', 'excavator'] as MachineId[]) {
      const button = el('button', 'dock-machine', id === 'truck' ? ptBR.machines.truckShort : ptBR.machines.excavatorShort);
      button.type = 'button';
      button.dataset.machine = id;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.cameraHandlers.onSelectMachine(id);
      });
      machineRow.appendChild(button);
      this.machineButtons.set(id, button);
    }
    dock.appendChild(machineRow);

    // Ações secundárias: painel recolhível (ignição, rebocar, câmera, menu).
    const drawerWrap = el('div', 'dock-drawer-wrap');
    this.drawerToggle = el('button', 'drawer-toggle', ptBR.controls.more);
    this.drawerToggle.type = 'button';
    this.drawerToggle.setAttribute('aria-expanded', 'false');
    this.drawerToggle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggleDrawer(!this.drawerOpen);
    });
    this.drawer = el('div', 'dock-drawer');
    this.drawer.hidden = true;
    const secondary: Array<{ action: ActionId; label: string }> = [
      { action: 'ignition', label: ptBR.hud.ignition },
      { action: 'tow', label: ptBR.hud.tow },
      { action: 'follow', label: ptBR.hud.follow },
      { action: 'cabin', label: ptBR.hud.cabin },
      { action: 'menu', label: ptBR.hud.menu },
    ];
    for (const def of secondary) {
      const button = el('button', 'drawer-button', def.label);
      button.type = 'button';
      button.dataset.action = def.action;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.input.queueAction(def.action);
      });
      this.drawer.appendChild(button);
      this.sysButtons.push(button);
    }
    drawerWrap.append(this.drawerToggle, this.drawer);
    dock.appendChild(drawerWrap);

    // Painel de articulações, com texto em cada botão.
    const pad = el('div', 'action-pad');
    const padDefs: Array<{
      action: ActionId;
      icon: string;
      label: string;
      group: 'excavator' | 'truck';
    }> = [
      { action: 'boomUp', icon: '▲', label: ptBR.controls.boom, group: 'excavator' },
      { action: 'armUp', icon: '▲', label: ptBR.controls.arm, group: 'excavator' },
      { action: 'bucketCurl', icon: '⟲', label: ptBR.controls.bucketClose, group: 'excavator' },
      { action: 'slewLeft', icon: '◀', label: ptBR.controls.slew, group: 'excavator' },
      { action: 'boomDown', icon: '▼', label: ptBR.controls.boom, group: 'excavator' },
      { action: 'armDown', icon: '▼', label: ptBR.controls.arm, group: 'excavator' },
      { action: 'bucketDump', icon: '⟳', label: ptBR.controls.bucketOpen, group: 'excavator' },
      { action: 'slewRight', icon: '▶', label: ptBR.controls.slew, group: 'excavator' },
      { action: 'bedUp', icon: '▲', label: ptBR.controls.bedUp, group: 'truck' },
      { action: 'bedDown', icon: '▼', label: ptBR.controls.bedDown, group: 'truck' },
    ];
    for (const def of padDefs) {
      const button = el('button', 'pad-button');
      button.type = 'button';
      button.dataset.action = def.action;
      button.dataset.group = def.group;
      button.setAttribute('aria-label', def.label);
      const icon = el('span', 'pad-icon', def.icon);
      const label = el('span', 'pad-label', def.label);
      button.append(icon, label);
      this.bindHold(button, def.action);
      pad.appendChild(button);
      this.padButtons.push({ node: button, action: def.action });
    }
    dock.appendChild(pad);
    this.root.appendChild(dock);

    parent.appendChild(this.root);

    this.bindJoystick();
    this.bindCameraGestures(canvas);
    this.setMachine('truck');
  }

  private bindHold(button: HTMLButtonElement, action: ActionId): void {
    const down = (event: PointerEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      // jsdom (testes) não tem ponteiro ativo: capturar é opcional.
      try {
        button.setPointerCapture?.(event.pointerId);
      } catch {
        /* sem captura, os eventos seguem no próprio botão */
      }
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
    // Perder a captura (troca de app, ligação) também solta o comando.
    button.addEventListener('lostpointercapture', up);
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
      try {
        this.joystick.setPointerCapture?.(event.pointerId);
      } catch {
        /* idem: captura é conveniência, não requisito */
      }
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
    this.joystick.addEventListener('lostpointercapture', end);
  }

  /** Arrastar na cena gira a câmera; dois dedos dão pinça. */
  private bindCameraGestures(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (event) => {
      try {
        canvas.setPointerCapture?.(event.pointerId);
      } catch {
        /* idem */
      }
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
    for (const [id, button] of this.machineButtons) {
      button.classList.toggle('is-active', id === machine);
    }
  }

  setIgnition(on: boolean): void {
    const button = this.sysButtons.find((b) => b.dataset.action === 'ignition');
    button?.classList.toggle('is-on', on);
  }

  get drawerOpen(): boolean {
    return !this.drawer.hidden;
  }

  toggleDrawer(open: boolean): void {
    this.drawer.hidden = !open;
    this.drawerToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.drawerToggle.classList.toggle('is-open', open);
  }

  /** Solta o joystick e os botões (troca de máquina, menu, retrato). */
  releaseAll(): void {
    this.joystickPointer = null;
    this.knob.style.transform = 'translate(0px, 0px)';
    for (const button of this.displayedPadButtons()) button.classList.remove('is-down');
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

  /** Botões de articulação visíveis (teste de multitouch e releaseAll). */
  padButtonNodes(): HTMLButtonElement[] {
    return this.displayedPadButtons();
  }

  private displayedPadButtons(): HTMLButtonElement[] {
    return this.padButtons.map((b) => b.node).filter((node) => node.offsetParent !== null || !node.hidden);
  }

  get drawerElement(): HTMLDivElement {
    return this.drawer;
  }

  get machineButtonNodes(): HTMLButtonElement[] {
    return [...this.machineButtons.values()];
  }
}

function clamp(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
