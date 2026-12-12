/* render.mjs — gera os PNGs de divulgação sem navegador.
   precisa de @napi-rs/canvas:  cd /tmp/cv && npm i @napi-rs/canvas   */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.CANVAS_DIR ? process.env.CANVAS_DIR + '/' : '/tmp/cv/');
const { createCanvas } = require('@napi-rs/canvas');

const src = (f) => new URL('../remanso/src/' + f, import.meta.url).href;
const { computeView, buildScenery, drawWorld } = await import(src('scene.js'));
const { FishingSim } = await import(src('sim.js'));
const { FX } = await import(src('fx.js'));
const { LakeLife } = await import(src('life.js'));
const { paletteAt } = await import(src('palette.js'));
const { defaultState } = await import(src('state.js'));
const { SPECIES_BY_ID, rollCatch } = await import(src('species.js'));

const OUT = new URL('../screenshots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const G = defaultState();
G.unlocks.spot.push('boat', 'island');
G.unlocks.lantern = true;

function makeSim() {
  return new FishingSim(G, {});
}

function render({ w = 1200, h = 560, hour = 8, spot = 'pier', state = 'idle', fishId = null, depth = 0.55, t = 3, tension = 0.5, progress = 0.4, name = 'shot' }) {
  const view = computeView(w, h);
  const scenery = buildScenery(view);
  const fx = new FX();
  const life = new LakeLife();
  fx.reset(w, h, view.waterY);
  life.reset(w, h, view.waterY);
  G.hour = hour;
  G.equipped.spot = spot;
  const sim = makeSim();
  sim.update(0.016, view);

  const paint = () => {
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    const env = {
      W: w, H: h, waterY: view.waterY, scale: view.scale, charX: view.charX, deckY: view.deckY,
      view, pal: paletteAt(hour), t, hour, scenery, sim, fx, life, lantern: true,
    };
    // step ambient life a bit so it looks settled
    for (let i = 0; i < 200; i++) life.update(1 / 60, env);
    drawWorld(ctx, env);
    fs.writeFileSync(`${OUT}/${name}.png`, canvas.toBuffer('image/png'));
    console.log('wrote', name, `${w}x${h}`);
  };

  if (state === 'idle') {
    for (let i = 0; i < 30; i++) sim.update(1 / 60, view);
    paint();
    return;
  }

  // arremessa de verdade para posicionar a linha
  sim.press(view);
  for (let i = 0; i < 50; i++) sim.update(1 / 60, view);
  sim.release(view);
  for (let i = 0; i < 200 && sim.state !== 'waiting'; i++) sim.update(1 / 60, view);

  // ajusta a profundidade/isque
  sim.depth = depth < 0.4 ? 'raso' : depth < 0.75 ? 'medio' : 'fundo';
  sim.baitY = view.waterY + (h - view.waterY - 18) * depth;

  if (state === 'waiting' || state === 'bite') {
    sim.startWait(view, 0.1);
    const def = fishId ? SPECIES_BY_ID[fishId] : sim.target.def;
    const size = def.junk ? 30 : Math.max(24, Math.min(64, def.len[1] * 0.5));
    sim.target = {
      def, junk: !!def.junk, junkType: def.junk, spec: def.spec, size: size * (def.spec?.bh ? 1.2 : 1),
      x: sim.bobber.x - (def.junk ? 26 : 52), y: sim.baitY + 4, dir: 1, speed: 40,
      phase: 1.2, arrived: true, flee: false, rarity: def.rarity || 0,
    };
    sim.waitT = 1.4;
    sim.state = 'waiting';
    if (state === 'bite') {
      sim.state = 'bite';
      sim.biteT = 0.6;
      sim.bobber.y = view.waterY + 6;
      sim.holding = false;
      sim.target.x = sim.bobber.x - 6;
      sim.target.y = sim.baitY - 4;
    }
    sim.update(0.016, view);
    fx.ripple(sim.bobber.x, view.waterY + 2, 40, 0.9, 0.5);
    paint();
    return;
  }

  if (state === 'fight') {
    sim.startWait(view, 0.1);
    const def = fishId ? SPECIES_BY_ID[fishId] : sim.target.def;
    sim.target = {
      def, junk: !!def.junk, junkType: def.junk, spec: def.spec, size: 44,
      x: sim.bobber.x - 20, y: sim.baitY, dir: 1, speed: 40, phase: 1, arrived: true, flee: false, rarity: def.rarity || 0,
    };
    sim.hook(view);
    sim.holding = true;
    sim.fight.tension = 0.5;
    sim.fight.progress = progress;
    sim.fight.diff = 0.6;
    sim.fight.pulling = false;
    sim.fight.struggleT = 2.5;
    sim.rodAngle = -0.95;
    sim.rodBend = 18;
    for (let i = 0; i < 5; i++) sim.update(1 / 60, view);
    sim.fight.tension = tension;
    sim.rodBend = 14 + tension * 24;
    if (sim.target) {
      sim.target.x = sim.bobber.x - 26;
      sim.target.y = view.waterY + 16;
      sim.target.phase = 1.4;
    }
    fx.splash(sim.bobber.x, view.waterY, 0.8);
    for (let i = 0; i < 10; i++) {
      const env = { W: w, H: h, waterY: view.waterY, pal: paletteAt(hour), t };
      fx.update(1 / 60, env);
    }
    paint();
    return;
  }
}

render({ name: '01-manha-pier', hour: 8.4, spot: 'pier', w: 1280, h: 600 });
render({ name: '02-tarde-fisgada', hour: 16.9, spot: 'pier', state: 'bite', fishId: 'tucunare', w: 1280, h: 600 });
render({ name: '02b-dourado', hour: 17.1, spot: 'island', state: 'waiting', fishId: 'dourado', depth: 0.5, w: 1280, h: 600 });
render({ name: '03-noite-barco', hour: 21.6, spot: 'boat', state: 'waiting', fishId: 'bagre', depth: 0.86, w: 1280, h: 600 });
render({ name: '04-amanhecer-ilha', hour: 6.1, spot: 'island', state: 'waiting', fishId: 'carpa', depth: 0.8, w: 1280, h: 600 });
render({ name: '05-tensao', hour: 17.8, spot: 'island', state: 'fight', fishId: 'tucunare', w: 1280, h: 600, tension: 0.74, progress: 0.45 });
render({ name: '06-celular', hour: 19.4, spot: 'boat', state: 'bite', fishId: 'piranha', w: 844, h: 390 });
render({ name: '07-noite-pier', hour: 23.2, spot: 'pier', state: 'waiting', fishId: 'lua', depth: 0.2, w: 844, h: 390 });
