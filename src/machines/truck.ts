/**
 * Caminhão basculante.
 *
 * Física (calibrada em teste headless — ver docs/TESTES.md):
 * - chassi rígido (~1,6 t) + 4 conjuntos de roda;
 * - suspensão = junta prismática (com limite de curso) cujo motor de posição em
 *   modo ForçaBase funciona como mola-amortecedor real (k em N/m, c em N·s/m);
 * - rodas traseiras tracionadas por motor de velocidade nas juntas revolute;
 * - rodas dianteiras com munhão de direção (revolute vertical, motor de posição);
 * - caçamba basculante presa por dobradiça na traseira e motorizada.
 *
 * Nenhuma peça da máquina colide com outra da mesma máquina (grupos de colisão):
 * as peças se sobrepõem de propósito e o solver não deve tentar separá-las.
 */
import * as THREE from 'three';
import { RAPIER, type Physics, type ImpulseJoint, type RigidBody } from '../physics/physics';
import { GROUP_MACHINE_A, machineGroups } from '../physics/collisionGroups';
import { ptBR } from '../i18n/pt-BR';
import type { EventBus } from '../core/events';
import type { MachineState } from '../core/gameState';
import type { Terrain } from '../world/terrain';
import { DieselEngine } from './dieselEngine';
import { Machine, type MachineControls, type MachineSpawn } from './machine';
import { COLORS } from '../render/palette';
import { meshBox, meshCylinder, place } from '../render/shapes';

const SUSPENSION_STIFFNESS = 52000; // N/m
const SUSPENSION_DAMPING = 5200; // N·s/m
const SUSPENSION_TRAVEL_DOWN = -0.16;
const SUSPENSION_TRAVEL_UP = 0.26;
const WHEEL_RADIUS = 0.55;
const WHEEL_HALF_WIDTH = 0.2;
const MAX_WHEEL_OMEGA = 26; // rad/s (~14 m/s)
const MAX_STEER = 0.5; // rad (~29°)
const WHEEL_FORCE = 6500; // N·m por roda
const BRAKE_FORCE = 9000;
const ROLLING_FORCE = 40;
const STEER_FORCE = 9000;
const BED_FORCE = 60000;

const CHASSIS_Y = 1.15;
const AXLE_Z_FRONT = -1.5;
const AXLE_Z_REAR = 1.55;
const AXLE_X = 1.0;
const HUB_MASS = 60;
const KNUCKLE_MASS = 30;
const WHEEL_MASS = 80;

type WheelLabel = 'wheelFL' | 'wheelFR' | 'wheelRL' | 'wheelRR';

interface WheelAssembly {
  hub: RigidBody;
  wheel: RigidBody;
  axle: ImpulseJoint;
  steering: ImpulseJoint | null;
  suspension: ImpulseJoint;
  front: boolean;
  label: WheelLabel;
}

export class Truck extends Machine {
  private chassis!: RigidBody;
  private bed!: RigidBody;
  private bedHinge!: ImpulseJoint;
  private readonly wheels: WheelAssembly[] = [];
  private readonly terrain: Terrain;
  private collisionGroups = 0;
  private lastVerticalSpeed = 0;

  protected cabinLocal = new THREE.Vector3(-0.45, 0.78, -1.4);

  constructor(
    physics: Physics,
    events: EventBus,
    state: MachineState,
    engine: DieselEngine,
    scene: THREE.Scene,
    terrain: Terrain,
    spawn: MachineSpawn,
  ) {
    super('truck', physics, events, state, engine, scene, spawn);
    this.terrain = terrain;
    this.build();
  }

