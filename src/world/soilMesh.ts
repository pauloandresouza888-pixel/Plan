/**
 * Malha **suave** da terra (surface nets) a partir das frações de preenchimento.
 *
 * O desenho antigo era um cubo por célula sólida: daí a cara de Minecraft — cada
 * degrau de 0,25 m aparecia como bloco e o buraco da concha saía em escada.
 * Aqui a superfície é a isosuperfície de 50 % de preenchimento: um vértice por
 * célula que cruza a superfície, na média dos cruzamentos de aresta, e normais
 * suaves (gradiente do campo). Degrau de voxel vira rampa; a mordida da concha
 * vira concavidade arredondada.
 *
 * O colisor é o **mesmo** triângulo: o que se vê é o que colide.
 *
 * Convenção de índices (para não duplicar nem deixar buraco entre chunks):
 * - "canto" é o ponto da grade entre células; o canto `g` é tocado pelas
 *   células `g-1` e `g`;
 * - "célula dupla" (onde nasce o vértice) `i` cobre os cantos `i..i+1`;
 * - cada quad é emitido pela aresta de canto `i..i+1` com `i` dentro do chunk,
 *   usando as células duplas `i-1..i`, que sempre existem por causa da folga.
 */
import * as THREE from 'three';
import type { SoilField } from './soilField';
import { COLORS } from '../render/palette';
import { SOIL_CONFIG } from '../config/terra';

/** Cantos do cubo: bit 0 = x, bit 1 = y, bit 2 = z. */
const CORNER_X = [0, 1, 0, 1, 0, 1, 0, 1];
const CORNER_Y = [0, 0, 1, 1, 0, 0, 1, 1];
const CORNER_Z = [0, 0, 0, 0, 1, 1, 1, 1];

/** As 12 arestas do cubo, em pares de cantos. */
const EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const ISO = 0.5;

/** Índice do canto para ler o valor já carregado (evita array dinâmico). */
const CORNER_VAL = [0, 1, 2, 3, 4, 5, 6, 7];

/** Ruído barato e determinístico (mesmo valor em qualquer máquina). */
function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Ruído de valor trilinear, para variar cor e sombreamento. */
function valueNoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const tz = smooth(z - zi);
  const c000 = hash3(xi, yi, zi);
  const c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi);
  const c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1);
  const c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1);
  const c111 = hash3(xi + 1, yi + 1, zi + 1);
  const x00 = c000 + (c100 - c000) * tx;
  const x10 = c010 + (c110 - c010) * tx;
  const x01 = c001 + (c101 - c001) * tx;
  const x11 = c011 + (c111 - c011) * tx;
  const y0 = x00 + (x10 - x00) * ty;
  const y1 = x01 + (x11 - x01) * ty;
  return y0 + (y1 - y0) * tz;
}

export interface SoilMeshBuffers {
  positions: number[];
  normals: number[];
  colors: number[];
  uvs: number[];
  indices: number[];
}

/**
 * Folga em células em volta do chunk (cantos e células duplas).
 *
 * Precisa cobrir **duas** células além da última do chunk: o vértice da célula
 * de anel usa o canto seguinte, e esse canto usa uma célula que ainda está fora
 * do chunk. Com folga 2 ela era lida como vazia e o chunk calculava a borda
 * diferente do vizinho — daí o degrau de ~3 cm visível na linha da emenda.
 */
const PAD = 3;

export class SoilMesher {
  /** Preenchimento por célula, com folga (0 fora do mapa). */
  private cellFill = new Float32Array(0);
  /** Campo nos cantos (média das 8 células em volta). */
  private samples = new Float32Array(0);
  private cellVertex = new Int32Array(0);
  private vertX = new Float32Array(0);
  private vertY = new Float32Array(0);
  private vertZ = new Float32Array(0);
  private slots = new Int32Array(0);
  /** 1 = vértice na fronteira do chunk (não relaxa nem desloca). */
  private seamMask = new Uint8Array(0);

