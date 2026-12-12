/**
 * Bancada de terra (Partes 3 e 4 da correção da Etapa 2).
 *
 * Mede comportamento do material, não aparência:
 *
 *  (a) monte despejado de altura fixa — raio, altura, ângulo de repouso;
 *  (b) concha cheia aberta sobre o monte — % que sai sozinho e em quanto tempo;
 *  (c) ciclos de corte — tamanho máximo dos torrões formados;
 *  (d) grão solto caindo no solo — número de quiques e altura do primeiro.
 *
 * Extras: escala do grão (desenho × colisor × densidade efetiva), volume
 * conservado e NaN.
 *
 * Rótulos: (a) e (d) são **bancada** (só terra + física). (b) e (c) são **jogo
 * completo** (escavadeira, terreno e entrada reais, sem renderização).
 *
 * Rodar: npm run bench:terra          (texto)
 *        npm run bench:terra -- --json (JSON para comparar antes/depois)
 */
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { SoilSystem } from '../src/world/soil';
import { Excavator } from '../src/machines/excavator';
import { DieselEngine } from '../src/machines/dieselEngine';
import { createMachineState } from '../src/core/gameState';
import { EventBus } from '../src/core/events';
import { NEUTRAL_CONTROLS, type MachineControls } from '../src/machines/machine';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_SEED, Rng } from '../src/core/rng';
import { SOIL_CONFIG } from '../src/config/terra';

// Testes e bancada: sem teto de tempo por quadro na reconstrução de chunks.
// No jogo o teto (2 ms no celular) é o que segura o pico; num teste ele faz o
// resultado depender da máquina que roda, e duas execuções do mesmo gesto dão
// números diferentes. Aqui a verdade é a geometria, não o relógio.
Object.assign(SOIL_CONFIG, { maxRebuildMs: { low: Infinity, medium: Infinity, high: Infinity } });


const DT = 1 / 60;

// Comparação controlada: bancada roda com a densidade do args (padrão = config).
const densityOverride = process.env.TERRA_DENSIDADE ? Number(process.env.TERRA_DENSIDADE) : null;
if (densityOverride && Number.isFinite(densityOverride)) {
  Object.assign(SOIL_CONFIG, { grainDensity: densityOverride });
}
// Comparação controlada de física sem editar o config:
//   TERRA_OVERRIDE='{"angularDamping":2.5,"friction":0.5}' npm run bench:terra
// Só vale para esta execução — serve para escolher número, não para o jogo.
const rawOverride = process.env.TERRA_OVERRIDE;
if (rawOverride) {
  const patch = JSON.parse(rawOverride) as Record<string, number>;
  Object.assign(SOIL_CONFIG, patch);
  console.log(`[override] ${rawOverride}`);
}
// Só o monte (a/a2): iteração rápida de física; pula (b), (c) e (d).
const monteOnly = process.env.TERRA_MONTE_ONLY === '1';
const quality = resolveQuality('low', true);
const focus = new THREE.Vector3(0, 1, 0);
const json = process.argv.includes('--json');
const out: Record<string, unknown> = {};

function say(line: string): void {
  if (!json) console.log(line);
}

function sphereVolume(r: number): number {
  return (4 / 3) * Math.PI * r ** 3;
}

function diameterOf(volume: number): number {
  return 2 * Math.cbrt((3 * volume) / (4 * Math.PI));
}

interface World {
  physics: Physics;
  terrain: Terrain;
  soil: SoilSystem;
  excavator?: Excavator;
  step: (frames: number, controls?: Partial<MachineControls>) => void;
  dispose: () => void;
}

