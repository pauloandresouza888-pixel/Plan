/**
 * Terra solta: grãos e torrões.
 *
 * - **grão**: corpo rígido com um colisor esférico (raio 0,08–0,12 m). Muitos
 *   grãos juntos escorrem como água densa: atrito alto, restituição baixa e
 *   amortecimento moderado.
 * - **torrão**: UM corpo rígido com 3 a 7 colisores esféricos (compound). Não é
 *   grão colado por junta. Quebra em corpos menores quando a variação de
 *   velocidade por passo passa de `clodBreakSpeed`.
 *
 * Regras de volume (conservação): cada partícula carrega o **seu** volume
 * (esfera é 4/3·π·r³; torrão é a soma das esferas dos colisores) e, ao assentar,
 * devolve exatamente esse volume para o campo de voxels.
 *
 * Orçamento: grãos + torrões nunca passam do limite do preset; ao estourar, as
 * partículas mais distantes da máquina viram voxel na hora.
 *
 * Desenho: dois `InstancedMesh` (um para grãos, outro para as esferas dos
 * torrões, que é o que dá o aspecto de torrão). As matrizes são reescritas a
 * cada quadro em buffers reaproveitados — nenhuma alocação por quadro.
 */
import * as THREE from 'three';
import { RAPIER, type Physics, type RigidBody } from '../physics/physics';
import { SOIL_GROUPS } from '../physics/collisionGroups';
import { COLORS } from '../render/palette';
import { getSoilTextures } from '../render/soilTexture';
import { DustAndShadows } from './dust';
import type { Rng } from '../core/rng';
import { radiusForSphereVolume, SOIL_CONFIG, sphereVolume } from '../config/terra';
import type { DigTool } from '../machines/machine';
import type { SoilField } from './soilField';

interface Grain {
  body: RigidBody;
  radius: number;
  volume: number;
  rest: number;
  /** Achatamento próprio (a pá não corta dois pedaços iguais). */
  sx: number;
  sy: number;
  sz: number;
  /** Tom próprio, para a carga não parecer um bloco de cor única. */
  tint: number;
}

interface ClodSphere {
  ox: number;
  oy: number;
  oz: number;
  r: number;
}

interface Clod {
  body: RigidBody;
  volume: number;
  spheres: ClodSphere[];
  prevVX: number;
  prevVY: number;
  prevVZ: number;
  rest: number;
}

export interface SoilParticleStats {
  grains: number;
  clods: number;
  /** Conversões (partícula -> voxel) neste passo. */
  conversions: number;
  /** Conversões desde o início (não zera por passo). */
  conversionsTotal: number;
  /** Quebras de torrão neste passo. */
  breaks: number;
  /** Quebras desde o início (não zera por passo). */
  breaksTotal: number;
  /** Terra perdida (m³): fora do mapa ou sem espaço para virar voxel. */
  losses: number;
  lossesBounds: number;
  lossesNoRoom: number;
  spawned: number;
  budget: number;
}

const GRAIN_CAPACITY = SOIL_CONFIG.budget.high;
const CLOD_INSTANCE_CAPACITY = 4096;

/** Esfera de raio 1 com os vértices deslocados: pedaço de terra, não bolha. */
function makeFragmentGeometry(
  radius: number,
  detail: number,
  jitter: number,
  flatness: number,
): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    // mesmo deslocamento para vértice na mesma posição (senão a face se abre)
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let factor = seen.get(key);
    if (factor === undefined) {
      // hash barato e determinístico da posição
      const h =
        Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719) * 43758.5453;
      const t = h - Math.floor(h);
      factor = 1 - jitter * 0.5 + t * jitter;
      seen.set(key, factor);
    }
    // achata no eixo y: torrão de terra é mais largo que alto
    v.multiplyScalar(factor);
    v.y *= flatness;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

export class SoilParticles {
  private readonly grains: Grain[] = [];
  private readonly clods: Clod[] = [];

  private readonly grainMesh: THREE.InstancedMesh;
  private readonly clodMesh: THREE.InstancedMesh;
  private readonly grainGeometry: THREE.BufferGeometry;
  private readonly clodGeometry: THREE.BufferGeometry;
  private readonly grainMaterial: THREE.MeshStandardMaterial;
  private readonly clodMaterial: THREE.MeshStandardMaterial;

  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  private readonly ccdActive = new Map<number, boolean>();
  /** Grade espacial da coesão: célula -> índices de grãos. Reaproveitada. */
  private readonly bondCells = new Map<number, number[]>();
  private readonly bondScratch: number[] = [];
  private readonly bondKeys: number[] = [];
  /** Diagnóstico: vínculos de coesão aplicados no último passo. */
  bondLinks = 0;
  bondImpulse = 0;
  private budget = SOIL_CONFIG.budget.medium;
  private grainVolumeTotal = 0;
  private clodVolumeTotal = 0;
  /**
   * Zonas em que a terra solta **não** pode virar voxel: o interior e a casca da
   * concha. Sem isto a terra que o jogador está carregando virava terreno fixo
   * dentro da caçamba (e a caçamba "travava" com um bloco de terra dentro).
   */
  private readonly zones: Array<{ body: RigidBody; center: THREE.Vector3; half: THREE.Vector3 }> = [];
  private readonly zoneLocal = new THREE.Vector3();
  private readonly zoneQuat = new THREE.Quaternion();
  private readonly zoneOffset = new THREE.Vector3();
  private readonly grainTint = new THREE.Color();
  private readonly visuals: DustAndShadows;
  private readonly shadowList: number[] = [];

