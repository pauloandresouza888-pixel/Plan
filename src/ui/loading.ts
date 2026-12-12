/**
 * Tela de carregamento. Aproveita o markup que já existe no index.html (para
 * aparecer antes de qualquer JavaScript baixar) e permite atualizar texto e barra.
 */
import { ptBR } from '../i18n/pt-BR';

export class LoadingScreen {
  private readonly root: HTMLElement | null;
  private readonly text: HTMLElement | null;
  private readonly bar: HTMLElement | null;

  constructor() {
    this.root = document.getElementById('loading');
    this.text = document.getElementById('loading-text');
    this.bar = document.getElementById('loading-bar');
    this.setText(ptBR.loading.wasm);
    this.setProgress(0.05);
  }

  setText(message: string): void {
    if (this.text) this.text.textContent = message;
  }

  setProgress(value: number): void {
    if (this.bar) {
      const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
      this.bar.style.width = `${percent}%`;
    }
  }

  showError(message: string): void {
    this.setText(message);
    const error = document.createElement('p');
    error.className = 'loading-error';
    error.textContent = message;
    this.root?.appendChild(error);
    this.setProgress(1);
  }

  hide(): void {
    if (!this.root) return;
    this.root.classList.add('is-hidden');
    window.setTimeout(() => {
      this.root?.remove();
    }, 520);
  }
}
