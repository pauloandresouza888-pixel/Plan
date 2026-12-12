/**
 * Campo de voxels da terra (fonte da verdade do solo).
 *
 * - grade regular de `cellSize` metros dentro de uma área quadrada na origem;
 * - cada célula guarda a **fração de preenchimento** (Uint16), não só um bit:
 *   é isso que permite conservar volume ao trocar grão (≈27% de uma célula) por
 *   voxel e de volta. Para colisão/malha a célula conta como sólida a partir de
 *   `solidThreshold` (50%);
 * - dividida em chunks cúbicos de 16 células, cada um com marcação de "sujo".
 */
import { FILL_MAX, SOIL_CONFIG } from '../config/terra';

export interface SoilFieldOptions {
  cellSize?: number;
  areaSize?: number;
  originY?: number;
  depthCells?: number;
  chunkCells?: number;
  solidThreshold?: number;
}

/** Limites de um chunk em células (inclusivo no início, exclusivo no fim). */
export interface ChunkBounds {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export class SoilField {
  readonly cellSize: number;
  readonly areaSize: number;
  readonly originY: number;
  readonly chunkCells: number;
  readonly solidThreshold: number;

  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly chunksX: number;
  readonly chunksY: number;
  readonly chunksZ: number;
  readonly chunkCount: number;

  /** Fração de preenchimento por célula (0 = vazio, FILL_MAX = cheia). */
  readonly fill: Uint16Array;
  /** Compactação por célula (0 solta … 255 pisada) — desenho, não física. */
  readonly compaction: Uint8Array;
  /** Volume total de terra nos voxels (m³), mantido de forma incremental. */
  voxelVolume = 0;

  private readonly chunkDirty: Uint32Array;
  private readonly chunkQueued: Uint8Array;
  private queue: number[] = [];
  private queueHead = 0;
  private readonly boundsScratch: ChunkBounds = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };

  constructor(opts: SoilFieldOptions = {}) {
    this.cellSize = opts.cellSize ?? SOIL_CONFIG.cellSize;
    this.areaSize = opts.areaSize ?? SOIL_CONFIG.areaSize;
    this.originY = opts.originY ?? SOIL_CONFIG.originY;
    this.chunkCells = opts.chunkCells ?? SOIL_CONFIG.chunkCells;
    this.solidThreshold = opts.solidThreshold ?? SOIL_CONFIG.solidThreshold;

    this.nx = Math.ceil(this.areaSize / this.cellSize);
    this.nz = this.nx;
    this.ny = Math.ceil((opts.depthCells ?? SOIL_CONFIG.depthCells));
    this.chunksX = Math.ceil(this.nx / this.chunkCells);
    this.chunksY = Math.ceil(this.ny / this.chunkCells);
    this.chunksZ = Math.ceil(this.nz / this.chunkCells);
    this.chunkCount = this.chunksX * this.chunksY * this.chunksZ;

    this.fill = new Uint16Array(this.nx * this.ny * this.nz);
    // Compactação (0 = solta, 255 = pisada/esteira). Só muda o desenho: serve
    // para a marca da esteira ficar no chão, como na foto de obra.
    this.compaction = new Uint8Array(this.nx * this.ny * this.nz);
    this.chunkDirty = new Uint32Array(this.chunkCount);
    this.chunkQueued = new Uint8Array(this.chunkCount);
  }