  private nx = 0;
  private ny = 0;
  private nz = 0;
  private sx = 0;
  private sy = 0;
  private sz = 0;
  private cellsY = 0;
  private cellsZ = 0;
  private cellsX = 0;

  private readonly grassR = new THREE.Color(COLORS.grass).r;
  private readonly grassG = new THREE.Color(COLORS.grass).g;
  private readonly grassB = new THREE.Color(COLORS.grass).b;
  private readonly grassDarkR = new THREE.Color(COLORS.grassDark).r;
  private readonly grassDarkG = new THREE.Color(COLORS.grassDark).g;
  private readonly grassDarkB = new THREE.Color(COLORS.grassDark).b;
  private readonly dirtR = new THREE.Color(COLORS.dirt).r;
  private readonly dirtG = new THREE.Color(COLORS.dirt).g;
  private readonly dirtB = new THREE.Color(COLORS.dirt).b;
  private readonly dirtDarkR = new THREE.Color(0x71503a).r;
  private readonly dirtDarkG = new THREE.Color(0x71503a).g;
  private readonly dirtDarkB = new THREE.Color(0x71503a).b;
  private readonly topR = new THREE.Color(0xac8563).r;
  private readonly topG = new THREE.Color(0xac8563).g;
  private readonly topB = new THREE.Color(0xac8563).b;
  private readonly topDarkR = new THREE.Color(0x8d6a48).r;
  private readonly topDarkG = new THREE.Color(0x8d6a48).g;
  private readonly topDarkB = new THREE.Color(0x8d6a48).b;

  constructor(private readonly field: SoilField) {}

  /** Valor do canto `g` (coordenada de célula relativa ao chunk, -1..nx+1). */
  private corner(gx: number, gy: number, gz: number): number {
    // Índices válidos: gx/gy/gz em -2..nx+1 (o array tem folga PAD dos dois
    // lados), então não há clamp no caminho quente.
    return this.samples[((gz + PAD) * this.sy + (gy + PAD)) * this.sx + (gx + PAD)];
  }