  readonly stats: SoilParticleStats = {
    grains: 0,
    clods: 0,
    conversions: 0,
    conversionsTotal: 0,
    breaks: 0,
    breaksTotal: 0,
    losses: 0,
    lossesBounds: 0,
    lossesNoRoom: 0,
    spawned: 0,
    budget: SOIL_CONFIG.budget.medium,
  };

  constructor(
    scene: THREE.Scene,
    private readonly physics: Physics,
    private readonly field: SoilField,
    private readonly rng: Rng,
  ) {
    // Raio 1 e escalado por instância: um único geometry para todos.
    // A forma é **fragmento**, não bola: esfera com os vértices empurrados para
    // fora/dentro e faces planas. Bolinha perfeita lê como bolha de sabão; terra
    // na pá é pedaço com quina.
    this.grainGeometry = makeFragmentGeometry(1, 1, 0.22, 0.7);
    this.clodGeometry = makeFragmentGeometry(1, 0, 0.28, 1.0);
    // Mesma terra da malha: grão e torrão saem da pá com o mesmo grão do chão.
    const soilTextures = getSoilTextures();
    const soilMaterial = (tint: number): THREE.MeshStandardMaterial => {
      const material = new THREE.MeshStandardMaterial({
        color: tint,
        map: soilTextures.map,
        normalMap: soilTextures.normalMap,
        roughness: 1,
        metalness: 0,
      });
      material.normalScale.set(0.7, 0.7);
      return material;
    };
    this.grainMaterial = soilMaterial(COLORS.dirt);
    this.clodMaterial = soilMaterial(darken(COLORS.dirt, 0.8));

    this.grainMesh = new THREE.InstancedMesh(this.grainGeometry, this.grainMaterial, GRAIN_CAPACITY);
    this.grainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.grainMesh.frustumCulled = false;
    this.grainMesh.count = 0;
    this.grainMesh.name = 'graos';

    this.clodMesh = new THREE.InstancedMesh(this.clodGeometry, this.clodMaterial, CLOD_INSTANCE_CAPACITY);
    this.clodMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.clodMesh.frustumCulled = false;
    this.clodMesh.count = 0;
    this.clodMesh.name = 'torroes';

    scene.add(this.grainMesh, this.clodMesh);

    // Poeira e sombra de contato: só desenho, não entram na física nem no volume.
    this.visuals = new DustAndShadows(scene, GRAIN_CAPACITY);
  }

  // ---------- estado ----------

  /** Contadores de poeira/sombra (bancada: provar que existe e que é limitado). */
  get visualStats(): { puffs: number; puffsTotal: number; puffsMax: number; shadows: number; shadowsMax: number } {
    return this.visuals.stats;
  }

  get grainCount(): number {
    return this.grains.length;
  }

  get clodCount(): number {
    return this.clods.length;
  }

  /** Partículas ativas = grãos + torrões (é o que o orçamento limita). */
  get count(): number {
    return this.grains.length + this.clods.length;
  }

  get activeBudget(): number {
    return this.budget;
  }

  setBudget(value: number): void {
    this.budget = Math.max(1, Math.floor(value));
    this.stats.budget = this.budget;
  }

  get volumeInGrains(): number {
    return this.grainVolumeTotal;
  }

  /** Volumes (m³) dos torrões ativos — diagnóstico e bancada de terra. */
  clodVolumes(): number[] {
    return this.clods.map((clod) => clod.volume);
  }

  get volumeInClods(): number {
    return this.clodVolumeTotal;
  }

  /**
   * Atualiza as zonas ocupadas pelas máquinas (concha). Chamado por
   * `SoilSystem.update` antes da escavação.
   */
  setNoSettleZones(tools: readonly DigTool[]): void {
    this.zones.length = 0;
    for (const tool of tools) {
      this.zones.push({ body: tool.body, center: tool.center.clone(), half: tool.half.clone() });
    }
  }

