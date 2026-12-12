/**
 * Modo paisagem obrigatório no celular: em retrato, cobre a tela com um aviso.
 * A simulação continua rodando por baixo (tempo real), mas os comandos são soltos.
 */
import { ptBR } from '../i18n/pt-BR';

export class PortraitGuard {
  readonly root: HTMLDivElement;
  private readonly media = window.matchMedia('(orientation: portrait)');
  private readonly onChange = (): void => this.refresh();

  constructor(parent: HTMLElement, private readonly mobile: boolean) {
    this.root = document.createElement('div');
    this.root.className = 'portrait-guard';
    this.root.innerHTML = `
      <div class="portrait-card">
        <div class="portrait-phone" aria-hidden="true"></div>
        <h2>${ptBR.portrait.title}</h2>
        <p>${ptBR.portrait.text}</p>
      </div>
    `;
    parent.appendChild(this.root);
    this.media.addEventListener?.('change', this.onChange);
    window.addEventListener('resize', this.onChange);
    window.addEventListener('orientationchange', this.onChange);
    this.refresh();
  }

  private refresh(): void {
    const portrait = window.innerHeight > window.innerWidth;
    this.root.classList.toggle('is-visible', this.mobile && portrait);
  }

  get blocking(): boolean {
    return this.root.classList.contains('is-visible');
  }
}
