/**
 * Sonda descartável de hidráulica (não faz parte do jogo nem do bundle).
 *
 * Mede o que a válvula de centro fechado faz: alavanca solta, motor desligado,
 * comando mínimo — e o servo de posição direto. Produziu os números citados em
 * `docs/RELATORIO-CORRECAO-ETAPA2-RODADA3.md` (Parte 1.1).
 *
 *   npx rolldown scripts/_probe-juntas.ts --format esm --platform node \
 *     -o .tmp/probe-juntas.mjs && node .tmp/probe-juntas.mjs
 */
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

const physics = new Physics();
await physics.init();
const scene = new THREE.Scene();
const q = resolveQuality('low', true);
const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: q.terrainCells });
terrain.buildMesh(scene, SOIL_CONFIG.areaSize / 2);
terrain.buildCollider(physics, SOIL_CONFIG.areaSize / 2);
const soil = new SoilSystem(scene, physics, terrain, q, new Rng(5));
const state = createMachineState('excavator');
const ex = new Excavator(physics, new EventBus(), state, new DieselEngine(state.engine, 120), scene, terrain, { x: 7.5, z: -5.5, yaw: 0 });
ex.engine.toggleIgnition();
soil.build();

const step = (n: number, c: Partial<MachineControls>): void => {
  for (let i = 0; i < n; i++) {
    ex.update(1 / 60, { ...NEUTRAL_CONTROLS, ...c });
    physics.step();
    ex.postStep(1 / 60);
    soil.update(1 / 60, new THREE.Vector3(0, 1, 0), ex.digTools);
    ex.syncVisuals(1 / 60);
  }
};
const pose = (tag: string): void => {
  const b = ex.boomBody.translation();
  const ch = (ex as unknown as { base?: { translation: () => { y: number } } }).base?.translation();
  const a = ex.armBody.translation();
  const k = ex.bucketBody.translation();
  const pist = ex.pistonLengths().map((p) => `${p.raw.toFixed(2)}/${p.drawn.toFixed(2)}`).join(' ');
  const pitch = (k: string): string => {
    const body = (ex as unknown as Record<string, { rotation?: () => { x: number; y: number; z: number; w: number } } | undefined>)[k];
    const r = body?.rotation?.();
    if (!r) return '?';
    const v = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    return ((Math.asin(Math.max(-1, Math.min(1, -v.y))) * 180) / Math.PI).toFixed(1);
  };
  const angles = `pitch torre ${pitch('upper')}° lança ${pitch('boomBody')}° braço ${pitch('armBody')}° concha ${pitch('bucketBody')}°`;
  console.log(
    `${tag.padEnd(14)} chassi y=${(ch?.y ?? 0).toFixed(2)} lança y=${b.y.toFixed(2)} braço y=${a.y.toFixed(2)} concha y=${k.y.toFixed(2)}` +
      ` · ${angles} · esforço ${(ex.maxEffortRatio * 100).toFixed(0)} % · rompidas ${ex.brokenCount}`,
  );
};

const anyEx = ex as unknown as Record<string, { isValid?: () => boolean; angle?: () => number } | undefined>;
const jj = (ex as unknown as Record<string, unknown>).boomJoint as Record<string, unknown>;
console.log('props próprios:', Object.keys(jj).join(','));
let proto: object | null = Object.getPrototypeOf(jj);
for (let i = 0; i < 3 && proto; i++) {
  console.log(`proto ${i}:`, Object.getOwnPropertyNames(proto).slice(0, 30).join(','));
  proto = Object.getPrototypeOf(proto);
}
console.log(
  'juntas válidas:',
  ['boomJoint', 'armJoint', 'bucketJoint', 'slew'].map((k) => `${k}=${anyEx[k]?.isValid?.()}`).join(' '),
);
console.log(
  'massas (t):',
  [['chassi', 'base'], ['torre', 'upper'], ['lança', 'boomBody'], ['braço', 'armBody'], ['concha', 'bucketBody']]
    .map(([nome, k]) => {
      const b = (ex as unknown as Record<string, { mass?: () => number } | undefined>)[k];
      return `${nome}=${((b?.mass?.() ?? 0) / 1000).toFixed(2)}`;
    })
    .join(' '),
);
step(90, {});
pose('início');
step(120, { boom: 1 });
pose('lança subiu');
ex.engine.toggleIgnition(); // desliga: sem pressão de óleo
step(120, { boom: 1 });
pose('motor desligado');
ex.engine.toggleIgnition();
step(120, { boom: 1 });
pose('motor ligado');
if (process.env.SEM_GRAVIDADE) {
  (physics as unknown as { world: { gravity: { y: number } } }).world.gravity.y = 0;
  console.log('--- gravidade zerada ---');
}
for (let i = 1; i <= 4; i++) {
  step(30, {});
  pose(`solto +${(i * 0.5).toFixed(1)}s`);
}
// Teste direto da API: servo de posição no braço, sem passar por update().
{
  const j = (ex as unknown as Record<string, unknown>).armJoint as {
    configureMotorPosition?: (p: number, k: number, d: number) => void;
    setMotorMaxForce?: (f: number) => void;
  };
  console.log('tem configureMotorPosition:', typeof j.configureMotorPosition);
  j.setMotorMaxForce?.(500000);
  j.configureMotorPosition?.(0.2, 5e6, 5e5);
  for (let i = 0; i < 60; i++) physics.step();
  pose('servo posição');
}
// Motor desligado com a alavanca solta: sem pressão o servo não segura e o
// conjunto tem de descer pelo próprio peso.
ex.engine.toggleIgnition();
for (let i = 1; i <= 4; i++) {
  step(30, {});
  pose(`motor off +${(i * 0.5).toFixed(1)}s`);
}
ex.engine.toggleIgnition();
step(60, { boom: 0.02 });
pose('comando mínimo');
for (let i = 1; i <= 4; i++) {
  step(30, { boom: 0.02 });
  pose(`mínimo +${(i * 0.5).toFixed(1)}s`);
}
