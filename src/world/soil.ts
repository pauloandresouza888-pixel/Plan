/**
 * Sistema de terra escavável: junta voxels, chunks e partículas.
 *
 * Fluxo de um quadro (sempre depois do passo de física):
 * 1. **escavação** — a caixa interna da concha remove as células que estão
 *    dentro dela, respeitando a taxa máxima (`digRate`, m³/s);
 * 2. **partículas** — o volume removido sai como grãos (70%) e torrões (30%),
 *    com a velocidade da concha; partículas paradas viram voxel; orçamento
 *    estourado converte as mais distantes na hora;
 * 3. **chunks** — até `maxRebuilds` chunks sujos são reconstruídos no quadro.
 *
 * Conservação: `voxels + grãos + torrões + em trânsito` só muda quando algo sai
 * do mapa (perda contada à parte). O teste automatizado cobra 2%.
 */
import * as THREE from 'three';
import type { Physics } from '../physics/physics';
import type { QualityPreset } from '../core/device';
import type { Rng } from '../core/rng';
import type { Terrain } from './terrain';
import { SoilField } from './soilField';
import { SoilChunks } from './soilChunks';
import { SoilParticles } from './soilParticles';
import type { DigTool } from '../machines/machine';
import {
  rebuildsFor,
  SOIL_CONFIG,
  sphereVolume,
} from '../config/terra';

export interface SoilStats {
  grains: number;
  clods: number;
  particles: number;
  dirtyChunks: number;
  rebuilt: number;
  /** Conversões (partícula -> voxel) no último quadro. */
  conversions: number;
  /** Conversões desde o início da partida. */
  conversionsTotal: number;
  /** Quebras de torrão no último quadro. */
  breaks: number;
  /** Quebras desde o início da partida. */
  breaksTotal: number;
  losses: number;
  dugVolume: number;
  budget: number;
  budgetReduced: boolean;
  /** Tempo gasto reconstruindo chunks no último quadro (ms). */
  rebuildMs: number;
}

export interface SoilVolume {
  voxels: number;
  grains: number;
  clods: number;
  inTransit: number;
  total: number;
  losses: number;
}

const ONE = new THREE.Vector3(1, 1, 1);

export class SoilSystem {
  readonly field: SoilField;
  readonly chunks: SoilChunks;
  readonly particles: SoilParticles;

  private readonly terrain: Terrain;
  private budget: number;
  private readonly presetBudget: number;
  private maxRebuilds: number;
  private rebuildBudgetMs: number;

  private grainAcc = 0;
  private clodAcc = 0;
  private digAcc = 0;
  private dugTotal = 0;
  private lowFpsTime = 0;
  private reduced = false;

  readonly stats: SoilStats = {
    grains: 0,
    clods: 0,
    particles: 0,
    dirtyChunks: 0,
    rebuilt: 0,
    conversions: 0,
    conversionsTotal: 0,
    breaks: 0,
    breaksTotal: 0,
    losses: 0,
    dugVolume: 0,
    budget: SOIL_CONFIG.budget.medium,
    budgetReduced: false,
    rebuildMs: 0,
  };

  /** Células removidas no último update (diagnóstico e testes). */
  readonly dugCells: number[] = [];

  // Vetores reaproveitados (nada de alocar por quadro).
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly m4 = new THREE.Matrix4();
  private readonly inv = new THREE.Matrix4();
  private readonly local = new THREE.Vector3();
  private readonly upLocal = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  private readonly center = new THREE.Vector3();
  private readonly aabbMin = new THREE.Vector3();
  private readonly aabbMax = new THREE.Vector3();
  private readonly spawnPos = new THREE.Vector3();
  private readonly relative = new THREE.Vector3();
  private readonly candidates: number[] = [];

  constructor(
    scene: THREE.Scene,
    private readonly physics: Physics,
    terrain: Terrain,
    quality: QualityPreset,
    private readonly rng: Rng,
  ) {
    this.terrain = terrain;
    this.field = new SoilField();
    this.chunks = new SoilChunks(this.field, scene, physics);
    this.particles = new SoilParticles(scene, physics, this.field, rng);
    this.presetBudget = SOIL_CONFIG.budget[quality.level];
    this.budget = this.presetBudget;
    this.maxRebuilds = rebuildsFor(quality.level);
    this.rebuildBudgetMs = SOIL_CONFIG.maxRebuildMs[quality.level];
    this.particles.setBudget(this.budget);
  }