  /** Verdadeiro se o ponto está dentro de uma concha (não pode assentar). */
  insideMachine(x: number, y: number, z: number): boolean {
    for (const zone of this.zones) {
      const t = zone.body.translation();
      const r = zone.body.rotation();
      this.zoneQuat.set(r.x, r.y, r.z, r.w).invert();
      this.zoneOffset.set(x - t.x, y - t.y, z - t.z).applyQuaternion(this.zoneQuat);
      const dx = Math.abs(this.zoneOffset.x - zone.center.x);
      const dy = Math.abs(this.zoneOffset.y - zone.center.y);
      const dz = Math.abs(this.zoneOffset.z - zone.center.z);
      // Folga: a terra que encosta na casca também não deve cristalizar.
      if (dx <= zone.half.x + 0.12 && dy <= zone.half.y + 0.12 && dz <= zone.half.z + 0.12) return true;
    }
    return false;
  }

  // ---------- criação ----------

  /** Cria um grão com volume `volume` (m³). Devolve false se não houver espaço. */
  spawnGrain(x: number, y: number, z: number, vx: number, vy: number, vz: number, radius: number): boolean {
    if (this.grains.length >= GRAIN_CAPACITY) return false;
    let desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinvel(vx, vy, vz)
      .setLinearDamping(SOIL_CONFIG.linearDamping)
      .setAngularDamping(SOIL_CONFIG.angularDamping)
      .setCcdEnabled(false);
    // Esfera não tem orientação visível: travar a rotação tira 3 graus de
    // liberdade por grão do solver.
    if (SOIL_CONFIG.lockGrainRotation) desc = desc.lockRotations();
    const body = this.physics.createBody(desc);
    // Raio físico = desenho = colisor. Volume e massa saem daqui, então a
    // densidade da config é a densidade de verdade da terra.
    const collider = RAPIER.ColliderDesc.ball(radius * SOIL_CONFIG.grainColliderScale)
      .setDensity(SOIL_CONFIG.grainDensity)
      .setFriction(SOIL_CONFIG.friction)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(SOIL_CONFIG.restitution)
      .setCollisionGroups(SOIL_GROUPS);
    this.physics.createCollider(collider, body);

    const volume = sphereVolume(radius * SOIL_CONFIG.grainColliderScale);
    this.grains.push({
      body,
      radius,
      volume,
      rest: 0,
      sx: 0.85 + this.rng.next() * 0.3,
      sy: 0.7 + this.rng.next() * 0.35,
      sz: 0.85 + this.rng.next() * 0.3,
      tint: 0.86 + this.rng.next() * 0.28,
    });
    this.grainVolumeTotal += volume;
    this.stats.spawned++;
    return true;
  }

  /** Volume de cada grão ativo (m³) — diagnóstico e testes de conservação. */
  grainVolumes(): number[] {
    const out: number[] = [];
    for (const grain of this.grains) {
      if (grain.body.isValid() === false) continue;
      out.push(grain.volume);
    }
    return out;
  }

  /**
   * Existe grão ativo a menos de `radius` do ponto? Usado antes de criar um
   * corpo novo: dois grãos nascidos no mesmo lugar se interpenetram, o solver
   * gasta o quadro inteiro empurrando-os e a terra parece dura. Melhor segurar
   * o volume em trânsito e tentar de novo no passo seguinte.
   */
  grainNear(x: number, y: number, z: number, radius: number): boolean {
    for (const grain of this.grains) {
      if (grain.body.isValid() === false) continue;
      const t = grain.body.translation();
      const dx = t.x - x;
      const dy = t.y - y;
      const dz = t.z - z;
      // 0,95 × soma dos raios: encosta sem sobrepor. Sobrepor é o que faz a
      // concha aceitar 3× o próprio volume e a terra virar bloco.
      const min = (radius + grain.radius) * 0.95;
      if (dx * dx + dy * dy + dz * dz < min * min) return true;
    }
    return false;
  }

  /**
   * Cria um torrão (compound de 3 a 7 esferas) com o volume pedido.
   * O volume do torrão é exatamente a soma das esferas: é assim que a
   * conservação de volume continua valendo na troca voxel -> torrão.
   */
  spawnClod(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    volume: number,
    sphereCount?: number,
  ): boolean {
    if (this.clods.length >= CLOD_INSTANCE_CAPACITY) return false;
    const n = Math.max(
      SOIL_CONFIG.clodSpheresMin,
      Math.min(SOIL_CONFIG.clodSpheresMax, sphereCount ?? Math.round(SOIL_CONFIG.clodSpheresMin + this.rng.next() * 4)),
    );
    const radius = radiusForSphereVolume(volume / n);
    if (!Number.isFinite(radius) || radius <= 0) return false;

    const body = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinvel(vx, vy, vz)
        .setLinearDamping(SOIL_CONFIG.linearDamping)
        .setAngularDamping(SOIL_CONFIG.angularDamping)
        .setCcdEnabled(false),
    );

