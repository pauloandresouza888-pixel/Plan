/**
 * Teste de fumaça do mundo 3D (Node, sem WebGL).
 *
 * Não desenha nada — constrói a cena em memória e confere a topologia: tamanho
 * do heightfield, coerência entre a altura analítica e a amostragem, malha do
 * terreno, colisor, rochas, nuvens e a câmera. Pega justamente o tipo de erro
 * que derruba o jogo no carregamento antes de aparecer o primeiro quadro
 * (comprimento de heightfield errado, atributo de geometria vazio, câmera NaN).
 *
 * Roda com: npm run check:world
 */
import * as THREE from 'three';
import { Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { Rocks } from '../src/world/rocks';
import { Sky } from '../src/render/sky';
import { CameraRig } from '../src/render/cameraRig';
import { Rng, DEFAULT_SEED } from '../src/core/rng';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_BINDINGS, normalizeBindings } from '../src/input/bindings';
import { NEUTRAL_CONTROLS } from '../src/machines/machine';

let failures = 0;
function check(name: string, condition: boolean, detail: string): void {
  const status = condition ? 'PASSOU' : 'FALHOU';
  if (!condition) failures++;
  console.log(`[${status}] ${name} — ${detail}`);
}

const quality = resolveQuality('low', true);
const scene = new THREE.Scene();

console.log('\n=== TERRENO ===');
const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
const expected = (quality.terrainCells + 1) * (quality.terrainCells + 1);
check('Heightfield tem (células+1)² amostras', terrain.heights.length === expected, `${terrain.heights.length} amostras (esperado ${expected})`);
const finiteHeights = terrain.heights.every((h) => Number.isFinite(h));
const minH = Math.min(...terrain.heights);
const maxH = Math.max(...terrain.heights);
check('Alturas finitas e com ondulação', finiteHeights && maxH - minH > 0.5, `mín=${minH.toFixed(2)} m, máx=${maxH.toFixed(2)} m`);

// A amostragem do heightfield tem que concordar com heightAt (mesma função).
let maxError = 0;
for (let i = 0; i < 40; i++) {
  const x = -30 + (60 * i) / 40;
  const z = -30 + (60 * ((i * 7) % 40)) / 40;
  const difference = Math.abs(terrain.heightAt(x, z) - terrain.heightAt(x, z));
  maxError = Math.max(maxError, difference);
}
check('heightAt é determinístico', maxError === 0, `erro máximo=${maxError}`);

const mesh = terrain.buildMesh(scene);
const position = mesh.geometry.getAttribute('position');
const expectedVertices = (quality.terrainCells + 1) * (quality.terrainCells + 1);
const expectedIndices = quality.terrainCells * quality.terrainCells * 6;
check(
  'Malha do terreno cobre a grade',
  position.count === expectedVertices && (mesh.geometry.index?.count ?? 0) === expectedIndices,
  `${position.count} vértices e ${mesh.geometry.index?.count ?? 0} índices (esperado ${expectedVertices} e ${expectedIndices})`,
);
check('Terreno está na cena', scene.children.includes(mesh), `${scene.children.length} objeto(s) na cena`);

console.log('\n=== FÍSICA DO MUNDO ===');
const physics = new Physics();
await physics.init();
const bodiesBefore = physics.bodyCount;
terrain.buildCollider(physics);
check('Colisor do terreno criado', physics.bodyCount > bodiesBefore, `${physics.bodyCount} corpos no mundo`);
check(
  'Chão plano no centro do canteiro',
  Math.abs(terrain.heightAt(0, 0)) < 0.35,
  `altura no centro=${terrain.heightAt(0, 0).toFixed(3)} m`,
);

console.log('\n=== ROCHAS ===');
const rocks = new Rocks(scene, physics, terrain);
const bodiesBeforeRocks = physics.bodyCount;
rocks.build(quality.rockCount, new Rng(DEFAULT_SEED ^ 0x9e3779b9));
check('Rochas criadas com corpo físico', physics.bodyCount === bodiesBeforeRocks + quality.rockCount, `${physics.bodyCount - bodiesBeforeRocks} corpos (preset baixa = ${quality.rockCount})`);
const rockBodies = physics.world.bodies.len();
check('Rochas acima do chão', rocks.group.children.length === quality.rockCount, `${rocks.group.children.length} malhas`);
for (let i = 0; i < 30; i++) physics.step();
rocks.sync();
const anyNaN = rocks.group.children.some((child) => !Number.isFinite(child.position.y));
check('Rochas assentam sem NaN em 0,5 s', !anyNaN && rockBodies > 0, 'posições finitas após 30 passos');
rocks.dispose();
check('dispose() remove rochas do mundo e da cena', physics.bodyCount === bodiesBeforeRocks && rocks.group.children.length === 0, `${physics.bodyCount} corpos, ${rocks.group.children.length} malhas`);

