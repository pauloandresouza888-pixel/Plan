/**
 * Renderizador de bancada da terra (não faz parte do jogo).
 *
 * Exporta a malha do `SoilMesher` num PNG com z-buffer e sombreamento plano —
 * é a única forma de **ver** o resultado neste ambiente (sem navegador/GPU).
 * Serve para conferir: (1) a superfície não é mais escada de cubos; (2) a mordida
 * da concha sai como tigela; (3) não existe fresta de céu entre chunks.
 *
 * Uso: npx rolldown scripts/_render-malha.ts --format esm --platform node -o .tmp/render.mjs
 *      node .tmp/render.mjs        → .tmp/terra.png
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { SoilField } from '../src/world/soilField';
import { SoilMesher } from '../src/world/soilMesh';
import { SOIL_CONFIG } from '../src/config/terra';

const field = new SoilField({
  areaSize: 40,
  cellSize: SOIL_CONFIG.cellSize,
  depthCells: SOIL_CONFIG.depthCells,
  originY: SOIL_CONFIG.originY,
});
const height = (x: number, z: number): number => 0.35 + 0.22 * Math.sin(x * 0.35) * Math.cos(z * 0.4);
field.fillFromHeight(height);

// mordida da concha: tigela com fração (é o corte parcial de verdade)
const biteX = 2.4;
const biteZ = -1.6;
const biteY = height(biteX, biteZ) + 0.12;
const biteR = 1.5;
for (let cz = 0; cz < field.nz; cz++) {
  for (let cy = 0; cy < field.ny; cy++) {
    for (let cx = 0; cx < field.nx; cx++) {
      const index = field.cellIndex(cx, cy, cz);
      const fill = field.fill[index];
      if (fill === 0) continue;
      const dx = field.cellCenterX(cx) - biteX;
      const dy = field.cellCenterY(cy) - biteY;
      const dz = field.cellCenterZ(cz) - biteZ;
      const d = Math.hypot(dx, dy, dz);
      if (d > biteR) continue;
      const coverage = Math.min(1, Math.max(0, (biteR - d) / (SOIL_CONFIG.cellSize * 1.4)));
      field.fill[index] = Math.round(fill * (1 - coverage));
    }
  }
}

const mesher = new SoilMesher(field);
const positions: number[] = [];
const normals: number[] = [];
const colors: number[] = [];
const uvs: number[] = [];
const indices: number[] = [];
const all = { p: [] as number[], n: [] as number[], i: [] as number[] };
for (let c = 0; c < field.chunkCount; c++) {
  positions.length = 0;
  normals.length = 0;
  colors.length = 0;
  uvs.length = 0;
  indices.length = 0;
  if (!mesher.build(c, { positions, normals, colors, uvs, indices })) continue;
  const base = all.p.length / 3;
  for (let i = 0; i < positions.length; i++) all.p.push(positions[i]);
  for (let i = 0; i < normals.length; i++) all.n.push(normals[i]);
  for (let i = 0; i < indices.length; i++) all.i.push(indices[i] + base);
}

const SS = 1;
const W = 900 * SS;
const H = 560 * SS;
const color = new Uint8Array(W * H * 3);
const depth = new Float32Array(W * H).fill(Infinity);
const worldX = new Float32Array(W * H);
const worldZ = new Float32Array(W * H);

const TOP = process.env.TOP === '1';
const eye = TOP ? [-3, 13, 3.0001] : [11, 7.5, 11];
const target = TOP ? [-3, 0.2, 3] : [1.2, 0.2, -0.6];
const fov = (42 * Math.PI) / 180;
const sub = (a: number[], b: number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: number[], b: number[]): number[] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: number[]): number[] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const fwd = norm(sub(target, eye));
const upHint = TOP ? [0, 0, 1] : [0, 1, 0];
const right = norm(cross(fwd, upHint));
const camUp = cross(right, fwd);
const project = (p: number[]): [number, number, number] => {
  const d = sub(p, eye);
  const cx = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
  const cy = d[0] * camUp[0] + d[1] * camUp[1] + d[2] * camUp[2];
  const cz = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
  const f = 1 / Math.tan(fov / 2);
  const sx = (cx / Math.max(1e-6, cz)) * f;
  const sy = (cy / Math.max(1e-6, cz)) * f;
  return [sx * (H / 2) * (W / H) / (W / H) + W / 2, H / 2 - sy * (H / 2), cz];
};

const light = norm([0.42, 0.86, 0.3]);
for (let y = 0; y < H; y++) {
  const k = y / H;
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    color[o] = Math.round(176 * (1 - k) + 214 * k);
    color[o + 1] = Math.round(198 * (1 - k) + 220 * k);
    color[o + 2] = Math.round(214 * (1 - k) + 222 * k);
  }
}

const gaps = new Set<number>();
const N = all.i.length / 3;
for (let t = 0; t < N; t++) {
  const ia = all.i[t * 3] * 3;
  const ib = all.i[t * 3 + 1] * 3;
  const ic = all.i[t * 3 + 2] * 3;
  const pa = [all.p[ia], all.p[ia + 1], all.p[ia + 2]];
  const pb = [all.p[ib], all.p[ib + 1], all.p[ib + 2]];
  const pc = [all.p[ic], all.p[ic + 1], all.p[ic + 2]];
  const a = project(pa);
  const b = project(pb);
  const c = project(pc);
  if (a[2] <= 0.05 || b[2] <= 0.05 || c[2] <= 0.05) continue;

  const n = norm(cross(sub(pb, pa), sub(pc, pa)));
  const lambert = Math.abs(n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
  const top = Math.max(0, Math.min(1, (n[1] + 0.2) / 1.2));
  const shade = 0.38 + 0.72 * lambert;
  const o = [(104 + 46 * top) * shade + 22, (78 + 40 * top) * shade + 20, (54 + 28 * top) * shade + 18];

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
      worldX[di] = w0 * pa[0] + w1 * pb[0] + w2 * pc[0];
      worldZ[di] = w0 * pa[2] + w1 * pb[2] + w2 * pc[2];
      const off = di * 3;
      color[off] = Math.max(0, Math.min(255, Math.round(o[0])));
      color[off + 1] = Math.max(0, Math.min(255, Math.round(o[1])));
      color[off + 2] = Math.max(0, Math.min(255, Math.round(o[2])));
    }
  }
}

// conta pixel de céu cercado por terreno (fresta) para ter número, não só olho
let holes = 0;
for (let y = 2; y < H - 2; y++) {
  for (let x = 2; x < W - 2; x++) {
    if (depth[y * W + x] !== Infinity) continue;
    const around = [
      depth[y * W + x - 1],
      depth[y * W + x + 1],
      depth[(y - 1) * W + x],
      depth[(y + 1) * W + x],
    ];
    if (around.every((d) => d !== Infinity)) {
      holes++;
      gaps.add(y * W + x);
    }
  }
}
console.log(`frestas (pixel de céu cercado de terreno): ${holes}`);
{
  const span = SOIL_CONFIG.cellSize * SOIL_CONFIG.chunkCells;
  const hist = new Map<string, number>();
  for (const di of gaps) {
    const x = worldX[di - 1];
    const z = worldZ[di - 1];
    const rx = Math.abs(((x % span) + span) % span);
    const rz = Math.abs(((z % span) + span) % span);
    const key = `x${Math.min(rx, span - rx).toFixed(2)} z${Math.min(rz, span - rz).toFixed(2)}`;
    hist.set(key, (hist.get(key) ?? 0) + 1);
  }
  let onSeam = 0;
  for (const [key, n] of hist) {
    const mx = Number(key.slice(1).split(' ')[0]);
    const mz = Number(key.split('z')[1]);
    if (mx < 0.05 || mz < 0.05) onSeam += n;
  }
  console.log(`  frestas com vizinho sobre a emenda do chunk: ${onSeam} de ${holes}`);
  const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  console.log('  amostra ' + JSON.stringify(top));
}

{
  const row = Math.floor(H * 0.45);
  const holes: string[] = [];
  for (let x = 1; x < W - 1; x++) {
    const di = row * W + x;
    if (depth[di] !== Infinity) continue;
    const left = di - 1;
    const right = di + 1;
    if (depth[left] === Infinity && depth[right] === Infinity) continue;
    holes.push(`px${x} esq(${worldX[left].toFixed(2)},${worldZ[left].toFixed(2)}) dir(${depth[right] === Infinity ? 'céu' : `${worldX[right].toFixed(2)},${worldZ[right].toFixed(2)}`})`);
  }
  console.log(`  linha ${row}: ${holes.length} frestas → ${holes.slice(0, 8).join(' | ')}`);
}

const raw = Buffer.alloc((W * 4 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  for (let x = 0; x < W; x++) {
    const s = (y * W + x) * 3;
    const d = y * (W * 4 + 1) + 1 + x * 4;
    raw[d] = color[s];
    raw[d + 1] = color[s + 1];
    raw[d + 2] = color[s + 2];
    raw[d + 3] = 255;
  }
}
const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c >>> 0;
}
const crc32 = (buf: Buffer): number => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 6;
writeFileSync(
  '.tmp/terra.png',
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log(`triângulos ${N} · imagem .tmp/terra.png (${W}×${H})`);