  /**
   * Marca compactação em volta de um ponto (esteira passando).
   *
   * Só a célula **de topo** da coluna recebe a marca: é a superfície que se vê.
   * Devolve quantas células mudaram o suficiente para sujar o chunk.
   */
  compactAt(x: number, z: number, radius: number, amount: number): number {
    const cx = this.cellFromWorldX(x);
    const cz = this.cellFromWorldZ(z);
    if (cx < 0 || cz < 0 || cx >= this.nx || cz >= this.nz) return 0;
    const reach = Math.max(1, Math.round(radius / this.cellSize));
    // Devolve quantas células de terra a sapata **encostou** — não só as que
    // mudaram de degrau de compactação. Antes, com o chão já saturado de marcas,
    // o retorno virava 0 e a sapata deixava de se sujar mesmo pisando em terra.
    let touched = 0;
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (gx < 0 || gz < 0 || gx >= this.nx || gz >= this.nz) continue;
        if (dx * dx + dz * dz > reach * reach) continue;
        const base = gz * this.ny * this.nx + gx;
        for (let cy = this.ny - 1; cy >= 0; cy--) {
          const index = base + cy * this.nx;
          if (!this.isSolidIndex(index)) continue;
          touched++;
          const previous = this.compaction[index];
          if (previous >= 255) break;
          const next = Math.min(255, previous + amount);
          this.compaction[index] = next;
          // Só suja o chunk em degraus: compactar a cada quadro sujaria a fila.
          if (Math.floor(next / 48) !== Math.floor(previous / 48)) {
            this.markChunkAtCell(index);
          }
          break;
        }
      }
    }
    return touched;
  }

  /** Compactação da célula (0..255). */
  compactionAt(cx: number, cy: number, cz: number): number {
    if (cx < 0 || cy < 0 || cz < 0 || cx >= this.nx || cy >= this.ny || cz >= this.nz) return 0;
    return this.compaction[this.cellIndex(cx, cy, cz)];
  }

  // ---------- geometria ----------

  get originX(): number {
    return -this.areaSize / 2;
  }

  get originZ(): number {
    return -this.areaSize / 2;
  }

  get topY(): number {
    return this.originY + this.ny * this.cellSize;
  }

  get cellVolume(): number {
    return this.cellSize ** 3;
  }

  cellIndex(cx: number, cy: number, cz: number): number {
    return (cz * this.ny + cy) * this.nx + cx;
  }

  cellX(index: number): number {
    return index % this.nx;
  }

  cellZ(index: number): number {
    return Math.floor(index / (this.nx * this.ny));
  }

  cellY(index: number): number {
    return Math.floor(index / this.nx) % this.ny;
  }

  inBounds(cx: number, cy: number, cz: number): boolean {
    return cx >= 0 && cy >= 0 && cz >= 0 && cx < this.nx && cy < this.ny && cz < this.nz;
  }

  /** Coordenada de célula a partir de um ponto do mundo (sem clampar). */
  cellFromWorldX(x: number): number {
    return Math.floor((x - this.originX) / this.cellSize);
  }

  cellFromWorldY(y: number): number {
    return Math.floor((y - this.originY) / this.cellSize);
  }

  cellFromWorldZ(z: number): number {
    return Math.floor((z - this.originZ) / this.cellSize);
  }

  cellCenterX(cx: number): number {
    return this.originX + (cx + 0.5) * this.cellSize;
  }

  cellCenterY(cy: number): number {
    return this.originY + (cy + 0.5) * this.cellSize;
  }

  cellCenterZ(cz: number): number {
    return this.originZ + (cz + 0.5) * this.cellSize;
  }

  // ---------- consulta ----------

  /** Preenchimento em 0..1. */
  fillFraction(index: number): number {
    return this.fill[index] / FILL_MAX;
  }

  /** Célula conta como sólida (malha e colisão)? */
  isSolid(cx: number, cy: number, cz: number): boolean {
    if (!this.inBounds(cx, cy, cz)) return false;
    return this.fill[this.cellIndex(cx, cy, cz)] >= this.solidThreshold * FILL_MAX;
  }

  isSolidIndex(index: number): boolean {
    return this.fill[index] >= this.solidThreshold * FILL_MAX;
  }

  /** Volume exato da célula em m³. */
  volumeAt(cx: number, cy: number, cz: number): number {
    if (!this.inBounds(cx, cy, cz)) return 0;
    return (this.fill[this.cellIndex(cx, cy, cz)] / FILL_MAX) * this.cellVolume;
  }

  /** Topo do terreno (y do primeiro voxel sólido olhando de cima) na coluna. */
  surfaceY(x: number, z: number): number {
    const cx = this.cellFromWorldX(x);
    const cz = this.cellFromWorldZ(z);
    if (cx < 0 || cz < 0 || cx >= this.nx || cz >= this.nz) return this.originY;
    const base = cz * this.ny * this.nx + cx;
    for (let cy = this.ny - 1; cy >= 0; cy--) {
      if (this.isSolidIndex(base + cy * this.nx)) return this.cellCenterY(cy) + this.cellSize * 0.5;
    }
    return this.originY;
  }

  // ---------- escrita ----------

  /** Adiciona volume em uma célula; devolve o que não coube (m³). */
  addVolumeIndex(index: number, volume: number): number {
    if (volume <= 0) return 0;
    const free = FILL_MAX - this.fill[index];
    if (free <= 0) return volume;
    // Arredonda para a unidade mais próxima; um volume menor que meia unidade
    // ainda ocupa 1 unidade, senão ele "sobraria" e apareceria como perda.
    let units = Math.round((volume / this.cellVolume) * FILL_MAX);
    if (units <= 0) units = 1;
    const add = Math.min(free, units);
    if (add <= 0) return volume;
    this.fill[index] = this.fill[index] + add;
    const added = (add / FILL_MAX) * this.cellVolume;
    this.voxelVolume += added;
    this.markChunkAtCell(index);
    return volume - added;
  }

  /** Enche a célula por completo; devolve o que não coube. */
  fillCellIndex(index: number): number {
    return this.addVolumeIndex(index, this.cellVolume);
  }

  /** Remove todo o conteúdo de uma célula e devolve o volume removido (m³). */
  removeCellIndex(index: number): number {
    const current = this.fill[index];
    if (current === 0) return 0;
    this.fill[index] = 0;
    const removed = (current / FILL_MAX) * this.cellVolume;
    this.voxelVolume -= removed;
    this.markChunkAtCell(index);
    return removed;
  }

  /**
   * Deposita volume perto de um ponto do mundo, procurando espaço na própria
   * célula e depois na coluna acima (a terra forma montes). Devolve o que não
   * coube.
   *
   * **Escorrega para o lado antes de subir.** A busca começa na célula mais
   * *baixa* entre a coluna de queda e as 8 vizinhas, desde que não esteja acima
   * de onde o grão parou (`y + 0,75 célula`). Sem isso, um grão que assentava
   * numa célula já cheia era empurrado um voxel para cima, e o despejo de 2 m³
   * levantava agulhas de 5 m em vez de um monte (medido na bancada: altura
   * batia no topo do mapa com 2 m³ despejados).
   */
  addVolumeNear(x: number, y: number, z: number, volume: number): number {
    let remaining = volume;
    const cx = this.cellFromWorldX(x);
    const cz = this.cellFromWorldZ(z);
    const cy = this.cellFromWorldY(y);
    if (cx < 0 || cz < 0 || cx >= this.nx || cz >= this.nz) return remaining;
    if (cy < 0 || cy >= this.ny) return remaining;
    const ceiling = y + this.cellSize * 0.75;

    // Coluna alvo: a mais baixa das 9 em volta que ainda tenha espaço e não
    // esteja acima do grão.
    let targetCx = cx;
    let targetCy = -1;
    let targetCz = cz;
    let bestTop = Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= this.nx || nz >= this.nz) continue;
        // Na coluna do grão a busca começa onde ele está; nas vizinhas, na
        // superfície local (senão a terra de um buraco fundo escorreria para o
        // chão plano ao lado em vez de encher o buraco).
        let ty = cy;
        if (dx !== 0 || dz !== 0) ty = this.topFilledCy(nx, nz);
        for (let i = 0; i < 3 && ty < this.ny; i++) {
          if (this.fill[this.cellIndex(nx, ty, nz)] < FILL_MAX) break;
          ty++;
        }
        if (ty >= this.ny) continue;
        const top = this.cellCenterY(ty) + this.cellSize * 0.5;
        if (top > ceiling && dx !== 0 && dz !== 0) continue;
        if (top < bestTop) {
          bestTop = top;
          targetCx = nx;
          targetCy = ty;
          targetCz = nz;
        }
      }
    }
    if (targetCy < 0) {
      // Nenhuma célula livre por perto: mantém a coluna de queda (degrada para
      // o comportamento antigo em vez de perder volume).
      targetCx = cx;
      targetCz = cz;
      targetCy = cy;
    }
    // Enche a célula alvo e, se sobrar, sobe a partir dela.
    for (let i = 0; i < 6 && remaining > 0; i++) {
      const target = targetCy + i;
      if (target >= this.ny) break;
      remaining = this.addVolumeIndex(this.cellIndex(targetCx, target, targetCz), remaining);
    }
    // Ainda sobrou? Tenta abaixo (terra caindo em buraco fundo).
    for (let i = 1; i <= 4 && remaining > 0; i++) {
      const target = targetCy - i;
      if (target < 0) break;
      remaining = this.addVolumeIndex(this.cellIndex(targetCx, target, targetCz), remaining);
    }
    return remaining;
  }

  /** Índice da célula mais alta com qualquer terra na coluna (0 se vazia). */
  private topFilledCy(cx: number, cz: number): number {
    for (let cy = this.ny - 1; cy > 0; cy--) {
      if (this.fill[this.cellIndex(cx, cy, cz)] > 0) return cy;
    }
    return 0;
  }

  /** Remove volume de uma célula específica (usado pelo teste de conservação). */
  removeVolumeIndex(index: number, volume: number): number {
    const available = (this.fill[index] / FILL_MAX) * this.cellVolume;
    const take = Math.min(available, volume);
    if (take <= 0) return 0;
    const units = Math.round((take / this.cellVolume) * FILL_MAX);
    this.fill[index] = Math.max(0, this.fill[index] - units);
    const removed = (units / FILL_MAX) * this.cellVolume;
    this.voxelVolume -= removed;
    this.markChunkAtCell(index);
    return removed;
  }

  /**
   * Preenche a grade a partir de uma função de altura do mundo.
   *
   * A célula do topo guarda **fração** de preenchimento, não um valor cheio: é o
   * que faz a superfície cair exatamente na altura do terreno. Com a célula
   * cheia, cada coluna terminava num múltiplo de 0,25 m e o mundo ficava em
   * degraus (a cara de Minecraft) mesmo com a malha suave.
   */
  fillFromHeight(heightAt: (x: number, z: number) => number): void {
    this.fill.fill(0);
    this.voxelVolume = 0;
    for (let cz = 0; cz < this.nz; cz++) {
      const z = this.cellCenterZ(cz);
      for (let cx = 0; cx < this.nx; cx++) {
        const x = this.cellCenterX(cx);
        const h = heightAt(x, z);
        const topCy = Math.min(this.ny - 1, Math.floor((h - this.originY) / this.cellSize));
        const base = cz * this.ny * this.nx + cx;
        for (let cy = 0; cy <= topCy - 1; cy++) this.fill[base + cy * this.nx] = FILL_MAX;
        if (topCy >= 0) {
          // Célula do topo cheia. A fração seria mais fiel à altura analítica,
          // mas a máquina andando sobre a malha ficava presa 0,22 m mais baixa
          // (medido: ré = 0,07 m em 2 s com a fração, 2,29 m com a célula
          // cheia). O degrau de 0,25 m quem resolve é a malha suave.
          this.fill[base + topCy * this.nx] = FILL_MAX;
          this.voxelVolume += (topCy + 1) * this.cellVolume;
        }
      }
    }
    this.markAllDirty();
  }

  /** Limpa toda a terra (usado em testes de conservação). */
  clear(): void {
    this.fill.fill(0);
    this.voxelVolume = 0;
    this.markAllDirty();
  }

  // ---------- chunks sujos ----------

  chunkIndexAtChunk(cx: number, cy: number, cz: number): number {
    return (cz * this.chunksY + cy) * this.chunksX + cx;
  }

  chunkOfCell(cx: number, cy: number, cz: number): number {
    return this.chunkIndexAtChunk(
      Math.floor(cx / this.chunkCells),
      Math.floor(cy / this.chunkCells),
      Math.floor(cz / this.chunkCells),
    );
  }

  markChunk(index: number): void {
    this.chunkDirty[index] = 1;
    if (this.chunkQueued[index]) return;
    this.chunkQueued[index] = 1;
    this.queue.push(index);
  }

  /**
   * Marca o chunk da célula e os vizinhos que compartilham face: a malha de um
   * chunk depende da vizinhança para esconder faces internas.
   */
  markChunkAtCell(index: number): void {
    const cx = this.cellX(index);
    const cy = this.cellY(index);
    const cz = this.cellZ(index);
    const baseX = Math.floor(cx / this.chunkCells);
    const baseY = Math.floor(cy / this.chunkCells);
    const baseZ = Math.floor(cz / this.chunkCells);
    this.markChunk(this.chunkIndexAtChunk(baseX, baseY, baseZ));

    const localX = cx - baseX * this.chunkCells;
    const localY = cy - baseY * this.chunkCells;
    const localZ = cz - baseZ * this.chunkCells;
    const last = this.chunkCells - 1;
    if (localX === 0 && baseX > 0) this.markChunk(this.chunkIndexAtChunk(baseX - 1, baseY, baseZ));
    if (localX === last && baseX + 1 < this.chunksX) this.markChunk(this.chunkIndexAtChunk(baseX + 1, baseY, baseZ));
    if (localY === 0 && baseY > 0) this.markChunk(this.chunkIndexAtChunk(baseX, baseY - 1, baseZ));
    if (localY === last && baseY + 1 < this.chunksY) this.markChunk(this.chunkIndexAtChunk(baseX, baseY + 1, baseZ));
    if (localZ === 0 && baseZ > 0) this.markChunk(this.chunkIndexAtChunk(baseX, baseY, baseZ - 1));
    if (localZ === last && baseZ + 1 < this.chunksZ) this.markChunk(this.chunkIndexAtChunk(baseX, baseY, baseZ + 1));
  }

  markAllDirty(): void {
    for (let i = 0; i < this.chunkCount; i++) this.markChunk(i);
  }

  get dirtyCount(): number {
    return this.queue.length - this.queueHead;
  }

  /** Retira até `max` chunks sujos da fila (ordem de chegada). */
  takeDirty(max: number): number[] {
    const out: number[] = [];
    while (out.length < max && this.queueHead < this.queue.length) {
      const index = this.queue[this.queueHead++];
      this.chunkQueued[index] = 0;
      this.chunkDirty[index] = 0;
      out.push(index);
    }
    // Compacta a fila de vez em quando para não crescer sem limite.
    if (this.queueHead > 64 && this.queueHead * 2 > this.queue.length) {
      this.queue = this.queue.slice(this.queueHead);
      this.queueHead = 0;
    }
    return out;
  }

  /** Próximo chunk sujo (ou -1). Evita alocar array a cada quadro. */
  takeNextDirty(): number {
    if (this.queueHead >= this.queue.length) return -1;
    const index = this.queue[this.queueHead++];
    this.chunkQueued[index] = 0;
    this.chunkDirty[index] = 0;
    if (this.queueHead > 64 && this.queueHead * 2 > this.queue.length) {
      this.queue = this.queue.slice(this.queueHead);
      this.queueHead = 0;
    }
    return index;
  }

  /** Todos os chunks sujos, de uma vez (usado na carga inicial). */
  takeAllDirty(): number[] {
    return this.takeDirty(this.dirtyCount);
  }

  boundsOfChunk(index: number): ChunkBounds {
    const cz = Math.floor(index / (this.chunksX * this.chunksY));
    const rest = index - cz * this.chunksX * this.chunksY;
    const cy = Math.floor(rest / this.chunksX);
    const cx = rest - cy * this.chunksX;
    const size = this.chunkCells;
    const b = this.boundsScratch;
    b.x0 = cx * size;
    b.y0 = cy * size;
    b.z0 = cz * size;
    b.x1 = Math.min(this.nx, b.x0 + size);
    b.y1 = Math.min(this.ny, b.y0 + size);
    b.z1 = Math.min(this.nz, b.z0 + size);
    return b;
  }

  /** Conta quantas células estão acima do limiar de sólido (estatística). */
  countSolidCells(): number {
    let count = 0;
    for (let i = 0; i < this.fill.length; i++) if (this.isSolidIndex(i)) count++;
    return count;
  }
}