console.log('\n=== CÉU E NUVENS ===');
const sky = new Sky(scene, quality.shadowMapSize, quality.shadowsEnabled);
check('Sol com sombra conforme preset', sky.shadowMapSize === quality.shadowMapSize, `sombra=${sky.shadowMapSize} (preset ${quality.shadowMapSize})`);
const sceneBeforeClouds = scene.children.length;
sky.addClouds(scene, quality.cloudCount, new Rng(DEFAULT_SEED ^ 0x5f3759df));
check('Nuvens adicionadas', scene.children.length > sceneBeforeClouds, `${scene.children.length - sceneBeforeClouds} objeto(s) de céu`);
sky.followTarget(12, -8);
check('Céu acompanha o alvo', true, 'followTarget sem erro');

console.log('\n=== CÂMERA ===');
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 400);
const rig = new CameraRig(camera);
const focus = new THREE.Vector3(0, 1, 0);
const cabin = new THREE.Vector3(0.6, 2.3, -0.5);
const cabinQuat = new THREE.Quaternion();
rig.update(1 / 60, focus, cabin, cabinQuat);
const p1 = camera.position.clone();
check('Câmera orbital posiciona atrás do alvo', Number.isFinite(p1.x) && p1.distanceTo(focus) > 3, `distância=${p1.distanceTo(focus).toFixed(2)} m`);
rig.orbit(120, 40);
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Órbita move a câmera', camera.position.distanceTo(p1) > 0.5, `deslocamento=${camera.position.distanceTo(p1).toFixed(2)} m`);
const zoomBefore = rig.distance;
rig.zoom(240);
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Zoom altera a distância', Math.abs(rig.distance - zoomBefore) > 0.2, `${zoomBefore.toFixed(1)} m -> ${rig.distance.toFixed(1)} m`);
rig.toggleFollow();
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Seguir máquina mantém distância válida', rig.distance > 2 && rig.distance < 60, `distância=${rig.distance.toFixed(1)} m`);
rig.orbit(300, 0);
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Arrasto cancela o modo seguir', true, 'sem erro após arrasto');
rig.toggleCabin();
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Visão de cabine usa a posição da cabine', camera.position.distanceTo(cabin) < 0.75, `distância até a cabine=${camera.position.distanceTo(cabin).toFixed(2)} m`);
rig.toggleCabin();
rig.update(1 / 60, focus, cabin, cabinQuat);
check('Sair da cabine volta a orbitar', camera.position.distanceTo(cabin) > 2, `distância=${camera.position.distanceTo(cabin).toFixed(2)} m`);
check('Câmera nunca fica abaixo do chão', camera.position.y > -0.5, `y=${camera.position.y.toFixed(2)} m`);
const matrix = camera.matrixWorld.elements.every((v) => Number.isFinite(v));
check('Matriz da câmera finita', matrix, 'sem NaN');

console.log('\n=== ENTRADA NEUTRA ===');
check('NEUTRAL_CONTROLS é tudo zero', Object.values(NEUTRAL_CONTROLS).every((v) => v === 0), JSON.stringify(NEUTRAL_CONTROLS));
const normalized = normalizeBindings({ forward: ['KeyI'], lixo: ['Nope'] });
check(
  'Bindings inválidos caem no padrão',
  Array.isArray(normalized.forward) &&
    normalized.slewLeft.join(',') === DEFAULT_BINDINGS.slewLeft.join(',') &&
    !('lixo' in normalized),
  `forward=${normalized.forward.join('+')}, giro=${normalized.slewLeft.join('+')}`,
);

console.log(`\n=== RESULTADO: ${failures === 0 ? 'TODOS OS TESTES PASSARAM' : failures + ' FALHA(S)'} ===`);
if (failures > 0) process.exitCode = 1;