  /** Preenche os voxels a partir do terreno e monta todas as malhas. */
  build(): void {
    this.field.fillFromHeight((x, z) => this.terrain.heightAt(x, z));
    this.chunks.rebuildAll();
  }

  /** Reinicia canteiro: terra de volta ao relevo original e sem partículas. */
  reset(): void {
    this.particles.clear();
    this.grainAcc = 0;
    this.clodAcc = 0;
    this.digAcc = 0;
    this.dugTotal = 0;
    this.field.fillFromHeight((x, z) => this.terrain.heightAt(x, z));
    this.chunks.rebuildAll();
    this.stats.losses = 0;
  }

  applyQuality(quality: QualityPreset): void {
    this.maxRebuilds = rebuildsFor(quality.level);
    this.rebuildBudgetMs = SOIL_CONFIG.maxRebuildMs[quality.level];
    const preset = SOIL_CONFIG.budget[quality.level];
    // Reaplica o orçamento do preset: trocar a qualidade é o caminho para
    // voltar ao valor cheio depois de uma redução automática.
    this.budget = preset;
    this.reduced = false;
    this.particles.setBudget(this.budget);
  }

  /**
   * Redução automática: se o FPS ficar abaixo do limite ou o passo de física
   * passar do teto por 1 s, o orçamento de partículas cai 25% (até o piso de
   * 150). Reportado no painel de debug e no relatório da Etapa 2.
   */
  autoTune(fps: number, dt: number, stepMs = 0): void {
    if (fps <= 0) return;
    // Duas réguas: FPS baixo (o jogo está sofrendo agora) ou custo de física
    // acima do teto (vai sofrer quando a pilha crescer).
    const heavy = fps < SOIL_CONFIG.autoTuneFps || stepMs > SOIL_CONFIG.maxStepMs;
    if (heavy) {
      this.lowFpsTime += dt;
      if (this.lowFpsTime > 1 && this.budget > SOIL_CONFIG.minBudget) {
        this.budget = Math.max(SOIL_CONFIG.minBudget, Math.floor(this.budget * 0.75));
        this.particles.setBudget(this.budget);
        this.reduced = true;
        this.lowFpsTime = 0;
      }
    } else {
      this.lowFpsTime = 0;
    }
  }

  // ---------- ciclo ----------

  update(dt: number, focus: THREE.Vector3, tools: readonly DigTool[]): void {
    this.dugCells.length = 0;
    for (const tool of tools) this.dig(dt, tool);

    this.particles.update(dt, focus);
    this.stats.rebuilt = this.chunks.rebuildDirty(this.maxRebuilds, this.rebuildBudgetMs);
    this.stats.rebuildMs = this.chunks.lastRebuildMs;

    const stats = this.stats;
    stats.grains = this.particles.grainCount;
    stats.clods = this.particles.clodCount;
    stats.particles = this.particles.count;
    stats.dirtyChunks = this.field.dirtyCount;
    stats.conversions = this.particles.stats.conversions;
    stats.conversionsTotal = this.particles.stats.conversionsTotal;
    stats.breaks = this.particles.stats.breaks;
    stats.breaksTotal = this.particles.stats.breaksTotal;
    stats.losses = this.particles.stats.losses;
    stats.dugVolume = this.dugTotal;
    stats.budget = this.budget;
    stats.budgetReduced = this.reduced;
  }

  // ---------- escavação ----------

