/* smoke.mjs — roda o jogo sem navegador, com um canvas falso.
   Serve para pegar erros de execução (referência solta, typos, etc). */
import { computeView, buildScenery, drawWorld } from '../remanso/src/scene.js';
import { FishingSim } from '../remanso/src/sim.js';
import { FX } from '../remanso/src/fx.js';
import { LakeLife } from '../remanso/src/life.js';
import { paletteAt } from '../remanso/src/palette.js';
import { defaultState } from '../remanso/src/state.js';
import { SPECIES, rollCatch, buildCatch } from '../remanso/src/species.js';

let drawCalls = 0;
const gradient = { addColorStop() {} };
function makeCtx() {
  const target = {};
  return new Proxy(target, {
    get(t, prop) {
      if (prop === 'measureText') return () => ({ width: 24 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => gradient;
      if (prop === 'canvas') return { width: 960, height: 440 };
      if (prop in t) return t[prop];
      return () => { drawCalls++; };
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
}

const ctx = makeCtx();
const W = 960, H = 440;
const view = computeView(W, H);
const scenery = buildScenery(view);
const fx = new FX();
const life = new LakeLife();
fx.reset(W, H, view.waterY);
life.reset(W, H, view.waterY);

const G = defaultState();
G.hour = 7.2;
G.unlocks.spot.push('boat', 'island');
G.unlocks.bait.push('milho', 'massa', 'viva', 'colher');
G.unlocks.lantern = true;

const events = [];
const hooks = {};
for (const name of ['onCharge', 'onCast', 'onSplash', 'onNibble', 'onBite', 'onHook', 'onReelTick', 'onPull', 'onSnap', 'onEscape', 'onMiss', 'onReelIn', 'onWait', 'onCatch']) {
  hooks[name] = (...args) => { events.push([name, ...args]); };
}
const sim = new FishingSim(G, hooks);

function envFor(hour) {
  return {
    W, H, waterY: view.waterY, scale: view.scale, charX: view.charX, deckY: view.deckY,
    view, pal: paletteAt(hour), t: 1.3, hour, scenery, sim, fx, life, lantern: true,
  };
}

function step(dt = 1 / 60, hour = 7.2) {
  sim.update(dt, view);
  const env = envFor(hour);
  fx.update(dt, env);
  life.update(dt, env);
  drawWorld(ctx, env);
}

let caught = null;
hooks.onCatch = (result) => { caught = result; };

// todos os lugares e horas
for (const spot of ['pier', 'boat', 'island']) {
  G.equipped.spot = spot;
  for (const hour of [2, 5, 6.4, 9, 13, 17.2, 18.6, 20.2, 22.5]) {
    G.hour = hour;
    sim.state = 'idle';
    sim.target = null;
    for (let i = 0; i < 2; i++) step(1 / 60, hour);
  }
}

// ciclo completo de pesca
G.equipped.spot = 'pier';
G.hour = 12;
sim.state = 'idle';
for (let i = 0; i < 10; i++) step();
sim.press(view);
for (let i = 0; i < 40; i++) step();
if (sim.state !== 'charging') throw new Error('não entrou em charging: ' + sim.state);
sim.release(view);
if (sim.state !== 'cast') throw new Error('não arremessou: ' + sim.state);
for (let i = 0; i < 90 && sim.state !== 'waiting'; i++) step();
if (sim.state !== 'waiting') throw new Error('não caiu na água: ' + sim.state);
for (let i = 0; i < 900 && sim.state === 'waiting'; i++) step();
if (sim.state !== 'bite') throw new Error('não deu fisgada: ' + sim.state);
for (let i = 0; i < 3; i++) step();
sim.press(view);
if (sim.state !== 'fight') throw new Error('não fisgou: ' + sim.state);

// briga: segura e solta, sem arrebentar a linha
let guard = 0;
while (sim.state === 'fight' && guard++ < 4000) {
  const f = sim.fight;
  sim.holding = f.tension < 0.55 && !f.pulling;
  step();
}
if (sim.state !== 'caught') throw new Error('não capturou: ' + sim.state + ' (t=' + guard + ')');
if (!caught) throw new Error('hook onCatch não chamou');
if (!caught.name) throw new Error('captura sem nome');
sim.finishCatch();

// escolha de peixes em janelas e profundidades
let sampleTotal = 0;
for (const hour of [1, 6, 12, 17, 21]) {
  for (const depth of ['raso', 'medio', 'fundo']) {
    for (const bait of ['minhoca', 'milho', 'viva', 'colher']) {
      for (const spot of ['pier', 'boat', 'island']) {
        G.equipped.bait = bait;
        G.equipped.spot = spot;
        for (let i = 0; i < 40; i++) {
          const r = rollCatch({ hour, depth, bait, spot, luck: 0.1, rod: 1.3 });
          if (!r.def) throw new Error('rollCatch sem peixe');
          const c = buildCatch(r.def, { luck: 0.1, bigBonus: 0.2 });
          if (!(c.price >= 0) || !(c.len > 0) || !(c.weight > 0)) throw new Error('captura inválida');
          if (c.rarity < 0 || c.rarity > 4) throw new Error('raridade inválida');
          sampleTotal++;
        }
      }
    }
  }
}

// portait também
for (const [w2, h2] of [[390, 844], [760, 360], [1440, 900]]) {
  const v2 = computeView(w2, h2);
  const sc2 = buildScenery(v2);
  fx.reset(w2, h2, v2.waterY);
  life.reset(w2, h2, v2.waterY);
  const env2 = {
    W: w2, H: h2, waterY: v2.waterY, scale: v2.scale, charX: v2.charX, deckY: v2.deckY,
    view: v2, pal: paletteAt(19), t: 2, hour: 19, scenery: sc2, sim, fx, life, lantern: false,
  };
  drawWorld(ctx, env2);
}

console.log('OK smoke');
console.log('  peixes sorteados:', sampleTotal);
console.log('  chamadas de desenho:', drawCalls);
console.log('  captura final:', caught.name, caught.len.toFixed(1) + 'cm', caught.weight.toFixed(3) + 'kg', caught.price + ' moedas');
console.log('  eventos:', events.length, [...new Set(events.map((e) => e[0]))].join(','));
console.log('  espécies:', SPECIES.length);
