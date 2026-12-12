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
import { FILL_MAX, radiusForSphereVolume, rebuildsFor, SOIL_CONFIG, sphereVolume } from '../config/terra';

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
  /** Volume escavado desde o início da partida (m³). */
  dugVolume: number;
  /** Volume escavado no último quadro (m³) — é o que suja o dente. */
  dugStep: number;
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
    dugStep: 0,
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
  /** Sentido da varredura dos dentes neste passo (mundo, só xz). */
  private readonly reactionDir = new THREE.Vector3();
  private readonly reactionPoint = new THREE.Vector3();
  private readonly movement: THREE.Vector3[] = [];
  /** Impulso de reação do corte no último passo (N·s) — diagnóstico. */
  reactionImpulse = 0;
  /** Células que a casca da concha está penetrando (liberação imediata). */
  private readonly penetrating: number[] = [];
  /** Última altura da concha, para saber se ela está subindo ou descendo. */
  private readonly lastToolY = new WeakMap<DigTool, number>();
  /** Células parcialmente preenchidas em volta da casca (migalhas). */
  private readonly crumbCandidates: number[] = [];
  /**
   * Trajetória dos dentes neste passo (pares de pontos, plano: ax,ay,az,bx,by,bz).
   * É o que define **quanto** de cada célula sai: perto do caminho sai tudo, na
   * borda sai pouco — o corte vira uma mordida arredondada em vez de um bloco
   * a menos.
   */
  private readonly pathSegments: number[] = [];
  /** Células já processadas neste passo (a mesma célula pode cair em 2 esferas). */
  private readonly processed = new Set<number>();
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

  /**
   * Marca no chão a passagem das esteiras (só desenho: escurece a célula de
   * topo). Chamado pelo laço do jogo com os pontos de contato das esteiras.
   */
  markTracks(points: readonly THREE.Vector3[], dt: number): number {
    // ~180 marcações por segundo por ponto, saturadas: passar devagar marca
    // mais que passar rápido.
    const amount = Math.min(40, 10 + dt * 600);
    let touched = 0;
    for (const point of points) {
      touched += this.field.compactAt(point.x, point.z, 0.34, amount);
    }
    // Devolve quantas células de terra a esteira encostou: é o que suja a
    // sapata (em chão sem terra escavável, `compactAt` não marca nada).
    return touched;
  }

  update(dt: number, focus: THREE.Vector3, tools: readonly DigTool[]): void {
    this.dugCells.length = 0;
    const dugBefore = this.dugTotal;
    // Terra dentro da concha não pode virar terreno fixo: as partículas recebem
    // as zonas ocupadas pelas máquinas e não assentam ali.
    this.particles.setNoSettleZones(tools);
    // Nenhum impulso roteirizado nos grãos: a terra só se move por gravidade e
    // contato resolvidos pelo solver. O que existe é o corte (voxels) e a
    // conversão de volume em corpos rígidos.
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
    stats.dugStep = this.dugTotal - dugBefore;
    stats.budget = this.budget;
    stats.budgetReduced = this.reduced;
  }

  // ---------- escavação ----------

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
    // Reação do corte acumulada neste passo (m³) e sentido da varredura.
    let reactionVolume = 0;
    this.reactionDir.set(0, 0, 0);
    this.reactionImpulse = 0;

    // ---------- 1. trajetória real dos dentes ----------
    // A borda de corte do passo anterior até a deste passo. É o que substitui a
    // mordida fixa para baixo: a direção e o comprimento vêm do movimento da
    // concha, não de um eixo do mundo.
    for (let i = 0; i < sweep.cur.length; i++) {
      sweep.cur[i].copy(tool.edge[i]).applyMatrix4(this.m4);
    }
    this.pathSegments.length = 0;
    if (!sweep.valid) {
      // Primeiro passo: sem trajetória anterior, nenhum dente se moveu ainda.
      for (const move of this.movement) move.set(0, 0, 0);
    }
    if (sweep.valid) {
      for (let i = 0; i < sweep.cur.length; i++) {
        const a = sweep.prev[i];
        const b = sweep.cur[i];
        // Um pouco além do raio: a célula da borda entra na lista e sai pela
        // metade (ver `cutCoverage`).
        // Sentido do movimento deste dente (usado na reação de corte).
        const move = this.movement[i] ?? (this.movement[i] = new THREE.Vector3());
        move.subVectors(b, a);
        this.sweepCut(a, b, tool.cutRadius + SOIL_CONFIG.cellSize, candidates);
        if (a.distanceToSquared(b) > 1e-8) {
          this.pathSegments.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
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
    // Só o **interior** da casca (sem a folga do corte): é o que precisa sair
    // para a concha não ficar presa. Com a folga, a concha abria túnel para
    // baixo (medido: 2,4 m³ num gesto, dentes a -0,7 m).
    this.interiorCandidates(tool, penetrating, 0.05);

    // Se a fila de chunks sujos passou do teto, o corte espera: é melhor a
    // concha resistir do que remover terra cujo colisor continua lá.
    const stalled = field.dirtyCount > SOIL_CONFIG.maxDirtyChunks;
    if (stalled) this.cutStalls++;

    let cut = 0;
    // ---------- 2a. liberar a concha (sem crédito, dentro do teto) ----------
    // O material que a casca ocupa sai sempre. É o que permite enterrar a concha
    // no corte e depois levantá-la sem ficar presa.
    const clearanceCap = SOIL_CONFIG.maxCutCellsPerStep * 3;
    // Teto de volume para liberar a casca: sem ele a concha enterrada abria
    // 2,4 m³ num gesto (8× a taxa da máquina) e afundava no chão.
    let clearedVolume = 0;
    const clearanceVolumeCap = SOIL_CONFIG.digRate * dt * 3;
    for (let i = 0; i < penetrating.length && cut < clearanceCap && !stalled && clearedVolume < clearanceVolumeCap; i++) {
      const index = penetrating[i];
      // Qualquer preenchimento conta: com o corte parcial a célula pode estar
      // em 30 % e ainda ter superfície (e colisor) em volta da casca.
      if (field.fill[index] === 0) continue;
      const volume = field.removeCellIndex(index);
      if (volume <= 0) continue;
      clearedVolume += volume;
      reactionVolume += volume;
      cut++;
      this.dugCells.push(index);
      this.dugTotal += volume;
      this.emitMaterial(volume, index, tool);
    }

    // ---------- 2b. migalhas em volta da casca ----------
    // Com o corte parcial sobram células de 10–35 % em volta da concha. Elas não
    // contam como sólidas, mas a malha (e o colisor) existem, e a concha fica
    // encaixada no buraco sem conseguir subir. Terra solta assim cai: sai.
    if (!stalled) {
      const crumbs = this.crumbCandidates;
      crumbs.length = 0;
      this.interiorCandidates(tool, crumbs);
      // 70 % do limiar de sólido: abaixo disso é migalha, não parede.
      const crumbLimit = SOIL_CONFIG.solidThreshold * FILL_MAX * 0.7;
      for (let i = 0; i < crumbs.length && clearedVolume < clearanceVolumeCap && !stalled; i++) {
        const index = crumbs[i];
        if (field.fill[index] === 0 || field.fill[index] > crumbLimit) continue;
        if (this.processed.has(index)) continue;
        this.processed.add(index);
        const volume = field.removeCellIndex(index);
        if (volume <= 0) continue;
        clearedVolume += volume;
        reactionVolume += volume;
        this.dugCells.push(index);
        this.dugTotal += volume;
        this.emitMaterial(volume, index, tool);
      }
    }

    // Crédito de escavação com teto de dois passos: a concha só remove o que
    // "pagou" agora. Sem o teto, uma concha fora do chão acumulava crédito e
    // despejava 1 m³ de terra no primeiro contato (a taxa média estourava).
    this.digAcc = Math.min(this.digAcc + SOIL_CONFIG.digRate * dt, SOIL_CONFIG.digRate * dt * 2);
    this.processed.clear();
    const cellDiagonal = SOIL_CONFIG.cellSize * Math.sqrt(3);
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
      if (field.fill[index] === 0) continue;
      if (this.processed.has(index)) continue;
      this.processed.add(index);

      // Quanto desta célula está dentro da faixa dos dentes: 1 no meio do
      // caminho, 0 na borda. Antes a célula saía inteira e o buraco ficava com
      // degraus de 0,25 m mesmo com a malha suave.
      const coverage = this.cutCoverage(index, tool);
      if (coverage <= 0) continue;
      const wanted = coverage * field.cellVolume;
      const volume = field.removeVolumeIndex(index, wanted);
      if (volume <= 0) continue;
      this.digAcc -= volume;
      reactionVolume += volume;
      cut++;
      this.dugCells.push(index);
      this.dugTotal += volume;
      this.emitMaterial(volume, index, tool);
    }
    if (this.digAcc < 0) this.digAcc = 0;

    // ---------- 3. reação: a terra empurra a concha de volta ----------
    // Sem isto a máquina arava a terra como isopor: a concha entrava e saía sem
    // esforço nenhum e nada balançava. O impulso vai no meio da borda de corte,
    // contra o sentido em que os dentes varreram a terra, com teto de força.
    if (reactionVolume > 1e-6 && !stalled) {
      this.reactionDir.set(0, 0, 0);
      for (let i = 0; i < sweep.cur.length; i += 1) {
        const move = this.movement[i];
        if (move) this.reactionDir.add(move);
      }
      this.reactionDir.y = 0;
      if (this.reactionDir.lengthSq() < 1e-8) {
        this.reactionDir.copy(tool.center).applyMatrix4(this.m4);
        this.reactionDir.y = this.pos.y;
        this.reactionDir.sub(this.pos);
        this.reactionDir.y = 0;
      }
      if (this.reactionDir.lengthSq() > 1e-8) {
        this.reactionDir.normalize();
        const impulse = Math.min(
          reactionVolume * SOIL_CONFIG.digResistance,
          SOIL_CONFIG.digResistanceMax * dt,
        );
        // Ponto de aplicação: média dos dentes deste passo (o torque é real,
        // então a lança esforça em vez de só empurrar o corpo inteiro).
        this.reactionPoint.set(0, 0, 0);
        for (let i = 0; i < sweep.cur.length; i++) this.reactionPoint.add(sweep.cur[i]);
        this.reactionPoint.multiplyScalar(1 / Math.max(1, sweep.cur.length));
        body.applyImpulseAtPoint(
          {
            x: -this.reactionDir.x * impulse,
            y: 0,
            z: -this.reactionDir.z * impulse,
          },
          { x: this.reactionPoint.x, y: this.reactionPoint.y, z: this.reactionPoint.z },
          true,
        );
        this.reactionImpulse = impulse;
      }
    }
  }

  /**
   * Fração da célula que está dentro da faixa dos dentes (0..1).
   *
   * Usa a distância do centro da célula aos segmentos percorridos neste passo:
   * a meia-largura é meia diagonal da célula, então a transição ocupa uma
   * célula e o corte fica arredondado em vez de binário.
   */
  private cutCoverage(index: number, tool: DigTool): number {
    const field = this.field;
    const segments = this.pathSegments;
    if (segments.length === 0) return 1;
    const px = field.cellCenterX(field.cellX(index));
    const py = field.cellCenterY(field.cellY(index));
    const pz = field.cellCenterZ(field.cellZ(index));
    let best = Infinity;
    for (let s = 0; s < segments.length; s += 6) {
      const ax = segments[s];
      const ay = segments[s + 1];
      const az = segments[s + 2];
      const bx = segments[s + 3] - ax;
      const by = segments[s + 4] - ay;
      const bz = segments[s + 5] - az;
      const len2 = bx * bx + by * by + bz * bz;
      let t = 0;
      if (len2 > 1e-12) {
        t = ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
      }
      const dx = px - (ax + bx * t);
      const dy = py - (ay + by * t);
      const dz = pz - (az + bz * t);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < best) best = d;
    }
    if (!Number.isFinite(best)) return 1;
    const half = SOIL_CONFIG.cellSize * 0.5 * Math.sqrt(3);
    const t = (tool.cutRadius + half - best) / (2 * half);
    return t < 0 ? 0 : t > 1 ? 1 : t;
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
          if (field.fill[index] === 0) continue;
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
  private interiorCandidates(tool: DigTool, out: number[], padOverride?: number): void {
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

    const pad = padOverride ?? tool.cutRadius;
    const hx = tool.half.x + pad;
    const hy = tool.half.y + pad;
    const hz = tool.half.z + pad;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const index = field.cellIndex(cx, cy, cz);
          if (field.fill[index] === 0) continue;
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

    const cellX = field.cellCenterX(field.cellX(cellIndex));
    const cellY = field.cellCenterY(field.cellY(cellIndex));
    const cellZ = field.cellCenterZ(field.cellZ(cellIndex));

    // Uma parte nasce no dente e **voa** para a concha: é o que se vê na pá
    // entrando na terra. O resto já nasce dentro (garante que carrega).
    let remaining = volume;
    const flyVolume = volume * SOIL_CONFIG.digFlyShare;
    if (flyVolume > 1e-6) {
      const radius = radiusForSphereVolume(flyVolume);
      let dx = this.center.x - cellX;
      let dy = this.center.y - cellY;
      let dz = this.center.z - cellZ;
      const distance = Math.hypot(dx, dy, dz) || 1;
      const speed = 1.6 + Math.min(2.4, distance * 1.1);
      dx = (dx / distance) * speed;
      dy = (dy / distance) * speed + 1.6;
      dz = (dz / distance) * speed;
      if (this.particles.spawnGrain(cellX, cellY, cellZ, dx, dy, dz, radius)) {
        remaining = volume - flyVolume;
      }
    }

    const clodShare = remaining * SOIL_CONFIG.clodFraction;
    this.clodAcc += clodShare;
    this.grainAcc += remaining - clodShare;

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
      const volume = Math.min(this.clodAcc, SOIL_CONFIG.clodMaxVolume);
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

  /** Altura da superfície escavável em (x, z) — diagnóstico e bancada. */
  surfaceHeight(x: number, z: number): number {
    return this.field.surfaceY(x, z);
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
