/**
 * Entrada de teclado.
 *
 * Converte `KeyboardEvent.code` em ações do mapa de teclas e repassa ao
 * `InputState`. Também evita que a página role com as setas/espaço.
 */
import { actionForCode, type Bindings } from './bindings';
import type { InputState } from './inputState';

const PREVENT_DEFAULT = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'F3',
  'Tab',
]);

export class KeyboardInput {
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) {
      if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
      return;
    }
    const action = actionForCode(this.bindings, event.code);
    if (action) {
      this.input.setKeyboardAction(action, true);
      event.preventDefault();
      return;
    }
    if (PREVENT_DEFAULT.has(event.code)) event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const action = actionForCode(this.bindings, event.code);
    if (action) {
      this.input.setKeyboardAction(action, false);
      event.preventDefault();
    }
  };

  private readonly onBlur = (): void => {
    this.input.releaseAll();
  };

  constructor(
    private readonly input: InputState,
    private bindings: Bindings,
  ) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  setBindings(bindings: Bindings): void {
    this.bindings = bindings;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