    const spheres: ClodSphere[] = [];
    for (let i = 0; i < n; i++) {
      // Blob: deslocamentos pequenos para as esferas se sobreporem e parecerem
      // um torrão, não um cacho solto.
      const ox = (this.rng.next() - 0.5) * radius * 1.1;
      const oy = (this.rng.next() - 0.5) * radius * 0.8;
      const oz = (this.rng.next() - 0.5) * radius * 1.1;
      spheres.push({ ox, oy, oz, r: radius });
      const collider = RAPIER.ColliderDesc.ball(radius * SOIL_CONFIG.clodColliderScale)
        .setTranslation(ox, oy, oz)
        .setDensity(SOIL_CONFIG.grainDensity)
        .setFriction(SOIL_CONFIG.friction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(SOIL_CONFIG.restitution)
        .setCollisionGroups(SOIL_GROUPS);
      this.physics.createCollider(collider, body);
    }

    const v = body.linvel();
    this.clods.push({
      body,
      volume: n * sphereVolume(radius),
      spheres,
      prevVX: v.x,
      prevVY: v.y,
      prevVZ: v.z,
      rest: 0,
    });
    this.clodVolumeTotal += n * sphereVolume(radius);
    this.stats.spawned++;
    return true;
  }

  /** Diagnóstico/testes: corpo do grão de índice i. */
  grainBodyAt(index: number): RigidBody | null {
    return this.grains[index]?.body ?? null;
  }

  /** Diagnóstico/testes: corpo do torrão de índice i. */
  clodBodyAt(index: number): RigidBody | null {
    return this.clods[index]?.body ?? null;
  }

  /** Quantos corpos de terra estão dormindo (diagnóstico de desempenho). */
  sleepingCount(): number {
    let sleeping = 0;
    for (const grain of this.grains) if (grain.body.isSleeping()) sleeping++;
    for (const clod of this.clods) if (clod.body.isSleeping()) sleeping++;
    return sleeping;
  }

  // ---------- ciclo por passo ----------

  update(dt: number, focus: THREE.Vector3): void {
    this.stats.conversions = 0;
    this.stats.breaks = 0;

    this.updateGrains(dt);
    this.applyCohesion();
    this.updateClods(dt);
    this.cullOutOfBounds();
    this.enforceBudget(focus);
    this.syncInstances(dt);

    this.stats.grains = this.grains.length;
    this.stats.clods = this.clods.length;
    this.stats.budget = this.budget;
  }

  private updateGrains(dt: number): void {
    for (let i = this.grains.length - 1; i >= 0; i--) {
      const grain = this.grains[i];
      const p = grain.body.translation();
      const v = grain.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      this.clampSpeed(grain.body, v.x, v.y, v.z, speed);
      this.applyRollingResistance(grain.body, p.x, p.y, p.z, speed, dt);
      // Rede de segurança: se por qualquer motivo a partícula estiver dentro de
      // terra sólida (penetração, teleporte), o volume volta para os voxels em
      // vez de a partícula ficar presa ou ser perdida.
      const cx = this.field.cellFromWorldX(p.x);
      const cy = this.field.cellFromWorldY(p.y);
      const cz = this.field.cellFromWorldZ(p.z);
      if (this.field.isSolid(cx, cy, cz)) {
        this.settleBody(grain.body, p.x, p.y, p.z, grain.volume);
        this.grainVolumeTotal -= grain.volume;
        this.grains.splice(i, 1);
        this.stats.conversions++;
        this.stats.conversionsTotal++;
        continue;
      }

      const still = grain.body.isSleeping() || speed < SOIL_CONFIG.settleSpeed;
      grain.rest = still ? grain.rest + dt : Math.max(0, grain.rest - dt * 2);
      if (grain.rest > SOIL_CONFIG.sleepAfter && !grain.body.isSleeping()) grain.body.sleep();

      if (grain.rest >= SOIL_CONFIG.settleTime && this.stats.conversions < SOIL_CONFIG.maxConversions) {
        if (this.canSettleAt(p.x, p.y, p.z)) {
          this.settleBody(grain.body, p.x, p.y, p.z, grain.volume);
          this.grainVolumeTotal -= grain.volume;
          this.grains.splice(i, 1);
          this.stats.conversions++;
        this.stats.conversionsTotal++;
        } else {
          grain.rest = 0;
        }
      }
    }
  }

