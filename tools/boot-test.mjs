/* boot-test.mjs — sobe o jogo inteiro (main.js) num DOM falso e joga uma pescaria completa */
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
globalThis.localStorage = window.localStorage;

/* canvas falso */
const gradient = { addColorStop() {} };
function fakeCtx() {
  const t = {};
  return new Proxy(t, {
    get(o, p) {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => gradient;
      if (p === 'canvas') return { width: 800, height: 400 };
      if (p in o) return o[p];
      return () => {};
    },
    set(o, p, v) { o[p] = v; return true; },
  });
}
window.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx(); };
window.HTMLCanvasElement.prototype.toDataURL = function () { return 'data:image/png;base64,xx'; };

/* loop manual */
const queue = [];
let rafId = 1;
globalThis.requestAnimationFrame = (cb) => { queue.push(cb); return rafId++; };
window.requestAnimationFrame = globalThis.requestAnimationFrame;
globalThis.cancelAnimationFrame = () => {};

const errors = [];
window.addEventListener('error', (e) => errors.push(e.error || e.message));
process.on('uncaughtException', (e) => { console.error('UNCAUGHT', e); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('REJECTION', e); process.exit(1); });

const main = await import('../remanso/src/main.js');
const w = window;
const $ = (id) => w.document.getElementById(id);
const btn = $('btnAction');

