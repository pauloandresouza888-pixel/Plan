/**
 * Base comum das máquinas.
 *
 * Responsabilidades:
 * - manter a lista de peças (corpo físico + malha) e sincronizar a renderização;
 * - monitorar o esforço de cada junta e romper o grupo quando passa do limite;
 * - reconstruir a máquina inteira (reboque/conserto) sem vazar corpos no Rapier;
 * - expor âncoras de câmera (foco e cabine).
 */
import * as THREE from 'three';
import type { ImpulseJoint, RigidBody } from '../physics/physics';
import type { Physics } from '../physics/physics';
import { JointLink, type JointLinkOptions } from '../physics/jointMonitor';
import type { EventBus } from '../core/events';
import type { MachineId, MachineState } from '../core/gameState';
import type { DieselEngine } from './dieselEngine';
import { ptBR } from '../i18n/pt-BR';
import { uniqueMachineMaterial } from '../render/palette';

export interface MachineControls {
  drive: number;
  steer: number;
  boom: number;
  arm: number;
  bucket: number;
  slew: number;
  bed: number;
}

export const NEUTRAL_CONTROLS: MachineControls = {
  drive: 0,
  steer: 0,
  boom: 0,
  arm: 0,
  bucket: 0,
  slew: 0,
  bed: 0,
};

export interface Part {
  id: string;
  labelKey: string;
  body: RigidBody;
  mesh: THREE.Object3D;
  materials: THREE.MeshPhongMaterial[];
  squash: number;
  flash: number;
}

/**
 * Ferramenta de escavação: a concha.
 *
 * O corte tem duas fontes, e só elas removem terra:
 *
 * 1. **volume interno** — o centro da célula dentro da caixa interna da concha;
 * 2. **trajetória dos dentes** — a borda de corte (`edge`) varre de um passo
 *    para o outro, transformada pela pose real do corpo; as células a menos de
 *    `cutRadius` do segmento percorrido são cortadas.
 *
 * A segunda fonte é o que substitui a antiga "mordida" fixa para baixo no eixo
 * do mundo: ela usa a trajetória real dos dentes, então funciona com a concha em
 * qualquer inclinação e com qualquer velocidade do braço. A casca continua com
 * colisor no chão escavável: a concha **não atravessa** terra intacta, ela
 * remove o que a borda de corte quebrou.
 */
export interface DigTool {
  body: RigidBody;
  /** Centro da caixa interna, no espaço local do corpo (m). */
  center: THREE.Vector3;
  /** Meia-extensão da caixa interna (m). */
  half: THREE.Vector3;
  /** Pontos da borda de corte (dentes) no espaço local do corpo (m). */
  edge: THREE.Vector3[];
  /** Raio da faixa de corte em volta da trajetória dos dentes (m). */
  cutRadius: number;
  /**
   * Folga extra de desprendimento (m), ligada quando o operador manda levantar.
   * Sem ela a concha cheia, dentro da vala, empurra o teto de terra e não sai:
   * é a assistência de "breakout" de uma escavadeira, documentada na SPEC.
   */
  breakout?: number;
  /**
   * Comando de despejar ativo. A terra dentro da concha recebe um empurrão na
   * direção da boca: granulados reais escorrem ao abrir, um monte de esferas
   * rígidas fica preso por atrito (aproximação documentada).
   */
  dump?: boolean;
}

export const NO_DIG_TOOLS: readonly DigTool[] = [];

export interface MachineSpawn {
  x: number;
  z: number;
  yaw: number;
}

export abstract class Machine {
  readonly id: MachineId;
  readonly group = new THREE.Group();
  readonly engine: DieselEngine;
  readonly state: MachineState;
  protected readonly physics: Physics;
  protected readonly events: EventBus;
  protected readonly spawn: MachineSpawn;
  protected readonly parts: Part[] = [];
  protected readonly links: JointLink[] = [];
  private readonly breakUnits = new Map<string, { labelKey: string; links: JointLink[] }>();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly extraBodies: RigidBody[] = [];
  /**
   * Sistema de dano. Desligado, nenhuma junta rompe: é o modo de diagnóstico
   * usado na bancada para estabilizar a hidráulica antes de religar o dano.
   */
  private damageEnabled = true;

  constructor(
    id: MachineId,
    physics: Physics,
    events: EventBus,
    state: MachineState,
    engine: DieselEngine,
    scene: THREE.Scene,
    spawn: MachineSpawn,
  ) {
    this.id = id;
    this.physics = physics;
    this.events = events;
    this.state = state;
    this.engine = engine;
    this.spawn = spawn;
    this.group.name = `machine-${id}`;
    scene.add(this.group);
    // `build()` NÃO é chamado aqui: a subclasse precisa terminar de inicializar
    // seus próprios campos antes (terreno, grupos, materiais).
  }

