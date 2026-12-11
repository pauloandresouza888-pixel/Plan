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

// ---------- locomoção por esteiras (tração diferencial) ----------
// Não é animação nem teleporte: são forças aplicadas nos dois pontos de contato
// das esteiras, na direção da base (a torre pode estar girada, a direção não
// muda). O controlador é proporcional à velocidade: cada esteira persegue a
// velocidade pedida e o excesso vira força até o limite de aderência.
const TRACK_GAUGE = 1.05; // distância do centro da base até cada esteira (m)
const TRACK_CONTACT_DROP = 0.43; // altura do ponto de contato abaixo do centro (m)
const MAX_TRACK_SPEED = 1.5; // m/s (~5,4 km/h, velocidade de escavadeira)
const TRACK_FORCE = 20000; // tração máxima por esteira (N)
const TRACK_GAIN = 24000; // N por m/s de erro de velocidade
const TRACK_BRAKE_GAIN = 34000; // freio ao soltar o comando (N por m/s)
const TRACK_BRAKE_FORCE = 22000; // limite do freio por esteira (N)
const TRACK_LATERAL_GAIN = 9000; // resistência à deriva lateral (N por m/s)
const TRACK_LATERAL_FORCE = 14000;
const TRACK_YAW_DAMPING = 7000; // N·m por rad/s (evita rodar para sempre)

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
  /**
   * Ângulo retido de cada junta hidráulica (rad). Quando a alavanca volta ao
   * centro, o motor passa de "velocidade" para "posição" nesta referência:
   * é a válvula de retenção do cilindro segurando a carga. Medido antes da
   * correção: soltar o botão derrubava a concha de 4,44 m para 3,05 m em 1 s.
   */
  private readonly holdAngle = { boom: 0, arm: 0, bucket: 0 };
  private readonly heldPrev = { boom: true, arm: true, bucket: true };
  private armJoint!: ImpulseJoint;
  private bucketJoint!: ImpulseJoint;
  private readonly terrain: Terrain;
  private readonly pistons: Piston[] = [];
  private readonly toolList: DigTool[] = [];
  /** Colisores da concha: voltam ao grupo normal se a junta romper. */
  private readonly bucketColliders: RAPIER.Collider[] = [];
  /** Alavanca de comando acionada neste quadro (só então a concha escava). */
  private operating = false;
  /** Velocidades pedidas às esteiras (m/s), para diagnóstico e testes. */
  private trackTargetLeft = 0;
  private trackTargetRight = 0;
  /** Pontos de contato das esteiras no último passo (diagnóstico). */
  private readonly trackContactLeft = new THREE.Vector3();
  private readonly trackContactRight = new THREE.Vector3();
  private readonly driveQuat = new THREE.Quaternion();
  private readonly driveForward = new THREE.Vector3();
  private readonly driveRight = new THREE.Vector3();
  private readonly driveVelocity = new THREE.Vector3();
  private readonly driveArm = new THREE.Vector3();
  private readonly driveForce = new THREE.Vector3();
  private readonly driveImpulse = new THREE.Vector3();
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
    // Atrito do chassi com o chão: baixo de propósito. A tração das esteiras é
    // modelada por impulsos no ponto de contato (ver driveTracks), e o atrito
    // estático do colisor brigaria com ela: com μ = 1 o peso de 7 t exigia 70 kN
    // só para começar a deslizar (medido: 0,00 m em 2 s com 40 kN de tração).
    // Com μ = 0,10 a força das esteiras manda no movimento e o freio/amortecedor
    // lateral do controlador segura a máquina parada quando o comando é solto.
    // `roundCuboid`: as arestas arredondadas deslizam sobre o trimesh dos chunks
    // de terra (uma caixa de aresta viva engata nas costuras dos triângulos e a
    // máquina não sai do lugar sobre o chão escavável).
    this.physics.createCollider(
      RAPIER.ColliderDesc.roundCuboid(1.36, 0.41, 1.86, 0.04)
        .setDensity(600)
        .setFriction(0.1)
        // Regra `Min`: sem isso o Rapier combina o atrito do chassi com o do
        // terreno (média) e o valor final ficava alto o bastante para segurar
        // 40 kN de tração.
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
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
    // Curso da lança. O limite inferior antigo (-0,45) deixava a concha ~0,2 m
    // acima do chão e "descer a lança" não fazia nada (medido: 0,03 m em 2 s):
    // era impossível apoiar a concha para escavar. -0,95 permite encostar no
    // terreno sem enterrar a torre.
    this.boomJoint.setLimits(-0.95, 1.35);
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
    // Curso do braço: -1,9 (esticado para baixo) a 0,9 (recolhido). O limite
    // antigo (0,6) travava o recolhimento e o braço "não levantava".
    this.armJoint.setLimits(-1.9, 0.9);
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
    // Curso da concha: abre até -1,35 (despejar) e fecha até 1,0 (encher).
    // Antes ia de -1,8 a 0,5 e a concha passava do ponto: virava de boca para
    // cima e raspava o chão com a casca em vez dos dentes.
    this.bucketJoint.setLimits(-1.35, 1.0);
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
    // Curso limitado: o desenho satura em vez de virar uma haste de metros.
    // Faixas medidas nas poses reais (gancho -> pino, em metros): lança
    // 1,02..1,36 · braço 1,30..2,20 · caçamba 0,66..0,91. Os limites ficam
    // além dessas faixas, então o desenho acompanha os pontos de fixação em uso
    // normal e só satura em situação impossível — nunca vira haste esticada.
    const boomPiston = new Piston(pistonBarrel, pistonRod, { minLength: 0.3, maxLength: 1.55 });
    const armPiston = new Piston(pistonBarrel, pistonRod, { minLength: 1.1, maxLength: 2.45 });
    const bucketPiston = new Piston(pistonBarrel, pistonRod, { minLength: 0.5, maxLength: 1.15 });
    this.group.add(boomPiston.object, armPiston.object, bucketPiston.object);
    this.pistons.push(boomPiston, armPiston, bucketPiston);

    // Ferramenta de escavação: volume interno + borda de corte (dentes). O corte
    // segue a trajetória real dessa borda entre dois passos (world/soil.ts), em
    // vez de uma expansão fixa para baixo no eixo do mundo.
    const margin = SOIL_CONFIG.bucketMargin;
    this.toolList.length = 0;
    this.toolList.push({
      body: bucket,
      center: new THREE.Vector3(0, 0, 0),
      half: new THREE.Vector3(
        BUCKET_HALF_X - margin,
        BUCKET_HALF_Y - margin,
        BUCKET_HALF_Z - margin,
      ),
      // Quatro pontos ao longo da borda de corte, na ponta dos dentes (boca = +z
      // local, fundo da concha embaixo).
      edge: [-0.45, -0.15, 0.15, 0.45].map((x) => new THREE.Vector3(x, -BUCKET_HALF_Y - 0.02, BUCKET_HALF_Z + 0.03)),
      cutRadius: SOIL_CONFIG.cutRadius,
    });
  }

  protected engineLoad(controls: MachineControls): number {
    const levers = Math.abs(controls.boom) + Math.abs(controls.arm) + Math.abs(controls.bucket) + Math.abs(controls.slew);
    const tracks = Math.abs(controls.drive) + Math.abs(controls.steer);
    return Math.min(1, levers * 0.3 + tracks * 0.22);
  }

  protected onUpdate(dt: number, controls: MachineControls): void {
    void dt;

    // Junta rompida: a concha volta a colidir como peça normal (senão cairia
    // atravessando o terreno, já que a concha colide com o chão escavável) e
    // para de escavar.
    if (this.brokenCount > 0 && this.bucketColliders.length > 0) {
      for (const collider of this.bucketColliders) collider.setCollisionGroups(machineGroups(GROUP_MACHINE_B));
      this.bucketColliders.length = 0;
    }

    // ---------- locomoção por esteiras ----------
    this.driveTracks(controls, dt);

    // ---------- hidráulica ----------
    const running = this.engine.running;
    // Com o motor ligado, força e velocidade acompanham a pressão hidráulica;
    // desligado resta só o peso e um resíduo, como numa máquina morta.
    const hydraulic = running ? 0.45 + 0.55 * this.engine.pressure : 0.12;

    // Escavar exige motor ligado, pressão e comando de corte (lança/braço/concha).
    // Alavanca solta não remove terra: era o que fazia a máquina afundar sozinha.
    this.operating =
      running &&
      this.engine.pressure > 0.25 &&
      Math.abs(controls.boom) + Math.abs(controls.arm) + Math.abs(controls.bucket) > 0.01;

    // Desprendimento: com comando de levantar, a concha abre folga na terra que
    // a prende (é o que uma escavadeira faz ao puxar a lança/braço). Sem isso a
    // concha cheia dentro da vala ficava presa no teto de terra.
    const lifting = Math.max(0, controls.boom) + Math.max(0, -controls.arm) > 0.3;
    for (const tool of this.toolList) {
      tool.breakout = lifting ? 0.2 : 0;
      tool.dump = controls.bucket < -0.2;
    }

    // ---------- válvulas de retenção ----------
    // Medição que motivou isto: com a lança levantada e os botões soltos, a
    // concha caía de 4,44 m para 3,05 m em 1 s — o motor de velocidade zero não
    // segurava o peso. Uma válvula de retenção de verdade simplesmente mantém o
    // cilindro na posição; aqui isso é um servo de posição no ângulo em que a
    // alavanca foi solta (o motor de velocidade continua comandando o movimento).
    const angleBoom = this.relativeAngle(this.upper, this.boom);
    const angleArm = this.relativeAngle(this.boom, this.arm);
    const angleBucket = this.relativeAngle(this.arm, this.bucket);
    const LOCK = 0.06;
    const HOLD_BAND = 0.05;
    const boomHeld = Math.abs(controls.boom) < HOLD_BAND;
    const armHeld = Math.abs(controls.arm) < HOLD_BAND;
    const bucketHeld = Math.abs(controls.bucket) < HOLD_BAND;
    // A referência é o ângulo em que a alavanca foi solta (aresta de soltura),
    // não o ângulo de montagem: sem isso o servo puxava a peça de volta para a
    // pose inicial assim que o jogador soltava o botão.
    if (!boomHeld) this.holdAngle.boom = angleBoom;
    else if (!this.heldPrev.boom) this.holdAngle.boom = angleBoom;
    if (!armHeld) this.holdAngle.arm = angleArm;
    else if (!this.heldPrev.arm) this.holdAngle.arm = angleArm;
    if (!bucketHeld) this.holdAngle.bucket = angleBucket;
    else if (!this.heldPrev.bucket) this.holdAngle.bucket = angleBucket;
    this.heldPrev.boom = boomHeld;
    this.heldPrev.arm = armHeld;
    this.heldPrev.bucket = bucketHeld;

    if (this.slew.isValid()) {
      this.slew.setMotorMaxForce(SLEW_FORCE * hydraulic);
      this.slew.configureMotorVelocity(controls.slew * SLEW_SPEED * hydraulic, 22000);
    }
    if (this.boomJoint.isValid()) {
      this.boomJoint.setMotorMaxForce(BOOM_FORCE * hydraulic);
      if (boomHeld) {
        this.boomJoint.setLimits(this.holdAngle.boom - LOCK, this.holdAngle.boom + LOCK);
        this.boomJoint.configureMotorVelocity(0, 200000);
      } else {
        this.boomJoint.setLimits(-0.95, 1.35);
        this.boomJoint.configureMotorVelocity(controls.boom * BOOM_SPEED * hydraulic, 200000);
      }
    }
    if (this.armJoint.isValid()) {
      this.armJoint.setMotorMaxForce(ARM_FORCE * hydraulic);
      if (armHeld) {
        this.armJoint.setLimits(this.holdAngle.arm - LOCK, this.holdAngle.arm + LOCK);
        this.armJoint.configureMotorVelocity(0, 140000);
      } else {
        this.armJoint.setLimits(-1.9, 0.9);
        this.armJoint.configureMotorVelocity(controls.arm * ARM_SPEED * hydraulic, 140000);
      }
    }
    // Válvula de alívio: alavanca acionada e junta sem velocidade = travada.
    // O esforço vem do batente hidráulico e não deve virar dano (era o que
    // rompia a junta da concha presa no chão).
    // Válvula de alívio: junta sem velocidade de rotação = travada (comando
    // parado no batente ou cilindro retido). O esforço vem do batente, não de um
    // choque, e não deve virar dano. Era isso que rompia a concha presa no chão.
    const boomSpeed = Math.abs(this.boom.angvel().x) + Math.abs(this.boom.angvel().z);
    const armSpeed = Math.abs(this.arm.angvel().x) + Math.abs(this.arm.angvel().z);
    const bucketSpeed = Math.abs(this.bucket.angvel().x) + Math.abs(this.bucket.angvel().z);
    this.setRelief('boom', boomSpeed < 0.12);
    this.setRelief('arm', armSpeed < 0.12);
    this.setRelief('bucket', bucketSpeed < 0.12);

    if (this.bucketJoint.isValid()) {
      this.bucketJoint.setMotorMaxForce(BUCKET_FORCE * hydraulic);
      // Sinal invertido de propósito: no eixo da concha, positivo "fecha" a
      // boca girando os dentes para **cima/para dentro** (o gesto de encher), e
      // negativo abre a boca para despejar. Sem a inversão o botão "fechar"
      // girava os dentes para baixo, a concha empurrava a terra para fora e
      // subia vazia.
      if (bucketHeld) {
        this.bucketJoint.setLimits(this.holdAngle.bucket - LOCK, this.holdAngle.bucket + LOCK);
        this.bucketJoint.configureMotorVelocity(0, 60000);
      } else {
        this.bucketJoint.setLimits(-1.35, 1.0);
        this.bucketJoint.configureMotorVelocity(-controls.bucket * BUCKET_SPEED * hydraulic, 60000);
      }
    }
  }

  /**
   * Tração diferencial das esteiras.
   *
   * Cada esteira tem um ponto de contato no chão; ali é aplicada uma força na
   * direção da **base** (nunca da torre) proporcional ao erro entre a
   * velocidade pedida e a velocidade real do ponto. Efeitos:
   * - frente/ré e curva saem naturalmente das duas forças;
   * - com as duas esteiras em sentidos opostos a máquina gira no próprio eixo;
   * - soltar o comando inverte o sinal do erro e o freio age (sem teleporte);
   * - a força lateral resiste à deriva, então a máquina não escorrega de lado.
   */
  private driveTracks(controls: MachineControls, dt: number): void {
    const base = this.base;
    if (!base) return;
    // Impulsos (força × dt), não forças: `resetForces` do Rapier zera só as
    // forças e **não** o torque que `addForceAtPoint` também aplica, então o
    // torque acumulava a cada passo e enterrava o chassi no chão (medido: 0,00 m
    // de deslocamento com 40 kN de tração). Impulso vale para um passo só.
    base.resetForces(false);
    base.resetTorques(false);

    const running = this.engine.running;
    const power = running ? 0.4 + 0.6 * this.engine.pressure : 0;
    const drive = clampUnit(controls.drive);
    const steer = clampUnit(controls.steer);
    // Esteira esquerda (-x) e direita (+x). Curva para a esquerda (steer > 0):
    // a esteira direita anda mais para a frente que a esquerda.
    this.trackTargetLeft = (drive - steer) * MAX_TRACK_SPEED * power;
    this.trackTargetRight = (drive + steer) * MAX_TRACK_SPEED * power;

    const t = base.translation();
    const q = base.rotation();
    this.driveQuat.set(q.x, q.y, q.z, q.w);
    this.driveForward.set(0, 0, -1).applyQuaternion(this.driveQuat);
    this.driveRight.set(1, 0, 0).applyQuaternion(this.driveQuat);
    const lin = base.linvel();
    const ang = base.angvel();
    const com = base.worldCom();

    for (let side = -1; side <= 1; side += 2) {
      const target = side < 0 ? this.trackTargetLeft : this.trackTargetRight;
      const contact = side < 0 ? this.trackContactLeft : this.trackContactRight;
      contact.set(
        t.x + this.driveRight.x * side * TRACK_GAUGE,
        t.y - TRACK_CONTACT_DROP,
        t.z + this.driveRight.z * side * TRACK_GAUGE,
      );
      // Velocidade do ponto de contato: v = v_cm + ω × r.
      this.driveArm.set(contact.x - com.x, contact.y - com.y, contact.z - com.z);
      const rx = this.driveArm.x;
      const ry = this.driveArm.y;
      const rz = this.driveArm.z;
      const vx = lin.x + (ang.y * rz - ang.z * ry);
      const vy = lin.y + (ang.z * rx - ang.x * rz);
      const vz = lin.z + (ang.x * ry - ang.y * rx);

      const vForward = vx * this.driveForward.x + vy * this.driveForward.y + vz * this.driveForward.z;
      const braking = Math.abs(target) < 0.05;
      const gain = braking ? TRACK_BRAKE_GAIN : TRACK_GAIN;
      const maxForce = braking ? TRACK_BRAKE_FORCE : TRACK_FORCE * Math.max(power, 0.2);
      const forwardForce = clampUnit(gain * (target - vForward) / maxForce) * maxForce;

      const vLateral = vx * this.driveRight.x + vy * this.driveRight.y + vz * this.driveRight.z;
      const lateralForce = Math.max(
        -TRACK_LATERAL_FORCE,
        Math.min(TRACK_LATERAL_FORCE, -TRACK_LATERAL_GAIN * vLateral),
      );

      this.driveForce.set(
        this.driveForward.x * forwardForce + this.driveRight.x * lateralForce,
        this.driveForward.y * forwardForce + this.driveRight.y * lateralForce,
        this.driveForward.z * forwardForce + this.driveRight.z * lateralForce,
      );
      this.driveImpulse.copy(this.driveForce).multiplyScalar(dt);
      base.applyImpulseAtPoint(this.driveImpulse, contact, true);
    }

    // Sem comando de curva, o giro residual é amortecido (senão a máquina roda
    // um pouco a cada toque e nunca para de frente).
    if (Math.abs(steer) < 0.06) {
      base.applyTorqueImpulse({ x: 0, y: -TRACK_YAW_DAMPING * ang.y * dt, z: 0 }, true);
    }
  }

  protected onSyncVisuals(): void {
    if (!this.boom || !this.arm || !this.bucket) return;
    const [boomPiston, armPiston, bucketPiston] = this.pistons;
    if (!boomPiston) return;

    // Junta rompida: o pistão correspondente some (não liga mais nada).
    boomPiston.setTorn(this.isGroupBroken('boom'));
    armPiston.setTorn(this.isGroupBroken('arm'));
    bucketPiston.setTorn(this.isGroupBroken('bucket'));
    if (boomPiston.torn || armPiston.torn || bucketPiston.torn) return;

    // Pistão da lança: da torre para a lança.
    boomPiston.update(this.upper, this.pa1.set(0, 0.15, -0.9), this.boom, this.pb1.set(0, -0.34, 0.95));
    // Pistão do braço: da lança para o braço.
    armPiston.update(this.boom, this.pa2.set(0, -0.3, -0.35), this.arm, this.pb2.set(0, -0.22, 0.35));
    // Pistão da caçamba: do braço para a caçamba.
    bucketPiston.update(this.arm, this.pa3.set(0, 0.2, -0.55), this.bucket, this.pb3.set(0, 0.35, 0.35));
  }

  private isGroupBroken(group: string): boolean {
    return this.links.some((link) => link.breakGroup === group && link.broken);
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

  /** Ângulo relativo (rad) entre dois corpos em torno do eixo x do dobradiço. */
  private relativeAngle(parent: { rotation(): { x: number; y: number; z: number; w: number } }, child: { rotation(): { x: number; y: number; z: number; w: number } }): number {
    const qp = parent.rotation();
    const qc = child.rotation();
    const inv = new THREE.Quaternion(-qp.x, -qp.y, -qp.z, qp.w);
    const rel = new THREE.Quaternion(qc.x, qc.y, qc.z, qc.w).premultiply(inv);
    return 2 * Math.atan2(rel.x, rel.w);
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

  get boomBody(): RigidBody {
    return this.boom;
  }

  /** Velocidades pedidas às esteiras (m/s) — diagnóstico dos testes. */
  get trackCommand(): { left: number; right: number } {
    return { left: this.trackTargetLeft, right: this.trackTargetRight };
  }

  /** Pontos de contato das esteiras no último passo (mundo). */
  trackContacts(): THREE.Vector3[] {
    return [this.trackContactLeft.clone(), this.trackContactRight.clone()];
  }

  /** Comprimento cru e desenhado de cada pistão (m) — detecta haste esticada. */
  pistonLengths(): Array<{ raw: number; drawn: number; torn: boolean }> {
    return this.pistons.map((piston) => ({ raw: piston.rawLength, drawn: piston.drawLength, torn: piston.torn }));
  }

  /** Pontos da borda de corte (dentes) no mundo — usado no teste de escavação. */
  edgePoints(): THREE.Vector3[] {
    const tool = this.toolList[0];
    if (!tool) return [];
    const t = this.bucket.translation();
    const r = this.bucket.rotation();
    const quat = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    return tool.edge.map((point) => point.clone().applyQuaternion(quat).add(new THREE.Vector3(t.x, t.y, t.z)));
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

function clampUnit(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
