/**
 * Mapa de teclas.
 *
 * Tudo fica neste arquivo para permitir remapeamento (a tela de remapeamento
 * entra na próxima rodada; a estrutura e o save já estão prontos).
 *
 * Observação de projeto: a especificação pedia a tecla D para o painel de debug,
 * mas D é "virar à direita" no WASD. Para não quebrar a direção, o debug fica em
 * F3 / acento grave (`) e no toque triplo do título. Como o mapa é remapeável,
 * quem quiser pode trocar depois.
 */
export type ActionId =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'brake'
  | 'boomUp'
  | 'boomDown'
  | 'armUp'
  | 'armDown'
  | 'bucketCurl'
  | 'bucketDump'
  | 'slewLeft'
  | 'slewRight'
  | 'bedUp'
  | 'bedDown'
  | 'ignition'
  | 'menu'
  | 'tow'
  | 'follow'
  | 'cabin'
  | 'switchMachine'
  | 'debug';

export type Bindings = Record<ActionId, string[]>;

/** Teclas padrão (usa `KeyboardEvent.code`, independente de layout). */
export const DEFAULT_BINDINGS: Bindings = {
  forward: ['KeyW', 'ArrowUp'],
  backward: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  brake: ['Space'],
  boomUp: ['KeyR'],
  boomDown: ['KeyF'],
  armUp: ['KeyT'],
  armDown: ['KeyG'],
  bucketCurl: ['KeyY'],
  bucketDump: ['KeyH'],
  slewLeft: ['KeyQ'],
  slewRight: ['KeyE'],
  bedUp: ['KeyV'],
  bedDown: ['KeyB'],
  ignition: ['KeyI'],
  menu: ['Escape'],
  tow: ['KeyX'],
  follow: ['KeyC'],
  cabin: ['KeyZ'],
  // Tab troca entre caminhão e escavadeira (também há botão "Trocar" no toque).
  switchMachine: ['Tab'],
  debug: ['F3', 'Backquote'],
};

/** Rótulos curtos para a tela de ajuda (pt-BR). */
export const BINDING_LABELS: Record<ActionId, string> = {
  forward: 'W / ↑',
  backward: 'S / ↓',
  left: 'A / ←',
  right: 'D / →',
  brake: 'Espaço',
  boomUp: 'R',
  boomDown: 'F',
  armUp: 'T',
  armDown: 'G',
  bucketCurl: 'Y',
  bucketDump: 'H',
  slewLeft: 'Q',
  slewRight: 'E',
  bedUp: 'V',
  bedDown: 'B',
  ignition: 'I',
  menu: 'Esc',
  tow: 'X',
  follow: 'C',
  cabin: 'Z',
  switchMachine: 'Tab',
  debug: 'F3 / `',
};

/** Ações que só disparam uma vez por toque/tecla. */
export const EDGE_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>([
  'ignition',
  'menu',
  'tow',
  'follow',
  'cabin',
  'switchMachine',
  'debug',
]);

/** Converte um `KeyboardEvent.code` em ação, se houver. */
export function actionForCode(bindings: Bindings, code: string): ActionId | null {
  for (const action of Object.keys(bindings) as ActionId[]) {
    if (bindings[action].includes(code)) return action;
  }
  return null;
}

/** Valida e completa um mapa vindo do save (teclas novas/removidas não quebram). */
export function normalizeBindings(input: unknown): Bindings {
  const result: Bindings = { ...DEFAULT_BINDINGS };
  if (!input || typeof input !== 'object') return result;
  const record = input as Record<string, unknown>;
  for (const action of Object.keys(DEFAULT_BINDINGS) as ActionId[]) {
    const value = record[action];
    if (Array.isArray(value) && value.every((v) => typeof v === 'string')) {
      result[action] = value as string[];
    }
  }
  return result;
}