  private updateClods(dt: number): void {
    for (let i = this.clods.length - 1; i >= 0; i--) {
      const clod = this.clods[i];
      const p = clod.body.translation();
      const v = clod.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      this.clampSpeed(clod.body, v.x, v.y, v.z, speed);
      this.applyRollingResistance(clod.body, p.x, p.y, p.z, speed, dt);

      // Quebra por impacto: variação de velocidade entre dois passos.
      // Exige também que o torrão **estivesse rápido** antes do passo: encostado
      // no chão ele leva um tranco do contato (medido: 3 torrões quebravam com
      // empurrão de 0,3 m/s) e isso não é pancada, é repouso.
      const prevSpeed = Math.hypot(clod.prevVX, clod.prevVY, clod.prevVZ);
      const dvx = v.x - clod.prevVX;
      const dvy = v.y - clod.prevVY;
      const dvz = v.z - clod.prevVZ;
      clod.prevVX = v.x;
      clod.prevVY = v.y;
      clod.prevVZ = v.z;
      const dv = Math.hypot(dvx, dvy, dvz);
      if (dv > SOIL_CONFIG.clodBreakSpeed && prevSpeed > 1.2) {
        this.breakClod(i, p.x, p.y, p.z, v.x, v.y, v.z);
        continue;
      }

      // Mesma rede de segurança dos grãos (ver updateGrains).
      const ccx = this.field.cellFromWorldX(p.x);
      const ccy = this.field.cellFromWorldY(p.y);
      const ccz = this.field.cellFromWorldZ(p.z);
      if (this.field.isSolid(ccx, ccy, ccz)) {
        this.settleBody(clod.body, p.x, p.y, p.z, clod.volume);
        this.clodVolumeTotal -= clod.volume;
        this.clods.splice(i, 1);
        this.stats.conversions++;
        this.stats.conversionsTotal++;
        continue;
      }

      const still = clod.body.isSleeping() || speed < SOIL_CONFIG.settleSpeed;
      clod.rest = still ? clod.rest + dt : Math.max(0, clod.rest - dt * 2);
      if (clod.rest > SOIL_CONFIG.sleepAfter && !clod.body.isSleeping()) clod.body.sleep();
      if (clod.rest >= SOIL_CONFIG.settleTime && this.stats.conversions < SOIL_CONFIG.maxConversions) {
        if (this.canSettleAt(p.x, p.y, p.z)) {
          this.settleBody(clod.body, p.x, p.y, p.z, clod.volume);
          this.clodVolumeTotal -= clod.volume;
          this.clods.splice(i, 1);
          this.stats.conversions++;
        this.stats.conversionsTotal++;
        } else {
          clod.rest = 0;
        }
      }
    }
  }

  /**
   * Limita a velocidade e liga o CCD só quando a partícula está rápida.
   *
   * O colisor de terra é um trimesh (sem espessura): uma esfera que anda mais
   * que o próprio diâmetro num passo atravessa a parede. Travar a velocidade em
   * 6 m/s (0,1 m por passo, diâmetro 0,14 m) resolve na maioria dos casos e o
   * CCD cobre o resto — ligado por partícula, só enquanto ela está rápida, que
   * é o que evita pagar CCD em 600 corpos parados.
   */
  private clampSpeed(body: RigidBody, vx: number, vy: number, vz: number, speed: number): void {
    if (speed > SOIL_CONFIG.maxParticleSpeed) {
      const scale = SOIL_CONFIG.maxParticleSpeed / speed;
      body.setLinvel({ x: vx * scale, y: vy * scale, z: vz * scale }, true);
    }
    const wantsCcd = speed > 2.5;
    if (wantsCcd !== this.ccdActive.get(body.handle)) {
      body.enableCcd(wantsCcd);
      this.ccdActive.set(body.handle, wantsCcd);
    }
  }

  /** Divide o torrão em dois corpos menores, conservando o volume. */
  private breakClod(index: number, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const clod = this.clods[index];
    this.clods.splice(index, 1);
    this.ccdActive.delete(clod.body.handle);
    this.physics.removeBody(clod.body);
    this.clodVolumeTotal -= clod.volume;
    this.stats.breaks++;
    this.stats.breaksTotal++;

    const half = clod.volume / 2;
    const spread = 0.06;
    if (half >= SOIL_CONFIG.clodMinVolume * 0.5) {
      // Se um dos dois não couber (orçamento/capacidade), o volume daquela
      // metade é contado como perda em vez de sumir em silêncio.
      if (!this.spawnClod(x + spread, y, z, vx, vy + 0.2, vz, half, 3)) this.stats.losses += half;
      if (!this.spawnClod(x - spread, y, z, vx, vy + 0.2, vz, half, 3)) this.stats.losses += half;
    } else {
      // Torrão já pequeno: vira dois grãos (continua conservando o volume).
      const radius = radiusForSphereVolume(half);
      if (!this.spawnGrain(x + spread, y, z, vx, vy + 0.2, vz, radius)) this.stats.losses += sphereVolume(radius);
      if (!this.spawnGrain(x - spread, y, z, vx, vy + 0.2, vz, radius)) this.stats.losses += sphereVolume(radius);
    }
  }

