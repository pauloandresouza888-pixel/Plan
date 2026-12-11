/**
 * Sistema de terra escavável: junta voxels, chunks e partículas.
 *
 * Fluxo de um quadro (sempre depois do passo de física):
 * 1. **escavação** — a concha remove as células dentro do volume interno e as
 *    que ficam na faixa percorrida pela **borda de corte entre dois passos**
 *    (trajetória dos dentes, na pose real da concha), respeitando a taxa máxima
 *    (`digRate`, m³/s) e o teto de células por passo;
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
  /** Células que a casca da concha está penetrando (liberação imediata). */
  private readonly penetrating: number[] = [];
  /**
   * Estado da varredura dos dentes por corpo de ferramenta: posições da borda
   * de corte no passo anterior e no atual.
   */
  private readonly sweeps = new Map<
    number,
    { prev: THREE.Vector3[]; cur: THREE.Vector3[]; valid: boolean }
  >();
  private readonly segA = new THREE.Vector3();
  private readonly segB = new THREE.Vector3();
  private readonly sample = new THREE.Vector3();
  /** Quantas células o corte deixou de remover por falta de colisor atualizado. */
  cutStalls = 0;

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
    // Terra dentro da concha não pode virar terreno fixo: as partículas recebem
    // as zonas ocupadas pelas máquinas e não assentam ali.
    this.particles.setNoSettleZones(tools);
    for (const tool of tools) {
      // Ao levantar, a terra solta em volta da concha é empurrada para fora em
      // vez de ficar entalada entre a casca e o chão (o material granular real
      // flui; a pilha de corpos rígidos, não). Aproximação documentada.
      if ((tool.breakout ?? 0) > 0) this.shoveGrains(tool, dt);
      if (tool.dump) this.slideOut(tool, dt);
      this.dig(dt, tool);
    }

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

  /** Afasta a terra solta que a concha está espremendo ao levantar. */
  private shoveGrains(tool: DigTool, dt: number): void {
    const body = tool.body;
    const t = body.translation();
    const r = body.rotation();
    this.pos.set(t.x, t.y, t.z);
    this.quat.set(r.x, r.y, r.z, r.w);
    this.m4.compose(this.pos, this.quat, ONE);
    this.inv.copy(this.m4).invert();
    this.center.copy(tool.center).applyMatrix4(this.m4);
    const margin = 0.25;
    const particles = this.particles;
    for (let i = 0; i < particles.grainCount; i++) {
      const grain = particles.grainBodyAt(i);
      if (!grain) continue;
      const p = grain.translation();
      this.local.set(p.x, p.y, p.z).applyMatrix4(this.inv);
      const dx = this.local.x - tool.center.x;
      const dy = this.local.y - tool.center.y;
      const dz = this.local.z - tool.center.z;
      if (Math.abs(dx) > tool.half.x + margin) continue;
      if (Math.abs(dy) > tool.half.y + margin) continue;
      if (Math.abs(dz) > tool.half.z + margin) continue;
      // Empurra para fora do eixo da concha e um pouco para cima.
      this.relative.set(p.x - this.center.x, p.y - this.center.y + 0.25, p.z - this.center.z);
      const length = this.relative.length();
      if (length < 1e-4) continue;
      this.relative.multiplyScalar(1 / length);
      const push = Math.min(0.9, 26 * dt);
      const mass = grain.mass();
      grain.applyImpulse(
        { x: this.relative.x * mass * push, y: this.relative.y * mass * push, z: this.relative.z * mass * push },
        true,
      );
    }
  }

  /** Empurra a terra para fora da concha (boca = +z local) ao despejar. */
  private slideOut(tool: DigTool, dt: number): void {
    const body = tool.body;
    const t = body.translation();
    const r = body.rotation();
    this.quat.set(r.x, r.y, r.z, r.w);
    this.pos.set(t.x, t.y, t.z);
    this.m4.compose(this.pos, this.quat, ONE);
    this.inv.copy(this.m4).invert();
    this.upLocal.set(0, 0, 1).transformDirection(this.m4).normalize();
    const particles = this.particles;
    for (let i = 0; i < particles.grainCount; i++) {
      const grain = particles.grainBodyAt(i);
      if (!grain) continue;
      const p = grain.translation();
      this.local.set(p.x, p.y, p.z).applyMatrix4(this.inv);
      if (Math.abs(this.local.x - tool.center.x) > tool.half.x + 0.07) continue;
      if (Math.abs(this.local.y - tool.center.y) > tool.half.y + 0.07) continue;
      if (Math.abs(this.local.z - tool.center.z) > tool.half.z + 0.07) continue;
      const push = Math.min(1.4, 46 * dt);
      const mass = grain.mass();
      grain.applyImpulse(
        { x: this.upLocal.x * mass * push, y: (this.upLocal.y * push - 0.25) * mass, z: this.upLocal.z * mass * push },
        true,
      );
    }
  }

  private dig(dt: number, tool: DigTool): void {
    const body = tool.body;
    if (!body) return;
    const field = this.field;
    const t = body.translation();
    const r = body.rotation();
    this.pos.set(t.x, t.y, t.z);
    this.quat.set(r.x, r.y, r.z, r.w);
    this.m4.compose(this.pos, this.quat, ONE);
    this.inv.copy(this.m4).invert();
    this.center.copy(tool.center).applyMatrix4(this.m4);

    // ---------- estado da varredura dos dentes ----------
    let sweep = this.sweeps.get(body.handle);
    if (!sweep || sweep.prev.length !== tool.edge.length) {
      sweep = {
        prev: tool.edge.map(() => new THREE.Vector3()),
        cur: tool.edge.map(() => new THREE.Vector3()),
        valid: false,
      };
      this.sweeps.set(body.handle, sweep);
    }

    const candidates = this.candidates;
    candidates.length = 0;

    // ---------- 1. trajetória real dos dentes ----------
    // A borda de corte do passo anterior até a deste passo. É o que substitui a
    // mordida fixa para baixo: a direção e o comprimento vêm do movimento da
    // concha, não de um eixo do mundo.
    for (let i = 0; i < sweep.cur.length; i++) {
      sweep.cur[i].copy(tool.edge[i]).applyMatrix4(this.m4);
    }
    if (sweep.valid) {
      for (let i = 0; i < sweep.cur.length; i++) {
        this.sweepCut(sweep.prev[i], sweep.cur[i], tool.cutRadius, candidates);
      }
    }
    for (let i = 0; i < sweep.cur.length; i++) sweep.prev[i].copy(sweep.cur[i]);
    sweep.valid = true;

    // ---------- 2. volume interno da concha ----------
    // Células que a casca está **penetrando**: precisam sair na hora, senão o
    // solver empurra a concha de volta e ela fica presa exatamente onde o
    // colisor não foi atualizado (o defeito relatado).
    const penetrating = this.penetrating;
    penetrating.length = 0;
    this.interiorCandidates(tool, penetrating);

    // Se a fila de chunks sujos passou do teto, o corte espera: é melhor a
    // concha resistir do que remover terra cujo colisor continua lá.
    const stalled = field.dirtyCount > SOIL_CONFIG.maxDirtyChunks;
    if (stalled) this.cutStalls++;

    let cut = 0;
    // ---------- 2a. liberar a concha (sem crédito, dentro do teto) ----------
    // O material que a casca ocupa sai sempre. É o que permite enterrar a concha
    // no corte e depois levantá-la sem ficar presa.
    const clearanceCap = SOIL_CONFIG.maxCutCellsPerStep * 3;
    for (let i = 0; i < penetrating.length && cut < clearanceCap && !stalled; i++) {
      const index = penetrating[i];
      if (!field.isSolidIndex(index)) continue;
      const volume = field.removeCellIndex(index);
      if (volume <= 0) continue;
      cut++;
      this.dugCells.push(index);
      this.dugTotal += volume;
      this.emitMaterial(volume, index, tool);
    }

    // Crédito de escavação com teto de dois passos: a concha só remove o que
    // "pagou" agora. Sem o teto, uma concha fora do chão acumulava crédito e
    // despejava 1 m³ de terra no primeiro contato (a taxa média estourava).
    this.digAcc = Math.min(this.digAcc + SOIL_CONFIG.digRate * dt, SOIL_CONFIG.digRate * dt * 2);
    while (!stalled && candidates.length > 0 && this.digAcc > 0 && cut < SOIL_CONFIG.maxCutCellsPerStep) {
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
      if (volume <= 0) continue;
      this.digAcc -= volume;
      cut++;
      this.dugCells.push(index);
      this.dugTotal += volume;
      this.emitMaterial(volume, index, tool);
    }
    if (this.digAcc < 0) this.digAcc = 0;
  }

  /**
   * Células sólidas cujo centro cai a menos de `radius` do segmento `a`→`b`
   * (a trajetória dos dentes no passo).
   */
  private sweepCut(a: THREE.Vector3, b: THREE.Vector3, radius: number, out: number[]): void {
    const length = this.segA.copy(b).sub(a).length();
    const step = Math.max(radius * 0.6, 0.05);
    const samples = Math.max(1, Math.ceil(length / step));
    for (let s = 0; s <= samples; s++) {
      this.sample.copy(a).lerp(b, s / samples);
      this.collectSphere(this.sample, radius, out);
    }
  }

  /** Junta os índices das células sólidas dentro da esfera dada. */
  private collectSphere(point: THREE.Vector3, radius: number, out: number[]): void {
    const field = this.field;
    const r2 = radius * radius;
    const cx0 = Math.max(0, field.cellFromWorldX(point.x - radius));
    const cx1 = Math.min(field.nx - 1, field.cellFromWorldX(point.x + radius));
    const cy0 = Math.max(0, field.cellFromWorldY(point.y - radius));
    const cy1 = Math.min(field.ny - 1, field.cellFromWorldY(point.y + radius));
    const cz0 = Math.max(0, field.cellFromWorldZ(point.z - radius));
    const cz1 = Math.min(field.nz - 1, field.cellFromWorldZ(point.z + radius));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const index = field.cellIndex(cx, cy, cz);
          if (!field.isSolidIndex(index)) continue;
          const dx = field.cellCenterX(cx) - point.x;
          const dy = field.cellCenterY(cy) - point.y;
          const dz = field.cellCenterZ(cz) - point.z;
          if (dx * dx + dy * dy + dz * dz <= r2) out.push(index);
        }
      }
    }
  }

  /**
   * Células sólidas dentro do volume interno da concha, com a folga do corte
   * (`cutRadius`) em volta. A folga é a espessura que os dentes quebram: sem ela
   * a concha só raspava a superfície e nunca abria cavidade, porque a casca
   * colide com o chão (correto) e não havia como o interior dela chegar numa
   * célula.
   */
  private interiorCandidates(tool: DigTool, out: number[]): void {
    const field = this.field;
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

    const cx0 = Math.max(0, field.cellFromWorldX(this.aabbMin.x));
    const cx1 = Math.min(field.nx - 1, field.cellFromWorldX(this.aabbMax.x));
    const cy0 = Math.max(0, field.cellFromWorldY(this.aabbMin.y));
    const cy1 = Math.min(field.ny - 1, field.cellFromWorldY(this.aabbMax.y));
    const cz0 = Math.max(0, field.cellFromWorldZ(this.aabbMin.z));
    const cz1 = Math.min(field.nz - 1, field.cellFromWorldZ(this.aabbMax.z));

    const pad = tool.cutRadius + (tool.breakout ?? 0);
    const hx = tool.half.x + pad;
    const hy = tool.half.y + pad;
    const hz = tool.half.z + pad;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const index = field.cellIndex(cx, cy, cz);
          if (!field.isSolidIndex(index)) continue;
          this.local
            .set(field.cellCenterX(cx), field.cellCenterY(cy), field.cellCenterZ(cz))
            .applyMatrix4(this.inv);
          const lx = this.local.x - tool.center.x;
          const ly = this.local.y - tool.center.y;
          const lz = this.local.z - tool.center.z;
          if (Math.abs(lx) <= hx && Math.abs(ly) <= hy && Math.abs(lz) <= hz) out.push(index);
        }
      }
    }
  }

  /**
   * Transforma o volume escavado em grãos e torrões, com a velocidade da concha.
   *
   * O material nasce **dentro da concha**, perto do ponto onde estava a célula
   * removida (projetado para dentro do volume interno). Sem isso a terra
   * escavada ficava caindo na vala, atrás dos dentes, e a concha subia vazia —
   * não havia como carregar e despejar.
   */
  private emitMaterial(volume: number, cellIndex: number, tool: DigTool): void {
    const field = this.field;
    const body = tool.body;
    const clodShare = volume * SOIL_CONFIG.clodFraction;
    this.clodAcc += clodShare;
    this.grainAcc += volume - clodShare;

    const cellX = field.cellCenterX(field.cellX(cellIndex));
    const cellY = field.cellCenterY(field.cellY(cellIndex));
    const cellZ = field.cellCenterZ(field.cellZ(cellIndex));

    // Da célula para o espaço local da concha, preso dentro do volume interno.
    this.spawnPos.set(cellX, cellY, cellZ).applyMatrix4(this.inv);
    // Preso para o **fundo** da concha (lado oposto à boca, local -z) e para
    // baixo: é onde o material fica quando entra, em vez de nascer na boca e
    // cair de volta na vala.
    this.spawnPos.set(
      Math.max(-tool.half.x * 0.6, Math.min(tool.half.x * 0.6, this.spawnPos.x)),
      Math.max(-tool.half.y * 0.8, Math.min(tool.half.y * 0.15, this.spawnPos.y)),
      Math.max(-tool.half.z * 0.75, Math.min(tool.half.z * 0.15, this.spawnPos.z)),
    );
    this.spawnPos.applyMatrix4(this.m4);

    const spread = field.cellSize * 0.3;
    this.spawnPos.x += (this.rng.next() - 0.5) * spread;
    this.spawnPos.y += (this.rng.next() - 0.5) * spread;
    this.spawnPos.z += (this.rng.next() - 0.5) * spread;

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
