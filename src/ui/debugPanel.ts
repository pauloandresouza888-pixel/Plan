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
  /** Partículas ativas (grãos + torrões) e orçamento do preset. */
  particles?: number;
  clods?: number;
  /** Chunks de voxels esperando reconstrução. */
  dirtyChunks?: number;
  /** Chunks reconstruídos neste quadro. */
  rebuilt?: number;
  /** Conversões voxel <-> partícula neste quadro. */
  conversions?: number;
  /** Volume total de terra (m³). */
  soilVolume?: number;
  budget?: number;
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
      ['particles', ptBR.debug.particles],
      ['clods', ptBR.debug.clods],
      ['dirty', ptBR.debug.dirtyChunks],
      ['rebuilt', ptBR.debug.rebuilt],
      ['conversions', ptBR.debug.conversions],
      ['soil', ptBR.debug.soilVolume],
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
    this.lines.get('particles')!.textContent =
      info.particles === undefined ? '—' : `${info.particles} / ${info.budget ?? '—'}`;
    this.lines.get('clods')!.textContent = info.clods === undefined ? '—' : `${info.clods}`;
    this.lines.get('dirty')!.textContent = info.dirtyChunks === undefined ? '—' : `${info.dirtyChunks}`;
    this.lines.get('rebuilt')!.textContent = info.rebuilt === undefined ? '—' : `${info.rebuilt}`;
    this.lines.get('conversions')!.textContent = info.conversions === undefined ? '—' : `${info.conversions}`;
    this.lines.get('soil')!.textContent = info.soilVolume === undefined ? '—' : `${info.soilVolume.toFixed(1)} m³`;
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