  protected build(): void {
    this.collisionGroups = machineGroups(GROUP_MACHINE_A);
    this.wheels.length = 0;
    const group = this.collisionGroups;
    const spawn = this.spawnPoint;
    const baseY = this.terrain.heightAt(spawn.x, spawn.z);

    // ---------- chassi ----------
    const chassis = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawn.x, baseY + CHASSIS_Y, spawn.z)
        .setAngularDamping(0.55)
        .setLinearDamping(0.04)
        .setCcdEnabled(true),
    );
    this.chassis = chassis;
    this.physics.createCollider(
      // Chassi de 3,9 t (antes 1,6 t): caminhão leve de verdade. Com a massa
      // antiga, uma concha de terra caída de lado empurrava o caminhão inteiro.
      RAPIER.ColliderDesc.cuboid(1.0, 0.35, 2.3)
        .setDensity(600)
        .setFriction(0.55)
        .setCollisionGroups(group),
      chassis,
    );

    const yellow = this.newMaterial(COLORS.truckBody);
    const darkYellow = this.newMaterial(COLORS.truckBodyDark);
    const dark = this.newMaterial(COLORS.chassis);
    const glass = this.newMaterial(COLORS.glass);
    const metal = this.newMaterial(COLORS.metal);

    const chassisMesh = new THREE.Group();
    place(meshBox(2.0, 0.5, 4.5, 0.1, dark), chassisMesh, 0, -0.02, 0);
    place(meshBox(1.9, 1.3, 1.6, 0.16, yellow), chassisMesh, 0, 0.6, -1.5);
    place(meshBox(1.7, 0.55, 0.06, 0.03, glass), chassisMesh, 0, 0.82, -2.32);
    place(meshBox(0.06, 0.5, 1.1, 0.02, glass), chassisMesh, 0.96, 0.72, -1.5);
    place(meshBox(0.06, 0.5, 1.1, 0.02, glass), chassisMesh, -0.96, 0.72, -1.5);
    place(meshBox(1.96, 0.32, 0.16, 0.06, dark), chassisMesh, 0, -0.05, -2.34);
    place(meshBox(0.28, 0.2, 0.08, 0.04, metal), chassisMesh, 0.68, 0.12, -2.36);
    place(meshBox(0.28, 0.2, 0.08, 0.04, metal), chassisMesh, -0.68, 0.12, -2.36);
    place(meshBox(2.02, 0.18, 0.5, 0.06, darkYellow), chassisMesh, 0, -0.28, -1.55);
    place(meshBox(2.02, 0.18, 0.6, 0.06, darkYellow), chassisMesh, 0, -0.28, 1.6);
    place(meshCylinder(0.09, 0.09, 1.1, 10, dark), chassisMesh, 1.0, 0.9, -0.75);
    place(meshCylinder(0.24, 0.24, 0.9, 12, metal), chassisMesh, -1.02, 0, 0.15, { z: Math.PI / 2 });

    this.addPart({
      id: 'chassis',
      labelKey: 'chassis',
      body: chassis,
      mesh: chassisMesh,
      materials: [yellow, darkYellow, dark, glass, metal],
    });

    // ---------- caçamba basculante ----------
    const bed = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawn.x, baseY + CHASSIS_Y + 0.75, spawn.z + 0.55)
        .setAngularDamping(0.5),
    );
    this.bed = bed;
    this.physics.createCollider(
      // Caçamba de ~950 kg (antes 150 kg: chapa de papel, ela voava com a terra).
      RAPIER.ColliderDesc.cuboid(1.05, 0.3, 1.7)
        .setDensity(220)
        .setFriction(0.9)
        .setCollisionGroups(group),
      bed,
    );

    const bedMat = this.newMaterial(COLORS.truckBed);
    const bedDark = this.newMaterial(COLORS.truckBodyDark);
    const bedMesh = new THREE.Group();
    place(meshBox(2.1, 0.18, 3.4, 0.06, bedDark), bedMesh, 0, -0.2, 0);
    place(meshBox(0.1, 0.62, 3.4, 0.04, bedMat), bedMesh, 1.0, 0.12, 0);
    place(meshBox(0.1, 0.62, 3.4, 0.04, bedMat), bedMesh, -1.0, 0.12, 0);
    place(meshBox(2.1, 0.62, 0.1, 0.04, bedMat), bedMesh, 0, 0.12, -1.65);
    place(meshBox(2.1, 0.55, 0.1, 0.04, bedMat), bedMesh, 0, 0.1, 1.65);

    this.addPart({
      id: 'bed',
      labelKey: 'bed',
      body: bed,
      mesh: bedMesh,
      materials: [bedMat, bedDark],
    });

    const hinge = this.physics.createJoint(
      RAPIER.JointData.revolute(
        { x: 0, y: 0.4, z: 2.0 },
        { x: 0, y: -0.35, z: 1.45 },
        { x: 1, y: 0, z: 0 },
      ),
      chassis,
      bed,
    );
    hinge.setContactsEnabled(false);
    hinge.setLimits(-0.02, 1.2);
    hinge.configureMotorModel(RAPIER.MotorModel.ForceBased);
    hinge.setMotorMaxForce(BED_FORCE);
    hinge.configureMotorVelocity(0, 60000);
    this.bedHinge = hinge;
    this.addLink({
      partId: 'bed',
      labelKey: 'bedHinge',
      joint: hinge,
      parent: chassis,
      child: bed,
      breakGroup: 'bed',
      // 700 kN de limite: uma carga de 0,5 m³ caindo de 2 m chega à caçamba com
      // ~300 kN de pico, e o limite antigo de 70 kN fazia a caçamba ceder no
      // lugar (parecia que o caminhão desmontava ao receber terra).
      forceLimit: 700000,
      subtreeMass: bed.mass(),
    });

    // ---------- rodas ----------
    const defs: Array<{ x: number; z: number; front: boolean; side: 'L' | 'R' }> = [
      { x: -AXLE_X, z: AXLE_Z_FRONT, front: true, side: 'L' },
      { x: AXLE_X, z: AXLE_Z_FRONT, front: true, side: 'R' },
      { x: -AXLE_X, z: AXLE_Z_REAR, front: false, side: 'L' },
      { x: AXLE_X, z: AXLE_Z_REAR, front: false, side: 'R' },
    ];

    for (const def of defs) {
      const wheelY = baseY + WHEEL_RADIUS;
      const label = `wheel${def.front ? 'F' : 'R'}${def.side}` as WheelLabel;

      const hub = this.physics.createBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spawn.x + def.x, wheelY, spawn.z + def.z)
          .setAngularDamping(0.2),
      );
      this.physics.createCollider(
        RAPIER.ColliderDesc.cuboid(0.14, 0.14, 0.14)
          .setDensity(HUB_MASS / Math.pow(0.28, 3))
          .setCollisionGroups(group),
        hub,
      );
      this.trackBody(hub);

      // Suspensão: desliza só na vertical, com batente e mola-amortecedor.
      const suspension = this.physics.createJoint(
        RAPIER.JointData.prismatic(
          { x: def.x, y: WHEEL_RADIUS - CHASSIS_Y, z: def.z },
          { x: 0, y: 0, z: 0 },
          { x: 0, y: 1, z: 0 },
        ),
        chassis,
        hub,
      );
      suspension.setContactsEnabled(false);
      suspension.setLimits(SUSPENSION_TRAVEL_DOWN, SUSPENSION_TRAVEL_UP);
      suspension.configureMotorModel(RAPIER.MotorModel.ForceBased);
      suspension.configureMotorPosition(0, SUSPENSION_STIFFNESS, SUSPENSION_DAMPING);
      suspension.setMotorMaxForce(80000);

      let parent: RigidBody = hub;
      let steering: ImpulseJoint | null = null;
      let knuckle: RigidBody | null = null;

      if (def.front) {
        knuckle = this.physics.createBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(spawn.x + def.x, wheelY, spawn.z + def.z)
            .setAngularDamping(0.3),
        );
        this.physics.createCollider(
          RAPIER.ColliderDesc.cuboid(0.1, 0.1, 0.1)
            .setDensity(KNUCKLE_MASS / Math.pow(0.2, 3))
            .setCollisionGroups(group),
          knuckle,
        );
        this.trackBody(knuckle);
        steering = this.physics.createJoint(
          RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }),
          hub,
          knuckle,
        );
        steering.setContactsEnabled(false);
        steering.setLimits(-MAX_STEER, MAX_STEER);
        steering.configureMotorModel(RAPIER.MotorModel.ForceBased);
        steering.configureMotorPosition(0, 20000, 3000);
        steering.setMotorMaxForce(STEER_FORCE);
        parent = knuckle;
      }

      const wheel = this.physics.createBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spawn.x + def.x, wheelY, spawn.z + def.z)
          .setAngularDamping(0.06),
      );
      // Colisor esférico: o cilindro girado gera um empurrão tangencial espúrio
      // no solver (o caminhão "andava" 2 cm/s parado). A esfera com a junta
      // revolute no eixo X rola igual e fica estável. A malha continua cilíndrica.
      this.physics.createCollider(
        RAPIER.ColliderDesc.ball(WHEEL_RADIUS)
          .setDensity(WHEEL_MASS / ((4 / 3) * Math.PI * Math.pow(WHEEL_RADIUS, 3)))
          .setFriction(1.5)
          .setRestitution(0.0)
          .setCollisionGroups(group),
        wheel,
      );

      const axle = this.physics.createJoint(
        RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
        parent,
        wheel,
      );
      axle.setContactsEnabled(false);
      axle.configureMotorModel(RAPIER.MotorModel.ForceBased);
      axle.setMotorMaxForce(def.front ? ROLLING_FORCE : WHEEL_FORCE);
      axle.configureMotorVelocity(0, 400);

      // Malha da roda: cilindro deitado no eixo X + aro claro.
      const tireMat = this.newMaterial(COLORS.tire);
      const rimMat = this.newMaterial(COLORS.rim);
      const wheelGroup = new THREE.Group();
      place(meshCylinder(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_HALF_WIDTH * 2, 16, tireMat), wheelGroup, 0, 0, 0, {
        z: Math.PI / 2,
      });
      place(
        meshCylinder(WHEEL_RADIUS * 0.55, WHEEL_RADIUS * 0.55, WHEEL_HALF_WIDTH * 2 + 0.03, 12, rimMat),
        wheelGroup,
        0,
        0,
        0,
        { z: Math.PI / 2 },
      );
      place(meshBox(0.18, 0.18, WHEEL_HALF_WIDTH * 2 + 0.06, 0.05, rimMat), wheelGroup, 0, 0, 0);

      this.addPart({
        id: `wheel-${label}`,
        labelKey: label,
        body: wheel,
        mesh: wheelGroup,
        materials: [tireMat, rimMat],
      });

      this.wheels.push({ hub, wheel, axle, steering, suspension, front: def.front, label });

      const assemblyMass = WHEEL_MASS + HUB_MASS + (def.front ? KNUCKLE_MASS : 0);
      this.addLink({
        partId: `wheel-${label}`,
        labelKey: label,
        joint: suspension,
        parent: chassis,
        child: hub,
        breakGroup: `wheel-${label}`,
        forceLimit: 400000,
        subtreeMass: assemblyMass,
      });
      this.addLink({
        partId: `wheel-${label}`,
        labelKey: label,
        joint: axle,
        parent,
        child: wheel,
        breakGroup: `wheel-${label}`,
        forceLimit: 150000,
        subtreeMass: WHEEL_MASS,
      });
      if (steering && knuckle) {
        this.addLink({
          partId: `wheel-${label}`,
          labelKey: label,
          joint: steering,
          parent: hub,
          child: knuckle,
          breakGroup: `wheel-${label}`,
          forceLimit: 150000,
          subtreeMass: KNUCKLE_MASS + WHEEL_MASS,
        });
      }
    }
  }

  protected engineLoad(controls: MachineControls): number {
    const drive = Math.abs(controls.drive);
    const bed = Math.abs(controls.bed);
    return Math.min(1, drive * 0.85 + bed * 0.5);
  }

  protected onUpdate(dt: number, controls: MachineControls): void {
    void dt;
    if (this.wheels.length === 0) return;
    const power = this.engine.running ? this.engine.powerFactor : 0.12;
    const throttle = this.engine.running ? controls.drive : 0;
    const coasting = Math.abs(throttle) < 0.04;

    for (const wheel of this.wheels) {
      if (!wheel.axle.isValid()) continue;
      if (wheel.front) {
        if (wheel.steering && wheel.steering.isValid()) {
          wheel.steering.configureMotorPosition(
            controls.steer * MAX_STEER,
            30000 * (this.engine.running ? 1 : 0.25),
            3000,
          );
        }
        // Rodas dianteiras: livres para rolar, mas com freio quando o pé sai.
        wheel.axle.setMotorMaxForce(coasting ? BRAKE_FORCE * 0.55 * power : ROLLING_FORCE);
        wheel.axle.configureMotorVelocity(0, coasting ? 900 : 400);
      } else if (coasting) {
        wheel.axle.setMotorMaxForce(BRAKE_FORCE * power);
        wheel.axle.configureMotorVelocity(0, 900);
      } else {
        wheel.axle.setMotorMaxForce(WHEEL_FORCE * power);
        // Motor positivo gira a roda no sentido que leva o caminhão para +Z;
        // a frente do caminhão é -Z, então o acelerador inverte o sinal.
        wheel.axle.configureMotorVelocity(-throttle * MAX_WHEEL_OMEGA, 400);
      }
    }

    if (this.bedHinge.isValid()) {
      this.bedHinge.setMotorMaxForce(BED_FORCE * this.engine.powerFactor);
      this.bedHinge.configureMotorVelocity(
        Math.abs(controls.bed) > 0.05 ? controls.bed * 0.55 : 0,
        60000,
      );
    }

    // Squash visual no impacto (apenas aparência).
    const vy = this.chassis.linvel().y;
    const drop = this.lastVerticalSpeed - vy;
    if (drop > 3.2) {
      const chassisPart = this.part('chassis');
      if (chassisPart) this.impactSquash(chassisPart, Math.min(1, drop / 12));
    }
    this.lastVerticalSpeed = vy;
  }

  protected cabinBody(): RigidBody {
    return this.chassis;
  }

  get speed(): number {
    return this.speedKmh();
  }

  // --- superfície de diagnóstico (painel de debug e scripts de teste) ---
  get chassisBody(): RigidBody {
    return this.chassis;
  }

  get bedBody(): RigidBody {
    return this.bed;
  }

  /** Ângulo da caçamba em relação ao chassi, no eixo da dobradiça (rad). */
  bedAngle(): number {
    const qc = this.chassis.rotation();
    const qb = this.bed.rotation();
    const inv = new THREE.Quaternion(-qc.x, -qc.y, -qc.z, qc.w);
    const rel = new THREE.Quaternion(qb.x, qb.y, qb.z, qb.w).premultiply(inv);
    return 2 * Math.atan2(rel.x, rel.w);
  }

  brokenLabel(): string {
    const last = this.state.brokenJoints[this.state.brokenJoints.length - 1];
    if (!last) return '';
    return ptBR.parts[last.partId as keyof typeof ptBR.parts] ?? last.partId;
  }
}
