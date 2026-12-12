/* render3d.mjs — PNG do mundo 2,5D para revisão sem navegador */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.CANVAS_DIR ? process.env.CANVAS_DIR + '/' : '/tmp/cv/');
const { createCanvas } = require('@napi-rs/canvas');

const src = (f) => new URL('../remanso/src/' + f, import.meta.url).href;
const { computeView, buildScenery, drawWorld } = await import(src('scene3d.js'));
const { paletteAt } = await import(src('palette.js'));
const { FishingSim } = await import(src('sim.js'));
const { defaultState } = await import(src('state.js'));
const { LakeLife3D } = await import(src('life3d.js'));
const { Boat } = await import(src('sail.js'));

const OUT = new URL('../screenshots/', import.meta.url).pathname;

function shoot({
  W = 1280, H = 620, hour = 9, boat = { x: 0, z: 6, head: Math.PI }, state = 'idle',
  name = 'shot', bobber = null, fishOn = true, camOpts = null, casts = 2,
}) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const view = computeView(W, H);
  const scenery = buildScenery(view);
  const G = defaultState();
  G.hour = hour;
  G.unlocks.lantern = hour > 18 || hour < 5;
  G.stats.casts = casts;
  const sim = new FishingSim(G, {});
  sim.state = state;
  if (bobber) {
    sim.bobber = { x: bobber.x, y: view.waterY + (bobber.y || 0) };
    sim.hookPoint = { x: bobber.x, y: view.waterY };
    sim.power = 0.6;
  }
  if (state === 'fight') {
    sim.fight = { tension: 0.62, progress: 0.45, pulling: true, diff: 0.7, time: 3, warned: false, dangerT: 0, slack: 0 };
    sim.holding = true;
  }
  if (state === 'charging') { sim.holding = true; sim.charge = 0.6; }
  sim.t = 8.2;

  const b = new Boat(boat);
  const life = new LakeLife3D();
  life.reset();
  for (let i = 0; i < 90; i++) life.update(1 / 60, { boat: b });
  for (const f of life.fish) { if (Math.random() < 0.35) { f.ring = 0.55 + Math.random() * 0.4; } }
  if (life.fish[0]) { life.fish[0].jump = 0.45; life.fish[0].depth = 0.5; life.fish[0].x = boat.x + 6; life.fish[0].z = boat.z + 9; }

  const pal = paletteAt(hour);
  const env = {
    W, H, waterY: view.waterY, scale: view.scale, charX: view.charX, deckY: view.deckY,
    view, pal, t: 8.2, hour, scenery, sim, lantern: G.unlocks.lantern, boat: b,
    fish3d: fishOn ? life.fish : [], schools: life.schools, fx: { draw() {} }, camOpts,
  };
  ctx.fillStyle = pal.skyTop;
  ctx.fillRect(0, 0, W, H);
  drawWorld(ctx, env);
  fs.writeFileSync(OUT + name + '.png', canvas.toBuffer('image/png'));
  console.log('wrote', name, W + 'x' + H);
}

shoot({ name: '3d-01-manha', hour: 8.6 });
shoot({ name: '3d-02-pescando', hour: 15.4, boat: { x: 30, z: 34, head: 2.3 }, state: 'waiting', bobber: { x: 690 } });
shoot({ name: '3d-03-noite', hour: 22.4, boat: { x: -18, z: 40, head: 1.2 } });
shoot({ name: '3d-04-celular', W: 844, H: 390, hour: 17.8, boat: { x: 6, z: 22, head: 2.8 }, state: 'waiting', bobber: { x: 470 } });
shoot({ name: '3d-05-briga', hour: 11, boat: { x: 10, z: 30, head: 2.6 }, state: 'fight', bobber: { x: 640, y: 6 } });
shoot({ name: '3d-06-barco', hour: 10, boat: { x: 1, z: 4, head: Math.PI + 0.3 }, camOpts: { back: 4.2, height: 1.9, side: 1.6, pitch: 0.13 } });