  /** Monta corpos, juntas e malhas. Chamado pela subclasse ao fim do construtor. */
  protected abstract build(): void;
  protected abstract onUpdate(dt: number, controls: MachineControls): void;
  /** Posição local da cabine (no corpo indicado por `cabinBody`). */
  protected abstract cabinLocal: THREE.Vector3;
  protected abstract cabinBody(): RigidBody;
  /** Fator de uso do motor (0..1) que define o consumo. */
  protected abstract engineLoad(controls: MachineControls): number;

  // ---------- montagem ----------

  protected addPart(options: {
    id: string;
    labelKey: string;
    body: RigidBody;
    mesh: THREE.Object3D;
    materials?: THREE.MeshPhongMaterial[];
  }): Part {
    const part: Part = {
      id: options.id,
      labelKey: options.labelKey,
      body: options.body,
      mesh: options.mesh,
      materials: options.materials ?? [],
      squash: 0,
      flash: 0,
    };
    this.parts.push(part);
    this.group.add(options.mesh);
    return part;
  }

  protected addLink(options: Omit<JointLinkOptions, 'joint'> & { joint: ImpulseJoint }): JointLink {
    const link = new JointLink(options);
    this.links.push(link);
    let unit = this.breakUnits.get(link.breakGroup);
    if (!unit) {
      unit = { labelKey: link.labelKey, links: [] };
      this.breakUnits.set(link.breakGroup, unit);
    }
    unit.links.push(link);
    return link;
  }

  /** Registra um corpo invisível (eixo, munhão) para diagnóstico e limpeza. */
  protected trackBody(body: RigidBody): void {
    this.extraBodies.push(body);
  }

  /** Material exclusivo da peça (permite piscar sem afetar as outras). */
  protected newMaterial(color: number): THREE.MeshPhongMaterial {
    return uniqueMachineMaterial(color);
  }

  protected markShadow(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }

  // ---------- simulação ----------

  update(dt: number, controls: MachineControls): void {
    this.engine.update(dt, this.engineLoad(controls));
    this.onUpdate(dt, controls);
  }

  /** Chamado depois de cada passo de física. */
  postStep(dt: number): void {
    const world = this.physics.world;
    if (!world) return;
    for (const link of this.links) link.update(dt, this.physics);

    for (const link of this.links) {
      if (link.broken) continue;
      if (link.shouldWarn()) {
        this.events.emit('jointWarning', {
          machineId: this.id,
          partId: link.partId,
          partLabel: ptBR.parts[link.labelKey as keyof typeof ptBR.parts] ?? link.partId,
        });
      }
      if (this.damageEnabled && link.shouldBreak(dt)) {
        this.breakUnit(link.breakGroup, link);
        break; // um estrago por passo basta
      }
    }
  }

  /**
   * Rompe um vínculo à força pelo id da peça (`boom`, `arm`, `bucket`…).
   * Existe para o painel de debug e para os testes conferirem o estado de dano
   * (junta solta + pistão recolhido) sem depender do acaso de um impacto.
   * O critério normal de ruptura é o do `jointMonitor.ts`.
   */
  forceBreak(partId: string): boolean {
    const link = this.links.find((l) => l.partId === partId && !l.broken);
    if (!link) return false;
    this.breakUnit(link.breakGroup, link);
    return true;
  }

  private breakUnit(groupId: string, culprit: JointLink): void {
    const unit = this.breakUnits.get(groupId);
    if (!unit) return;
    let removed = 0;
    for (const link of unit.links) {
      if (link.broken) continue;
      this.physics.removeJoint(link.joint);
      link.markBroken();
      removed++;
    }
    if (removed === 0) return;

    const label = ptBR.parts[unit.labelKey as keyof typeof ptBR.parts] ?? unit.labelKey;
    this.state.brokenJoints.push({
      partId: unit.labelKey,
      effort: culprit.instantEffort,
      limit: culprit.forceLimit,
      at: performance.now(),
    });
    // Pisca as peças que se soltaram.
    for (const part of this.parts) {
      if (unit.links.some((l) => l.child === part.body)) part.flash = 1;
    }
    this.events.emit('jointBroken', {
      machineId: this.id,
      partId: unit.labelKey,
      partLabel: label,
      effort: culprit.instantEffort,
      limit: culprit.forceLimit,
    });
  }

  // ---------- render ----------

