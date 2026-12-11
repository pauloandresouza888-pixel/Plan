/**
 * Ambiente de navegador mínimo (jsdom) para os testes de fumaça em Node.
 *
 * Precisa ser o PRIMEIRO import de um script de teste: os outros módulos do jogo
 * assumem `window`/`document` no momento em que são avaliados.
 */
import { JSDOM } from 'jsdom';

const dom = new JSDOM(
  `<!doctype html><html lang="pt-BR"><body>
     <div id="app"></div>
     <div id="loading"><div id="loading-bar"></div><p id="loading-text"></p></div>
   </body></html>`,
  { pretendToBeVisual: true, url: 'http://localhost:5173/' },
);

export const domWin = dom.window as unknown as Window & typeof globalThis;
const globals = globalThis as unknown as Record<string, unknown>;

for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLCanvasElement',
  'KeyboardEvent',
  'MouseEvent',
  'Event',
  'localStorage',
  'getComputedStyle',
]) {
  // Alguns globais do Node (navigator) são somente leitura: defineProperty resolve.
  Object.defineProperty(globals, key, {
    value: (domWin as unknown as Record<string, unknown>)[key],
    writable: true,
    configurable: true,
  });
}
globals.self = domWin;
globals.requestAnimationFrame = (cb: (t: number) => void): number =>
  setTimeout(() => cb(Date.now()), 0) as unknown as number;
globals.cancelAnimationFrame = (id: number): void => clearTimeout(id);

// Tela de celular em paisagem (844x390). jsdom não implementa matchMedia.
Object.defineProperty(domWin, 'innerWidth', { writable: true, value: 844 });
Object.defineProperty(domWin, 'innerHeight', { writable: true, value: 390 });
(domWin as unknown as Record<string, unknown>).matchMedia = (query: string) => ({
  matches: /landscape/.test(query),
  media: query,
  onchange: null,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  addListener: () => undefined,
  removeListener: () => undefined,
  dispatchEvent: () => false,
});