async function makeWorld(seed: number, withExcavator: boolean): Promise<World> {
  const physics = new Physics();
  await physics.init();
  const scene = new THREE.Scene();
  const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
  terrain.buildMesh(scene, SOIL_CONFIG.areaSize / 2);
  terrain.buildCollider(physics, SOIL_CONFIG.areaSize / 2);
  const soil = new SoilSystem(scene, physics, terrain, quality, new Rng(seed));
  let excavator: Excavator | undefined;
  if (withExcavator) {
    const state = createMachineState('excavator');
    excavator = new Excavator(
      physics,
      new EventBus(),
      state,
      new DieselEngine(state.engine, 120),
      scene,
      terrain,
      { x: 7.5, z: -5.5, yaw: 0 },
    );
    excavator.engine.toggleIgnition();
  }
  soil.build();

  const step = (frames: number, controls: Partial<MachineControls> = {}): void => {
    for (let i = 0; i < frames; i++) {
      if (excavator) excavator.update(DT, { ...NEUTRAL_CONTROLS, ...controls });
      physics.step();
      if (excavator) excavator.postStep(DT);
      soil.update(DT, focus, excavator ? excavator.digTools : []);
      if (excavator) excavator.soilOnTeeth(soil.stats.dugStep, DT);
      if (excavator) excavator.syncVisuals(DT);
    }
  };
  return { physics, terrain, soil, excavator, step, dispose: () => (soil.dispose(), excavator?.dispose()) };
}

/**
 * Despeja um volume de grãos de uma altura fixa sobre um ponto.
 *
 * O despejo é servido em **lotes ao longo do tempo**, não de uma vez: jogar os
 * ~330 corpos num único quadro faz o solver resolver centenas de
 * interpenetrações no mesmo ponto e o monte "explode" para os lados (era daí
 * que vinha o ângulo de repouso de 5°, um artefato). Aqui a terra cai em 240
 * lotes de 1/60 s, com a boca espalhando `spread` metros — o mesmo que a concha
 * basculhando por alguns segundos.
 */
function pour(
  world: World,
  volume: number,
  x: number,
  z: number,
  height: number,
  seed: number,
  spread = 0.9,
  batches = 240,
): { created: number; volume: number; clods: number } {
  const particles = world.soil.particles;
  const rng = new Rng(seed);
  let left = volume;
  let created = 0;
  let clods = 0;
  const start = volume;
  // O lote tem o tamanho de um punhado de terra, e o que sobra de um lote passa
  // para o seguinte (`carry`) — senão o corpo que não coube no lote é perdido e
  // o despejo entrega bem menos que o volume pedido.
  const batchVolume = volume / batches;
  let carry = 0;
  for (let b = 0; b < batches * 8 && left > 0.004; b++) {
    let inBatch = batchVolume + carry;
    for (let guard = 0; guard < 400 && inBatch > 0.0005; guard++) {
      const r = SOIL_CONFIG.grainRadiusMin + rng.next() * (SOIL_CONFIG.grainRadiusMax - SOIL_CONFIG.grainRadiusMin);
      // volume do corpo = esfera do raio físico (desenho = colisor = volume)
      const v = sphereVolume(r * SOIL_CONFIG.grainVisualScale);
      const ground = world.terrain.heightAt(x, z);
      const px = x + (rng.next() - 0.5) * spread;
      const py = ground + height + rng.next() * 0.3;
      const pz = z + (rng.next() - 0.5) * spread;
      // Mistura real: a mesma fração de torrão que a pá produz (clodFraction).
      const asClod = rng.next() < SOIL_CONFIG.clodFraction && v >= SOIL_CONFIG.clodMinVolume;
      if (asClod) {
        const clodVolume = Math.min(v * 3, SOIL_CONFIG.clodMaxVolume);
        if (particles.spawnClod(px, py, pz, 0, -0.5, 0, clodVolume)) {
          created++;
          clods++;
          left -= clodVolume;
          inBatch -= clodVolume;
          continue;
        }
      }
      if (particles.spawnGrain(px, py, pz, 0, -0.5, 0, r)) {
        created++;
        left -= v;
        inBatch -= v;
        continue;
      }
      // Orçamento de partículas cheio: espera assentar e volta no próximo lote.
      break;
    }
    carry = inBatch;
    world.step(1);
  }
  return { created, volume: start - left, clods };
}

