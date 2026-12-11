/**
 * Escavadeira hidráulica.
 *
 * Física:
 * - base (esteiras) como corpo pesado apoiado no chão;
 * - torre (superestrutura) sobre junta revolute vertical: giro da base;
 * - lança, braço e caçamba em cadeia de juntas revolute motorizadas, cada uma
 *   com limite de ângulo e força máxima (atuadores hidráulicos);
 * - pistões são desenhados entre as peças (visual), pois os atuadores reais são
 *   os motores das juntas — mais estável que uma junta prismática empilhada
 *   sobre uma revolute (restrições redundantes vibram).
 */
import * as THREE from 'three';
import { RAPIER, type Physics, type ImpulseJoint, type RigidBody } from '../physics/physics';
import { BUCKET_GROUPS, GROUP_MACHINE_B, machineGroups } from '../physics/collisionGroups';
import type { EventBus } from '../core/events';
import type { MachineState } from '../core/gameState';
import type { Terrain } from '../world/terrain';
import { DieselEngine } from './dieselEngine';
import { Machine, NO_DIG_TOOLS, type DigTool, type MachineControls, type MachineSpawn } from './machine';
import { SOIL_CONFIG } from '../config/terra';
import { Piston } from './piston';
import { COLORS } from '../render/palette';
import { meshBox, meshCylinder, place } from '../render/shapes';

// Forças com folga para carregar terra: uma concha cheia (0,4 m³ de solo úmido)
// pesa ~800 kg a 6 m da torre, o que dá ~50 kN·m de momento na lança. Com os
// valores antigos (30/22/15 kN·m) a máquina não levantava a concha cheia e
// afundava escavando. A terra continua sobrecarregando a junta quando passa
// muito disso (limites de ruptura na tabela de juntas).
const BOOM_FORCE = 90000;
const ARM_FORCE = 80000;
const BUCKET_FORCE = 45000;
const SLEW_FORCE = 60000; // torque de giro da torre (kN·m reais são ainda maiores)

const BOOM_SPEED = 0.85; // rad/s
const ARM_SPEED = 1.05;
const BUCKET_SPEED = 1.25;
const SLEW_SPEED = 1.25;

const BASE_CENTER_Y = 0.47; // centro da base já assentado no chão
const UPPER_OFFSET = 1.28; // altura da torre acima do centro da base

// Caçamba como concha aberta (medidas em metros, espaço local da peça).
const BUCKET_HALF_X = 0.55;
const BUCKET_HALF_Y = 0.45;
const BUCKET_HALF_Z = 0.45;
const BUCKET_WALL = 0.06;
const BUCKET_FLOOR = 0.12;

