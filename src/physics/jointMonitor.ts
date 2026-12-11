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
 *
 * UNIDADES: o limite (`forceLimit`) é **força no pino, em newtons**, a mesma
 * grandeza da estimativa. Não é torque em N·m e não é comparado com o torque do
 * motor (o motor é comandado em N·m por `setMotorMaxForce`, ver
 * machines/excavator.ts). Comparar as duas coisas seria erro de unidade.
 *
 * RUPTURA: não é um pico de um único passo. Cada vínculo acumula tempo:
 *
 * - `impactTime` — quanto tempo o esforço ficou acima de `IMPACT_RATIO`×limite
 *   (impacto: batida, queda, golpe). Rompe em `IMPACT_TIME` segundos.
 * - `overloadTime` — quanto tempo ficou acima de `OVERLOAD_RATIO`×limite
 *   (sobrecarga contínua: arrastar peso demais). Rompe em `HOLD_TIME` segundos.
 *
 * Um pico isolado de um passo não rompe nada: os dois tempos só crescem de
 * forma sustentada e decaem rápido quando o esforço volta ao normal.
 */
import { Vector3 } from 'three';
import type { Physics, ImpulseJoint, RigidBody } from './physics';

const GRAVITY = -9.81;

/** Suavização do esforço (ataque rápido, decaimento lento) para o HUD não piscar. */
const EFFORT_ATTACK = 0.55;
const EFFORT_DECAY = 0.08;

/** Esforço contínuo que conta como sobrecarga (fração do limite nominal). */
const OVERLOAD_RATIO = 1.15;
/** Tempo de sobrecarga contínua até romper (s). */
const HOLD_TIME = 1.5;
/** Esforço de impacto (fração do limite nominal). */
const IMPACT_RATIO = 2.4;
/** Tempo de impacto sustentado até romper (s). */
const IMPACT_TIME = 0.1;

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
  /** Tempo acumulado acima do limite de sobrecarga (s). */
  overloadTime = 0;
  /** Tempo acumulado acima do limite de impacto (s). */
  impactTime = 0;
  /**
   * Válvula de alívio: a junta está sendo comandada mas não se move (travada).
   * Nesse estado o esforço vem do batente hidráulico, não de um choque — e
   * equipamento real tem válvula de alívio justamente para isso. Com `relief`
   * ligado o dano não acumula.
   */
  relief = false;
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
    const previous = this.prevValid ? this.prevVelocity.clone() : null;
    this.prevVelocity.set(vel.x, vel.y, vel.z);
    this.prevValid = true;
    // Variação brusca de velocidade = choque. Nesse caso o alívio não vale,
    // mesmo que a junta esteja parada depois da pancada.
    const deltaSpeed = previous ? previous.distanceTo(this.prevVelocity) : 0;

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

    // Acúmulo de dano por tempo (não por pico isolado). Com a válvula de alívio
    // aberta (comando sem movimento) o esforço é aliviado: não acumula dano.
    if (this.relief && deltaSpeed < 2) {
      this.impactTime = Math.max(0, this.impactTime - dt * 4);
      this.overloadTime = Math.max(0, this.overloadTime - dt * 2);
    } else {
      if (instant > this.forceLimit * IMPACT_RATIO) this.impactTime += dt;
      else this.impactTime = Math.max(0, this.impactTime - dt * 2);
      if (instant > this.forceLimit * OVERLOAD_RATIO) this.overloadTime += dt;
      else this.overloadTime = Math.max(0, this.overloadTime - dt * 1.5);
    }
  }

  /** Razão de esforço em relação ao limite nominal (1 = carga nominal). */
  get overloadRatio(): number {
    return this.instantEffort / this.forceLimit;
  }

  /** Verdadeiro quando o esforço do passo passou do limite nominal. */
  get exceeded(): boolean {
    if (this.broken) return false;
    return this.instantEffort > this.forceLimit;
  }

  /** Dano acumulado: sobrecarga contínua ou impacto sustentado. */
  shouldBreak(_dt: number): boolean {
    if (this.broken) return false;
    return this.overloadTime >= HOLD_TIME || this.impactTime >= IMPACT_TIME;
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

  /** Liga/desliga a válvula de alívio (comando sem movimento). */
  setRelief(on: boolean): void {
    this.relief = on;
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