  /** Copia as transformações físicas para as malhas. Chamado a cada quadro. */
  syncVisuals(dt: number): void {
    for (const part of this.parts) {
      const t = part.body.translation();
      const r = part.body.rotation();
      part.mesh.position.set(t.x, t.y, t.z);
      part.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (part.squash > 0.001) {
        part.squash = Math.max(0, part.squash - dt * 3.2);
        const s = part.squash * 0.14;
        part.mesh.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5);
      } else if (part.squash !== 0) {
        part.squash = 0;
        part.mesh.scale.set(1, 1, 1);
      }

      if (part.flash > 0.001) {
        part.flash = Math.max(0, part.flash - dt * 1.4);
        const intensity = part.flash * 0.9;
        for (const material of part.materials) {
          material.emissive.setRGB(intensity, intensity * 0.25, intensity * 0.1);
        }
      }
    }
    this.onSyncVisuals();
  }

  /** Gancho para as máquinas animarem pistões e outros enfeites. */
  protected onSyncVisuals(): void {}

  /** Pequeno "squash" visual ao bater forte (só aparência, não muda a física). */
  protected impactSquash(part: Part, strength: number): void {
    part.squash = Math.min(1, Math.max(part.squash, strength));
  }

  // ---------- câmera ----------

  focusPoint(out: THREE.Vector3): THREE.Vector3 {
    const body = this.cabinBody();
    const t = body.translation();
    out.set(t.x, t.y + 1.3, t.z);
    return out;
  }

  cabinTransform(outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const body = this.cabinBody();
    const t = body.translation();
    const r = body.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpVec.copy(this.cabinLocal).applyQuaternion(this.tmpQuat);
    outPos.set(t.x + this.tmpVec.x, t.y + this.tmpVec.y, t.z + this.tmpVec.z);
    outQuat.copy(this.tmpQuat);
  }

  speedKmh(): number {
    const v = this.cabinBody().linvel();
    return Math.hypot(v.x, v.z) * 3.6;
  }

  // ---------- manutenção ----------

  /** Remove todos os corpos e malhas desta máquina do mundo. */
  dispose(): void {
    for (const part of this.parts) {
      this.physics.removeBody(part.body);
      this.group.remove(part.mesh);
      part.mesh.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      for (const material of part.materials) material.dispose();
    }
    this.parts.length = 0;
    this.links.length = 0;
    // Corpos extras (concha, garfo, etc.) também saem do mundo: sem isso o
    // colisor antigo fica na física e o reboque duplicaria a concha.
    for (const body of this.extraBodies) this.physics.removeBody(body);
    this.extraBodies.length = 0;
    this.breakUnits.clear();
  }

  /** Reboque/conserto: reconstrói a máquina inteira no ponto de origem. */
  tow(): void {
    this.dispose();
    this.state.brokenJoints.length = 0;
    this.engine.refuel();
    this.engine.stop();
    this.build();
  }

  /** Liga/desliga o dano (diagnóstico). Ligado por padrão. */
  setDamageEnabled(enabled: boolean): void {
    this.damageEnabled = enabled;
  }

  get damageOn(): boolean {
    return this.damageEnabled;
  }

  /** Liga a válvula de alívio de um vínculo (comando hidráulico sem movimento). */
  protected setRelief(partId: string, on: boolean): void {
    for (const link of this.links) if (link.partId === partId) link.setRelief(on);
  }

  /** Ids das juntas rompidas (testes e painel de debug). */
  brokenGroups(): string[] {
    return this.links.filter((l) => l.broken).map((l) => l.breakGroup);
  }

  /** Corpo de uma peça pelo id (testes e diagnóstico). */
  bodyOf(partId: string): RigidBody | undefined {
    return this.parts.find((p) => p.id === partId)?.body;
  }

  /** Esforço/fração de carga por junta, para testes de dano. */
  linkSnapshots(): Array<{ partId: string; effort: number; limit: number; overload: number; broken: boolean }> {
    return this.links.map((l) => ({
      partId: l.partId,
      effort: l.instantEffort,
      limit: l.forceLimit,
      overload: l.overloadRatio,
      broken: l.broken,
    }));
  }

  get brokenCount(): number {
    return this.links.filter((l) => l.broken).length;
  }

  get maxEffortRatio(): number {
    let max = 0;
    for (const link of this.links) {
      if (link.broken) continue;
      max = Math.max(max, link.effort / link.forceLimit);
    }
    return max;
  }

  /**
   * Ferramentas de escavação da máquina. Só a escavadeira tem uma (a concha);
   * o caminhão devolve a lista vazia. A lista é estável e reaproveitada.
   */
  get digTools(): readonly DigTool[] {
    return NO_DIG_TOOLS;
  }

  /** Todos os corpos da máquina (peças visíveis + corpos internos). */
  allBodies(): RigidBody[] {
    return [...this.parts.map((p) => p.body), ...this.extraBodies];
  }

  /** Esforços estimados, para o painel de debug e para o script de verificação. */
  jointEfforts(): string {
    return this.links
      .filter((l) => !l.broken)
      .map((l) => `${l.partId}=${Math.round(l.effort)}N`)
      .join(' ');
  }

  /** Linhas detalhadas por junta (script de verificação). */
  jointDebug(): string[] {
    return this.links.map(
      (l) =>
        `${l.partId}: esforço=${Math.round(l.effort)}N instantâneo=${Math.round(l.instantEffort)}N limite=${l.forceLimit}N massa=${l.subtreeMass.toFixed(1)}kg${l.broken ? ' [ROMPIDA]' : ''}`,
    );
  }

  /** Usado pelo painel de debug. */
  jointSummary(): string {
    return this.links.map((l) => `${l.partId}:${Math.round(l.effort)}/${l.forceLimit}${l.broken ? '!' : ''}`).join(' ');
  }

  get spawnPoint(): MachineSpawn {
    return this.spawn;
  }

  protected part(id: string): Part | undefined {
    return this.parts.find((p) => p.id === id);
  }

}
