/**
 * Mangueira hidráulica (representação visual) que acompanha o pistão.
 *
 * Na máquina real o tubo não atravessa a lança: ele sai do distribuidor, sobe
 * pela lateral da peça de baixo, corre **ao lado do cilindro** e entra na peça
 * de cima. Quando o cilindro recolhe, a sobra de mangueira faz barriga para
 * fora; quando estica, ela fica reta.
 *
 * Aqui a mangueira é uma corrente de elos curtos (um cilindro fino por trecho)
 * recalculada a cada quadro a partir dos dois pontos de fixação — o mesmo par
 * de corpos do pistão, só deslocado para o lado. Assim ela **segue o curso do
 * pistão** sem precisar reconstruir geometria (nada de alocar por quadro).
 *
 * Regras:
 * - o comprimento de trabalho é fixo (`length`): o desenho pega o caminho mais
 *   curto entre as pontas e joga a sobra em barriga (efeito de mangueira);
 * - junta rompida: a mangueira é escondida junto com o pistão;
 * - sem física própria — é só desenho, como o pistão.
 */
import * as THREE from 'three';
import type { RigidBody } from '../physics/physics';

const UP = new THREE.Vector3(0, 1, 0);

export interface HoseOptions {
  /** Comprimento de trabalho da mangueira (m). */
  length?: number;
  /** Quantos trechos retos compõem o tubo. */
  links?: number;
  /** Raio do tubo (m). */
  radius?: number;
  /** Para onde a barriga cresce, no mundo (normalizado internamente). */
  sagDirection?: THREE.Vector3;
}

export class Hose {
  readonly group = new THREE.Group();
  private readonly links: THREE.Mesh[] = [];
  private readonly radius: number;
  private readonly length: number;
  private readonly sagDirection = new THREE.Vector3(0, -1, 0);
  private readonly points: THREE.Vector3[] = [];
  private readonly worldA = new THREE.Vector3();
  private readonly worldB = new THREE.Vector3();
  private readonly control = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly segment = new THREE.Vector3();
  private readonly quatA = new THREE.Quaternion();
  private readonly quatB = new THREE.Quaternion();
  private readonly scratch = new THREE.Vector3();
  private readonly geometry: THREE.CylinderGeometry;
  /** Folga atual (m): sobra de mangueira virando barriga. */
  slack = 0;
  /** Junta rompida: a mangueira sai da cena. */
  torn = false;

  constructor(material: THREE.Material, options: HoseOptions = {}) {
    const count = Math.max(3, Math.round(options.links ?? 10));
    this.radius = options.radius ?? 0.032;
    this.length = options.length ?? 1.6;
    if (options.sagDirection) this.sagDirection.copy(options.sagDirection).normalize();
    // Uma geometria só, reaproveitada por todos os elos (altura 1, escalada).
    this.geometry = new THREE.CylinderGeometry(this.radius, this.radius, 1, 6, 1, true);
    for (let i = 0; i < count; i += 1) {
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.links.push(mesh);
      this.group.add(mesh);
    }
    for (let i = 0; i <= count; i += 1) this.points.push(new THREE.Vector3());
    this.group.visible = false;
  }

  /** Atualiza o traçado a partir das duas peças (mesmos pontos do pistão). */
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

    this.axis.subVectors(this.worldB, this.worldA);
    const chord = this.axis.length();
    if (chord < 1e-4) {
      this.group.visible = false;
      return;
    }
    this.axis.multiplyScalar(1 / chord);
    this.slack = Math.max(0, this.length - chord);

    // Barriga: fora da linha do cilindro, no sentido "para baixo" do mundo.
    // Se o pistão está quase vertical, a perpendicular vem do eixo X, senão a
    // barriga cairia dentro do próprio tubo.
    this.mid.copy(this.worldA).addScaledVector(this.axis, chord * 0.5);
    const perp = this.tangent.copy(this.sagDirection).addScaledVector(this.axis, -this.sagDirection.dot(this.axis));
    if (perp.lengthSq() < 0.04) {
      perp.set(1, 0, 0).addScaledVector(this.axis, -this.axis.x);
    }
    perp.normalize();
    // 60 % da folga vira barriga (o resto o tubo absorve em curva).
    this.control.copy(this.mid).addScaledVector(perp, this.slack * 0.6);

    // Bezier quadrática A → controle → B em pontos fixos.
    const count = this.links.length;
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      const it = 1 - t;
      const p = this.points[i];
      p.copy(this.worldA).multiplyScalar(it * it);
      p.addScaledVector(this.control, 2 * it * t);
      p.addScaledVector(this.worldB, t * t);
    }
    for (let i = 0; i < count; i += 1) {
      const a = this.points[i];
      const b = this.points[i + 1];
      this.segment.subVectors(b, a);
      const len = this.segment.length();
      const mesh = this.links[i];
      if (len < 1e-4) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      this.segment.multiplyScalar(1 / len);
      mesh.position.copy(a).addScaledVector(this.segment, len * 0.5);
      mesh.quaternion.setFromUnitVectors(UP, this.segment);
      mesh.scale.set(1, len * 1.04, 1);
    }
    this.group.visible = true;
  }

  /** Junta rompida: esconde a mangueira (ela não está mais ligada a nada). */
  setTorn(torn: boolean): void {
    this.torn = torn;
    if (torn) this.group.visible = false;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible && !this.torn;
  }

  get object(): THREE.Object3D {
    return this.group;
  }
}
