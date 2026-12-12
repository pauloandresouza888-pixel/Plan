/**
 * Pistão hidráulico (representação visual).
 *
 * Os atuadores da lança/braço/caçamba são juntas revolute motorizadas (é o que
 * dá estabilidade ao conjunto). O cilindro é desenhado entre dois pontos locais
 * das peças, esticando e encolhendo conforme a articulação se move.
 *
 * Regras que a correção da Etapa 2 impôs:
 * - o comprimento desenhado é **limitado ao curso** do cilindro: se a distância
 *   entre os pontos de fixação sai da faixa, o desenho satura em vez de virar
 *   uma haste cinza de metros de comprimento;
 * - quando a junta que carrega o pistão rompe, o pistão é **escondido**. Ele
 *   ligava peças que não estão mais ligadas: continuar desenhando um cilindro
 *   inteiro entre duas peças soltas era exatamente o defeito relatado.
 */
import * as THREE from 'three';
import type { RigidBody } from '../physics/physics';
import { meshCylinder, place } from '../render/shapes';

const UP = new THREE.Vector3(0, 1, 0);

export interface PistonOptions {
  /** Curso mínimo útil do conjunto (m). */
  minLength?: number;
  /** Curso máximo do conjunto (m): fim do curso do cilindro. */
  maxLength?: number;
}

export class Piston {
  readonly group = new THREE.Group();
  private readonly anchorA = new THREE.Vector3();
  private readonly anchorB = new THREE.Vector3();
  private readonly worldA = new THREE.Vector3();
  private readonly worldB = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly quatA = new THREE.Quaternion();
  private readonly quatB = new THREE.Quaternion();
  private readonly scratch = new THREE.Vector3();
  private readonly minLength: number;
  private readonly maxLength: number;
  /** Distância crua entre os pontos (m), sem limite — para diagnóstico. */
  rawLength = 0;
  /** Distância desenhada (m), já limitada ao curso. */
  drawLength = 0;
  /** Junta rompida: o pistão sai da cena. */
  torn = false;

  constructor(
    barrelMaterial: THREE.Material,
    rodMaterial: THREE.Material,
    options: PistonOptions = {},
  ) {
    this.minLength = options.minLength ?? 0.9;
    this.maxLength = Math.max(this.minLength + 0.05, options.maxLength ?? 1.8);
    // Cilindro (parte de baixo) e haste (parte de cima) somam 1,1 m de desenho
    // quando recolhidos; a escala vertical é o comprimento total.
    const barrel = meshCylinder(0.11, 0.11, 0.55, 10, barrelMaterial);
    place(barrel, this.group, 0, -0.225, 0);
    const rod = meshCylinder(0.06, 0.06, 0.55, 8, rodMaterial);
    place(rod, this.group, 0, 0.225, 0);
  }

  /** Atualiza posição/orientação/comprimento a partir das duas peças. */
  update(bodyA: RigidBody, localA: THREE.Vector3, bodyB: RigidBody, localB: THREE.Vector3): void {
    if (this.torn) {
      this.group.visible = false;
      return;
    }
    const ta = bodyA.translation();
    const ra = bodyA.rotation();
    const tb = bodyB.translation();
    const rb = bodyB.rotation();
    this.quatA.set(ra.x, ra.y, ra.z, ra.w);
    this.quatB.set(rb.x, rb.y, rb.z, rb.w);
    this.scratch.set(ta.x, ta.y, ta.z);
    this.worldA.copy(localA).applyQuaternion(this.quatA).add(this.scratch);
    this.scratch.set(tb.x, tb.y, tb.z);
    this.worldB.copy(localB).applyQuaternion(this.quatB).add(this.scratch);

    this.direction.subVectors(this.worldB, this.worldA);
    this.rawLength = this.direction.length();
    const length = Math.min(this.maxLength, Math.max(this.minLength, this.rawLength));
    this.drawLength = length;
    this.direction.multiplyScalar(1 / Math.max(this.rawLength, 1e-6));

    this.group.position.copy(this.worldA).addScaledVector(this.direction, length * 0.5);
    this.group.quaternion.setFromUnitVectors(UP, this.direction);
    // O desenho base tem 1,1 m; escala para caber no curso.
    this.group.scale.set(1, length / 1.1, 1);
    this.group.visible = true;
  }

  /** Junta rompida: esconde o pistão (a peça não está mais ligada). */
  setTorn(torn: boolean): void {
    this.torn = torn;
    if (torn) this.group.visible = false;
  }

  setVisible(visible: boolean): void {
    if (this.torn) {
      this.group.visible = false;
      return;
    }
    this.group.visible = visible;
  }

  get object(): THREE.Object3D {
    return this.group;
  }
}