/**
 * Espessura de terra acima do terreno natural, medida na superfície escavável.
 * A referência é capturada **antes** do despejo: o chão já tem uma lâmina de
 * voxels com altura quantizada, e sem descontar isso todo o canteiro vira "monte".
 */
function thicknessMap(world: World, x: number, z: number, maxRing: number): Map<string, number> {
  const map = new Map<string, number>();
  for (let ring = 0; ring <= maxRing; ring += 0.1) {
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const px = x + Math.cos(ang) * ring;
      const pz = z + Math.sin(ang) * ring;
      map.set(`${px.toFixed(3)},${pz.toFixed(3)}`, world.soil.surfaceHeight(px, pz) - world.terrain.heightAt(px, pz));
    }
  }
  return map;
}

/** Forma do monte: raio, altura e ângulo de repouso do material despejado. */
function pileShape(base: Map<string, number>, after: Map<string, number>): { radius: number; height: number; angle: number; samples: number } {
  let radius = 0;
  let height = 0;
  let samples = 0;
  const bins = new Map<number, number>();
  for (const [key, h] of after) {
    const d = Number(key.split(',')[0]);
    const ring = Math.hypot(d, Number(key.split(',')[1]));
    const thick = h - (base.get(key) ?? 0);
    if (!Number.isFinite(thick) || thick <= 0.05) continue;
    samples++;
    radius = Math.max(radius, ring);
    height = Math.max(height, thick);
    const bin = Math.round(ring / 0.1) * 0.1;
    bins.set(bin, Math.max(bins.get(bin) ?? 0, thick));
  }
  const pts = [...bins.entries()].filter(([d]) => d >= radius * 0.2 && d <= radius * 0.9).sort((a, b) => a[0] - b[0]);
  let slope = 0;
  if (pts.length >= 3) {
    const n = pts.length;
    const sx = pts.reduce((s, p) => s + p[0], 0);
    const sy = pts.reduce((s, p) => s + p[1], 0);
    const sxx = pts.reduce((s, p) => s + p[0] * p[0], 0);
    const sxy = pts.reduce((s, p) => s + p[0] * p[1], 0);
    const den = n * sxx - sx * sx;
    slope = den === 0 ? 0 : (n * sxy - sx * sy) / den;
  }
  // monte: a espessura cai com o raio (inclinação negativa) — o ângulo é o módulo
  return { radius, height, angle: (Math.atan(Math.abs(slope)) * 180) / Math.PI, samples };
}

/** Identifica os grãos dentro do volume interno da concha. */
function grainsInBucket(ex: Excavator, soil: SoilSystem): Set<unknown> {
  const found = new Set<unknown>();
  const tool = ex.bucketBox;
  if (!tool) return found;
  const body = ex.bucketBody;
  const t = body.translation();
  const r = body.rotation();
  const inv = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert();
  const p = new THREE.Vector3();
  for (let i = 0; i < soil.particles.grainCount; i++) {
    const grain = soil.particles.grainBodyAt(i);
    if (!grain) continue;
    const g = grain.translation();
    p.set(g.x - t.x, g.y - t.y, g.z - t.z).applyQuaternion(inv);
    if (
      Math.abs(p.x - tool.center.x) <= tool.half.x + 0.06 &&
      Math.abs(p.y - tool.center.y) <= tool.half.y + 0.06 &&
      Math.abs(p.z - tool.center.z) <= tool.half.z + 0.06
    ) {
      found.add(grain);
    }
  }
  return found;
}

/** Quantos dos grãos marcados continuam dentro da concha. */
function stillInside(ex: Excavator, soil: SoilSystem, marked: Set<unknown>): number {
  const now = grainsInBucket(ex, soil);
  let count = 0;
  for (const body of marked) if (now.has(body)) count++;
  return count;
}

