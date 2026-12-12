/**
 * Renderizador de bancada da **máquina** (não faz parte do jogo).
 *
 * O ambiente não tem WebGL: sem isso, mexer no modelo da escavadeira é desenhar
 * no escuro. Aqui a cena é montada igual ao jogo (mesmos construtores, mesmos
 * materiais) e rasterizada na CPU — z-buffer, sombreamento por normal e cor do
 * material — e sai um PNG.
 *
 * Uso: npx rolldown scripts/_render-maquina.ts --format esm --platform node -o .tmp/render-maquina.mjs
 *      node .tmp/render-maquina.mjs          → .tmp/maquina.png
 *      VISTA=concha node .tmp/render-maquina.mjs  → close na concha
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { Excavator } from '../src/machines/excavator';
import { DieselEngine } from '../src/machines/dieselEngine';
import { createMachineState } from '../src/core/gameState';
import { EventBus } from '../src/core/events';
import { NEUTRAL_CONTROLS } from '../src/machines/machine';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_SEED } from '../src/core/rng';

const DT = 1 / 60;
const quality = resolveQuality('low', true);
const scene = new THREE.Scene();
const physics = new Physics();
await physics.init();
const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
// Só o colisor: o terreno desenhado esconderia a máquina atrás do morro.
terrain.buildCollider(physics, 0);
const state = createMachineState('excavator');
const ex = new Excavator(physics, new EventBus(), state, new DieselEngine(state.engine, 120), scene, terrain, {
  x: 0,
  z: 0,
  yaw: 0.6,
});
ex.engine.toggleIgnition();
const controls = { ...NEUTRAL_CONTROLS };
for (let f = 0; f < 200; f++) {
  ex.update(DT, controls);
  physics.step();
  ex.postStep(DT);
  ex.syncVisuals(DT);
}
// Pose de trabalho: braço recolhido, concha fechada — a que aparece na foto.
controls.boom = 0.55;
controls.arm = -0.9;
controls.bucket = -0.7;
for (let f = 0; f < 150; f++) {
  ex.update(DT, controls);
  physics.step();
  ex.postStep(DT);
  ex.syncVisuals(DT);
}
scene.updateMatrixWorld(true);

// ---------------------------------------------------------------- raster
const SS = 1;
const W = 900 * SS;
const H = 620 * SS;
const color = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) {
  const k = y / H;
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    color[o] = Math.round(188 * (1 - k) + 222 * k);
    color[o + 1] = Math.round(206 * (1 - k) + 226 * k);
    color[o + 2] = Math.round(219 * (1 - k) + 226 * k);
  }
}
const depth = new Float32Array(W * H).fill(Infinity);

const vista = process.env.VISTA ?? 'geral';
const eye = vista === 'concha' ? new THREE.Vector3(4.2, 1.9, 4.6) : new THREE.Vector3(9.5, 6.2, 10.5);
const target = vista === 'concha' ? new THREE.Vector3(0.4, 1.1, -1.6) : new THREE.Vector3(0, 1.6, -1.2);
const fov = (38 * Math.PI) / 180;
const fwd = target.clone().sub(eye).normalize();
const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
const camUp = new THREE.Vector3().crossVectors(right, fwd);
const project = (p: THREE.Vector3): [number, number, number] => {
  const d = p.clone().sub(eye);
  const cz = d.dot(fwd);
  const cx = d.dot(right);
  const cy = d.dot(camUp);
  const f = 1 / Math.tan(fov / 2);
  return [(cx / Math.max(1e-6, cz)) * f * (H / 2) + W / 2, H / 2 - (cy / Math.max(1e-6, cz)) * f * (H / 2), cz];
};

const light = new THREE.Vector3(0.45, 0.82, 0.35).normalize();
const mV = new THREE.Vector3();
const tri: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
let triangles = 0;
const fallback = new THREE.Color(0x8a8a8a);

const box = new THREE.Box3();
const meshes: THREE.Mesh[] = [];
scene.traverse((o) => {
  const m = o as THREE.Mesh;
  if (m.isMesh && m.visible) meshes.push(m);
});
console.log(`malhas ${meshes.length}`);
for (const m of meshes.slice(0, 5)) console.log(`  ${m.name || m.type} em ${m.getWorldPosition(new THREE.Vector3()).toArray().map((v) => v.toFixed(2)).join(',')}`);
for (const mesh of meshes) {
  box.setFromObject(mesh);
  // InstancedMesh (sapatas da esteira, lama da concha): desenha **cada**
  // instância; só a matriz do objeto desenharia 44 sapatas no mesmo lugar.
  const instanced = mesh as THREE.InstancedMesh;
  const matrices: THREE.Matrix4[] = [];
  if (instanced.isInstancedMesh) {
    const local = new THREE.Matrix4();
    for (let i = 0; i < instanced.count; i++) {
      instanced.getMatrixAt(i, local);
      matrices.push(new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, local));
    }
  } else {
    matrices.push(mesh.matrixWorld);
  }
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  if (!pos) continue;
  const index = geo.getIndex();
  const count = index ? index.count : pos.count;
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const base = (material as THREE.MeshPhongMaterial).color ?? fallback;
  for (const matrix of matrices)
  for (let t = 0; t < count; t += 3) {
    for (let v = 0; v < 3; v++) {
      const i = index ? index.getX(t + v) : t + v;
      tri[v].fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(matrix);
    }
    const n = new THREE.Vector3()
      .subVectors(tri[1], tri[0])
      .cross(new THREE.Vector3().subVectors(tri[2], tri[0]));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    // duas faces: os cascos das máquinas são caixas fechadas, mas a concha é
    // chapa — sem isso o interior dela sumiria do desenho.
    const shade = Math.abs(n.dot(light)) * 0.75 + 0.25;
    const a = project(tri[0]);
    const b = project(tri[1]);
    const c = project(tri[2]);
    if (a[2] <= 0.05 || b[2] <= 0.05 || c[2] <= 0.05) continue;
    triangles++;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / area;
        const w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
        const di = y * W + x;
        if (z >= depth[di]) continue;
        depth[di] = z;
        const o = di * 3;
        color[o] = Math.min(255, base.r * 255 * shade);
        color[o + 1] = Math.min(255, base.g * 255 * shade);
        color[o + 2] = Math.min(255, base.b * 255 * shade);
      }
    }
  }
}
void mV;
void box;

// ---------------------------------------------------------------- PNG
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  Buffer.from(color.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
}
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
const crc = (buf: Buffer): number => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
writeFileSync(
  '.tmp/maquina.png',
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log(`triângulos ${triangles} · imagem .tmp/maquina.png (${W}×${H})`);
ex.dispose();
