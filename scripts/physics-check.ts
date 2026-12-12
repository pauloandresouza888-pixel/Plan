/**
 * Verificação automatizada de física (roda no Node, sem navegador).
 *
 * Monta o caminhão e a escavadeira reais (mesmas classes do jogo) num mundo Rapier
 * com chão plano e mede:
 *  - assentamento da suspensão e altura de repouso;
 *  - aceleração, frenagem e curva do caminhão;
 *  - basculamento da caçamba;
 *  - giro da base, lança, braço e caçamba da escavadeira;
 *  - esforço estimado de cada junta e ruptura sob impacto;
 *  - ausência de NaN/explosão numérica.
 *
 * Uso:
 *   npx rolldown scripts/physics-check.ts --format esm --platform node -o .tmp/physics-check.mjs
 *   node .tmp/physics-check.mjs
 *
 * Este script NÃO faz parte do bundle do jogo.
 */
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { Truck } from '../src/machines/truck';
import { Excavator } from '../src/machines/excavator';
import { DieselEngine } from '../src/machines/dieselEngine';
import { SOIL_CONFIG } from '../src/config/terra';
import { createMachineState } from '../src/core/gameState';
import { EventBus } from '../src/core/events';
import { NEUTRAL_CONTROLS, type MachineControls } from '../src/machines/machine';

// Testes e bancada: sem teto de tempo por quadro na reconstrução de chunks.
// No jogo o teto (2 ms no celular) é o que segura o pico; num teste ele faz o
// resultado depender da máquina que roda, e duas execuções do mesmo gesto dão
// números diferentes. Aqui a verdade é a geometria, não o relógio.
Object.assign(SOIL_CONFIG, { maxRebuildMs: { low: Infinity, medium: Infinity, high: Infinity } });


const DT = 1 / 60;
let failures = 0;

function check(name: string, condition: boolean, detail: string): void {
  const status = condition ? 'PASSOU' : 'FALHOU';
  if (!condition) failures++;
  console.log(`[${status}] ${name} — ${detail}`);
}

function controls(partial: Partial<MachineControls>): MachineControls {
  return { ...NEUTRAL_CONTROLS, ...partial };
}