// --------------------------------------------------------------- escala do grão
{
  const world = await makeWorld(11, false);
  const particles = world.soil.particles;
  const rows: Array<Record<string, number>> = [];
  const mid = (SOIL_CONFIG.grainRadiusMin + SOIL_CONFIG.grainRadiusMax) / 2;
  for (const r of [SOIL_CONFIG.grainRadiusMin, mid, SOIL_CONFIG.grainRadiusMax]) {
    const before = particles.grainCount;
    particles.spawnGrain(0, 30 + r, 30, 0, 0, 0, r);
    const body = particles.grainBodyAt(before);
    const colliderR = body?.collider(0)?.radius() ?? Number.NaN;
    const drawnR = r * SOIL_CONFIG.grainVisualScale;
    const mass = body?.mass() ?? 0;
    const volumeCorpo = mass / SOIL_CONFIG.grainDensity;
    rows.push({
      raio: Number(r.toFixed(3)),
      raioFisico: Number(drawnR.toFixed(4)),
      colisor: Number(colliderR.toFixed(4)),
      desenho: Number(drawnR.toFixed(4)),
      diferenca: Number(Math.abs(colliderR - drawnR).toFixed(5)),
      volumeCorpo: Number(volumeCorpo.toFixed(4)),
      massa: Number(mass.toFixed(2)),
      densidadeEfetiva: Number((mass / volumeCorpo).toFixed(0)),
    });
  }
  out.grao = rows;
  say('\n=== ESCALA E DENSIDADE DO GRÃO (bancada) ===');
  for (const row of rows) {
    say(
      `  r config ${row.raio} m -> corpo r=${row.raioFisico} m · colisor r=${row.colisor} · desenho r=${row.desenho} · |diferença|=${row.diferenca} m · ` +
        `volume ${row.volumeCorpo} m³ · massa ${row.massa} kg · densidade efetiva ${row.densidadeEfetiva} kg/m³`,
    );
  }
  world.dispose();
}

// ------------------------------------------------------------------- (a) monte
/**
 * Mede o monte 3 vezes (sementes diferentes) e devolve a mediana.
 *
 * Uma rodada só não serve: a altura é quantizada em voxels de 0,25 m e o
 * `surfaceY` pega o ponto mais alto, então o mesmo despejo dá 0,50 ou 0,75 m
 * dependendo de onde o último grão assentou. Com três sementes a mediana fica
 * estável e o relatório pode dizer a faixa (mín–máx) em vez de um número
 * escolhido a dedo.
 */
async function measurePile(drop: number, seeds: number[], exportGrid: boolean) {
  const shapes: { radius: number; height: number; angle: number; samples: number }[] = [];
  let first: { created: number; clods: number; volume: number } | null = null;
  let volumeError = { from: 0, to: 0, err: 0 };
  let visual = { puffsTotal: 0, puffsMax: 0, shadowsMax: 0 };
  for (const [i, seed] of seeds.entries()) {
    const world = await makeWorld(20 + i, false);
    world.step(30);
    const v0 = world.soil.volume();
    const base = thicknessMap(world, 0, 0, 2.6);
    const poured = pour(world, 2.0, 0, 0, drop, seed);
    world.step(600);
    shapes.push(pileShape(base, thicknessMap(world, 0, 0, 2.6)));
    const v1 = world.soil.volume();
    volumeError = { from: v0.total, to: v1.total, err: Math.abs(v1.total - v0.total - poured.volume) };
    if (!first) {
      first = poured;
      visual = { ...world.soil.particles.visualStats };
    }
    if (exportGrid && i === 0) {
      const grid: number[] = [];
      const extent = 3.2;
      const steps = 64;
      for (let j = 0; j <= steps; j++) {
        for (let i2 = 0; i2 <= steps; i2++) {
          const x = -extent + (2 * extent * i2) / steps;
          const z = -extent + (2 * extent * j) / steps;
          grid.push(Number(world.soil.field.surfaceY(x, z).toFixed(3)));
        }
      }
      writeFileSync(
        '.tmp/monte-height.json',
        JSON.stringify({ extent, steps, base: world.terrain.heightAt?.(0, 0) ?? 0, grid }),
      );
      // Além da altura, exporta o **campo de preenchimento** de um recorte de
      // 12 × 12 m em volta do monte. A malha desenhada a partir da altura perde
      // a fração da célula do topo e inventa buraco onde a célula está só
      // parcialmente cheia (era a "cratera" escura que aparecia na imagem);
      // com o campo cru a bancada de imagem mostra exatamente a superfície do
      // jogo.
      {
        const field = world.soil.field;
        const cropCells = 48; // 12 m
        const fx = field.nx;
        const fy = field.ny;
        const cx0 = Math.floor(fx / 2) - cropCells / 2;
        const cz0 = Math.floor(fx / 2) - cropCells / 2;
        const bytes = new Uint8Array(cropCells * cropCells * fy);
        for (let k = 0; k < cropCells; k++) {
          for (let j = 0; j < fy; j++) {
            for (let i2 = 0; i2 < cropCells; i2++) {
              const value = field.fill[((cz0 + k) * fy + j) * fx + (cx0 + i2)] ?? 0;
              bytes[(k * fy + j) * cropCells + i2] = Math.round((value / 65535) * 255);
            }
          }
        }
        writeFileSync(
          '.tmp/monte-field.json',
          JSON.stringify({
            cells: cropCells,
            ny: fy,
            cellSize: field.cellSize,
            fillBase64: Buffer.from(bytes).toString('base64'),
          }),
        );
      }
    }
    world.dispose();
  }
  const median = (key: 'radius' | 'height' | 'angle'): number => {
    const v = shapes.map((s) => s[key]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)] ?? 0;
  };
  const range = (key: 'radius' | 'height' | 'angle'): [number, number] => {
    const v = shapes.map((s) => s[key]);
    return [Math.min(...v), Math.max(...v)];
  };
  return { median, range, shapes, first: first!, volumeError, visual };
}