  private dig(dt: number, tool: DigTool): void {
    const body = tool.body;
    if (!body) return;
    const t = body.translation();
    const r = body.rotation();
    this.pos.set(t.x, t.y, t.z);
    this.quat.set(r.x, r.y, r.z, r.w);
    this.m4.compose(this.pos, this.quat, ONE);
    this.inv.copy(this.m4).invert();

    // Centro da caixa interna em coordenadas de mundo.
    this.center.copy(tool.center).applyMatrix4(this.m4);

    // AABB do volume interno (8 cantos transformados).
    this.aabbMin.set(Infinity, Infinity, Infinity);
    this.aabbMax.set(-Infinity, -Infinity, -Infinity);
    for (let i = 0; i < 8; i++) {
      const sx = i & 1 ? 1 : -1;
      const sy = i & 2 ? 1 : -1;
      const sz = i & 4 ? 1 : -1;
      this.corner
        .set(tool.center.x + sx * tool.half.x, tool.center.y + sy * tool.half.y, tool.center.z + sz * tool.half.z)
        .applyMatrix4(this.m4);
      this.aabbMin.min(this.corner);
      this.aabbMax.max(this.corner);
    }

    const field = this.field;
    const candidates = this.candidates;
    candidates.length = 0;

    const cx0 = Math.max(0, field.cellFromWorldX(this.aabbMin.x));
    const cx1 = Math.min(field.nx - 1, field.cellFromWorldX(this.aabbMax.x));
    const cy0 = Math.max(0, field.cellFromWorldY(this.aabbMin.y));
    const cy1 = Math.min(field.ny - 1, field.cellFromWorldY(this.aabbMax.y));
    const cz0 = Math.max(0, field.cellFromWorldZ(this.aabbMin.z));
    const cz1 = Math.min(field.nz - 1, field.cellFromWorldZ(this.aabbMax.z));

    const hx = tool.half.x;
    const hy = tool.half.y;
    const hz = tool.half.z;
    // Mordida dos dentes: para baixo **no mundo** (direção da gravidade levada
    // para o espaço local) e para a boca (−z local).
    const biteDown = tool.bite ? tool.bite.y : 0;
    const biteForward = tool.bite ? tool.bite.z : 0;
    this.upLocal.set(0, 1, 0).transformDirection(this.inv);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const index = field.cellIndex(cx, cy, cz);
          if (!field.isSolidIndex(index)) continue;
          // O centro da célula precisa estar DENTRO do volume interno: é a
          // garantia de que só se escava o que está na concha.
          this.local
            .set(field.cellCenterX(cx), field.cellCenterY(cy), field.cellCenterZ(cz))
            .applyMatrix4(this.inv);
          // A mordida para baixo é testada em 3 amostras ao longo do eixo
          // vertical local (barato e cobre a célula inteira, que tem 0,25 m).
          let inside = false;
          for (let s = 0; s <= 2 && !inside; s++) {
            const t = (biteDown * s) / 2;
            const px = this.local.x + this.upLocal.x * t;
            const py = this.local.y + this.upLocal.y * t;
            const pz = this.local.z + this.upLocal.z * t;
            const ly = py - tool.center.y;
            const lz = pz - tool.center.z;
            inside =
              Math.abs(px - tool.center.x) <= hx &&
              ly <= hy &&
              ly >= -hy &&
              lz >= -hz &&
              lz <= hz + biteForward;
          }
          if (!inside) continue;
          candidates.push(index);
        }
      }
    }

    // Crédito de escavação com teto de dois passos: a concha só remove o que
    // "pagou" agora. Sem o teto, uma concha fora do chão acumulava crédito e
    // despejava 1 m³ de terra no primeiro contato (a taxa média estourava).
    this.digAcc = Math.min(this.digAcc + SOIL_CONFIG.digRate * dt, SOIL_CONFIG.digRate * dt * 2);
    while (candidates.length > 0 && this.digAcc > 0) {
      // Remove primeiro a célula mais perto do centro da concha.
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const index = candidates[i];
        const dx = field.cellCenterX(field.cellX(index)) - this.center.x;
        const dy = field.cellCenterY(field.cellY(index)) - this.center.y;
        const dz = field.cellCenterZ(field.cellZ(index)) - this.center.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      const index = candidates[best];
      candidates.splice(best, 1);
      if (!field.isSolidIndex(index)) continue;

      const volume = field.removeCellIndex(index);
      this.digAcc -= volume;
      this.dugCells.push(index);
      this.dugTotal += volume;
      this.emitMaterial(volume, index, body);
    }
    if (this.digAcc < 0) this.digAcc = 0;
  }

  /** Transforma volume escavado em grãos e torrões, com a velocidade da concha. */
  private emitMaterial(volume: number, cellIndex: number, body: DigTool['body']): void {
    const field = this.field;
    const clodShare = volume * SOIL_CONFIG.clodFraction;
    this.clodAcc += clodShare;
    this.grainAcc += volume - clodShare;

    const cellX = field.cellCenterX(field.cellX(cellIndex));
    const cellY = field.cellCenterY(field.cellY(cellIndex));
    const cellZ = field.cellCenterZ(field.cellZ(cellIndex));
    // Nasce **na célula que acabou de ser escavada** (que está vazia), com um
    // deslocamento pequeno. Nascer no meio da concha seria nascer dentro de
    // terra ainda sólida: o solver ejeta a partícula com velocidade enorme e
    // ela atravessa o chão (era daí que vinha a terra "perdida").
    const spread = field.cellSize * 0.35;
    this.spawnPos.set(
      cellX + (this.rng.next() - 0.5) * spread,
      cellY + (this.rng.next() - 0.5) * spread,
      cellZ + (this.rng.next() - 0.5) * spread,
    );
    const spawnCellX = field.cellFromWorldX(this.spawnPos.x);
    const spawnCellY = field.cellFromWorldY(this.spawnPos.y);
    const spawnCellZ = field.cellFromWorldZ(this.spawnPos.z);
    if (field.isSolid(spawnCellX, spawnCellY, spawnCellZ)) {
      this.spawnPos.set(cellX, cellY, cellZ);
    }

    // Velocidade do ponto da concha: v = v_cm + ω × r.
    const lin = body.linvel();
    const ang = body.angvel();
    const com = body.worldCom();
    this.relative.set(this.spawnPos.x - com.x, this.spawnPos.y - com.y, this.spawnPos.z - com.z);
    const vx = lin.x + (ang.y * this.relative.z - ang.z * this.relative.y);
    const vy = lin.y + (ang.z * this.relative.x - ang.x * this.relative.z);
    const vz = lin.z + (ang.x * this.relative.y - ang.y * this.relative.x);

    this.flushSpawns(vx, vy, vz);
  }

  private flushSpawns(vx: number, vy: number, vz: number): void {
    const minGrain = sphereVolume(SOIL_CONFIG.grainRadiusMin);
    const jitter = SOIL_CONFIG.spawnJitter;

    let spawnedThisStep = 0;
    while (this.grainAcc >= minGrain && spawnedThisStep < SOIL_CONFIG.maxSpawnsPerStep) {
      const radius = SOIL_CONFIG.grainRadiusMin + this.rng.next() * (SOIL_CONFIG.grainRadiusMax - SOIL_CONFIG.grainRadiusMin);
      const volume = sphereVolume(radius);
      if (volume > this.grainAcc) break;
      const jx = (this.rng.next() - 0.5) * jitter;
      const jy = (this.rng.next() - 0.5) * jitter;
      const jz = (this.rng.next() - 0.5) * jitter;
      const spawned = this.particles.spawnGrain(
        this.spawnPos.x + jx,
        this.spawnPos.y + jy,
        this.spawnPos.z + jz,
        vx,
        vy,
        vz,
        radius,
      );
      if (!spawned) break; // orçamento cheio: o volume fica em trânsito
      this.grainAcc -= volume;
      spawnedThisStep++;
    }

    if (this.clodAcc >= SOIL_CONFIG.clodMinVolume) {
      const volume = Math.min(this.clodAcc, 0.03);
      const spawned = this.particles.spawnClod(
        this.spawnPos.x,
        this.spawnPos.y,
        this.spawnPos.z,
        vx,
        vy,
        vz,
        volume,
      );
      if (spawned) this.clodAcc -= volume;
    }
  }

  // ---------- contabilidade ----------

  volume(): SoilVolume {
    const voxels = this.field.voxelVolume;
    const grains = this.particles.volumeInGrains;
    const clods = this.particles.volumeInClods;
    const inTransit = this.grainAcc + this.clodAcc;
    return {
      voxels,
      grains,
      clods,
      inTransit,
      total: voxels + grains + clods + inTransit,
      losses: this.particles.stats.losses,
    };
  }

  /** Volume "em trânsito" (escavado e ainda não materializado). */
  get inTransit(): number {
    return this.grainAcc + this.clodAcc;
  }

  dispose(): void {
    this.particles.dispose();
    this.chunks.dispose();
  }

  /** Só para diagnóstico: total de terra nos voxels. */
  get voxelVolume(): number {
    return this.field.voxelVolume;
  }
}

/** Reexporta para quem só precisa do tipo. */
export type { DigTool };