let now = 0;
function step(frames = 1, ms = 16.7) {
  for (let f = 0; f < frames; f++) {
    const cbs = queue.splice(0);
    now += ms;
    for (const cb of cbs) cb(now);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function assert(cond, msg) { if (!cond) throw new Error('FALHOU: ' + msg); }

/* 1) primeiro frame */
step(3);
assert($('hudClock').textContent.includes(':'), 'relógio no HUD');
const R = w.remanso;
assert(R && R.sim && R.G, 'debug api');

/* 2) começar */
$('btnStart').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(2);
assert(R.G.settings.seenIntro === true, 'intro marcada');
assert($('screenStart').style.display === 'none', 'tela inicial escondida');

/* 3) arremessar */
btn.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
step(50); // carrega ~0.83s
assert(R.sim.state === 'charging', 'carregando: ' + R.sim.state);
assert(parseFloat($('ringFg').style.strokeDashoffset) < 289, 'anel carregando');
btn.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
step(1);
assert(R.sim.state === 'cast', 'arremessou: ' + R.sim.state);
step(60);
assert(['waiting', 'bite', 'fight'].includes(R.sim.state), 'boia na água: ' + R.sim.state);

/* 4) esperar a fisgada */
let guard = 0;
while (R.sim.state === 'waiting' && guard++ < 1200) step(1);
assert(R.sim.state === 'bite' || R.sim.state === 'fight', 'fisgou: ' + R.sim.state);
if (R.sim.state === 'bite') {
  assert(!$('biteBadge').classList.contains('hidden'), 'aviso de fisgada');
  btn.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  btn.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
  step(2);
}
assert(R.sim.state === 'fight', 'briga: ' + R.sim.state);

/* 5) brigar como um humano calmo */
let held = false;
let safety = 0;
let fightHint = '', fightHintUp = false;
while (R.sim.state === 'fight' && safety++ < 2400) {
  const f = R.sim.fight;
  const want = f ? (f.pulling ? f.tension < 0.3 : f.tension < 0.66) : false;
  if (want !== held) {
    held = want;
    btn.dispatchEvent(new w.Event(want ? 'pointerdown' : 'pointerup', { bubbles: true }));
  }
  step(1);
  if (R.sim.state === 'fight' && !fightHint) {
    fightHint = $('hint').textContent;
    fightHintUp = $('hint').classList.contains('up');
  }
}
if (held) { btn.dispatchEvent(new w.Event('pointerup', { bubbles: true })); held = false; }
assert(R.sim.state === 'caught', 'capturou: ' + R.sim.state + ' (frames ' + safety + ')');
const framesFirst = safety;

/* 6) cartão de captura */
await sleep(1000);
step(2);
assert(!$('modalCatch').classList.contains('hidden'), 'cartão abriu');
const coinsBefore = R.G.coins;
$('btnSell').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(3);
assert(R.G.coins > coinsBefore, 'vendeu: ' + coinsBefore + ' → ' + R.G.coins);
assert(R.sim.state === 'idle', 'voltou pro idle: ' + R.sim.state);
assert($('modalCatch').classList.contains('hidden'), 'cartão fechou');

/* 7) salvar / diário / loja / relógio andando */
R.save();
const saved = JSON.parse(w.localStorage.getItem('remanso.save.v2'));
assert(saved && saved.coins === R.G.coins, 'salvou no localStorage');
assert(Object.keys(saved.caught).length >= 1, 'peixe no diário salvo');

$('btnJournal').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(1);
assert($('journalGrid').querySelectorAll('.jcard').length === 18, 'diário com 18 cartões');
assert(!$('journalProgress').textContent.startsWith('0 de'), 'progresso do diário: ' + $('journalProgress').textContent);
$('modalJournal').querySelector('.close').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(1);

$('btnShop').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(1);
assert($('shopList').querySelectorAll('.sitem').length > 0, 'loja com itens');
$('modalShop').querySelector('.close').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

const h0 = R.G.hour;
step(120);
assert(R.G.hour !== h0, 'o relógio do lago corre');

/* 8) som e menu */
$('btnMenu').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(1);
$('btnToggleSound').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
assert(w.document.querySelector('#btnSound .i-off').classList.contains('hidden') === false, 'ícone de mudo');
$('modalMenu').querySelector('.close').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

/* 9) troca de lugar e isca */
R.G.equipped.spot = 'island';
R.G.equipped.bait = 'colher';
step(30);
assert(R.sim.state === 'idle', 'idle na ilha');

/* 10) segurar sem soltar: peixe grande arrebenta, peixe pequeno pode até cair */
function castAndHook() {
  btn.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  step(45);
  btn.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
  step(60);
  let g = 0;
  while (R.sim.state === 'waiting' && g++ < 1200) step(1);
  if (R.sim.state === 'bite') {
    btn.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
    btn.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
    step(2);
  }
  return R.sim.state === 'fight';
}

let snaps = 0, landedByHolding = 0, sawZeroCost = true;
for (let attempt = 0; attempt < 4 && snaps === 0; attempt++) {
  if (!castAndHook()) continue;
  const coinsNow = R.G.coins;
  btn.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  let g3 = 0;
  while (R.sim.state === 'fight' && g3++ < 400) step(1);
  btn.dispatchEvent(new w.Event('pointerup', { bubbles: true }));
  if (R.sim.state === 'snapped') {
    snaps++;
    step(110);
    if (R.sim.state !== 'idle') throw new Error('FALHOU: idle depois do snap: ' + R.sim.state);
    if (R.G.coins !== coinsNow) sawZeroCost = false;
    console.log('  segurar demais: snap em ' + (g3 / 60).toFixed(2) + ' s, sem prejuízo');
  } else if (R.sim.state === 'caught') {
    landedByHolding++;
    await sleep(1000);
    step(2);
    if (!R.G.coins || R.sim.state !== 'idle') { /* segue */ }
    const sell = $('btnSell');
    if (!sell.classList.contains('hidden')) sell.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    step(3);
  }
}
assert(snaps > 0, 'segurar sem soltar arrebentou a linha em alguma tentativa');
assert(sawZeroCost, 'snap não custa moedas');
assert(/solte/i.test(fightHint), 'dica ensina a soltar: ' + fightHint);
assert(fightHintUp, 'dica sobe pra não cobrir o painel de tensão');

/* 11) navegar: arrasto na tela move o barco */
R.boat.x = 0; R.boat.z = 40; R.boat.head = 0; R.boat.speed = 0;
step(2);
const cv = $('scene');
const x0 = R.boat.z;
cv.dispatchEvent(new w.MouseEvent('pointerdown', { clientX: 420, clientY: 300, bubbles: true }));
cv.dispatchEvent(new w.MouseEvent('pointermove', { clientX: 420, clientY: 390, bubbles: true }));
step(150);
const moved = R.boat.z - x0;
assert(moved > 1.5, 'barco navegou ' + moved.toFixed(2) + ' m');
cv.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
step(120);
assert(R.boat.speed < 2.6, 'barco desacelerou: ' + R.boat.speed.toFixed(2));
assert(['pier', 'boat', 'island'].includes(R.G.equipped.spot), 'lugar válido: ' + R.G.equipped.spot);
// longe do píer o lugar vira águas abertas
R.boat.x = 120; R.boat.z = 40; step(3);
assert(R.G.equipped.spot === 'boat', 'em águas abertas: ' + R.G.equipped.spot);
console.log('  navegou ' + moved.toFixed(1) + ' m em 2,5 s · lugar agora: ' + R.G.equipped.spot);

/* 12) mapa do lago */
$('btnMenu').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
$('btnMap').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(2);
assert(!$('modalMap').classList.contains('hidden'), 'modal do mapa abriu');
assert(/Você está em/.test($('mapCaption').textContent), 'legenda do mapa: ' + $('mapCaption').textContent);
assert($('mapCaption').textContent.includes('águas abertas'), 'mapa mostra o lugar: ' + $('mapCaption').textContent);
$('modalMap').querySelector('.close').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
step(2);
assert($('modalMap').classList.contains('hidden'), 'mapa fechou');

assert(errors.length === 0, 'erros de runtime: ' + errors.map(String).join(' | '));

console.log('OK BOOT');
console.log('  estado final:', R.sim.state, '| moedas:', R.G.coins, '| dia:', R.G.day.toFixed(2), '| hora:', R.G.hour.toFixed(2));
console.log('  briga normal: ' + (framesFirst / 60).toFixed(2) + ' s | dica: "' + fightHint + '"');
console.log('  diário:', $('journalProgress').textContent, '| save:', !!saved);