{
  const drop = 2.0;
  const m = await measurePile(drop, [777, 778, 779], true);
  const [aLo, aHi] = m.range('angle');
  const [hLo, hHi] = m.range('height');
  const [rLo, rHi] = m.range('radius');
  out.monte = {
    raio: m.median('radius'),
    altura: m.median('height'),
    angulo: m.median('angle'),
    faixaAngulo: [aLo, aHi],
    sementes: m.shapes.length,
    graos: m.first.created,
    torroes: m.first.clods,
    volume: m.first.volume,
    erroVolume: m.volumeError.err,
    erroRelativo: m.volumeError.err / m.first.volume,
  };
  say('\n=== (a) MONTE DESPEJADO DE 2,0 m — bancada (mediana de 3 sementes) ===');
  say(
    `  ${m.first.created} corpos (${m.first.clods} torrões) · ${m.first.volume.toFixed(3)} m³ · monte: raio ${m.median('radius').toFixed(2)} m · altura ${m.median('height').toFixed(2)} m (${hLo.toFixed(2)}–${hHi.toFixed(2)}) · ângulo de repouso ${m.median('angle').toFixed(0)}° (${aLo.toFixed(0)}–${aHi.toFixed(0)}°) · raio ${rLo.toFixed(2)}–${rHi.toFixed(2)} m`,
  );
  say(
    `  volume ${m.volumeError.from.toFixed(4)} -> ${m.volumeError.to.toFixed(4)} m³ · erro ${((m.volumeError.err / m.first.volume) * 100).toFixed(3)} % do despejado`,
  );
  say(
    `  poeira: ${m.visual.puffsTotal} nuvens levantadas · pico ${m.visual.puffsMax} vivas · ` +
      `sombra de contato: pico ${m.visual.shadowsMax} grãos`,
  );
}

