/**
 * Painel de debug: FPS, tempo do passo de física e número de corpos.
 * Abre com toque triplo no título ou F3 / ` (a tecla D fica livre para dirigir).
 */
import { ptBR } from '../i18n/pt-BR';

export interface DebugInfo {
  fps: number;
  frameMs: number;
  physicsMs: number;
  bodies: number;
  joints: number;
  draws: number;
  quality: string;
  device: string;
  extra?: string;
}

export class DebugPanel {
  readonly root: HTMLDivElement;
  private readonly lines = new Map<string, HTMLSpanElement>();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'debug-panel';

    const title = document.createElement('div');
    title.className = 'debug-title';
    title.textContent = ptBR.debug.title;
    this.root.appendChild(title);

    const fields: Array<[string, string]> = [
      ['fps', ptBR.debug.fps],
      ['frame', ptBR.debug.frameTime],
      ['physics', ptBR.debug.physicsTime],
      ['bodies', ptBR.debug.bodies],
      ['joints', ptBR.debug.joints],
      ['draws', ptBR.debug.draws],
      ['quality', ptBR.debug.quality],
      ['device', ptBR.debug.device],
      ['extra', 'Info'],
    ];
    for (const [key, label] of fields) {
      const row = document.createElement('div');
      row.className = 'debug-row';
      const name = document.createElement('span');
      name.textContent = label;
      const value = document.createElement('span');
      value.className = 'debug-value';
      value.textContent = '—';
      row.append(name, value);
      this.root.appendChild(row);
      this.lines.set(key, value);
    }

    const hint = document.createElement('div');
    hint.className = 'debug-hint';
    hint.textContent = 'F3 / ` / 3 toques no título';
    this.root.appendChild(hint);

    parent.appendChild(this.root);
  }

  update(info: DebugInfo): void {
    this.lines.get('fps')!.textContent = `${info.fps.toFixed(0)}`;
    this.lines.get('frame')!.textContent = `${info.frameMs.toFixed(1)} ms`;
    this.lines.get('physics')!.textContent = `${info.physicsMs.toFixed(2)} ms`;
    this.lines.get('bodies')!.textContent = `${info.bodies}`;
    this.lines.get('joints')!.textContent = `${info.joints}`;
    this.lines.get('draws')!.textContent = `${info.draws}`;
    this.lines.get('quality')!.textContent = info.quality;
    this.lines.get('device')!.textContent = info.device;
    if (info.extra !== undefined) this.lines.get('extra')!.textContent = info.extra;
  }

  show(): void {
    this.root.classList.add('is-visible');
  }

  hide(): void {
    this.root.classList.remove('is-visible');
  }

  toggle(): boolean {
    const visible = this.root.classList.toggle('is-visible');
    return visible;
  }

  get visible(): boolean {
    return this.root.classList.contains('is-visible');
  }
}

export const DEVICE_LABEL = {
  desktop: 'desktop',
  mobile: 'mobile',
} as const;

export function deviceLabel(mobile: boolean): string {
  return mobile ? ptBR.debug.mobile : ptBR.debug.desktop;
}
