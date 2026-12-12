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
import { readFileSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { SoilField } from '../src/world/soilField';
import { SoilMesher } from '../src/world/soilMesh';
import { SOIL_CONFIG } from '../src/config/terra';
import { createSoilTextures } from '../src/render/soilTexture';

const makeField = (areaSize: number, depthCells = SOIL_CONFIG.depthCells): SoilField =>
  new SoilField({
    areaSize,
    cellSize: SOIL_CONFIG.cellSize,
    depthCells,
    originY: SOIL_CONFIG.originY,
  });
let field = makeField(40);
// `MONTE=1` renderiza o monte despejado exportado pelo `bench:terra`
// (superfície real do campo depois de 2 m³ de terra cair).
let height = (x: number, z: number): number => 0.35 + 0.22 * Math.sin(x * 0.35) * Math.cos(z * 0.4);
const MONTE = process.env.MONTE === '1';
// `MONTE=1`: usa o **campo de preenchimento** exportado pelo `bench:terra`
// (recorte de 12 × 12 m em volta do monte). A altura quantizada em voxels não
// serve: ela inventa buraco onde a célula do topo está só parcialmente cheia.
const monteField = (() => {
  if (!MONTE) return null;
  try {
    const raw = JSON.parse(readFileSync('.tmp/monte-field.json', 'utf8')) as {
      cells: number;
      ny: number;
      cellSize: number;
      fillBase64: string;
    };
    return { ...raw, bytes: Buffer.from(raw.fillBase64, 'base64') };
  } catch {
    return null;
  }
})();
if (MONTE && monteField) {
  const cells = monteField.cells;
  // Reconstrói o recorte num SoilField novo; a origem (centro) coincide porque
  // os dois campos são alinhados à mesma grade de 0,25 m.
  const crop = new SoilField({
    areaSize: cells * monteField.cellSize,
    cellSize: monteField.cellSize,
    depthCells: monteField.ny,
    originY: SOIL_CONFIG.originY,
  });
  for (let k = 0; k < cells; k++) {
    for (let j = 0; j < monteField.ny; j++) {
      for (let i = 0; i < cells; i++) {
        crop.fill[(k * monteField.ny + j) * cells + i] = Math.round(
          (monteField.bytes[(k * monteField.ny + j) * cells + i] / 255) * 65535,
        );
      }
    }
  }
  // O recorte passa a ser o campo da malha; a origem continua no centro do
  // mundo, então o monte cai no mesmo lugar da câmera.
  field = crop;
} else if (MONTE) {
  // (compatibilidade) sem o campo exportado, cai no preenchimento por altura
  const raw = readFileSync('.tmp/monte-height.json', 'utf8');
  const data = JSON.parse(raw) as { extent: number; steps: number; base: number; grid: number[] };
  const sample = (grid: number[], steps: number, fx: number, fz: number): number => {
    const x = Math.max(0, Math.min(steps, fx * steps));
    const z = Math.max(0, Math.min(steps, fz * steps));
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const x1 = Math.min(steps, x0 + 1);
    const z1 = Math.min(steps, z0 + 1);
    const sx = x - x0;
    const sz = z - z0;
    const a = grid[z0 * (steps + 1) + x0];
    const b = grid[z0 * (steps + 1) + x1];
    const c = grid[z1 * (steps + 1) + x0];
    const d = grid[z1 * (steps + 1) + x1];
    return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
  };
  height = (x: number, z: number): number => {
    const fx = (x + data.extent) / (2 * data.extent);
    const fz = (z + data.extent) / (2 * data.extent);
    if (fx < 0 || fx > 1 || fz < 0 || fz > 1) return 0.35;
    return Math.max(0.02, sample(data.grid, data.steps, fx, fz));
  };
}
// Com o campo exportado, o preenchimento já veio do jogo: não sobrescreve.
if (!(MONTE && monteField)) field.fillFromHeight(height);

// mordida da concha: varre a "caixa da concha" por um arco, como o corte real
// faz com a trajetória dos dentes (corte parcial por célula, não tudo-ou-nada).
const biteX = 2.4;
const biteZ = -1.6;
const biteY = height(biteX, biteZ);
const cutRadius = 0.42;
const cells = SOIL_CONFIG.cellSize;

// caminho dos dentes: desce rente à parede e recolhe para dentro (arco de concha)
const path: number[][] = [];
for (let i = 0; i <= 24; i++) {
  const t = i / 24;
  const angle = -0.55 + t * 1.75; // rad: começa para fora/baixo, recolhe
  path.push([
    biteX + 0.95 * Math.cos(angle) - 0.15,
    biteY + 0.75 - 1.35 * t + 0.25 * Math.sin(angle),
    biteZ + 0.55 - 0.35 * t,
  ]);
}

const distToSegment = (px: number, py: number, pz: number, a: number[], b: number[]): number => {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const apx = px - a[0];
  const apy = py - a[1];
  const apz = pz - a[2];
  const len2 = abx * abx + aby * aby + abz * abz || 1;
  let t = (apx * abx + apy * aby + apz * abz) / len2;
  t = Math.max(0, Math.min(1, t));
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return Math.hypot(dx, dy, dz);
};

for (let cz = 0; cz < field.nz && process.env.MONTE !== '1'; cz++) {
  for (let cy = 0; cy < field.ny; cy++) {
    for (let cx = 0; cx < field.nx; cx++) {
      const index = field.cellIndex(cx, cy, cz);
      const fill = field.fill[index];
      if (fill === 0) continue;
      const px = field.cellCenterX(cx);
      const py = field.cellCenterY(cy);
      const pz = field.cellCenterZ(cz);
      // distância até o tubo varrido (menor distância a qualquer segmento)
      let best = Infinity;
      for (let i = 0; i < path.length - 1; i++) {
        const d = distToSegment(px, py, pz, path[i], path[i + 1]);
        if (d < best) best = d;
      }
      if (best > cutRadius + cells) continue;
      // fração da célula coberta (borda arredondada, como no jogo)
      const coverage = Math.min(1, Math.max(0, (cutRadius + cells * 0.5 - best) / (cells * 1.45)));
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
const all = { p: [] as number[], n: [] as number[], c: [] as number[], i: [] as number[] };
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
  for (let i = 0; i < colors.length; i++) all.c.push(colors[i]);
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
const CLOSE = process.env.CLOSE === '1';
// MONTE: câmera perto do monte despejado — a 11 m de distância um monte de
// 0,5 m some no meio do canteiro e a imagem não mostra nada.
const eye = TOP ? [-3, 13, 3.0001] : CLOSE ? [4.6, 1.9, 1.6] : MONTE ? [2.6, 1.5, 2.4] : [11, 7.5, 11];
const target = TOP ? [-3, 0.2, 3] : CLOSE ? [2.2, 0.15, -1.0] : MONTE ? [0, 0.35, 0] : [1.2, 0.2, -0.6];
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

// ---- textura de terra (a mesma do jogo), amostrada por posição no mundo ----
const soil = createSoilTextures();
const texSize = 256;
const texAlbedo = soil.map.image.data as Uint8Array;
const texNormal = soil.normalMap.image.data as Uint8Array;
const TEX_SCALE = 0.45; // mesma escala de UV do soilMesh
const sample = (data: Uint8Array, u: number, v: number, out: number[]): void => {
  const x = ((Math.floor(u * texSize * 1) % texSize) + texSize) % texSize;
  const y = ((Math.floor(v * texSize * 1) % texSize) + texSize) % texSize;
  const o = (y * texSize + x) * 4;
  out[0] = data[o];
  out[1] = data[o + 1];
  out[2] = data[o + 2];
};
for (let y = 0; y < H; y++) {
  const k = y / H;
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    color[o] = Math.round(176 * (1 - k) + 214 * k);
    color[o + 1] = Math.round(198 * (1 - k) + 220 * k);
    color[o + 2] = Math.round(214 * (1 - k) + 222 * k);
  }
}

const texel = [0, 0, 0];
const texelN = [0, 0, 0];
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
  const top = Math.max(0, Math.min(1, (n[1] + 0.2) / 1.2));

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
      const wx = w0 * pa[0] + w1 * pb[0] + w2 * pc[0];
      const wy = w0 * pa[1] + w1 * pb[1] + w2 * pc[1];
      const wz = w0 * pa[2] + w1 * pb[2] + w2 * pc[2];
      worldX[di] = wx;
      worldZ[di] = wz;
      // UV triplanar pelo eixo dominante da normal (como no jogo)
      const ax = Math.abs(n[0]);
      const ay = Math.abs(n[1]);
      const az = Math.abs(n[2]);
      if (ay >= ax && ay >= az) sample(texAlbedo, wx * TEX_SCALE, wz * TEX_SCALE, texel);
      else if (ax >= az) sample(texAlbedo, wz * TEX_SCALE, wy * TEX_SCALE, texel);
      else sample(texAlbedo, wx * TEX_SCALE, wy * TEX_SCALE, texel);
      if (ay >= ax && ay >= az) sample(texNormal, wx * TEX_SCALE, wz * TEX_SCALE, texelN);
      else if (ax >= az) sample(texNormal, wz * TEX_SCALE, wy * TEX_SCALE, texelN);
      else sample(texNormal, wx * TEX_SCALE, wy * TEX_SCALE, texelN);
      // normal do texel, misturada com a da face
      const tnx = (texelN[0] / 255) * 2 - 1;
      const tny = (texelN[1] / 255) * 2 - 1;
      const tnz = (texelN[2] / 255) * 2 - 1;
      const sx = n[0] + tnx * 0.55;
      const sy = n[1] + tny * 0.55;
      const sz = n[2] + tnz * 0.55;
      const slen = Math.hypot(sx, sy, sz) || 1;
      const lambert = Math.max(0, (sx * light[0] + sy * light[1] + sz * light[2]) / slen);
      const shade = 0.34 + 0.55 * lambert;
      const off = di * 3;
      // cor do vértice interpolada (é o que o jogo multiplica na textura)
      const vcR = w0 * all.c[ia] + w1 * all.c[ib] + w2 * all.c[ic];
      const vcG = w0 * all.c[ia + 1] + w1 * all.c[ib + 1] + w2 * all.c[ic + 1];
      const vcB = w0 * all.c[ia + 2] + w1 * all.c[ib + 2] + w2 * all.c[ic + 2];
      color[off] = Math.min(255, Math.round(texel[0] * vcR * shade * 1.9));
      color[off + 1] = Math.min(255, Math.round(texel[1] * vcG * shade * 1.9));
      color[off + 2] = Math.min(255, Math.round(texel[2] * vcB * shade * 1.9));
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