{
  // A mesma terra despejada de 0,8 m (altura de uma concha basculhando) — a
  // comparação com 2,0 m mostra o quanto a queda livre espalha o material.
  const m = await measurePile(0.8, [778, 779, 780], false);
  const [aLo, aHi] = m.range('angle');
  const [hLo, hHi] = m.range('height');
  out.monteBaixo = {
    raio: m.median('radius'),
    altura: m.median('height'),
    angulo: m.median('angle'),
    faixaAngulo: [aLo, aHi],
    sementes: m.shapes.length,
    graos: m.first.created,
    torroes: m.first.clods,
    volume: m.first.volume,
  };
  say('\n=== (a2) MONTE DESPEJADO DE 0,8 m (altura da concha) ===');
  say(
    `  ${m.first.created} corpos (${m.first.clods} torrões) · ${m.first.volume.toFixed(3)} m³ · monte: raio ${m.median('radius').toFixed(2)} m · altura ${m.median('height').toFixed(2)} m (${hLo.toFixed(2)}–${hHi.toFixed(2)}) · ângulo de repouso ${m.median('angle').toFixed(0)}° (${aLo.toFixed(0)}–${aHi.toFixed(0)}°)`,
  );
}

if (monteOnly) {
  say('\n[monte só] (b), (c) e (d) pulados');
  if (json) writeFileSync('.tmp/terra-monte.json', JSON.stringify(out, null, 2));
  process.exit(0);
}

// ------------------------------------------------------------------- (d) quique
{
  const world = await makeWorld(31, false);
  world.step(30);
  const ground = world.soil.surfaceHeight(0, 0);
  const particles = world.soil.particles;
  const first = particles.grainCount;
  particles.spawnGrain(0, ground + 1.2, 0, 0, 0, 0, 0.17);
  const grain = particles.grainBodyAt(first);
  const ys: number[] = [];
  let diedAt = -1;
  for (let f = 0; f < 240; f++) {
    world.step(1);
    if (!grain || grain.isValid() === false) {
      diedAt = f;
      break;
    }
    ys.push(grain.translation().y);
  }
  let firstHit = -1;
  for (let i = 0; i < ys.length; i++) {
    if (ys[i] <= ground + 0.24) {
      firstHit = i;
      break;
    }
  }
  let bounces = 0;
  let firstBounce = 0;
  let maxRise = 0;
  if (firstHit >= 0) {
    let falling = true;
    for (let i = firstHit + 1; i < ys.length; i++) {
      const rising = ys[i] > ys[i - 1] + 5e-4;
      if (falling && rising) {
        // só conta quique visível: subir 2 cm ou mais depois do primeiro toque
        let peak = ys[i];
        for (let j = i; j < ys.length && ys[j] >= ys[j - 1] - 5e-4; j++) peak = Math.max(peak, ys[j]);
        if (peak - ys[i] < 0.0 || peak < (ys[firstHit] ?? 0) + 0.02) { falling = false; continue; }
        bounces++;
        if (bounces === 1) {
          let peak = ys[i];
          for (let j = i; j < ys.length && ys[j] >= ys[j - 1] - 5e-4; j++) peak = Math.max(peak, ys[j]);
          firstBounce = Math.max(0, peak - ground);
        }
        falling = false;
      } else if (!falling && ys[i] < ys[i - 1] - 5e-4) {
        falling = true;
      }
    }
  }
  if (firstHit >= 0) {
    let low = ys[firstHit];
    for (let i = firstHit; i < ys.length; i++) {
      low = Math.min(low, ys[i]);
      maxRise = Math.max(maxRise, ys[i] - low);
    }
  }
  out.quique = { quiques: bounces, alturaPrimeiro: firstBounce, maiorSubida: maxRise, tocouEm: firstHit / 60, virouVoxelEm: diedAt / 60 };
  say('\n=== (d) GRÃO CAINDO DE 1,2 m — bancada ===');
  say(
    `  tocou o chão em ${firstHit < 0 ? '—' : (firstHit / 60).toFixed(3) + ' s'} · ${bounces} quique(s) · maior subida depois do toque ${(maxRise * 100).toFixed(1)} cm · virou voxel em ${diedAt < 0 ? '> 4 s' : (diedAt / 60).toFixed(2) + ' s'}`,
  );
  world.dispose();
}

