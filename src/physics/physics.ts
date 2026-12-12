/**
 * Camada fina sobre o Rapier.
 *
 * Responsabilidades:
 * - carregar o WebAssembly uma única vez (a tela de carregamento espera por isto);
 * - fixar o passo em 60 Hz;
 * - contar corpos/juntas para o painel de debug;
 * - medir a carga de contato de um corpo (usada na estimativa de força das juntas,
 *   porque o Rapier 0.21 não expõe a força de reação das juntas).
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { FIXED_DT } from '../core/loop';
import { SOIL_CONFIG } from '../config/terra';

export { RAPIER };

export class Physics {
  world: RAPIER.World | null = null;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = FIXED_DT;
    // Menos iterações que o padrão (4): o solver é o gargalo com centenas de
    // grãos em contato e as pilhas de terra não precisam de rigidez estrutural.
    world.integrationParameters.numSolverIterations = SOIL_CONFIG.solverIterations;
    this.world = world;
    this.initialized = true;
  }

  get ready(): boolean {
    return this.world !== null;
  }

  step(): void {
    this.world?.step();
  }

  get bodyCount(): number {
    return this.world?.bodies.len() ?? 0;
  }

  get jointCount(): number {
    return this.world?.impulseJoints.len() ?? 0;
  }

  createBody(desc: RAPIER.RigidBodyDesc): RAPIER.RigidBody {
    if (!this.world) throw new Error('Physics.init() precisa ser chamado antes de criar corpos.');
    return this.world.createRigidBody(desc);
  }

  createCollider(desc: RAPIER.ColliderDesc, body: RAPIER.RigidBody): RAPIER.Collider {
    if (!this.world) throw new Error('Physics.init() precisa ser chamado antes de criar colisores.');
    return this.world.createCollider(desc, body);
  }

  /**
   * Cria uma junta. O retorno é tipado como `UnitImpulseJoint` porque todas as
   * juntas usadas no jogo (revolute e prismatic) expõem limites e motores, que
   * ficam nessa subclasse do Rapier.
   */
  createJoint(
    data: RAPIER.JointData,
    parent: RAPIER.RigidBody,
    child: RAPIER.RigidBody,
  ): RAPIER.UnitImpulseJoint {
    if (!this.world) throw new Error('Physics.init() precisa ser chamado antes de criar juntas.');
    return this.world.createImpulseJoint(data, parent, child, true) as unknown as RAPIER.UnitImpulseJoint;
  }

  removeJoint(joint: RAPIER.UnitImpulseJoint): void {
    if (!this.world) return;
    if (joint.isValid()) this.world.removeImpulseJoint(joint, true);
  }

  removeCollider(collider: RAPIER.Collider): void {
    if (!this.world) return;
    this.world.removeCollider(collider, true);
  }

  removeBody(body: RAPIER.RigidBody): void {
    if (!this.world) return;
    this.world.removeRigidBody(body);
  }

  /**
   * Soma das magnitudes dos impulsos de contato de um corpo no último passo,
   * convertida em força (N). É a maior fonte de erro da estimativa de força das
   * juntas: o Rapier expõe impulsos por passo, não a força de reação da junta.
   */
  contactLoad(body: RAPIER.RigidBody): number {
    const world = this.world;
    if (!world) return 0;
    let impulseSum = 0;
    const colliderCount = body.numColliders();
    for (let i = 0; i < colliderCount; i++) {
      const collider = body.collider(i);
      world.narrowPhase.contactPairsWith(collider.handle, (otherHandle: number) => {
        world.narrowPhase.contactPair(collider.handle, otherHandle, world.bodies, (manifold) => {
          const contacts = manifold.numContacts();
          for (let c = 0; c < contacts; c++) {
            impulseSum += Math.abs(manifold.contactImpulse(c));
          }
        });
      });
    }
    return impulseSum / FIXED_DT;
  }
}

export type RigidBody = RAPIER.RigidBody;
export type Collider = RAPIER.Collider;
export type ImpulseJoint = RAPIER.UnitImpulseJoint;