  /** Monta a malha do chunk. Devolve `true` se sobrou geometria. */
  build(index: number, out: SoilMeshBuffers): boolean {
    const field = this.field;
    const b = field.boundsOfChunk(index);
    const cs = field.cellSize;

    const nx = b.x1 - b.x0;
    const ny = b.y1 - b.y0;
    const nz = b.z1 - b.z0;
    const sx = nx + 2 * PAD;
    const sy = ny + 2 * PAD;
    const sz = nz + 2 * PAD;
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.cellsX = nx + 2;
    this.cellsY = ny + 2;
    this.cellsZ = nz + 2;

    const cellCount = sx * sy * sz;
    if (this.cellFill.length < cellCount) this.cellFill = new Float32Array(cellCount);
    if (this.samples.length < cellCount) this.samples = new Float32Array(cellCount);
    const dualCount = (nx + 2) * (ny + 2) * (nz + 2);
    if (this.cellVertex.length < dualCount) this.cellVertex = new Int32Array(dualCount);
    if (this.vertX.length < dualCount) {
      this.vertX = new Float32Array(dualCount);
      this.vertY = new Float32Array(dualCount);
      this.vertZ = new Float32Array(dualCount);
      this.slots = new Int32Array(dualCount);
    }
    const cellFill = this.cellFill;
    const samples = this.samples;
    const cellVertex = this.cellVertex;
    cellVertex.fill(-1, 0, dualCount);
    this.slots.fill(-1, 0, dualCount);

    // ---------- 1. preenchimento por célula (com folga) ----------
    // Convenção única: índice `c` do array ↔ célula/canto em `rel = c - PAD`.
    const fill = field.fill;
    const invMax = 1 / 65535;
    const fx = field.nx;
    const fy = field.ny;
    const fz = field.nz;
    for (let k = 0; k < sz; k++) {
      const gz = b.z0 + k - PAD;
      for (let j = 0; j < sy; j++) {
        const gy = b.y0 + j - PAD;
        const row = (k * sy + j) * sx;
        for (let i = 0; i < sx; i++) {
          const gx = b.x0 + i - PAD;
          let value = 0;
          if (gx >= 0 && gy >= 0 && gz >= 0 && gx < fx && gy < fy && gz < fz) {
            value = fill[(gz * fy + gy) * fx + gx] * invMax;
          }
          cellFill[row + i] = value;
        }
      }
    }

    // ---------- 2. campo nos cantos (média das 8 células em volta) ----------
    // O canto `c` é tocado pelas células `c-1` e `c`: a média é o que
    // transforma a escada de voxels em rampa.
    const rowStride = sx;
    const planeStride = sx * sy;
    for (let k = 0; k < sz; k++) {
      const relZ = k - PAD;
      const plane = k * planeStride;
      const cellZ = b.z0 + relZ;
      for (let j = 0; j < sy; j++) {
        const relY = j - PAD;
        const row = plane + j * rowStride;
        const cellY = b.y0 + relY;
        for (let i = 0; i < sx; i++) {
          // Fora do **campo** é sólido (não gera tampa no chão). Antes o teste
          // era sobre o índice local do chunk, e cada chunk tratava a própria
          // folga como sólida: a superfície de um chunk não batia com a do
          // vizinho e abria fresta de céu a cada 4 m (visto na imagem de
          // bancada). Agora o teste é sobre a célula global.
          const cellX = b.x0 + i - PAD;
          if (cellX < 0 || cellY < 0 || cellZ < 0) {
            samples[row + i] = 1;
            continue;
          }
          const c000 = cellFill[(k - 1) * planeStride + (j - 1) * rowStride + (i - 1)];
          const c100 = cellFill[(k - 1) * planeStride + (j - 1) * rowStride + i];
          const c010 = cellFill[(k - 1) * planeStride + j * rowStride + (i - 1)];
          const c110 = cellFill[(k - 1) * planeStride + j * rowStride + i];
          const c001 = cellFill[k * planeStride + (j - 1) * rowStride + (i - 1)];
          const c101 = cellFill[k * planeStride + (j - 1) * rowStride + i];
          const c011 = cellFill[k * planeStride + j * rowStride + (i - 1)];
          const c111 = cellFill[k * planeStride + j * rowStride + i];
          samples[row + i] = (c000 + c100 + c010 + c110 + c001 + c101 + c011 + c111) * 0.125;
        }
      }
    }

    // ---------- 3. vértice por célula dupla que cruza a superfície ----------
    let vertexCount = 0;
    const vx = this.vertX;
    const vy = this.vertY;
    const vz = this.vertZ;
    const originX = field.cellCenterX(b.x0) - cs / 2;
    const originY = field.cellCenterY(b.y0) - cs / 2;
    const originZ = field.cellCenterZ(b.z0) - cs / 2;
    const syS = sy;
    const szS = sy * sx;

    for (let k = -1; k <= nz; k++) {
      for (let j = -1; j <= ny; j++) {
        for (let i = -1; i <= nx; i++) {
          // Cantos na ordem de bits: 0=(0,0,0), 1=(1,0,0), 2=(0,1,0), 3=(1,1,0),
          // 4=(0,0,1), 5=(1,0,1), 6=(0,1,1), 7=(1,1,1).
          const base = ((k + PAD) * syS + (j + PAD)) * sx + (i + PAD);
          const v0 = samples[base];
          const v1 = samples[base + 1];
          const v2 = samples[base + syS];
          const v3 = samples[base + syS + 1];
          const v4 = samples[base + szS];
          const v5 = samples[base + szS + 1];
          const v6 = samples[base + szS + syS];
          const v7 = samples[base + szS + syS + 1];
          const mask =
            (v0 >= ISO ? 1 : 0) | (v1 >= ISO ? 2 : 0) | (v2 >= ISO ? 4 : 0) | (v3 >= ISO ? 8 : 0) |
            (v4 >= ISO ? 16 : 0) | (v5 >= ISO ? 32 : 0) | (v6 >= ISO ? 64 : 0) | (v7 >= ISO ? 128 : 0);
          if (mask === 0 || mask === 255) continue;

          // Arestas desenroladas (as 12 do cubo). O laço genérico custava
          // caro: são ~8 mil células por chunk e 100 mil arestas.
          let px = 0;
          let py = 0;
          let pz = 0;
          let n = 0;
          let t: number;
          const i0 = v0 >= ISO;
          const i1 = v1 >= ISO;
          const i2 = v2 >= ISO;
          const i3 = v3 >= ISO;
          const i4 = v4 >= ISO;
          const i5 = v5 >= ISO;
          const i6 = v6 >= ISO;
          const i7 = v7 >= ISO;
          // arestas em x
          if (i0 !== i1) { t = (ISO - v0) / (v1 - v0); px += t; n++; }
          if (i2 !== i3) { t = (ISO - v2) / (v3 - v2); px += t; py += 1; n++; }
          if (i4 !== i5) { t = (ISO - v4) / (v5 - v4); px += t; pz += 1; n++; }
          if (i6 !== i7) { t = (ISO - v6) / (v7 - v6); px += t; py += 1; pz += 1; n++; }
          // arestas em y
          if (i0 !== i2) { t = (ISO - v0) / (v2 - v0); py += t; n++; }
          if (i1 !== i3) { t = (ISO - v1) / (v3 - v1); px += 1; py += t; n++; }
          if (i4 !== i6) { t = (ISO - v4) / (v6 - v4); py += t; pz += 1; n++; }
          if (i5 !== i7) { t = (ISO - v5) / (v7 - v5); px += 1; py += t; pz += 1; n++; }
          // arestas em z
          if (i0 !== i4) { t = (ISO - v0) / (v4 - v0); pz += t; n++; }
          if (i1 !== i5) { t = (ISO - v1) / (v5 - v1); px += 1; pz += t; n++; }
          if (i2 !== i6) { t = (ISO - v2) / (v6 - v2); py += 1; pz += t; n++; }
          if (i3 !== i7) { t = (ISO - v3) / (v7 - v3); px += 1; py += 1; pz += t; n++; }
          if (n === 0) continue;
          const cell = ((k + 1) * this.cellsY + (j + 1)) * this.cellsX + (i + 1);
          cellVertex[cell] = vertexCount;
          // O vértice fica **dentro** da célula, nunca no canto: dois vértices
          // vizinhos que caíam no mesmo canto (pico de um voxel no topo do
          // monte) coincidiam, o quad virava triângulo de área zero, era
          // descartado, e sobrava um buraco de céu no meio do monte (visto na
          // bancada de imagem). A folga de 6 % da célula (1,5 cm) é invisível e
          // garante vértices distintos.
          const fxv = Math.min(0.94, Math.max(0.06, px / n));
          const fyv = Math.min(0.94, Math.max(0.06, py / n));
          const fzv = Math.min(0.94, Math.max(0.06, pz / n));
          vx[vertexCount] = originX + (i + fxv) * cs;
          vy[vertexCount] = originY + (j + fyv) * cs;
          vz[vertexCount] = originZ + (k + fzv) * cs;
          vertexCount++;
        }
      }
    }
    if (vertexCount === 0) return false;

    const positions = out.positions;
    const normals = out.normals;
    const colors = out.colors;
    const uvs = out.uvs;
    const indices = out.indices;
    const slots = this.slots;
    let emitted = 0;
    const topY = field.topY;

    const emit = (vertex: number, gx: number, gy: number, gz: number): number => {
      const existing = slots[vertex];
      if (existing >= 0) return existing;
      const slot = emitted++;
      slots[vertex] = slot;
      const bx = vx[vertex];
      const by = vy[vertex];
      const bz = vz[vertex];

      let nX = -(this.corner(gx + 1, gy, gz) - this.corner(gx - 1, gy, gz));
      let nY = -(this.corner(gx, gy + 1, gz) - this.corner(gx, gy - 1, gz));
      let nZ = -(this.corner(gx, gy, gz + 1) - this.corner(gx, gy, gz - 1));
      const len = Math.sqrt(nX * nX + nY * nY + nZ * nZ) || 1;
      nX /= len;
      nY /= len;
      nZ /= len;

      positions.push(bx, by, bz);
      normals.push(nX, nY, nZ);

      // Cor chapada por face + variação barata: o grão fino vem da textura.
      const patch = hash3(bx * 2 | 0, by * 2 | 0, bz * 2 | 0);
      let r: number;
      let g: number;
      let bcol: number;
      if (nY > 0.55) {
        // Terra batida, não grama: a área escavável é o pátio de obra (a grama
        // fica no anel de terreno em volta). O topo é o tom mais seco/claro.
        const t = patch * 0.75;
        r = this.topR + (this.topDarkR - this.topR) * t;
        g = this.topG + (this.topDarkG - this.topG) * t;
        bcol = this.topB + (this.topDarkB - this.topB) * t;
      } else {
        const depth = Math.min(1, Math.max(0, (topY - by) / 3.5));
        const t = depth * 0.65 + patch * 0.2;
        r = this.dirtR + (this.dirtDarkR - this.dirtR) * t;
        g = this.dirtG + (this.dirtDarkG - this.dirtG) * t;
        bcol = this.dirtB + (this.dirtDarkB - this.dirtB) * t;
      }
      // Marca de esteira: a célula compactada fica mais escura e mais "lisa"
      // (é o que se vê no pátio da foto, a faixa escura por onde a máquina anda).
      const compacted = this.field.compactionAt(
        this.field.cellFromWorldX(bx),
        this.field.cellFromWorldY(by),
        this.field.cellFromWorldZ(bz),
      );
      const shade = (0.9 + patch * 0.18) * (1 - compacted / 255 * 0.22);
      colors.push(r * shade, g * shade, bcol * shade);

      // Repetição de ~2,2 m no mundo: mais perto disso o padrão de torrão
      // repete na cara (visto na bancada); mais longe, o grão some.
      const s = 0.45;
      const aX = nX < 0 ? -nX : nX;
      const aY = nY < 0 ? -nY : nY;
      const aZ = nZ < 0 ? -nZ : nZ;
      if (aY >= aX && aY >= aZ) {
        uvs.push(bx * s, bz * s);
      } else if (aX >= aZ) {
        uvs.push(bz * s, by * s);
      } else {
        uvs.push(bx * s, by * s);
      }
      return slot;
    };

    const cellAt = (i: number, j: number, k: number): number =>
      cellVertex[((k + 1) * this.cellsY + (j + 1)) * this.cellsX + (i + 1)];

    const quad = (a: number, c: number, d: number, e: number, ai: number, aj: number, ak: number, ci: number, cj: number, ck: number, di: number, dj: number, dk: number, ei: number, ej: number, ek: number): void => {
      if (a < 0 || c < 0 || d < 0 || e < 0) return;
      const sa = emit(a, ai, aj, ak);
      const sc = emit(c, ci, cj, ck);
      const sd = emit(d, di, dj, dk);
      const se = emit(e, ei, ej, ek);

      const ax = vx[a];
      const ay = vy[a];
      const az = vz[a];
      const ux = vx[c] - ax;
      const uy = vy[c] - ay;
      const uz = vz[c] - az;
      const wx = vx[d] - ax;
      const wy = vy[d] - ay;
      const wz = vz[d] - az;
      const nx = uy * wz - uz * wy;
      const ny = uz * wx - ux * wz;
      const nz = ux * wy - uy * wx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) return;
      if (normals[sa * 3] * nx + normals[sa * 3 + 1] * ny + normals[sa * 3 + 2] * nz < 0) {
        indices.push(sc, sa, sd, se, sd, sa);
      } else {
        indices.push(sa, sc, sd, sa, sd, se);
      }
    };

    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const c0 = this.corner(i, j, k) >= ISO;
          const cx = this.corner(i + 1, j, k) >= ISO;
          const cy = this.corner(i, j + 1, k) >= ISO;
          const cz = this.corner(i, j, k + 1) >= ISO;
          if (c0 === cx && c0 === cy && c0 === cz) continue;

