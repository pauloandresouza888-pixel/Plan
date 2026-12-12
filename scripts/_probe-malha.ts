/**
 * Sonda descartável da malha da terra (não faz parte do jogo).
 *
 * Confere se a isosuperfície (surface nets) está no lugar: distância dos
 * vértices à altura analítica, orientação das normais, contagem de triângulos e
 * custo de reconstrução por chunk.
 */
import * as THREE from 'three';
import { SoilField } from '../src/world/soilField';
import { SoilMesher } from '../src/world/soilMesh';
import { SOIL_CONFIG } from '../src/config/terra';

const field = new SoilField({ areaSize: 40, cellSize: SOIL_CONFIG.cellSize, depthCells: SOIL_CONFIG.depthCells, originY: SOIL_CONFIG.originY });
const height = (x: number, z: number): number => 0.35 + 0.25 * Math.sin(x * 0.35) * Math.cos(z * 0.4);
field.fillFromHeight(height);

const mesher = new SoilMesher(field);
const buffers = { positions: [] as number[], normals: [] as number[], colors: [] as number[], uvs: [] as number[], indices: [] as number[] };

let verts = 0;
let tris = 0;
let worst = 0;
let sumDist = 0;
let upNormals = 0;
let downNormals = 0;
let chunks = 0;
let ms = 0;
let colliderTris = 0;

// Perfil por etapa: instrumenta uma cópia do build com marcas de tempo.
const t0 = performance.now();
for (let c = 0; c < field.chunkCount; c++) {
  buffers.positions.length = 0;
  buffers.normals.length = 0;
  buffers.colors.length = 0;
  buffers.uvs.length = 0;
  buffers.indices.length = 0;
  const s = performance.now();
  const ok = mesher.build(c, buffers);
  ms += performance.now() - s;
  if (!ok) continue;
  chunks++;
  verts += buffers.positions.length / 3;
  tris += buffers.indices.length / 3;
  colliderTris += buffers.indices.length / 3;
  for (let i = 0; i < buffers.positions.length; i += 3) {
    const x = buffers.positions[i];
    const y = buffers.positions[i + 1];
    const z = buffers.positions[i + 2];
    const h = height(x, z);
    // Só mede o topo: dentro do volume (fundo) a distância não faz sentido.
    if (y > h - 0.9 && y < h + 0.9) {
      const d = Math.abs(y - h);
      worst = Math.max(worst, d);
      sumDist += d;
    }
    const ny = buffers.normals[i + 1];
    if (ny > 0.9) upNormals++;
    if (ny < -0.9) downNormals++;
  }
}
const total = performance.now() - t0;

console.log(`chunks com malha: ${chunks}/${field.chunkCount}`);
console.log(`vértices: ${verts} · triângulos: ${tris} · média por chunk: ${(tris / Math.max(1, chunks)).toFixed(0)} tri`);
console.log(`colisor trimesh: ${colliderTris} triângulos (o mesmo da tela)`);
console.log(`reconstrução: ${(ms / Math.max(1, chunks)).toFixed(2)} ms por chunk (total ${total.toFixed(0)} ms para ${chunks})`);
console.log(`topo: pior |y - altura| = ${worst.toFixed(3)} m · média ${(sumDist / Math.max(1, verts)).toFixed(3)} m · células de ${field.cellSize} m`);
console.log(`normais para cima: ${upNormals} · para baixo: ${downNormals}`);

// --- Malha fechada? Conta arestas usadas por 1 triângulo só (borda aberta). ---
{
  const edgeUse = new Map<string, number>();
  let open = 0;
  let degenerate = 0;
  for (let c = 0; c < field.chunkCount; c++) {
    buffers.positions.length = 0;
    buffers.normals.length = 0;
    buffers.colors.length = 0;
    buffers.uvs.length = 0;
    buffers.indices.length = 0;
    if (!mesher.build(c, buffers)) continue;
    const idx = buffers.indices;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t];
      const b = idx[t + 1];
      const cc = idx[t + 2];
      if (a === b || b === cc || a === cc) {
        degenerate++;
        continue;
      }
      for (const [u, v] of [[a, b], [b, cc], [cc, a]] as Array<[number, number]>) {
        const key = u < v ? `${u},${v}` : `${v},${u}`;
        edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
      }
    }
  }
  for (const count of edgeUse.values()) if (count === 1) open++;
  console.log(`malha: ${open} arestas de borda (abertas), ${degenerate} triângulos degenerados`);
}

// --- Colisor: o trimesh aceita a malha sem erro e o raio bate no topo? ---
import { Physics } from '../src/physics/physics';
import RAPIER from '@dimforge/rapier3d-compat';
const physics = new Physics();
await physics.init();
const body = physics.createBody(RAPIER.RigidBodyDesc.fixed());
let built = 0;
for (let c = 0; c < field.chunkCount; c++) {
  buffers.positions.length = 0;
  buffers.normals.length = 0;
  buffers.colors.length = 0;
  buffers.uvs.length = 0;
  buffers.indices.length = 0;
  if (!mesher.build(c, buffers)) continue;
  const desc = RAPIER.ColliderDesc.trimesh(new Float32Array(buffers.positions), new Uint32Array(buffers.indices));
  physics.createCollider(desc, body);
  built++;
}
const ball = physics.createBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 6, 0));
physics.createCollider(RAPIER.ColliderDesc.ball(0.12).setRestitution(0), ball);
for (let i = 0; i < 240; i++) physics.step();
const p = ball.translation();
console.log(`colisores criados: ${built} · bola caiu de 6 m e parou em y=${p.y.toFixed(3)} · altura do terreno ali ${height(0, 0).toFixed(3)}`);
physics.dispose?.();

// Fora da física: confere que não há vértice NaN.
let nan = 0;
for (let c = 0; c < field.chunkCount; c++) {
  buffers.positions.length = 0;
  buffers.normals.length = 0;
  buffers.colors.length = 0;
  buffers.uvs.length = 0;
  buffers.indices.length = 0;
  if (!mesher.build(c, buffers)) continue;
  for (const v of buffers.positions) if (!Number.isFinite(v)) nan++;
}
console.log(`valores NaN/Infinito: ${nan}`);
void THREE;
