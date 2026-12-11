/**
 * Pistão hidráulico só visual.
 *
 * Os atuadores da lança/braço/caçamba são juntas revolute motorizadas (é o que
 * dá estabilidade ao conjunto). O cilindro é desenhado entre dois pontos locais
 * das peças, esticando e encolhendo conforme a articulação se move — sem custo
 * de física e sem alocações por quadro.
 */
import * as THREE from 'three';
import type { RigidBody } from '../physics/physics';
import { meshCylinder, place } from '../render/shapes';

const UP = new THREE.Vector3(0, 1, 0);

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

  constructor(
    barrelMaterial: THREE.Material,
    rodMaterial: THREE.Material,
    private readonly minLength = 0.35,
  ) {
    const barrel = meshCylinder(0.11, 0.11, 0.55, 10, barrelMaterial);
    place(barrel, this.group, 0, -0.225, 0);
    const rod = meshCylinder(0.06, 0.06, 0.55, 8, rodMaterial);
    place(rod, this.group, 0, 0.225, 0);
  }

  /** Atualiza posição/orientação/comprimento a partir das duas peças. */
  update(
    bodyA: RigidBody,
    localA: THREE.Vector3,
    bodyB: RigidBody,
    localB: THREE.Vector3,
  ): void {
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
    const length = Math.max(this.minLength, this.direction.length());
    this.direction.multiplyScalar(1 / length);

    this.group.position.copy(this.worldA).addScaledVector(this.direction, length * 0.5);
    this.group.quaternion.setFromUnitVectors(UP, this.direction);
    this.group.scale.set(1, length, 1);
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  get object(): THREE.Object3D {
    return this.group;
  }
}
