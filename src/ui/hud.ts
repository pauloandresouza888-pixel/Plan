/**
 * HUD mínimo: combustível, pressão hidráulica, alerta de junta e troca de máquina.
 * Todo o texto vem de src/i18n/pt-BR.ts.
 */
import { ptBR, tFormat } from '../i18n/pt-BR';
import type { MachineId } from '../core/gameState';

export interface HudData {
  machine: MachineId;
  fuel: number;
  pressure: number;
  running: boolean;
  speed: number;
  hint: string;
}

export interface HudHandlers {
  onSelectMachine: (machine: MachineId) => void;
  onTitleTripleTap: () => void;
}

export class Hud {
  readonly root: HTMLDivElement;
  private readonly fuelFill: HTMLDivElement;
  private readonly fuelValue: HTMLSpanElement;
  private readonly pressureFill: HTMLDivElement;
  private readonly pressureValue: HTMLSpanElement;
  private readonly engineLabel: HTMLSpanElement;
  private readonly speedLabel: HTMLSpanElement;
  private readonly alert: HTMLDivElement;
  private readonly alertText: HTMLSpanElement;
  private readonly hint: HTMLDivElement;
  private readonly titleButton: HTMLButtonElement;
  private readonly machineButtons = new Map<MachineId, HTMLButtonElement>();
  private readonly machineSelector: HTMLDivElement;
  private alertTimer = 0;
  private tapCount = 0;
  private lastTap = 0;