  /**
   * Só assenta se a partícula estiver dentro da área de terra e próxima da
   * superfície: assim um grão parado em cima da máquina não vira voxel no ar.
   */
  private canSettleAt(x: number, y: number, z: number): boolean {
    // Terra dentro da concha (ou encostada nela) continua solta: vira voxel só
    // quando é depositada no chão, fora das máquinas.
    if (this.insideMachine(x, y, z)) return false;
    const field = this.field;
    if (x < field.originX || z < field.originZ) return false;
    if (x >= field.originX + field.areaSize || z >= field.originZ + field.areaSize) return false;
    // Um grão que caiu para dentro do terreno continua sendo terra: ele é
    // absorvido na coluna (mais fundo que a base, vira perda por limites em
    // `cullOutOfBounds`, mas dentro do mapa ele volta a ser voxel).
    if (y < field.originY - 1 || y > field.topY) return false;
    return y <= field.surfaceY(x, z) + 0.8;
  }

  /**
   * Coesão entre grãos encostados (terra molhada/compactada tem isso; areia
   * pura não tem, mas é o único caminho para o monte chegar aos 30–35° da foto,
   * porque aumentar o atrito global quebrava o despejo — ver §3d).
   *
   * Só age onde a terra está **empilhada**: grão lento, fora das máquinas.
   * Dois grãos dentro do alcance que estão **se separando** recebem um impulso
   * que anula parte dessa separação (tração), limitado por `cohesion`. Ela não
   * empurra, só segura: grão que se aproxima não é afetado, então a terra
   * continua caindo e assentando normalmente.
   *
   * Custo: grade espacial de célula 0,45 m, ~27 vizinhos por grão. Sem isso
   * seria O(n²) com ~300 grãos por passo.
   */
  private applyCohesion(): void {
    this.bondLinks = 0;
    this.bondImpulse = 0;
    const strength = SOIL_CONFIG.cohesion;
    if (strength <= 0 || this.grains.length < 2) return;
    const cell = 0.45;
    const cells = this.bondCells;
    cells.clear();
    const keys: number[] = this.bondKeys;
    keys.length = 0;
    const reach = SOIL_CONFIG.cohesionRange;
    const maxSpeed = SOIL_CONFIG.cohesionSpeed;

    for (let i = 0; i < this.grains.length; i += 1) {
      const grain = this.grains[i];
      const p = grain.body.translation();
      // Grão em queda/voando e grão dentro da concha não criam vínculo.
      const v = grain.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed > maxSpeed || grain.body.isSleeping()) {
        keys.push(-1);
        continue;
      }
      if (this.insideMachine(p.x, p.y, p.z)) {
        keys.push(-1);
        continue;
      }
      const ix = Math.floor(p.x / cell);
      const iy = Math.floor(p.y / cell);
      const iz = Math.floor(p.z / cell);
      const key = ix * 73856093 + iy * 19349663 + iz * 83492791;
      keys.push(key);
      let bucket = cells.get(key);
      if (!bucket) {
        bucket = [];
        cells.set(key, bucket);
      }
      bucket.push(i);
    }

