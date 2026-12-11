/**
 * Monitor de esforço e ruptura de juntas.
 *
 * IMPORTANTE (aproximação documentada em docs/TESTES.md):
 * o Rapier 0.21 não expõe a força de reação de uma junta (`ImpulseJoint` não tem
 * getter de impulso). Estimamos o esforço a cada passo com três parcelas:
 *
 *   F ≈ m_sub · |a_peça − g|  +  Σ|impulso de contato| / dt
 *
 * - m_sub é a massa da peça mais tudo o que está pendurado nela (subárvore),
 *   calculada na montagem da máquina;
 * - a_peça é a aceleração medida pela variação de velocidade do corpo entre
 *   dois passos (a = Δv / dt);
 * - a parcela de contato soma os impulsos que o solver aplicou aos colisores da
 *   peça no último passo (é o que captura peso apoiado e pancadas no chão).
 *
 * Propriedades dessa estimativa:
 * - em queda livre |a − g| ≈ 0 e não há contato => esforço ≈ 0 (correto: nada
 *   segura a peça);
 * - parada no ar, o esforço tende ao peso da subárvore (correto: a junta segura);
 * - batendo no terreno, aceleração e impulso disparam => ruptura.
 *
 * A estimativa erra para mais quando a peça está apoiada (peso + reação do
 * contato são contados duas vezes) e não enxerga torque puro. Por isso os
 * limites de cada junta são calibrados com folga de 6 a 10 vezes a carga
 * estática (ver docs/TESTES.md).
 */
import { Vector3 } from 'three';
import type { Physics, ImpulseJoint, RigidBody } from './physics';

const GRAVITY = -9.81;

/** Suavização do esforço (ataque rápido, decaimento lento) para o HUD não piscar. */
const EFFORT_ATTACK = 0.55;
const EFFORT_DECAY = 0.08;

export interface JointLinkOptions {
  /** Identificador da peça, usado em alertas e no save. */
  partId: string;
  /** Chave de texto em i18n (ptBR.parts). */
  labelKey: string;
  joint: ImpulseJoint;
  parent: RigidBody;
  child: RigidBody;
  /** Grupo de ruptura: quando este vínculo estoura, todos do mesmo grupo soltam. */
  breakGroup: string;
  /** Limite em newtons. */
  forceLimit: number;
  /** Massa da peça + subárvore pendurada nela. */
  subtreeMass: number;
}

export interface JointLinkSnapshot {
  partId: string;
  labelKey: string;
  effort: number;
  limit: number;
  broken: boolean;
}

export class JointLink {
  readonly partId: string;
  readonly labelKey: string;
  readonly breakGroup: string;
  readonly forceLimit: number;
  readonly subtreeMass: number;
  readonly parent: RigidBody;
  readonly child: RigidBody;
  joint: ImpulseJoint;

  effort = 0;
  /** Esforço instantâneo do último passo (sem suavização). */
  instantEffort = 0;
  broken = false;
  private warned = false;

  private readonly prevVelocity = new Vector3();
  private prevValid = false;

  constructor(opts: JointLinkOptions) {
    this.partId = opts.partId;
    this.labelKey = opts.labelKey;
    this.joint = opts.joint;
    this.parent = opts.parent;
    this.child = opts.child;
    this.breakGroup = opts.breakGroup;
    this.forceLimit = opts.forceLimit;
    this.subtreeMass = opts.subtreeMass;
  }

  /**
   * Atualiza a estimativa de esforço.
   * Deve ser chamado depois de `world.step()`.
   */
  update(dt: number, physics: Physics): void {
    if (this.broken || !this.joint.isValid()) return;

    const vel = this.child.linvel();
    let accelY = 0;
    if (this.prevValid) {
      const ax = (vel.x - this.prevVelocity.x) / dt;
      const ay = (vel.y - this.prevVelocity.y) / dt;
      const az = (vel.z - this.prevVelocity.z) / dt;
      // |a - g| com g apontando para baixo.
      accelY = Math.sqrt(ax * ax + (ay - GRAVITY) * (ay - GRAVITY) + az * az);
    }
    this.prevVelocity.set(vel.x, vel.y, vel.z);
    this.prevValid = true;

    const inertial = this.subtreeMass * accelY;
    const contact = physics.contactLoad(this.child);
    const instant = inertial + contact;
    this.instantEffort = instant;

    if (instant > this.effort) {
      this.effort += (instant - this.effort) * EFFORT_ATTACK;
    } else {
      this.effort += (instant - this.effort) * EFFORT_DECAY;
    }
    // O pico instantâneo conta para ruptura, mas o HUD mostra a versão suavizada.
    if (instant > this.effort) this.effort = Math.min(this.effort, instant);
  }

  /** Verdadeiro quando o esforço do passo passou do limite. */
  get exceeded(): boolean {
    if (this.broken) return false;
    return this.instantEffort > this.forceLimit;
  }

  get stressed(): boolean {
    return !this.broken && this.effort > this.forceLimit * 0.75;
  }

  /** Marca aviso apenas uma vez por episódio para não inundar o HUD. */
  shouldWarn(): boolean {
    if (this.broken || this.warned || !this.stressed) return false;
    this.warned = true;
    return true;
  }

  resetWarning(): void {
    this.warned = false;
  }

  /** Chamado quando a junta é removida do mundo. */
  markBroken(): void {
    this.broken = true;
  }

  snapshot(): JointLinkSnapshot {
    return {
      partId: this.partId,
      labelKey: this.labelKey,
      effort: this.effort,
      limit: this.forceLimit,
      broken: this.broken,
    };
  }
}