  constructor(parent: HTMLElement, private readonly handlers: HudHandlers) {
    this.root = document.createElement('div');
    this.root.className = 'hud';

    // ---------- canto superior esquerdo ----------
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-panel hud-top-left';

    this.titleButton = document.createElement('button');
    this.titleButton.type = 'button';
    this.titleButton.className = 'game-title';
    this.titleButton.innerHTML = `<span>${ptBR.game.title}</span><small>${ptBR.game.tagline}</small>`;
    this.titleButton.addEventListener('pointerdown', () => this.registerTitleTap());
    this.titleButton.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.registerTitleTap();
    });
    topLeft.appendChild(this.titleButton);

    const gauges = document.createElement('div');
    gauges.className = 'gauges';

    const fuel = this.createGauge(gauges, ptBR.hud.fuel, 'fuel');
    this.fuelFill = fuel.fill;
    this.fuelValue = fuel.value;

    const pressure = this.createGauge(gauges, ptBR.hud.pressure, 'pressure');
    this.pressureFill = pressure.fill;
    this.pressureValue = pressure.value;

    topLeft.appendChild(gauges);

    const status = document.createElement('div');
    status.className = 'hud-status';
    this.engineLabel = document.createElement('span');
    this.engineLabel.className = 'engine-label';
    this.speedLabel = document.createElement('span');
    this.speedLabel.className = 'speed-label';
    status.append(this.engineLabel, this.speedLabel);
    topLeft.appendChild(status);

    this.alert = document.createElement('div');
    this.alert.className = 'joint-alert';
    this.alertText = document.createElement('span');
    this.alert.appendChild(this.alertText);
    topLeft.appendChild(this.alert);

    this.root.appendChild(topLeft);

    // ---------- canto superior direito ----------
    const topRight = document.createElement('div');
    topRight.className = 'hud-panel hud-top-right';
    const machineLabel = document.createElement('div');
    machineLabel.className = 'machine-switch-label';
    machineLabel.textContent = ptBR.machines.active;
    topRight.appendChild(machineLabel);

    const machineSwitch = document.createElement('div');
    machineSwitch.className = 'machine-switch';
    for (const id of ['truck', 'excavator'] as MachineId[]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'machine-button';
      button.textContent = id === 'truck' ? ptBR.machines.truck : ptBR.machines.excavator;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        this.handlers.onSelectMachine(id);
      });
      machineSwitch.appendChild(button);
      this.machineButtons.set(id, button);
    }
    topRight.appendChild(machineSwitch);
    this.machineSelector = topRight;
    this.root.appendChild(topRight);

    // ---------- ajuda de comandos ----------
    this.hint = document.createElement('div');
    this.hint.className = 'hud-hint';
    this.root.appendChild(this.hint);

    parent.appendChild(this.root);
  }

  private createGauge(
    parent: HTMLElement,
    label: string,
    kind: string,
  ): { fill: HTMLDivElement; value: HTMLSpanElement } {
    const wrapper = document.createElement('div');
    wrapper.className = `gauge gauge-${kind}`;
    const head = document.createElement('div');
    head.className = 'gauge-head';
    const name = document.createElement('span');
    name.textContent = label;
    const value = document.createElement('span');
    value.className = 'gauge-value';
    value.textContent = '100%';
    head.append(name, value);
    const bar = document.createElement('div');
    bar.className = 'gauge-bar';
    const fill = document.createElement('div');
    fill.className = 'gauge-fill';
    bar.appendChild(fill);
    wrapper.append(head, bar);
    parent.appendChild(wrapper);
    return { fill, value };
  }

  private registerTitleTap(): void {
    const now = performance.now();
    if (now - this.lastTap > 600) this.tapCount = 0;
    this.lastTap = now;
    this.tapCount++;
    if (this.tapCount >= 3) {
      this.tapCount = 0;
      this.handlers.onTitleTripleTap();
    }
  }

  update(data: HudData): void {
    const fuelPercent = Math.round(data.fuel * 100);
    this.fuelFill.style.width = `${fuelPercent}%`;
    this.fuelFill.classList.toggle('is-low', data.fuel < 0.18);
    this.fuelValue.textContent = `${fuelPercent}%`;

    const pressurePercent = Math.round(data.pressure * 100);
    this.pressureFill.style.width = `${pressurePercent}%`;
    this.pressureFill.classList.toggle('is-low', data.pressure < 0.35);
    this.pressureValue.textContent = `${pressurePercent}%`;

    let engineText: string;
    if (data.fuel <= 0) engineText = ptBR.hud.noFuel;
    else if (data.running) engineText = ptBR.hud.engineOn;
    else engineText = ptBR.hud.engineOff;
    this.engineLabel.textContent = engineText;
    this.engineLabel.classList.toggle('is-on', data.running);
    this.engineLabel.classList.toggle('is-off', !data.running);

    this.speedLabel.textContent = `${Math.round(data.speed)} ${ptBR.hud.speed}`;
    this.hint.textContent = data.hint;

    for (const [id, button] of this.machineButtons) {
      button.classList.toggle('is-active', id === data.machine);
    }

    if (this.alertTimer > 0) {
      this.alertTimer -= 1 / 60;
      if (this.alertTimer <= 0) this.alert.classList.remove('is-visible');
    }
  }

  /**
   * No celular o seletor de máquina fica no painel de toque (uma coluna só, sem
   * sobreposição); o do HUD, que é clicável no computador, sai de cena.
   */
  setMachineSelectorVisible(visible: boolean): void {
    this.machineSelector.style.display = visible ? '' : 'none';
  }

  /** Mensagem neutra (reboque, reset, dicas). */
  notifyMessage(text: string): void {
    this.alertText.textContent = text.toUpperCase();
    this.alert.classList.add('is-warning', 'is-visible');
    this.alertTimer = 2.6;
  }

  notifyJointBroken(partLabel: string): void {
    this.alertText.textContent = tFormat(ptBR.hud.jointAlert, { part: partLabel }).toUpperCase();
    this.alert.classList.remove('is-warning');
    this.alert.classList.add('is-visible');
    this.alertTimer = 4.5;
  }

  notifyJointWarning(partLabel: string): void {
    if (this.alert.classList.contains('is-visible') && this.alertTimer > 3) return;
    this.alertText.textContent = tFormat(ptBR.hud.jointWarning, { part: partLabel }).toUpperCase();
    this.alert.classList.add('is-warning', 'is-visible');
    this.alertTimer = 1.8;
  }
}