    for (let i = 0; i < this.grains.length; i += 1) {
      const keyA = keys[i];
      if (keyA < 0) continue;
      const grainA = this.grains[i];
      const pa = grainA.body.translation();
      const va = grainA.body.linvel();
      const ix = Math.floor(pa.x / cell);
      const iy = Math.floor(pa.y / cell);
      const iz = Math.floor(pa.z / cell);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const bucket = cells.get(
              (ix + dx) * 73856093 + (iy + dy) * 19349663 + (iz + dz) * 83492791,
            );
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b += 1) {
              const j = bucket[b];
              if (j <= i) continue;
              const grainB = this.grains[j];
              const pb = grainB.body.translation();
              let nx = pb.x - pa.x;
              let ny = pb.y - pa.y;
              let nz = pb.z - pa.z;
              const d2 = nx * nx + ny * ny + nz * nz;
              const limit = (grainA.radius + grainB.radius) * reach;
              if (d2 > limit * limit || d2 < 1e-8) continue;
              const d = Math.sqrt(d2);
              nx /= d;
              ny /= d;
              nz /= d;
              const vb = grainB.body.linvel();
              // Velocidade de separação (positiva = as pontas se afastando).
              const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny + (vb.z - va.z) * nz;
              if (vn <= 0.02) continue;
              const massA = grainA.body.mass();
              const massB = grainB.body.mass();
              // Impulso que anula `strength` da separação, repartido por massa
              // reduzida: cada corpo leva o que a lei de ação e reação manda.
              const jImpulse = vn * strength * ((massA * massB) / (massA + massB));
              if (jImpulse <= 0) continue;
              grainA.body.applyImpulse(
                { x: nx * jImpulse, y: ny * jImpulse, z: nz * jImpulse },
                true,
              );
              grainB.body.applyImpulse(
                { x: -nx * jImpulse, y: -ny * jImpulse, z: -nz * jImpulse },
                true,
              );
              this.bondLinks += 1;
              this.bondImpulse += jImpulse;
            }
          }
        }
      }
    }
    // Fim do passo: os baldes da grade ficam para o próximo (nada é liberado
    // por quadro — a grade é reaproveitada, só esvaziada no começo).
    for (const bucket of cells.values()) bucket.length = 0;
  }

  /**
   * Resistência ao rolamento: freia o **giro** de partícula que está rolando
   * devagar no chão. Grão esférico não tem essa força e rola como bola de gude
   * ladeira abaixo, e é isso que deixava o monte raso (era o grão rolando até
   * parar longe). Partícula rápida (caindo, voando) e partícula dentro das
   * máquinas ficam de fora: na concha a terra tem de continuar solta.
   */
  private applyRollingResistance(body: RigidBody, x: number, y: number, z: number, speed: number, dt: number): void {
    if (speed > SOIL_CONFIG.rollingSpeed) return;
    if (this.insideMachine(x, y, z)) return;
    const w = body.angvel();
    if (w.x === 0 && w.y === 0 && w.z === 0) return;
    const k = Math.exp(-SOIL_CONFIG.rollingResistance * dt);
    body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
  }

  private settleBody(body: RigidBody, x: number, y: number, z: number, volume: number): void {
    this.ccdActive.delete(body.handle);
    this.physics.removeBody(body);
    // terra assentando levanta pó (não é todo grão: senão vira fumaça)
    if (this.visuals.chance(0.18)) this.visuals.puff(x, y, z, Math.min(1, volume / 0.01));
    const leftover = this.field.addVolumeNear(x, y, z, volume);
    // Sem espaço (caso extremo de monte até o topo do mapa): conta como perda.
    if (leftover > 0) {
      this.stats.losses += leftover;
      this.stats.lossesNoRoom += leftover;
    }
  }

  private cullOutOfBounds(): void {
    const field = this.field;
    const margin = 2;
    const minX = field.originX - margin;
    const maxX = field.originX + field.areaSize + margin;
    const minZ = field.originZ - margin;
    const maxZ = field.originZ + field.areaSize + margin;
    const minY = field.originY - 3;

    for (let i = this.grains.length - 1; i >= 0; i--) {
      const p = this.grains[i].body.translation();
      if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ || p.y < minY) {
        this.stats.losses += this.grains[i].volume;
        this.stats.lossesBounds += this.grains[i].volume;
        this.grainVolumeTotal -= this.grains[i].volume;
        this.physics.removeBody(this.grains[i].body);
        this.grains.splice(i, 1);
      }
    }
    for (let i = this.clods.length - 1; i >= 0; i--) {
      const p = this.clods[i].body.translation();
      if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ || p.y < minY) {
        this.stats.losses += this.clods[i].volume;
        this.stats.lossesBounds += this.clods[i].volume;
        this.clodVolumeTotal -= this.clods[i].volume;
        this.physics.removeBody(this.clods[i].body);
        this.clods.splice(i, 1);
      }
    }
  }

  /**
   * Mantém o número de partículas dentro do orçamento do preset.
   *
   * Só converte partícula **parada** e **fora das máquinas**. Partícula em queda
   * e terra dentro da concha não são congeladas para "fazer caber": nesse caso o
   * orçamento é ultrapassado de propósito (por pouco) e novos grãos param de
   * nascer até o número voltar. Foi assim que o defeito "a pilha vira bloco no
   * ar" apareceu.
   */
  private enforceBudget(focus: THREE.Vector3): void {
    while (this.count > this.budget) {
      let bestDist = -1;
      let bestKind: 'grain' | 'clod' = 'grain';
      let bestIndex = -1;

      const eligible = (body: RigidBody, p: { x: number; y: number; z: number }): boolean => {
        if (this.insideMachine(p.x, p.y, p.z)) return false;
        if (body.isSleeping()) return true;
        const v = body.linvel();
        return Math.hypot(v.x, v.y, v.z) <= SOIL_CONFIG.settleSpeed * 2;
      };

      for (let i = 0; i < this.grains.length; i++) {
        const body = this.grains[i].body;
        const p = body.translation();
        if (!eligible(body, p)) continue;
        const d = (p.x - focus.x) ** 2 + (p.y - focus.y) ** 2 + (p.z - focus.z) ** 2;
        if (d > bestDist) {
          bestDist = d;
          bestIndex = i;
          bestKind = 'grain';
        }
      }
      for (let i = 0; i < this.clods.length; i++) {
        const body = this.clods[i].body;
        const p = body.translation();
        if (!eligible(body, p)) continue;
        const d = (p.x - focus.x) ** 2 + (p.y - focus.y) ** 2 + (p.z - focus.z) ** 2;
        if (d > bestDist) {
          bestDist = d;
          bestIndex = i;
          bestKind = 'clod';
        }
      }
      if (bestIndex < 0) break;

      if (bestKind === 'grain') {
        const grain = this.grains[bestIndex];
        const p = grain.body.translation();
        this.settleBody(grain.body, p.x, p.y, p.z, grain.volume);
        this.grainVolumeTotal -= grain.volume;
        this.grains.splice(bestIndex, 1);
      } else {
        const clod = this.clods[bestIndex];
        const p = clod.body.translation();
        this.settleBody(clod.body, p.x, p.y, p.z, clod.volume);
        this.clodVolumeTotal -= clod.volume;
        this.clods.splice(bestIndex, 1);
      }
      this.stats.conversions++;
        this.stats.conversionsTotal++;
    }
  }

  // ---------- desenho ----------

  private syncInstances(dt: number): void {
    let grains = 0;
    for (const grain of this.grains) {
      if (grains >= GRAIN_CAPACITY) break;
      const t = grain.body.translation();
      const r = grain.body.rotation();
      this.quat.set(r.x, r.y, r.z, r.w);
      this.offset.set(t.x, t.y, t.z);
      const visual = grain.radius * SOIL_CONFIG.grainVisualScale;
      this.scale.set(visual * grain.sx, visual * grain.sy, visual * grain.sz);
      this.matrix.compose(this.offset, this.quat, this.scale);
      this.grainMesh.setMatrixAt(grains, this.matrix);
      this.grainTint.setScalar(grain.tint);
      this.grainMesh.setColorAt(grains, this.grainTint);
      grains++;
    }
    this.grainMesh.count = grains;
    this.grainMesh.instanceMatrix.needsUpdate = true;
    if (this.grainMesh.instanceColor) this.grainMesh.instanceColor.needsUpdate = true;

    let clodInstances = 0;
    for (const clod of this.clods) {
      const t = clod.body.translation();
      const r = clod.body.rotation();
      this.quat.set(r.x, r.y, r.z, r.w);
      for (const sphere of clod.spheres) {
        if (clodInstances >= CLOD_INSTANCE_CAPACITY) break;
        this.offset.set(sphere.ox, sphere.oy, sphere.oz).applyQuaternion(this.quat);
        this.offset.x += t.x;
        this.offset.y += t.y;
        this.offset.z += t.z;
        const visual = sphere.r * SOIL_CONFIG.clodVisualScale;
        this.scale.set(visual, visual, visual);
        this.matrix.compose(this.offset, this.quat, this.scale);
        this.clodMesh.setMatrixAt(clodInstances, this.matrix);
        clodInstances++;
      }
    }
    this.clodMesh.count = clodInstances;
    this.clodMesh.instanceMatrix.needsUpdate = true;

    // ---- sombra de contato (só perto do chão) ----
    const shadows = this.shadowList;
    shadows.length = 0;
    for (const grain of this.grains) {
      const t = grain.body.translation();
      const ground = this.field.surfaceY(t.x, t.z);
      const heightAbove = t.y - ground;
      if (heightAbove > grain.radius * 2.5 || heightAbove < -grain.radius * 4) continue;
      const fade = Math.max(0, 1 - Math.max(0, heightAbove) / (grain.radius * 2.5));
      shadows.push(t.x, t.z, grain.radius * (1.9 + fade * 0.9) * fade);
    }
    for (const clod of this.clods) {
      const t = clod.body.translation();
      const ground = this.field.surfaceY(t.x, t.z);
      const biggest = clod.spheres.reduce((max, sphere) => Math.max(max, sphere.r), 0);
      const heightAbove = t.y - ground;
      if (heightAbove > biggest * 2.5) continue;
      const fade = Math.max(0, 1 - Math.max(0, heightAbove) / (biggest * 2.5));
      shadows.push(t.x, t.z, biggest * (2.0 + fade) * fade);
    }
    this.visuals.update(dt, shadows, (x, z) => this.field.surfaceY(x, z));
  }

  // ---------- manutenção ----------

  /** Remove todas as partículas (reinício do canteiro / fim de teste). */
  clear(): void {
    for (const grain of this.grains) this.physics.removeBody(grain.body);
    for (const clod of this.clods) this.physics.removeBody(clod.body);
    this.ccdActive.clear();
    this.grains.length = 0;
    this.clods.length = 0;
    this.grainVolumeTotal = 0;
    this.clodVolumeTotal = 0;
    this.grainMesh.count = 0;
    this.clodMesh.count = 0;
  }

  dispose(): void {
    this.clear();
    this.grainGeometry.dispose();
    this.clodGeometry.dispose();
    this.grainMaterial.dispose();
    this.clodMaterial.dispose();
    this.grainMesh.removeFromParent();
    this.clodMesh.removeFromParent();
    this.visuals.dispose();
  }
}

/** Escurece uma cor (usada para diferenciar torrão de grão). */
function darken(color: number, factor: number): number {
  const c = new THREE.Color(color);
  c.multiplyScalar(factor);
  return c.getHex();
}