          if (c0 !== cx) {
            quad(cellAt(i, j - 1, k - 1), cellAt(i, j, k - 1), cellAt(i, j, k), cellAt(i, j - 1, k),
              i, j - 1, k - 1, i, j, k - 1, i, j, k, i, j - 1, k);
          }
          if (c0 !== cy) {
            quad(cellAt(i, j, k - 1), cellAt(i, j, k), cellAt(i - 1, j, k), cellAt(i - 1, j, k - 1),
              i, j, k - 1, i, j, k, i - 1, j, k, i - 1, j, k - 1);
          }
          if (c0 !== cz) {
            quad(cellAt(i, j - 1, k), cellAt(i, j, k), cellAt(i - 1, j, k), cellAt(i - 1, j - 1, k),
              i, j - 1, k, i, j, k, i - 1, j, k, i - 1, j - 1, k);
          }
        }
      }
    }

    if (indices.length === 0) return false;

    // ---------- 5. irregularidade ----------
    // Sem média entre vizinhos: ela depende dos vizinhos **do chunk**, e na
    // fronteira cada chunk relaxa com uma vizinhança diferente. Medido na
    // bancada: fresta de céu de até 0,15 m a cada 4 m — e, congelando a borda
    // para compensar, um vinco visível na mesma linha. Quem tira o degrau é a
    // interpolação do surface nets (o canto é a média das 8 células), não a
    // média entre vértices.

    // Irregularidade: desloca ao longo da normal com ruído de baixa frequência
    // (até ±4 cm). Sem isso a isosuperfície parece massa de modelar. Entra no
    // colisor também, porque é o mesmo vértice.
    if (this.seamMask.length < emitted) this.seamMask = new Uint8Array(emitted);
    const seamMask = this.seamMask;
    const seamSpan = SOIL_CONFIG.cellSize * field.chunkCells;
    for (let v = 0; v < emitted; v++) {
      seamMask[v] =
        this.onChunkSeam(positions, v, field.originX, field.originY, field.originZ, seamSpan) ? 1 : 0;
    }
    for (let v = 0; v < emitted; v++) {
      if (seamMask[v]) continue;
      const o = v * 3;
      const bump = (valueNoise(positions[o] * 1.7, positions[o + 1] * 1.7, positions[o + 2] * 1.7) - 0.5) * 0.08;
      positions[o] += normals[o] * bump;
      positions[o + 1] += normals[o + 1] * bump;
      positions[o + 2] += normals[o + 2] * bump;
    }

    return true;
  }

  /** Vértice sobre a face de um chunk (coordenada múltipla do tamanho do chunk). */
  private onChunkSeam(
    positions: number[],
    v: number,
    originX: number,
    originY: number,
    originZ: number,
    span: number,
  ): boolean {
    const o = v * 3;
    // A faixa tem de cobrir a **célula da borda** inteira: o vértice do anel é
    // interpolado e cai a até meia célula da emenda (medido: 0,13 m). Com
    // 0,125 m de tolerância ele relaxava de um lado só e abria fresta.
    const half = SOIL_CONFIG.cellSize * 1.1;
    const check = (value: number, origin: number): boolean => {
      const t = (value - origin) / span;
      return Math.abs(t - Math.round(t)) * span < half;
    };
    return check(positions[o], originX) || check(positions[o + 1], originY) || check(positions[o + 2], originZ);
  }
}
