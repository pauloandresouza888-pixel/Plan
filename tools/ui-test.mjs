/* ui-test.mjs — testa a interface num DOM de verdade (jsdom) */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/tmp/cv/');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(new URL('../remanso/index.html', import.meta.url), 'utf8')
  .replace(/<script type="module"[\s\S]*?<\/script>/, '');

const dom = new JSDOM(html, { url: 'https://example.test/', pretendToBeVisual: true });
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLCanvasElement = window.HTMLCanvasElement;

/* canvas falso */
const gradient = { addColorStop() {} };
function fakeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, p) {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => gradient;
      if (p === 'canvas') return { width: 400, height: 180 };
      if (p in o) return o[p];
      return () => {};
    },
    set(o, p, v) { o[p] = v; return true; },
  });
}
window.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx(); };
window.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,xx'; };

/* imports do jogo (depois dos stubs) */
const { UI } = await import('../remanso/src/ui.js');
const { defaultState } = await import('../remanso/src/state.js');
const { SPECIES } = await import('../remanso/src/species.js');
const { paletteAt } = await import('../remanso/src/palette.js');
const { buildCatch } = await import('../remanso/src/species.js');

const calls = [];
const fakeAudio = { sfx: (n) => calls.push(['sfx', n]), setMuted: (m) => calls.push(['mute', m]), init: () => {}, update: () => {}, reelTick: () => {} };

const G = defaultState();
G.coins = 2000;
const api = {
  onPress: () => calls.push(['press']),
  onRelease: () => calls.push(['release']),
  onCatchChoice: (c) => calls.push(['choice', c]),
  onBuy: (c, i) => calls.push(['buy', c, i]),
  onEquip: (c, i) => calls.push(['equip', c, i]),
  onStart: () => calls.push(['start']),
  onSoundChange: (m) => calls.push(['sound', m]),
  onModal: (o) => calls.push(['modal', o]),
  onPhoto: () => calls.push(['photo']),
  onReset: () => calls.push(['reset']),
  onPlayAnyway: () => calls.push(['anyway']),
};

const ui = new UI(G, fakeAudio, api);
const $ = (id) => window.document.getElementById(id);
const assert = (cond, msg) => { if (!cond) throw new Error('FALHOU: ' + msg); };

/* todos os elementos essenciais existem */
for (const id of ['hudCoins', 'hudClock', 'hudSkyIcon', 'hudSpot', 'hudLuck', 'hint', 'tension', 'tenFill', 'progFill', 'tenFish',
  'biteBadge', 'btnAction', 'actionLabel', 'actionSub', 'ringFg', 'toasts', 'screenStart', 'screenRotate', 'journalGrid',
  'journalProgress', 'shopCoins', 'shopTabs', 'shopList', 'catchFish', 'catchName', 'catchDesc', 'catchRarity',
  'catchRecord', 'catchLen', 'catchWeight', 'catchPrice', 'catchFirst', 'btnSell', 'btnRelease', 'modalCatch']) {
  assert($(id), 'elemento #' + id);
}
assert(ui.el.coins && ui.el.action, 'refs internas');

/* update em todos os estados */
const pal = paletteAt(8);
const sim = { state: 'idle', power: 0, fight: null, target: null, G, catchItem: null };
for (const st of ['idle', 'charging', 'cast', 'waiting', 'bite', 'fight', 'snapped', 'caught']) {
  sim.state = st;
  if (st === 'charging') sim.power = 0.4;
  if (st === 'fight') sim.fight = { tension: 0.7, progress: 0.33, pulling: true };
  if (st === 'waiting') sim.target = { rarity: 3 };
  ui.update({ G, sim, pal, hour: 8, period: 'Manhã' });
}
assert($('actionLabel').textContent.length > 0, 'rótulo do botão');
sim.state = 'fight';
sim.fight = { tension: 0.7, progress: 0.33, pulling: true };
ui.update({ G, sim, pal, hour: 8, period: 'Manhã' });
assert($('hudClock').textContent === '08:00', 'relógio: ' + $('hudClock').textContent);
assert($('hudCoins').textContent.includes('2'), 'moedas: ' + $('hudCoins').textContent);
assert(!$('tension').classList.contains('hidden'), 'painel de tensão visível na briga');
assert($('tenFish').textContent.includes('PUXANDO'), 'aviso de puxada');

/* diário */
ui.openJournal();
const cards = $('journalGrid').querySelectorAll('.jcard');
assert(cards.length === SPECIES.length, 'cartões do diário: ' + cards.length);
assert($('journalProgress').textContent.includes('0 de ' + SPECIES.length), 'progresso: ' + $('journalProgress').textContent);
assert($('modalJournal').classList.contains('hidden') === false, 'diário aberto');
ui.closeAll();
assert($('modalJournal').classList.contains('hidden'), 'diário fechado');

/* loja: todas as abas */
ui.openShop();
for (const tab of ['rod', 'line', 'bait', 'spot']) {
  const btn = $('shopTabs').querySelector(`[data-tab="${tab}"]`);
  assert(btn, 'aba ' + tab);
  btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const rows = $('shopList').querySelectorAll('.sitem');
  assert(rows.length > 0, 'itens na aba ' + tab);
}
/* comprar uma vara */
const buyBtn = $('shopList').querySelector('[data-buy]') || $('shopTabs');
$('shopTabs').querySelector('[data-tab="rod"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const rodBuy = $('shopList').querySelector('[data-buy]');
assert(rodBuy, 'botão de compra');
rodBuy.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert(calls.some((c) => c[0] === 'buy'), 'callback de compra');
ui.closeAll();

/* captura */
const def = SPECIES.find((s) => s.id === 'tucunare');
const result = buildCatch(def, { luck: 0.1 });
ui.showCatch(result, { isNew: true, isRecord: true });
assert(!$('modalCatch').classList.contains('hidden'), 'modal de captura aberto');
assert($('catchName').textContent === result.name, 'nome da captura');
assert($('catchRarity').textContent.toLowerCase().includes('épico'), 'raridade: ' + $('catchRarity').textContent);
assert(!$('catchRecord').classList.contains('hidden'), 'selo de recorde');
assert($('btnSell').textContent.includes('Vender'), 'botão vender');
$('btnSell').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert(calls.some((c) => c[0] === 'choice' && c[1] === 'sell'), 'escolha vender');
ui.hideCatch();

/* botão de ação */
const action = $('btnAction');
action.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
action.dispatchEvent(new window.Event('pointerup', { bubbles: true }));
assert(calls.some((c) => c[0] === 'press'), 'press do botão');
assert(calls.some((c) => c[0] === 'release'), 'release do botão');

/* som */
const before = G.settings.muted;
$('btnSound').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert(G.settings.muted !== before, 'alternou o som');
assert(calls.some((c) => c[0] === 'mute'), 'aplicou mudo');

/* dicas, toasts e foto */
ui.setHint('teste de dica');
assert($('hint').textContent === 'teste de dica', 'dica');
ui.toast('Um aviso', 'gold', '✨');
assert($('toasts').children.length === 1, 'toast criado');
$('btnPhoto').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert(calls.some((c) => c[0] === 'photo'), 'foto');

/* começar */
$('btnStart').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
assert(calls.some((c) => c[0] === 'start'), 'start');

console.log('OK UI');
console.log('  cartões:', cards.length, '| abas ok | compra ok | captura ok | botões ok');
console.log('  chamadas registradas:', calls.length);