const local = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export class Excavator extends Machine {
  private base!: RigidBody;
  private upper!: RigidBody;
  private boom!: RigidBody;
  private arm!: RigidBody;
  private bucket!: RigidBody;
  private slew!: ImpulseJoint;
  private boomJoint!: ImpulseJoint;
  private armJoint!: ImpulseJoint;
  private bucketJoint!: ImpulseJoint;
  private readonly terrain: Terrain;
  private readonly pistons: Piston[] = [];
  private readonly toolList: DigTool[] = [];
  /** Colisores da concha: voltam ao grupo normal se a junta romper. */
  private readonly bucketColliders: RAPIER.Collider[] = [];
  /** Alavanca de comando acionada neste quadro (só então a concha escava). */
  private operating = false;
  private readonly pa1 = new THREE.Vector3();
  private readonly pa2 = new THREE.Vector3();
  private readonly pa3 = new THREE.Vector3();
  private readonly pb1 = new THREE.Vector3();
  private readonly pb2 = new THREE.Vector3();
  private readonly pb3 = new THREE.Vector3();

  private readonly boomAnchorUpper = local(0, 0.8, -1.0);
  private readonly boomAnchorSelf = local(0, 0.2, 1.6);
  private readonly armAnchorBoom = local(0, 0, -1.6);
  private readonly armAnchorSelf = local(0, 0.2, 1.2);
  private readonly bucketAnchorArm = local(0, 0, -1.3);
  private readonly bucketAnchorSelf = local(0, 0.2, 0.4);

  protected cabinLocal = new THREE.Vector3(0.62, 0.85, -0.55);

  constructor(
    physics: Physics,
    events: EventBus,
    state: MachineState,
    engine: DieselEngine,
    scene: THREE.Scene,
    terrain: Terrain,
    spawn: MachineSpawn,
  ) {
    super('excavator', physics, events, state, engine, scene, spawn);
    this.terrain = terrain;
    this.build();
  }

  protected build(): void {
    this.pistons.length = 0;
    const group = machineGroups(GROUP_MACHINE_B);
    const spawn = this.spawnPoint;
    const gy = this.terrain.heightAt(spawn.x, spawn.z);
    const x = spawn.x;
    const z = spawn.z;

    // ---------- base / esteiras ----------
    const base = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, gy + BASE_CENTER_Y, z)
        .setAngularDamping(0.9)
        .setLinearDamping(0.2),
    );
    this.base = base;
    this.physics.createCollider(
      RAPIER.ColliderDesc.cuboid(1.4, 0.45, 1.9)
        .setDensity(600)
        .setFriction(1.0)
        .setCollisionGroups(group),
      base,
    );

    const trackMat = this.newMaterial(COLORS.tracks);
    const darkMetal = this.newMaterial(COLORS.chassis);
    const baseMesh = new THREE.Group();
    place(meshBox(0.62, 0.86, 3.8, 0.12, trackMat), baseMesh, 1.05, 0, 0);
    place(meshBox(0.62, 0.86, 3.8, 0.12, trackMat), baseMesh, -1.05, 0, 0);
    place(meshBox(1.7, 0.36, 2.6, 0.1, darkMetal), baseMesh, 0, -0.1, 0);
    // Roldanas aparentes dão leitura de esteira sem custo de física.
    for (let i = -1; i <= 1; i++) {
      place(meshCylinder(0.26, 0.26, 0.68, 8, darkMetal), baseMesh, 1.05, 0.32, i * 1.2, { z: Math.PI / 2 });
      place(meshCylinder(0.26, 0.26, 0.68, 8, darkMetal), baseMesh, -1.05, 0.32, i * 1.2, { z: Math.PI / 2 });
    }
    this.addPart({
      id: 'base',
      labelKey: 'base',
      body: base,
      mesh: baseMesh,
      materials: [trackMat, darkMetal],
    });

    // ---------- torre ----------
    const upper = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, gy + BASE_CENTER_Y + UPPER_OFFSET, z)
        .setAngularDamping(0.6)
        .setLinearDamping(0.1),
    );
    this.upper = upper;
    this.physics.createCollider(
      RAPIER.ColliderDesc.cuboid(1.25, 0.35, 1.5)
        .setDensity(200)
        .setFriction(0.8)
        .setCollisionGroups(group),
      upper,
    );

    const bodyMat = this.newMaterial(COLORS.excavatorBody);
    const bodyDark = this.newMaterial(COLORS.excavatorDark);
    const glass = this.newMaterial(COLORS.glass);
    const steel = this.newMaterial(COLORS.steel);
    const upperMesh = new THREE.Group();
    place(meshBox(2.5, 0.7, 3.0, 0.16, bodyMat), upperMesh, 0, 0, 0);
    // Cabine à direita da torre.
    place(meshBox(1.0, 1.15, 1.25, 0.12, bodyMat), upperMesh, 0.62, 0.72, -0.55);
    place(meshBox(0.9, 0.72, 0.06, 0.03, glass), upperMesh, 0.62, 0.86, -1.19);
    place(meshBox(0.06, 0.6, 0.9, 0.03, glass), upperMesh, 0.15, 0.86, -0.5);
    // Capô do motor e contrapeso.
    place(meshBox(1.5, 0.55, 1.2, 0.12, bodyDark), upperMesh, -0.55, 0.5, 0.65);
    place(meshBox(2.3, 0.75, 0.5, 0.1, bodyDark), upperMesh, 0, 0.15, 1.42);
    place(meshBox(0.12, 0.9, 0.12, 0.03, steel), upperMesh, -1.0, 0.9, 1.1);
    // Base do pivô da lança.
    place(meshBox(0.7, 0.55, 0.6, 0.08, bodyDark), upperMesh, 0, 0.62, -1.0);
    this.addPart({
      id: 'upper',
      labelKey: 'upper',
      body: upper,
      mesh: upperMesh,
      materials: [bodyMat, bodyDark, glass, steel],
    });

    this.slew = this.physics.createJoint(
      RAPIER.JointData.revolute({ x: 0, y: 0.45, z: 0 }, { x: 0, y: -0.83, z: 0 }, { x: 0, y: 1, z: 0 }),
      base,
      upper,
    );
    this.slew.setContactsEnabled(false);
    this.slew.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.slew.setMotorMaxForce(SLEW_FORCE);
    this.slew.configureMotorVelocity(0, 22000);
    // ---------- lança ----------
    const boom = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, gy + BASE_CENTER_Y + UPPER_OFFSET + 0.6, z - 2.6)
        .setAngularDamping(0.35)
        .setLinearDamping(0.05),
    );
    this.boom = boom;
    this.physics.createCollider(
      RAPIER.ColliderDesc.cuboid(0.28, 0.32, 1.6)
        .setDensity(120)
        .setFriction(0.7)
        .setCollisionGroups(group),
      boom,
    );
    const boomMat = this.newMaterial(COLORS.excavatorBody);
    const boomDark = this.newMaterial(COLORS.excavatorDark);
    const boomMesh = new THREE.Group();
    place(meshBox(0.56, 0.64, 3.2, 0.12, boomMat), boomMesh, 0, 0, 0);
    place(meshBox(0.3, 0.3, 0.5, 0.06, boomDark), boomMesh, 0, 0, 1.5);
    place(meshBox(0.3, 0.3, 0.5, 0.06, boomDark), boomMesh, 0, 0, -1.5);
    this.addPart({
      id: 'boom',
      labelKey: 'boom',
      body: boom,
      mesh: boomMesh,
      materials: [boomMat, boomDark],
    });

    this.boomJoint = this.physics.createJoint(
      RAPIER.JointData.revolute(
        { x: this.boomAnchorUpper.x, y: this.boomAnchorUpper.y, z: this.boomAnchorUpper.z },
        { x: this.boomAnchorSelf.x, y: this.boomAnchorSelf.y, z: this.boomAnchorSelf.z },
        { x: 1, y: 0, z: 0 },
      ),
      upper,
      boom,
    );
    this.boomJoint.setContactsEnabled(false);
    // Sem queda livre da lança: o limite inferior mantém a caçamba bem acima do chão.
    this.boomJoint.setLimits(-0.45, 1.25);
    this.boomJoint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.boomJoint.setMotorMaxForce(BOOM_FORCE);
    this.boomJoint.configureMotorVelocity(0, 200000);

    // ---------- braço ----------
    const arm = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, gy + BASE_CENTER_Y + UPPER_OFFSET + 0.4, z - 5.4)
        .setAngularDamping(0.35)
        .setLinearDamping(0.05),
    );
    this.arm = arm;
    this.physics.createCollider(
      RAPIER.ColliderDesc.cuboid(0.24, 0.26, 1.3)
        .setDensity(120)
        .setFriction(0.7)
        .setCollisionGroups(group),
      arm,
    );
    const armMesh = new THREE.Group();
    place(meshBox(0.48, 0.52, 2.6, 0.1, boomMat), armMesh, 0, 0, 0);
    place(meshBox(0.26, 0.26, 0.4, 0.05, boomDark), armMesh, 0, 0, -1.2);
    this.addPart({
      id: 'arm',
      labelKey: 'arm',
      body: arm,
      mesh: armMesh,
      materials: [boomMat, boomDark],
    });

    this.armJoint = this.physics.createJoint(
      RAPIER.JointData.revolute(
        { x: this.armAnchorBoom.x, y: this.armAnchorBoom.y, z: this.armAnchorBoom.z },
        { x: this.armAnchorSelf.x, y: this.armAnchorSelf.y, z: this.armAnchorSelf.z },
        { x: 1, y: 0, z: 0 },
      ),
      boom,
      arm,
    );
    this.armJoint.setContactsEnabled(false);
    // Limite inferior folgado: com o braço todo dobrado a caçamba encostava no chão
    // e o atrito travava o giro da torre.
    this.armJoint.setLimits(-1.75, 0.6);
    this.armJoint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.armJoint.setMotorMaxForce(ARM_FORCE);
    this.armJoint.configureMotorVelocity(0, 140000);

    // ---------- caçamba ----------
    const bucket = this.physics.createBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, gy + BASE_CENTER_Y + UPPER_OFFSET + 0.2, z - 7.1)
        .setAngularDamping(0.35)
        .setLinearDamping(0.05),
    );
    this.bucket = bucket;
    // A caçamba é uma **concha aberta** (fundo, duas laterais e traseira), não
    // uma caixa fechada: com caixa fechada a terra nasceria dentro de um corpo
    // sólido e seria ejetada. Com a concha, a terra fica dentro e só cai quando
    // a boca vira para baixo — que é justamente o gesto de despejar.
    //
    // A **boca fica do lado da máquina** (+z local), como numa escavadeira de
    // verdade: assim a borda de corte é o que entra na terra quando o braço
    // recolhe, e o material entra na concha em vez de ser empurrado para fora.
    // Volume dos 4 colisores ≈ 0,275 m³; densidade 720 => ~198 kg (mesma massa
    // de antes, para não mudar o equilíbrio medido na Etapa 1).
    const wall = BUCKET_WALL;
    const fx = BUCKET_HALF_X;
    const fy = BUCKET_HALF_Y;
    const fz = BUCKET_HALF_Z;
    const bucketDensity = 720;
    this.bucketColliders.length = 0;
    const bucketShapes: Array<{ desc: RAPIER.ColliderDesc; x: number; y: number; z: number }> = [
      { desc: RAPIER.ColliderDesc.cuboid(fx, BUCKET_FLOOR / 2, fz), x: 0, y: -fy + BUCKET_FLOOR / 2, z: 0 },
      { desc: RAPIER.ColliderDesc.cuboid(wall / 2, fy, fz), x: -fx + wall / 2, y: 0, z: 0 },
      { desc: RAPIER.ColliderDesc.cuboid(wall / 2, fy, fz), x: fx - wall / 2, y: 0, z: 0 },
      { desc: RAPIER.ColliderDesc.cuboid(fx, fy, wall / 2), x: 0, y: 0, z: -fz + wall / 2 },
    ];
    for (const shape of bucketShapes) {
      this.bucketColliders.push(
        this.physics.createCollider(
          shape.desc
            .setTranslation(shape.x, shape.y, shape.z)
            .setDensity(bucketDensity)
            .setFriction(0.9)
            .setCollisionGroups(BUCKET_GROUPS),
          bucket,
        ),
      );
    }
    const bucketMat = this.newMaterial(COLORS.bucket);
    const bucketMesh = new THREE.Group();
    // Casca (visual) com as mesmas medidas dos colisores: dá para ver a terra
    // dentro da concha.
    place(meshBox(fx * 2, BUCKET_FLOOR, fz * 2, 0.03, bucketMat), bucketMesh, 0, -fy + BUCKET_FLOOR / 2, 0);
    place(meshBox(wall, fy * 2, fz * 2, 0.02, bucketMat), bucketMesh, -fx + wall / 2, 0, 0);
    place(meshBox(wall, fy * 2, fz * 2, 0.02, bucketMat), bucketMesh, fx - wall / 2, 0, 0);
    place(meshBox(fx * 2, fy * 2, wall, 0.02, bucketMat), bucketMesh, 0, 0, -fz + wall / 2);
    // Borda de corte e dentes na boca da concha (lado da máquina, +z).
    place(meshBox(fx * 2, 0.12, 0.12, 0.02, boomDark), bucketMesh, 0, -fy + 0.02, fz - 0.05);
    for (let i = -1; i <= 1; i++) {
      place(meshBox(0.14, 0.14, 0.16, 0.02, boomDark), bucketMesh, i * 0.32, -fy - 0.02, fz + 0.03);
    }
    this.addPart({
      id: 'bucket',
      labelKey: 'bucket',
      body: bucket,
      mesh: bucketMesh,
      materials: [bucketMat, boomDark],
    });

    this.bucketJoint = this.physics.createJoint(
      RAPIER.JointData.revolute(
        { x: this.bucketAnchorArm.x, y: this.bucketAnchorArm.y, z: this.bucketAnchorArm.z },
        { x: this.bucketAnchorSelf.x, y: this.bucketAnchorSelf.y, z: this.bucketAnchorSelf.z },
        { x: 1, y: 0, z: 0 },
      ),
      arm,
      bucket,
    );
    this.bucketJoint.setContactsEnabled(false);
    this.bucketJoint.setLimits(-1.8, 0.5);
    this.bucketJoint.configureMotorModel(RAPIER.MotorModel.ForceBased);
    this.bucketJoint.setMotorMaxForce(BUCKET_FORCE);
    this.bucketJoint.configureMotorVelocity(0, 60000);

    const armMass = arm.mass();
    const bucketMass = bucket.mass();
    const boomMass = boom.mass();

    // Grupos de ruptura. Os limites têm folga de 6 a 10× a carga estática, mais
    // a carga da terra dentro da concha (um balde cheio são ~700 kg em contato
    // com o fundo, que o estimador enxerga como impulso). Calibrado na bancada:
    // concha cheia escavando fica em ~1/3 do limite; queda de 8 m passa de 100 %.
    // Medido na bancada de terra: escavar segurando 34 grãos dá pico de 367 kN na
    // junta da concha, então o limite dela ficou em 550 kN (1,5× o pico).
    this.addLink({
      partId: 'upper',
      labelKey: 'slew',
      joint: this.slew,
      parent: base,
      child: upper,
      breakGroup: 'slew',
      forceLimit: 400000,
      subtreeMass: upper.mass() + boomMass + armMass + bucketMass,
    });
    this.addLink({
      partId: 'boom',
      labelKey: 'boomHinge',
      joint: this.boomJoint,
      parent: upper,
      child: boom,
      breakGroup: 'boom',
      forceLimit: 380000,
      subtreeMass: boomMass + armMass + bucketMass,
    });
    this.addLink({
      partId: 'arm',
      labelKey: 'armHinge',
      joint: this.armJoint,
      parent: boom,
      child: arm,
      breakGroup: 'arm',
      forceLimit: 320000,
      subtreeMass: armMass + bucketMass,
    });
    this.addLink({
      partId: 'bucket',
      labelKey: 'bucketHinge',
      joint: this.bucketJoint,
      parent: arm,
      child: bucket,
      breakGroup: 'bucket',
      forceLimit: 550000,
      subtreeMass: bucketMass,
    });

    // ---------- pistões visuais ----------
    const pistonBarrel = this.newMaterial(COLORS.piston);
    const pistonRod = this.newMaterial(COLORS.pistonRod);
    const boomPiston = new Piston(pistonBarrel, pistonRod, 1.1);
    const armPiston = new Piston(pistonBarrel, pistonRod, 0.9);
    const bucketPiston = new Piston(pistonBarrel, pistonRod, 0.8);
    this.group.add(boomPiston.object, armPiston.object, bucketPiston.object);
    this.pistons.push(boomPiston, armPiston, bucketPiston);

    // Volume interno da concha (já com o recuo das paredes): é só isso que a
    // terra escavável pode remover.
    const margin = SOIL_CONFIG.bucketMargin;
    this.toolList.length = 0;
    this.toolList.push({
      body: bucket,
      // Volume de escavação = a concha inteira (casca + interior) com folga. O
      // interior sozinho não funciona: a casca é espessa e para na terra antes de
      // o interior chegar numa célula. Como a casca é o que raspa e quebra o
      // solo, é ela (mais uma folga) que define o que sai.
      center: new THREE.Vector3(0, 0, 0),
      half: new THREE.Vector3(
        BUCKET_HALF_X - margin,
        BUCKET_HALF_Y - margin,
        BUCKET_HALF_Z - margin,
      ),
      bite: new THREE.Vector3(0, SOIL_CONFIG.bucketBiteDown, SOIL_CONFIG.bucketBiteForward),
    });
  }

  protected engineLoad(controls: MachineControls): number {
    const total = Math.abs(controls.boom) + Math.abs(controls.arm) + Math.abs(controls.bucket) + Math.abs(controls.slew);
    return Math.min(1, total * 0.32);
  }

  protected onUpdate(dt: number, controls: MachineControls): void {
    void dt;
    const power = this.engine.running ? this.engine.powerFactor : 0.1;
    // Escavar exige comando: com as alavancas soltas a concha não come o chão
    // parada (só o peso apoiado), que era o que afundava a máquina sozinha.
    // Junta rompida: a concha volta a colidir com o chão (senão cairia
    // atravessando o terreno) e para de escavar.
    if (this.brokenCount > 0 && this.bucketColliders.length > 0) {
      for (const collider of this.bucketColliders) collider.setCollisionGroups(machineGroups(GROUP_MACHINE_B));
      this.bucketColliders.length = 0;
    }
    this.operating =
      Math.abs(controls.boom) + Math.abs(controls.arm) + Math.abs(controls.bucket) + Math.abs(controls.slew) > 0.01;

    if (this.slew.isValid()) {
      this.slew.setMotorMaxForce(SLEW_FORCE * power);
      this.slew.configureMotorVelocity(controls.slew * SLEW_SPEED, 22000);
    }
    if (this.boomJoint.isValid()) {
      this.boomJoint.setMotorMaxForce(BOOM_FORCE * power);
      this.boomJoint.configureMotorVelocity(controls.boom * BOOM_SPEED, 200000);
    }
    if (this.armJoint.isValid()) {
      this.armJoint.setMotorMaxForce(ARM_FORCE * power);
      this.armJoint.configureMotorVelocity(controls.arm * ARM_SPEED, 140000);
    }
    if (this.bucketJoint.isValid()) {
      this.bucketJoint.setMotorMaxForce(BUCKET_FORCE * power);
      this.bucketJoint.configureMotorVelocity(controls.bucket * BUCKET_SPEED, 60000);
    }
  }

  protected onSyncVisuals(): void {
    if (!this.boom || !this.arm || !this.bucket) return;
    const [boomPiston, armPiston, bucketPiston] = this.pistons;
    if (!boomPiston) return;

    // Pistão da lança: da torre para a lança.
    boomPiston.update(this.upper, this.pa1.set(0, 0.15, -0.9), this.boom, this.pb1.set(0, -0.34, 0.95));
    // Pistão do braço: da lança para o braço.
    armPiston.update(this.boom, this.pa2.set(0, -0.3, -0.35), this.arm, this.pb2.set(0, -0.22, 0.35));
    // Pistão da caçamba: do braço para a caçamba.
    bucketPiston.update(this.arm, this.pa3.set(0, 0.2, -0.55), this.bucket, this.pb3.set(0, 0.35, 0.35));
  }

  protected cabinBody(): RigidBody {
    return this.upper;
  }

  get speed(): number {
    const v = this.base.linvel();
    return Math.hypot(v.x, v.z) * 3.6;
  }

  // --- superfície de diagnóstico (painel de debug e scripts de teste) ---
  get baseBody(): RigidBody {
    return this.base;
  }

  get upperBody(): RigidBody {
    return this.upper;
  }

  upperYaw(): number {
    const qb = this.base.rotation();
    const qu = this.upper.rotation();
    const inv = new THREE.Quaternion(-qb.x, -qb.y, -qb.z, qb.w);
    const rel = new THREE.Quaternion(qu.x, qu.y, qu.z, qu.w).premultiply(inv);
    return 2 * Math.atan2(rel.y, rel.w);
  }

  boomHeight(): number {
    return this.boom.translation().y;
  }

  armTipZ(): number {
    return this.arm.translation().z;
  }

  bucketAngle(): number {
    const qa = this.arm.rotation();
    const qk = this.bucket.rotation();
    const inv = new THREE.Quaternion(-qa.x, -qa.y, -qa.z, qa.w);
    const rel = new THREE.Quaternion(qk.x, qk.y, qk.z, qk.w).premultiply(inv);
    return 2 * Math.atan2(rel.x, rel.w);
  }

  get armBody(): RigidBody {
    return this.arm;
  }

  get bucketBody(): RigidBody {
    return this.bucket;
  }

  /** Caixa interna da concha: é o que a terra escavável enxerga. */
  override get digTools(): readonly DigTool[] {
    // Máquina com junta rompida não escava: sem isso o braço caído arrastaria a
    // concha pelo chão comendo o canteiro inteiro.
    if (this.brokenCount > 0 || !this.operating) return NO_DIG_TOOLS;
    return this.toolList;
  }
}