// ----------------------------------------------------- (b) e (c) jogo completo
interface MachineRun {
  cheios: number;
  restantes: number;
  metade: number;
  vazio: number;
  inclinacao0: number;
  inclinacao1: number;
  alturaConcha: number;
  esforco: number;
  ciclos: number;
  maiorTorrao: number;
  amostras: number;
  rompidas: number;
  nan: boolean;
  volume: { total: number; voxels: number; grains: number; clods: number };
}

const median = (xs: number[]): number => {
  const s2 = [...xs].sort((a, b) => a - b);
  return s2.length === 0 ? 0 : s2[Math.floor(s2.length / 2)];
};

async function machineRun(seed: number): Promise<MachineRun> {
  const world = await makeWorld(seed, true);
  const ex = world.excavator!;
  // Inclinação do assoalho da concha em relação ao chão (0° = nível).
  const tiltOf = (): number => {
    const r = ex.bucketBody.rotation();
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    return (Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI;
  };
  world.step(120);

  // (b) O mesmo gesto do `check:earth` (o que enche a concha de verdade):
  // desce lança **e** braço até os dentes morderem o chão, dá o golpe de concha
  // (bucket +1, que enche), fecha a boca para cima (bucket -1), recua o braço
  // para sair do buraco e só então levanta. O gesto antigo fechava a concha
  // antes de descer e despejava com `bucket: +1` (que é **fechar**) — por isso
  // a bancada media "0 grão na concha, 0 % saiu" desde a rodada 5.
  for (let i = 0; i < 400; i++) {
    world.step(1, { boom: -1, arm: -1 });
    const teeth = ex.edgePoints();
    const ty = teeth.reduce((s2, p) => s2 + p.y, 0) / Math.max(1, teeth.length);
    const b = ex.bucketBody.translation();
    if (ty < world.soil.surfaceHeight(b.x, b.z) - 0.05) break;
  }
  world.step(90, { bucket: 1 });
  world.step(50, { bucket: -1 });
  world.step(60, { arm: 1 });
  const yAntesLevantar = ex.bucketBody.translation().y;
  for (let i = 0; i < 6; i++) world.step(50, { boom: 1, bucket: 1 });
  world.step(90, { slew: 1 });
  const tAgora = ex.bucketBody.translation();
  say(
    `  [diag] concha y ${yAntesLevantar.toFixed(2)} -> ${tAgora.y.toFixed(2)} · chão ali ${world.soil.surfaceHeight(tAgora.x, tAgora.z).toFixed(2)} · dentes y ${ex.edgePoints().map((p) => p.y.toFixed(2)).join('/')}`,
  );

  const inclinacao0 = tiltOf();
  const marked = grainsInBucket(ex, world.soil);
  const cheios = marked.size;
  let metade = -1;
  let vazio = -1;
  let esforco = 0;
  for (let f = 0; f < 300; f++) {
    // Abrir a boca é `bucket: -1` (curvar/fechar é +1).
    world.step(1, { bucket: -1 });
    esforco = Math.max(esforco, ex.maxEffortRatio);
    const inside = stillInside(ex, world.soil, marked);
    if (metade < 0 && cheios > 0 && inside <= Math.floor(cheios / 2)) metade = f;
    if (vazio < 0 && inside === 0) vazio = f;
  }
  const restantes = stillInside(ex, world.soil, marked);
  const inclinacao1 = tiltOf();
  const alturaConcha = ex.bucketBody.translation().y;

  // (c) cinco ciclos de corte, amostrando torrões enquanto existem.
  let maiorTorrao = 0;
  let amostras = 0;
  let ciclos = 0;
  for (let cycle = 0; cycle < 5; cycle++) {
    const dugBefore = world.soil.stats.dugVolume;
    world.step(90, { boom: -1 });
    world.step(75, { bucket: -1 });
    for (let f = 0; f < 90; f++) {
      world.step(1);
      esforco = Math.max(esforco, ex.maxEffortRatio);
      for (const v of world.soil.particles.clodVolumes()) {
        maiorTorrao = Math.max(maiorTorrao, v);
        amostras++;
      }
    }
    world.step(45, { arm: 1 });
    world.step(45, { boom: 1 });
    if (world.soil.stats.dugVolume > dugBefore + 1e-4) ciclos++;
  }

  const v = world.soil.volume();
  const nan = [v.total, v.voxels, v.grains, v.clods, v.inTransit].some((x) => !Number.isFinite(x));
  const run: MachineRun = {
    cheios,
    restantes,
    metade,
    vazio,
    inclinacao0,
    inclinacao1,
    alturaConcha,
    esforco,
    ciclos,
    maiorTorrao,
    amostras,
    rompidas: ex.brokenCount,
    nan,
    volume: { total: v.total, voxels: v.voxels, grains: v.grains, clods: v.clods },
  };
  world.dispose();
  return run;
}

{
  const runs: MachineRun[] = [];
  for (const seed of [41, 43, 47]) runs.push(await machineRun(seed));
  const pct = (r: MachineRun): number => (r.cheios > 0 ? ((r.cheios - r.restantes) / r.cheios) * 100 : 0);
  out.despejo = runs.map((r) => ({
    cheios: r.cheios,
    restantes: r.restantes,
    saiu: pct(r),
    metadeSeg: r.metade < 0 ? null : r.metade / 60,
    vazioSeg: r.vazio < 0 ? null : r.vazio / 60,
    inclinacao0: r.inclinacao0,
    inclinacao1: r.inclinacao1,
    alturaConcha: r.alturaConcha,
    esforco: r.esforco,
    rompidas: r.rompidas,
  }));
  say('\n=== (b) CONCHA CHEIA ABERTA SOBRE O MONTE — jogo completo (3 rodadas) ===');
  for (const r of runs) {
    say(
      `  ${r.cheios} grãos na concha · ${r.restantes} ficaram após 5 s aberta · ${pct(r).toFixed(0)} % saiu` +
        ` · metade em ${r.metade < 0 ? '—' : (r.metade / 60).toFixed(2) + ' s'}` +
        ` · concha de ${r.inclinacao0.toFixed(0)}° para ${r.inclinacao1.toFixed(0)}°` +
        ` · a ${r.alturaConcha.toFixed(2)} m do chão · esforço máx ${(r.esforco * 100).toFixed(0)} % · juntas rompidas ${r.rompidas}`,
    );
  }
  say(
    `  mediana: ${median(runs.map((r) => r.cheios))} grãos · ${median(runs.map(pct)).toFixed(0)} % saiu · esforço máx ${(median(runs.map((r) => r.esforco)) * 100).toFixed(0)} %`,
  );

  out.torroes = runs.map((r) => ({
    ciclosComCorte: r.ciclos,
    maiorVolume: r.maiorTorrao,
    diametroMaior: diameterOf(r.maiorTorrao),
    amostras: r.amostras,
    esforco: r.esforco,
    rompidas: r.rompidas,
  }));
  say('\n=== (c) CICLOS DE CORTE — TORRÕES — jogo completo (3 rodadas) ===');
  for (const r of runs) {
    say(
      `  ${r.ciclos}/5 ciclos cortaram · maior torrão ${r.maiorTorrao.toFixed(4)} m³ (diâmetro equivalente ${(diameterOf(r.maiorTorrao) * 100).toFixed(1)} cm)` +
        ` · ${r.amostras} amostras · esforço máx ${(r.esforco * 100).toFixed(0)} % · juntas rompidas ${r.rompidas}`,
    );
  }
  const worst = runs.reduce((a, b) => (a.volume.total > b.volume.total ? a : b));
  out.volume = worst.volume;
  out.nan = runs.some((r) => r.nan);
  say(
    `  volume final ${worst.volume.total.toFixed(4)} m³ (voxels ${worst.volume.voxels.toFixed(2)} · grãos ${worst.volume.grains.toFixed(3)} · torrões ${worst.volume.clods.toFixed(3)}) · NaN: ${out.nan ? 'SIM' : 'não'}`,
  );
}

if (json) console.log(JSON.stringify(out, null, 2));
