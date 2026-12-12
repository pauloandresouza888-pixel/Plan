/* balance.mjs — mede quanto tempo e quão difícil é cada briga */
import { FishingSim } from '../remanso/src/sim.js';
import { defaultState } from '../remanso/src/state.js';
import { computeView } from '../remanso/src/scene.js';
import { SPECIES } from '../remanso/src/species.js';
import { buildCatch } from '../remanso/src/species.js';

const view = computeView(900, 420);

const SLOPPY = process.argv.includes('--sloppy');
const POLICY = SLOPPY
  ? { react: 0.5, holdHigh: 0.8, holdLow: 0.72, relHigh: 0.86, relLow: 0.8, late: 0.35 }
  : { react: 0.22, holdHigh: 0.62, holdLow: 0.5, relHigh: 0.4, relLow: 0.22, late: 0.18 };

function runOne(def, gear, reaction = POLICY.react) {   // reação humana: 0,22–0,38 s (calmo) / 0,5 s (desatento)
  const G = defaultState();
  G.equipped.rod = gear.rod;
  G.equipped.line = gear.line;
  G.equipped.bait = gear.bait;
  const sim = new FishingSim(G, {});
  sim.bobber.x = 600; sim.bobber.y = view.waterY;
  sim.hookPoint = { x: 600, y: view.waterY };
  sim.baitY = view.waterY + 60;
  sim.power = 0.6;
  sim.target = {
    def, spec: def.spec, size: def.len[1] * 0.7, x: 580, y: sim.baitY,
    dir: 1, speed: 40, phase: 0, arrived: true, flee: false, rarity: def.rarity,
  };
  sim.hook(view);
  let t = 0;
  let react = 0;
  let hold = false;
  let result = 'timeout';
  let maxTension = 0;
  while (t < 60) {
    const f = sim.fight;
    if (!f) break;
    maxTension = Math.max(maxTension, f.tension);
    react -= 1 / 60;
    if (react <= 0) {
      react = reaction * (0.75 + Math.random() * 0.7) + (Math.random() < 0.12 ? POLICY.late : 0);
      if (hold) {                        // solta cedo pra não arrebentar
        if (f.tension > (f.pulling ? POLICY.holdLow : POLICY.holdHigh)) hold = false;
      } else if (f.tension < (f.pulling ? POLICY.relLow : POLICY.relHigh)) {
        hold = true;
      }
    }
    sim.holding = hold;
    const before = sim.state;
    sim.update(1 / 60, view);
    t += 1 / 60;
    if (sim.state === 'caught') { result = 'caught'; break; }
    if (sim.state === 'snapped') {
      result = f ? 'snapped' : 'escaped';
      break;
    }
  }
  return { result, t, gear: `${gear.rod}/${gear.line}` };
}

const gears = [
  { rod: 'bambu', line: 'fina', bait: 'minhoca', label: 'início' },
  { rod: 'fibra', line: 'trancada', bait: 'milho', label: 'meio' },
  { rod: 'carbono', line: 'fluoro', bait: 'massa', label: 'bom' },
  { rod: 'remanso', line: 'fluoro', bait: 'colher', label: 'top' },
];

const targets = ['lambari', 'traira', 'tucunare', 'dourado', 'pintado', 'carpa', 'pirarucu', 'fantasma'];

console.log(SLOPPY ? 'política: DESATENTO (reação ~0,5 s)' : 'política: CALMO (reação ~0,25 s)');
for (const gear of gears) {
  console.log(`\n=== ${gear.label} (${gear.rod} + ${gear.line}) ===`);
  for (const id of targets) {
    const def = SPECIES.find((s) => s.id === id);
    const runs = 400;
    let caught = 0, snapped = 0, escaped = 0, tSum = 0, tMax = 0, tensionSum = 0;
    for (let i = 0; i < runs; i++) {
      const r = runOne(def, gear);
      if (r.result === 'caught') { caught++; tSum += r.t; tMax = Math.max(tMax, r.t); }
      else if (r.result === 'snapped') snapped++;
      else escaped++;
    }
    const avg = caught ? (tSum / caught).toFixed(1) : '—';
    const pct = ((caught / runs) * 100).toFixed(0);
    console.log(`  ${def.name.padEnd(16)} dif ${String(def.diff).padEnd(4)}  captura ${pct.padStart(3)}%  tempo médio ${String(avg).padStart(5)}s  máx ${tMax.toFixed(0)}s  arrebentou ${((snapped / runs) * 100).toFixed(0)}%  fugiu ${((escaped / runs) * 100).toFixed(0)}%`);
  }
}