/** Levanta todos os corpos da máquina (teste de impacto). */
function dropFrom(machine: { allBodies: () => import('@dimforge/rapier3d-compat').RigidBody[] }, height: number): void {
  for (const body of machine.allBodies()) {
    const t = body.translation();
    body.setTranslation({ x: t.x, y: t.y + height, z: t.z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
}

function yawOf(quat: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (quat.w * quat.y + quat.x * quat.z), 1 - 2 * (quat.y * quat.y + quat.z * quat.z));
}

function tiltOf(quat: { x: number; y: number; z: number; w: number }): number {
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(quat.x, quat.y, quat.z, quat.w));
  return Math.acos(Math.min(1, Math.max(-1, up.y)));
}

async function main(): Promise<void> {
  const physics = new Physics();
  await physics.init();
  const world = physics.world!;
  world.gravity = { x: 0, y: -9.81, z: 0 };

  // Chão plano enorme.
  const groundBody = physics.createBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  physics.createCollider(RAPIER.ColliderDesc.cuboid(600, 0.5, 600).setFriction(1.1), groundBody);

  const terrain = new Terrain({ seed: 1337, size: 64, cells: 32 });
  const scene = new THREE.Scene();
  const events = new EventBus();
  const state = {
    truck: createMachineState('truck'),
    excavator: createMachineState('excavator'),
  };
  const truck = new Truck(
    physics,
    events,
    state.truck,
    new DieselEngine(state.truck.engine, 120),
    scene,
    terrain,
    { x: 0, z: 0, yaw: 0 },
  );
  const excavator = new Excavator(
    physics,
    events,
    state.excavator,
    new DieselEngine(state.excavator.engine, 120),
    scene,
    terrain,
    { x: 12, z: 0, yaw: 0 },
  );

  truck.engine.toggleIgnition();
  excavator.engine.toggleIgnition();
  // O jogo desliga o dano por padrão (despejar terra quebrava a máquina). Esta
  // bancada testa o **mecanismo** de ruptura, então liga o dano de propósito.
  truck.setDamageEnabled(true);
  excavator.setDamageEnabled(true);

  const step = (count: number, truckControls?: MachineControls, excavatorControls?: MachineControls): void => {
    for (let i = 0; i < count; i++) {
      truck.update(DT, truckControls ?? NEUTRAL_CONTROLS);
      excavator.update(DT, excavatorControls ?? NEUTRAL_CONTROLS);
      physics.step();
      truck.postStep(DT);
      excavator.postStep(DT);
      // O caminho visual roda a cada quadro no jogo; aqui garantimos que ele não
      // quebra nem produz transformação inválida fora do navegador.
      truck.syncVisuals(DT);
      excavator.syncVisuals(DT);
    }
  };

  // Pontos usados pela câmera e pelo HUD todos os quadros.
  const cameraChecks = (): void => {
    const focus = new THREE.Vector3();
    const cabinPos = new THREE.Vector3();
    const cabinQuat = new THREE.Quaternion();
    for (const machine of [truck, excavator]) {
      machine.focusPoint(focus);
      machine.cabinTransform(cabinPos, cabinQuat);
      const label = machine.id === 'truck' ? 'caminhão' : 'escavadeira';
      check(
        `Ponto de foco e cabine finitos (${label})`,
        [focus.x, focus.y, focus.z, cabinPos.x, cabinPos.y, cabinPos.z, cabinQuat.x, cabinQuat.w].every((v) => Number.isFinite(v)),
        `foco=(${focus.x.toFixed(1)}, ${focus.y.toFixed(1)}, ${focus.z.toFixed(1)})`,
      );
    }
  };

  console.log('\n=== ASSENTAMENTO ===');
  step(240);
  cameraChecks();
  const chassisY = truck.chassisBody.translation().y;
  check('Caminhão assenta sem afundar', chassisY > 0.9 && chassisY < 1.2, `chassi y=${chassisY.toFixed(3)} m (esperado ~1,06)`);
  const chassisTilt = tiltOf(truck.chassisBody.rotation());
  check('Caminhão não tomba', chassisTilt < 0.08, `inclinação=${chassisTilt.toFixed(3)} rad`);
  check('Pressão hidráulica sobe com motor ligado', truck.engine.pressure > 0.9, `pressão=${truck.engine.pressure.toFixed(2)}`);
  const excavatorBase = excavator.baseBody.translation().y;
  check('Corpos e juntas contados', physics.bodyCount >= 18 && physics.jointCount >= 15, `${physics.bodyCount} corpos, ${physics.jointCount} juntas`);
  check('Escavadeira assenta', excavatorBase > 0.3 && excavatorBase < 0.7, `base y=${excavatorBase.toFixed(3)} m (esperado ~0,45)`);

  console.log('\n=== CAMINHÃO: ACELERAÇÃO ===');
  const z0 = truck.chassisBody.translation().z;
  step(180, controls({ drive: 1 }));
  const forwardZ = truck.chassisBody.translation().z;
  const speed = truck.speedKmh();
  check('Acelera para a frente (-Z)', forwardZ < z0 - 3, `z ${z0.toFixed(2)} -> ${forwardZ.toFixed(2)} m`);
  check('Velocidade plausível', speed > 12 && speed < 60, `${speed.toFixed(1)} km/h`);

  console.log('\n=== CAMINHÃO: FREIO ===');
  step(120, controls({ drive: 0 }));
  check('Freia até quase parar', truck.speedKmh() < 8, `${truck.speedKmh().toFixed(1)} km/h após 2 s de freio`);

  console.log('\n=== CAMINHÃO: DIREÇÃO ===');
  const yawBefore = yawOf(truck.chassisBody.rotation());
  step(180, controls({ drive: 0.6, steer: 1 }));
  const yawAfter = yawOf(truck.chassisBody.rotation());
  let delta = yawAfter - yawBefore;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  check('Esterçar à esquerda vira o caminhão', Math.abs(delta) > 0.15, `variação de guinada=${(delta * 57.3).toFixed(1)}°`);

  console.log('\n=== CAMINHÃO: CAÇAMBA ===');
  const bedAngle0 = truck.bedAngle();
  step(150, controls({ bed: 1 }));
  const bedAngleUp = truck.bedAngle();
  check('Caçamba sobe com o basculante', bedAngleUp > bedAngle0 + 0.3, `${bedAngle0.toFixed(2)} -> ${bedAngleUp.toFixed(2)} rad`);
  step(150, controls({ bed: -1 }));
  check('Caçamba desce de volta', truck.bedAngle() < bedAngleUp - 0.2, `${truck.bedAngle().toFixed(2)} rad`);

  console.log('\n=== ESCAVADEIRA: MOVIMENTOS ===');
  const upperYaw0 = excavator.upperYaw();
  step(120, undefined, controls({ slew: 1 }));
  const upperYaw1 = excavator.upperYaw();
  check('Giro da base gira a torre', Math.abs(upperYaw1 - upperYaw0) > 0.3, `guinada ${upperYaw0.toFixed(2)} -> ${upperYaw1.toFixed(2)} rad`);

  const boomY0 = excavator.boomHeight();
  step(120, undefined, controls({ boom: 1 }));
  check('Lança levanta', excavator.boomHeight() > boomY0 + 0.15, `altura ${boomY0.toFixed(2)} -> ${excavator.boomHeight().toFixed(2)} m`);

  const armZ0 = excavator.armTipZ();
  step(120, undefined, controls({ arm: 1 }));
  check('Braço se move', Math.abs(excavator.armTipZ() - armZ0) > 0.1, `z da ponta ${armZ0.toFixed(2)} -> ${excavator.armTipZ().toFixed(2)} m`);

  const bucketAngle0 = excavator.bucketAngle();
  // A concha é uma casca aberta e relativamente pesada: depois de levantar a
  // lança e fechar o braço ela pode estar apoiada no chão, encostada no batente
  // de cima (0,5 rad). O teste aciona então o sentido que tem folga, que é o
  // que prova o movimento da junta.
  const bucketDir = bucketAngle0 > 0.2 ? -1 : 1;
  step(120, undefined, controls({ bucket: bucketDir }));
  check(
    'Caçamba gira',
    Math.abs(excavator.bucketAngle() - bucketAngle0) > 0.1,
    `${bucketAngle0.toFixed(2)} -> ${excavator.bucketAngle().toFixed(2)} rad (sentido ${bucketDir > 0 ? '+' : '-'})`,
  );

  console.log('\n=== MOTOR: COMBUSTÍVEL E PRESSÃO ===');
  truck.engine.toggleIgnition(); // desliga
  const pressureOn = truck.engine.pressure;
  step(120, controls({ drive: 1 }));
  check('Desligado, a pressão cai', truck.engine.pressure < pressureOn - 0.3, `pressão=${truck.engine.pressure.toFixed(2)}`);
  truck.engine.toggleIgnition(); // liga de novo
  step(90, controls({ drive: 1 }));
  check('Ligado, a pressão volta', truck.engine.pressure > 0.8, `pressão=${truck.engine.pressure.toFixed(2)}`);
  const fuelBefore = truck.engine.state.fuel;
  step(600, controls({ drive: 1 })); // 10 s
  const fuelAfter = truck.engine.state.fuel;
  check('Consome combustível com o uso', fuelAfter < fuelBefore - 0.0005, `${(fuelBefore * 100).toFixed(2)}% -> ${(fuelAfter * 100).toFixed(2)}%`);

  console.log('\n=== JUNTAS: ESFORÇO E RUPTURA ===');
  const efforts = truck.jointEfforts();
  console.log(`  esforços (N) caminhão: ${efforts}`);
  for (const line of truck.jointDebug()) console.log(`   · ${line}`);
  for (const line of excavator.jointDebug()) console.log(`   · ${line}`);
  const staticMax = truck.maxEffortRatio;
  check('Esforço em uso normal fica abaixo do limite', staticMax < 0.8, `maior razão esforço/limite=${(staticMax * 100).toFixed(0)}%`);

  // Queda de 8 m: um pico de UM passo não rompe mais nada (modelo por tempo,
  // ver jointMonitor.ts). É o comportamento pretendido: antes, qualquer pico
  // numérico derrubava peça.
  dropFrom(truck, 8);
  step(120);
  check(
    'Queda forte de 8 m não rompe por pico isolado',
    truck.brokenCount === 0,
    `${truck.brokenCount} vínculos rompidos depois da queda`,
  );
  console.log(`  esforços após a queda: ${truck.jointEfforts()}`);

  // Dano severo CONTROLADO: variação de velocidade de 200 m/s por passo,
  // repetida por 0,15 s (9 passos). Passa de 2,4× o limite de impacto e sustenta
  // o esforço além de 0,1 s, então rompe — mas só porque é sustentado.
  for (let i = 0; i < 9; i++) {
    truck.chassisBody.setLinvel({ x: 0, y: -200, z: 0 }, true);
    step(1);
  }
  check('Dano severo controlado rompe junta', truck.brokenCount > 0, `${truck.brokenCount} vínculos rompidos`);
  console.log(`  esforços após dano severo: ${truck.jointEfforts()}`);

  console.log('\n=== ESTABILIDADE NUMÉRICA ===');
  step(120);
  const all = [truck.chassisBody.translation(), excavator.baseBody.translation()];
  const finite = all.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
  const chassisNow = truck.chassisBody.translation().y;
  check('Sem NaN nem explosão', finite && Math.abs(chassisNow) < 40, `chassi y=${chassisNow.toFixed(2)}`);
  // Contagem conferida antes do impacto: o teste de queda rompe juntas de propósito.
  console.log(`  corpos/juntas no fim do teste de impacto: ${physics.bodyCount} corpos, ${physics.jointCount} juntas`);

  console.log(`\n=== RESULTADO: ${failures === 0 ? 'TODOS OS TESTES PASSARAM' : failures + ' FALHA(S)'} ===`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
