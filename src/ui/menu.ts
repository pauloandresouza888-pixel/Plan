/**
 * Menu sobreposto ao mundo. Importante: o menu NÃO pausa a simulação — o mundo
 * continua rodando atrás dele, como pede a especificação.
 */
import { ptBR } from '../i18n/pt-BR';
import type { QualitySetting } from '../core/device';

export interface MenuHandlers {
  onResume: () => void;
  onQuality: (quality: QualitySetting) => void;
  onTow: () => void;
  onResetWorld: () => void;
  onToggleDebug: () => void;
}

export class MenuOverlay {
  readonly root: HTMLDivElement;
  private readonly qualityButtons = new Map<QualitySetting, HTMLButtonElement>();
  private readonly moneyLabel: HTMLSpanElement;

  constructor(parent: HTMLElement, private readonly handlers: MenuHandlers) {
    this.root = document.createElement('div');
    this.root.className = 'menu-overlay';

    const card = document.createElement('div');
    card.className = 'menu-card';

    const title = document.createElement('h2');
    title.textContent = ptBR.menu.title;
    card.appendChild(title);

    const note = document.createElement('p');
    note.className = 'menu-note';
    note.textContent = ptBR.menu.simulationNote;
    card.appendChild(note);

    // Dinheiro (por enquanto só o valor inicial salvo).
    const moneyRow = document.createElement('div');
    moneyRow.className = 'menu-row';
    const moneyLabel = document.createElement('span');
    moneyLabel.textContent = ptBR.menu.money;
    this.moneyLabel = document.createElement('strong');
    moneyRow.append(moneyLabel, this.moneyLabel);
    card.appendChild(moneyRow);

    // Qualidade
    const qualityLabel = document.createElement('div');
    qualityLabel.className = 'menu-label';
    qualityLabel.textContent = ptBR.menu.quality;
    card.appendChild(qualityLabel);

    const qualityGroup = document.createElement('div');
    qualityGroup.className = 'menu-options';
    const options: Array<{ value: QualitySetting; label: string }> = [
      { value: 'auto', label: ptBR.menu.qualityAuto },
      { value: 'low', label: ptBR.menu.qualityLow },
      { value: 'medium', label: ptBR.menu.qualityMedium },
      { value: 'high', label: ptBR.menu.qualityHigh },
    ];
    for (const option of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-option';
      button.textContent = option.label;
      button.addEventListener('click', () => this.handlers.onQuality(option.value));
      qualityGroup.appendChild(button);
      this.qualityButtons.set(option.value, button);
    }
    card.appendChild(qualityGroup);

    const qualityHint = document.createElement('p');
    qualityHint.className = 'menu-hint';
    qualityHint.textContent = ptBR.menu.qualityHint;
    card.appendChild(qualityHint);

    // Ações
    const actions = document.createElement('div');
    actions.className = 'menu-actions';

    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'menu-button primary';
    resume.textContent = ptBR.menu.resume;
    resume.addEventListener('click', () => this.handlers.onResume());
    actions.appendChild(resume);

    const tow = document.createElement('button');
    tow.type = 'button';
    tow.className = 'menu-button';
    tow.textContent = ptBR.menu.towActive;
    tow.addEventListener('click', () => this.handlers.onTow());
    actions.appendChild(tow);

    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'menu-button';
    reset.textContent = ptBR.menu.resetWorld;
    reset.addEventListener('click', () => this.handlers.onResetWorld());
    actions.appendChild(reset);

    const debug = document.createElement('button');
    debug.type = 'button';
    debug.className = 'menu-button';
    debug.textContent = ptBR.menu.debug;
    debug.addEventListener('click', () => this.handlers.onToggleDebug());
    actions.appendChild(debug);

    card.appendChild(actions);

    const saveNote = document.createElement('p');
    saveNote.className = 'menu-hint';
    saveNote.textContent = ptBR.menu.savedLocally;
    card.appendChild(saveNote);

    this.root.appendChild(card);
    this.root.addEventListener('pointerdown', (event) => {
      if (event.target === this.root) this.handlers.onResume();
    });
    parent.appendChild(this.root);
  }

  setQuality(quality: QualitySetting): void {
    for (const [value, button] of this.qualityButtons) {
      button.classList.toggle('is-active', value === quality);
    }
  }

  setMoney(value: number): void {
    this.moneyLabel.textContent = `R$ ${value.toLocaleString('pt-BR')}`;
  }

  show(): void {
    this.root.classList.add('is-visible');
  }

  hide(): void {
    this.root.classList.remove('is-visible');
  }

  toggle(): boolean {
    const visible = !this.root.classList.contains('is-visible');
    if (visible) this.show();
    else this.hide();
    return visible;
  }

  get visible(): boolean {
    return this.root.classList.contains('is-visible');
  }
}
