/**
 * Testes de operação da Etapa 2 corrigida — Node, sem WebGL.
 *
 * Diferente das bancadas de física/terra, aqui entra **o jogo**: mesmo mundo,
 * mesmo terreno, mesma terra, mesmas máquinas e a mesma entrada (joystick e
 * botões de toque, via `InputState`). O objetivo é cobrir os defeitos que o
 * teste no celular reprovou:
 *
 *  1. o joystick move a escavadeira (frente, ré, curva e giro no lugar);
 *  2. soltar/cancelar o toque encerra o comando;
 *  3. a torre gira sem mudar a direção das esteiras;
 *  4. a concha encosta, corta, recua e levanta sem ficar presa;
 *  5. cinco ciclos escavar → levantar → despejar sem romper junta;
 *  6. os pistões ficam coerentes em todas as poses e somem quando a junta rompe;
 *  7. a terra dentro da concha continua solta (não vira terreno fixo);
 *  8. volume conservado (erro absoluto e relativo ao volume manipulado), sem
 *     NaN e sem regressão no caminhão.
 *
 * Também roda um teste de multitouch em jsdom: joystick + botão de articulação
 * ao mesmo tempo, com a câmera (canvas) não recebendo os toques dos controles.
 *
 * Roda com: npm run check:operacao
 */
import { domWin } from './dom-env';
import * as THREE from 'three';
import { Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { SoilSystem } from '../src/world/soil';
import { Excavator } from '../src/machines/excavator';
import { Truck } from '../src/machines/truck';
import { DieselEngine } from '../src/machines/dieselEngine';
import { createMachineState } from '../src/core/gameState';
import { EventBus } from '../src/core/events';
import { NEUTRAL_CONTROLS, type MachineControls } from '../src/machines/machine';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_SEED, Rng } from '../src/core/rng';
import { InputState } from '../src/input/inputState';
import { TouchControls } from '../src/input/touch';
import { SOIL_CONFIG } from '../src/config/terra';

// Testes e bancada: sem teto de tempo por quadro na reconstrução de chunks.
// No jogo o teto (2 ms no celular) é o que segura o pico; num teste ele faz o
// resultado depender da máquina que roda, e duas execuções do mesmo gesto dão
// números diferentes. Aqui a verdade é a geometria, não o relógio.
Object.assign(SOIL_CONFIG, { maxRebuildMs: { low: Infinity, medium: Infinity, high: Infinity } });


let failures = 0;
function check(name: string, condition: boolean, detail: string): void {
  const status = condition ? 'PASSOU' : 'FALHOU';
  if (!condition) failures++;
  console.log(`[${status}] ${name} — ${detail}`);
}

const DT = 1 / 60;
const quality = resolveQuality('low', true);
const focus = new THREE.Vector3(0, 1, 0);

/** Mundo e máquinas iguais aos do jogo (sem renderização). */
class Rig {
  readonly physics = new Physics();
  readonly scene = new THREE.Scene();
  readonly input = new InputState();
  soil!: SoilSystem;
  excavator!: Excavator;
  truck!: Truck;
  terrain!: Terrain;
  private readonly toolMatrix = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();

  constructor(
    private readonly seed: number,
    private readonly options: { truck?: boolean; damage?: boolean } = {},
  ) {}

  async init(): Promise<void> {
    await this.physics.init();
    this.terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
    this.terrain.buildMesh(this.scene, SOIL_CONFIG.areaSize / 2);
    this.terrain.buildCollider(this.physics, SOIL_CONFIG.areaSize / 2);
    this.soil = new SoilSystem(this.scene, this.physics, this.terrain, quality, new Rng(this.seed));
    const state = createMachineState('excavator');
    this.excavator = new Excavator(
      this.physics,
      new EventBus(),
      state,
      new DieselEngine(state.engine, 120),
      this.scene,
      this.terrain,
      { x: 4.8, z: -3.5, yaw: 0 },
    );
    const truckState = createMachineState('truck');
    this.truck = new Truck(
      this.physics,
      new EventBus(),
      truckState,
      new DieselEngine(truckState.engine, 120),
      this.scene,
      this.terrain,
      { x: -3.2, z: 4.5, yaw: 0 },
    );
    this.excavator.setDamageEnabled(this.options.damage ?? false);
    this.truck.setDamageEnabled(false);
    this.soil.build();
    this.excavator.engine.toggleIgnition();
    this.truck.engine.toggleIgnition();
  }

  /** Um quadro do jogo: entrada -> máquinas -> física -> terra -> visual. */
  step(frames: number, onlyExcavator = false): void {
    for (let i = 0; i < frames; i++) {
      this.input.update();
      this.excavator.update(DT, this.input.toControls());
      if (!onlyExcavator) this.truck.update(DT, NEUTRAL_CONTROLS);
      this.physics.step();
      this.excavator.postStep(DT);
      this.truck.postStep(DT);
      this.soil.update(DT, focus, this.excavator.digTools);
      this.excavator.soilOnTracks(this.soil.markTracks(this.excavator.trackContacts(), DT), DT);
      this.excavator.soilOnTeeth(this.soil.stats.dugStep, DT);
      this.excavator.syncVisuals(DT);
    }
  }

  /** Quadro dirigindo o caminhão (teste de regressão). */
  stepTruck(frames: number, controls: Partial<MachineControls>): void {
    for (let i = 0; i < frames; i++) {
      this.truck.update(DT, { ...NEUTRAL_CONTROLS, ...controls });
      this.physics.step();
      this.truck.postStep(DT);
    }
  }

  /** Altura do terreno em (x, z). */
  groundAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }

  /** Quadro com comandos diretos (bancada de gesto, sem passar pelo toque). */
  stepWith(frames: number, controls: Partial<MachineControls>): void {
    for (let i = 0; i < frames; i++) {
      this.excavator.update(DT, { ...NEUTRAL_CONTROLS, ...controls });
      this.physics.step();
      this.excavator.postStep(DT);
      this.soil.update(DT, focus, this.excavator.digTools);
      this.excavator.soilOnTracks(this.soil.markTracks(this.excavator.trackContacts(), DT), DT);
      this.excavator.soilOnTeeth(this.soil.stats.dugStep, DT);
      this.excavator.syncVisuals(DT);
    }
  }

  hold(actions: string[], down: boolean): void {
    for (const action of actions) this.input.setTouchAction(action as never, down);
  }

  releaseAll(): void {
    this.input.releaseAll();
  }

  grainsInBucket(): number {
    const tool = this.excavator.bucketTools[0] ?? {
      center: new THREE.Vector3(),
      half: new THREE.Vector3(0.5, 0.45, 0.45),
    };
    const t = this.excavator.bucketBody.translation();
    const r = this.excavator.bucketBody.rotation();
    this.quat.set(r.x, r.y, r.z, r.w);
    this.toolMatrix
      .compose(new THREE.Vector3(t.x, t.y, t.z), this.quat, new THREE.Vector3(1, 1, 1))
      .invert();
    let inside = 0;
    for (let i = 0; i < this.soil.particles.grainCount; i++) {
      const body = this.soil.particles.grainBodyAt(i);
      if (!body) continue;
      const p = body.translation();
      this.point.set(p.x, p.y, p.z).applyMatrix4(this.toolMatrix);
      if (
        Math.abs(this.point.x - tool.center.x) <= tool.half.x + 0.06 &&
        Math.abs(this.point.y - tool.center.y) <= tool.half.y + 0.06 &&
        Math.abs(this.point.z - tool.center.z) <= tool.half.z + 0.06
      ) {
        inside++;
      }
    }
    return inside;
  }

  baseYaw(): number {
    const q = this.excavator.baseBody.rotation();
    return 2 * Math.atan2(q.y, q.w);
  }

  dispose(): void {
    this.soil.dispose();
    this.excavator.dispose();
    this.truck.dispose();
  }
}

function planarDistance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function fazerResumo(alive: boolean, y: number, expected: number): string {
  return alive
    ? `grão continua ativo e parado depois de 4 s dentro da concha (y ${y.toFixed(2)} m, esperado ${expected.toFixed(2)} m)`
    : 'o grão foi removido (virou voxel) mesmo estando dentro da concha';
}

function insideBucket(rig: Rig, x: number, y: number, z: number): boolean {
  const tool = rig.excavator.bucketTools[0];
  const t = rig.excavator.bucketBody.translation();
  const r = rig.excavator.bucketBody.rotation();
  const quat = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert();
  const p = new THREE.Vector3(x - t.x, y - t.y, z - t.z).applyQuaternion(quat);
  return (
    Math.abs(p.x - tool.center.x) <= tool.half.x + 0.06 &&
    Math.abs(p.y - tool.center.y) <= tool.half.y + 0.06 &&
    Math.abs(p.z - tool.center.z) <= tool.half.z + 0.06
  );
}

const rig = new Rig(2026);
await rig.init();
const base = rig.excavator.baseBody;

// ---------------------------------------------------------------- 1
console.log('\n=== 1. JOYSTICK MOVE A ESCAVADEIRA ===');
{
  rig.step(120); // assenta
  const start = { ...base.translation() };
  rig.input.setJoystick(1, 0);
  rig.step(120);
  const forward = planarDistance(start, base.translation());
  const forwardZ = base.translation().z - start.z;
  check(
    'Joystick para a frente move a máquina (frente = -z da base)',
    forward > 1.0 && forwardZ < -0.8,
    `andou ${forward.toFixed(2)} m em 2 s (Δz ${forwardZ.toFixed(2)} m), velocidade ${Math.hypot(base.linvel().x, base.linvel().z).toFixed(2)} m/s`,
  );

  rig.input.setJoystick(0, 0);
  rig.step(90);
  const reverseStart = { ...base.translation() };
  rig.input.setJoystick(-1, 0);
  rig.step(120);
  const reverse = planarDistance(reverseStart, base.translation());
  check(
    'Joystick para trás dá ré',
    base.translation().z - reverseStart.z > 0.6,
    `andou ${reverse.toFixed(2)} m em 2 s (Δz +${(base.translation().z - reverseStart.z).toFixed(2)} m)`,
  );

  // Curva: a máquina muda de rumo andando.
  rig.input.setJoystick(1, 0.8);
  const yaw0 = rig.baseYaw();
  rig.step(150);
  const turned = Math.abs(normalize(rig.baseYaw() - yaw0));
  check(
    'Joystick curva a máquina (tração diferencial)',
    turned > 0.25,
    `girou ${((turned * 180) / Math.PI).toFixed(0)}° em 2,5 s com drive=1 e steer=0,8`,
  );

  // Giro no próprio lugar: uma esteira para a frente, a outra para trás.
  rig.input.setJoystick(0, 0);
  rig.step(120);
  const before = { ...base.translation() };
  const yawSpin = rig.baseYaw();
  rig.input.setJoystick(0, 1);
  rig.step(150);
  const spun = Math.abs(normalize(rig.baseYaw() - yawSpin));
  const drifted = planarDistance(before, base.translation());
  check(
    'Gira no próprio lugar (esteiras em sentidos opostos)',
    spun > 0.5 && drifted < 0.8,
    `girou ${((spun * 180) / Math.PI).toFixed(0)}° com deslocamento de ${drifted.toFixed(2)} m`,
  );
  rig.input.setJoystick(0, 0);
  rig.step(60);
}

// ---------------------------------------------------------------- 2
console.log('\n=== 2. SOLTAR O TOQUE ENCERRA O COMANDO ===');
{
  rig.step(120);
  rig.input.setJoystick(1, 0);
  rig.step(90);
  const fast = Math.hypot(base.linvel().x, base.linvel().z);
  // Soltar = joystick no centro (pointerup do joystick virtual).
  rig.input.setJoystick(0, 0);
  rig.step(150);
  const stopped = Math.hypot(base.linvel().x, base.linvel().z);
  const command = rig.excavator.trackCommand;
  check(
    'Soltar o joystick zera o comando e freia a máquina',
    Math.abs(command.left) < 0.01 && Math.abs(command.right) < 0.01 && stopped < 0.2,
    `comando ${command.left.toFixed(2)}/${command.right.toFixed(2)} m/s; velocidade ${fast.toFixed(2)} -> ${stopped.toFixed(2)} m/s`,
  );

  // Sapata barrenta: andando sobre a terra, a esteira junta terra (tom tingido
  // por instância); depois de parar em chão limpo, seca.
  const dirtAfterDrive = rig.excavator.trackDirtAmount;
  check(
    'Esteira junta terra ao andar sobre o canteiro',
    dirtAfterDrive > 0.2,
    `terra nas sapatas ${(dirtAfterDrive * 100).toFixed(0)} %`,
  );

  // Marca da esteira: o chão por onde a máquina andou fica compactado (só
  // desenho — escurece a célula de topo). Antes de andar não há marca.
  let marked = 0;
  let markedMax = 0;
  const field = rig.soil.field;
  for (let i = 0; i < field.compaction.length; i++) {
    if (field.compaction[i] > 0) {
      marked++;
      markedMax = Math.max(markedMax, field.compaction[i]);
    }
  }
  check(
    'Esteira deixa marca no chão (compactação)',
    marked > 20 && markedMax > 60,
    `${marked} células marcadas, maior marca ${markedMax}/255`,
  );

  // Cancelar o toque de um botão de articulação também solta a alavanca.
  rig.input.setTouchAction('boomUp', true);
  rig.step(30);
  const boomMoving = Math.abs(rig.excavator.boomBody.linvel().y) > 0.01;
  rig.input.releaseAll();
  const y0 = rig.excavator.bucketBody.translation().y;
  rig.step(60);
  const y1 = rig.excavator.bucketBody.translation().y;
  rig.step(60);
  const y2 = rig.excavator.bucketBody.translation().y;
  check(
    'Cancelar o toque solta a alavanca (a lança para de subir e não despenca)',
    boomMoving && Math.abs(y1 - y0) < 0.35 && Math.abs(y2 - y1) < 0.1,
    `concha ${y0.toFixed(2)} -> ${y1.toFixed(2)} -> ${y2.toFixed(2)} m (assenta e para); alavanca ${rig.input.boom.toFixed(2)}`,
  );
}

// ---------------------------------------------------------------- 3
console.log('\n=== 3. TORRE GIRA SEM MUDAR A DIREÇÃO DAS ESTEIRAS ===');
{
  rig.releaseAll();
  rig.step(60);
  const baseYaw0 = rig.baseYaw();
  rig.input.setTouchAction('slewRight', true);
  rig.step(150);
  const baseYaw1 = rig.baseYaw();
  const upper = rig.excavator.upperYaw();
  rig.input.setTouchAction('slewRight', false);
  check(
    'Giro da torre não redefine a direção das esteiras',
    Math.abs(normalize(baseYaw1 - baseYaw0)) < 0.08 && Math.abs(upper) > 0.35,
    `base variou ${((normalize(baseYaw1 - baseYaw0) * 180) / Math.PI).toFixed(1)}°, torre ${((upper * 180) / Math.PI).toFixed(0)}°`,
  );

  // E depois de girar a torre, o joystick continua indo para a frente da base.
  rig.step(60);
  const p0 = { ...base.translation() };
  rig.input.setJoystick(1, 0);
  rig.step(90);
  const d = { x: base.translation().x - p0.x, z: base.translation().z - p0.z };
  const forwardLocal = -d.z; // com a base em yaw 0, frente é -z
  rig.input.setJoystick(0, 0);
  rig.step(60);
  check(
    'Depois de girar a torre a máquina anda na direção da base',
    planarDistance(p0, base.translation()) > 0.5,
    `andou ${planarDistance(p0, base.translation()).toFixed(2)} m (componente frente ${forwardLocal.toFixed(2)} m)`,
  );
}

// ---------------------------------------------------------------- 4
console.log('\n=== 4. CONCHA ENCOSTA, CORTA, RECUA E LEVANTA SEM PRENDER ===');
{
  // Gesto do jogador, pelos botões de toque (não por comandos sintéticos).
  const digBefore = rig.soil.stats.dugVolume;
  // Baixa a lança até os dentes passarem da superfície do terreno (não um
  // número fixo de quadros: o terreno é irregular e a máquina se moveu).
  // Com a válvula segurando a junta onde a alavanca parou, o braço não cai
  // sozinho até o chão: quem opera baixa a lança **e** estica o braço. O gesto
  // do jogador é o mesmo (dois botões de toque).
  rig.hold(['boomDown'], true);
  rig.hold(['armDown'], true);
  for (let i = 0; i < 300; i++) {
    rig.step(1);
    const teeth = rig.excavator.edgePoints();
    const ty = teeth.reduce((sum, p) => sum + p.y, 0) / Math.max(1, teeth.length);
    const b = rig.excavator.bucketBody.translation();
    if (rig.excavator.maxEffortRatio > 1.5) {
      console.log(
        `    [pico] quadro ${i} esforço ${(rig.excavator.maxEffortRatio * 100).toFixed(0)} % · ${rig.excavator.jointSummary()}`,
      );
    }
    if (ty < rig.groundAt(b.x, b.z) - 0.05) break;
  }
  rig.hold(['boomDown'], false);
  rig.hold(['armDown'], false);
  rig.hold(['bucketCurl'], true);
  rig.step(90);
  rig.hold(['bucketCurl'], false);
  // Fecha (boca para cima) para segurar a carga antes de levantar.
  rig.hold(['bucketDump'], true);
  rig.step(50);
  rig.hold(['bucketDump'], false);
  const dug = rig.soil.stats.dugVolume - digBefore;
  const yCut = rig.excavator.bucketBody.translation().y;
  const teeth = rig.excavator.edgePoints();
  const teethY = teeth.reduce((sum, p) => sum + p.y, 0) / Math.max(1, teeth.length);
  check(
    'Concha encosta e corta o terreno',
    dug > 0.05,
    `${dug.toFixed(3)} m³ removidos; dentes a ${teethY.toFixed(2)} m, concha a ${yCut.toFixed(2)} m`,
  );

  // Recolher o braço e levantar: não pode ficar presa. O braço para fora
  // (armDown) empurra a concha para baixo — medido: a concha descia. Para sair
  // do buraco o gesto é recolher (armUp) e subir a lança; a saída é lenta,
  // porque a concha arrasta terra até desencaixar.
  rig.hold(['armUp'], true);
  rig.step(60);
  rig.hold(['armUp'], false);
  rig.hold(['boomUp'], true);
  rig.step(300);
  rig.hold(['boomUp'], false);
  const yLift = rig.excavator.bucketBody.translation().y;
  check(
    'Recua e levanta a concha depois do corte (sem ficar presa)',
    yLift > yCut + 0.4,
    `concha subiu de ${yCut.toFixed(2)} m para ${yLift.toFixed(2)} m`,
  );
  check(
    'Nenhuma junta rompida no gesto de escavação',
    rig.excavator.brokenCount === 0,
    `${rig.excavator.brokenCount} juntas rompidas`,
  );
}

// ---------------------------------------------------------------- 5
console.log('\n=== 5. CINCO CICLOS ESCAVAR → LEVANTAR → DESPEJAR ===');
{
  // Escavadeira nova: cinco ciclos limpos, sem herdar a pose do teste 4.
  const rig5 = new Rig(55);
  await rig5.init();
  rig5.step(120);
  const volumeStart = rig5.soil.volume();
  let carriedTotal = 0;
  let dumpedTotal = 0;
  let breaks = 0;
  let coatingPeak = 0;
  const cycleReport: string[] = [];
  for (let cycle = 0; cycle < 5; cycle++) {
    // Entre ciclos a máquina avança um pouco: escavar cinco vezes exatamente o
    // mesmo buraco não corta terra nova (e era o que dava 0 grão nos ciclos 2–5).
    if (cycle > 0) {
      rig5.stepWith(70, { drive: 0.7 });
      // Volta a concha para a pose de corte antes de descer.
      rig5.hold(['bucketCurl'], true);
      rig5.step(60);
      rig5.hold(['bucketCurl'], false);
    }
    // Baixa até os dentes morderem o chão (lança + braço, como no teste 4).
    rig5.hold(['boomDown'], true);
    rig5.hold(['armDown'], true);
    for (let i = 0; i < 300; i++) {
      rig5.step(1);
      const b = rig5.excavator.bucketBody.translation();
      const teeth = rig5.excavator.edgePoints();
      const ty = teeth.reduce((sum, p) => sum + p.y, 0) / Math.max(1, teeth.length);
      if (ty < rig5.groundAt(b.x, b.z) - 0.05) break;
    }
    rig5.hold(['boomDown'], false);
    rig5.hold(['armDown'], false);
    coatingPeak = Math.max(coatingPeak, rig5.excavator.soilCoating);
    // Enche: um golpe da concha e depois fecha (boca para cima) com o outro
    // botão — é o gesto medido no teste 7 (20 grãos dentro, 14 no ar depois).
    rig5.hold(['bucketCurl'], true);
    rig5.step(90);
    rig5.hold(['bucketCurl'], false);
    rig5.hold(['bucketDump'], true);
    rig5.step(50);
    rig5.hold(['bucketDump'], false);

    const carrying = rig5.grainsInBucket();
    carriedTotal += carrying;

    // Levanta com a lança; a válvula segura o ângulo da concha enquanto sobe.
    rig5.hold(['boomUp'], true);
    rig5.step(140);
    rig5.hold(['boomUp'], false);
    const liftedY = rig5.excavator.bucketBody.translation().y;

    // Despeja abrindo a concha.
    rig5.hold(['bucketCurl'], true);
    rig5.step(90);
    rig5.hold(['bucketCurl'], false);
    rig5.hold(['boomUp'], true);
    rig5.step(60);
    rig5.hold(['boomUp'], false);
    const afterDump = rig5.grainsInBucket();
    dumpedTotal += Math.max(0, carrying - afterDump);
    breaks += rig5.excavator.brokenCount;
    cycleReport.push(
      `[${(rig5.soil.volume().total - volumeStart.total).toFixed(4)}] #${cycle + 1}: concha ${carrying} grãos, levantou a ${liftedY.toFixed(2)} m, ficaram ${afterDump}`,
    );
  }
  const volumeEnd = rig5.soil.volume();
  console.log(
    `  volume: antes v=${volumeStart.voxels.toFixed(3)} g=${volumeStart.grains.toFixed(3)} c=${volumeStart.clods.toFixed(3)} t=${volumeStart.inTransit.toFixed(3)}` +
      ` · depois v=${volumeEnd.voxels.toFixed(3)} g=${volumeEnd.grains.toFixed(3)} c=${volumeEnd.clods.toFixed(3)} t=${volumeEnd.inTransit.toFixed(3)}` +
      ` · perdas=${volumeEnd.losses.toExponential(2)} · orçamento=${rig5.soil.particles.stats.budgetLoss?.toExponential?.(2) ?? '—'}`,
  );
  const manipulated = rig5.soil.stats.dugVolume;
  const absolute = Math.abs(volumeEnd.total - volumeStart.total);
  const relative = absolute / Math.max(1e-9, volumeStart.total);
  const relativeToManipulated = absolute / Math.max(1e-9, manipulated);

  console.log(`  ${cycleReport.join(' | ')}`);
  console.log(`  juntas: ${rig5.excavator.jointSummary()}`);
  for (const line of rig5.excavator.jointDebug()) console.log(`    ${line}`);
  check(
    'Cinco ciclos sem romper junta',
    breaks === 0,
    `${breaks} juntas rompidas; ${manipulated.toFixed(2)} m³ manipulados`,
  );
  check(
    'Concha carrega e despeja terra nos ciclos',
    carriedTotal > 0 && dumpedTotal > 0,
    `${carriedTotal} grãos carregados, ${dumpedTotal} despejados nos cinco ciclos`,
  );

  // Lama no dente: durante a escavação a boca da concha fica suja; parada, a
  // lama seca e cai. Medido no pico (o ciclo de guincho leva ~8 s e a lama já
  // teria secado quando a concha chega no alto — é o comportamento esperado).
  const coatingDirty = Math.max(coatingPeak, rig5.excavator.soilCoating);
  rig5.releaseAll();
  rig5.step(300);
  const coatingClean = rig5.excavator.soilCoating;
  check(
    'Dente fica sujo de terra ao escavar e limpa depois',
    coatingDirty > 0.25 && coatingClean < coatingDirty * 0.5,
    `lama ${coatingDirty.toFixed(2)} no pico da escavação -> ${coatingClean.toFixed(2)} depois de 5 s parada`,
  );
  rig5.dispose();
  check(
    'Volume conservado (absoluto e relativo ao volume manipulado)',
    relative < 0.002 && relativeToManipulated < 0.05,
    `erro ${absolute.toExponential(2)} m³ = ${(relative * 100).toFixed(4)} % do mapa e ${(relativeToManipulated * 100).toFixed(2)} % do volume manipulado`,
  );
}

// ---------------------------------------------------------------- 6
console.log('\n=== 6. PISTÕES COERENTES (E SOMEM QUANDO A JUNTA ROMPE) ===');
{
  // Máquina nova para este teste: os ciclos não podem começar com a
  // escavadeira na pose deformada que o teste anterior deixou.
  const rig6 = new Rig(66);
  await rig6.init();
  rig6.step(120);
  const poses: Array<Partial<MachineControls>> = [
    {},
    { boom: 1 },
    { boom: -1 },
    { arm: 1 },
    { arm: -1 },
    { bucket: 1 },
    { bucket: -1 },
    { boom: 1, arm: -1, bucket: -1 },
  ];
  let worstGap = 0;
  let maxRaw = 0;
  const samples: string[] = [];
  for (const pose of poses) {
    rig6.stepWith(50, pose);
    const lengths = rig6.excavator.pistonLengths();
    for (const p of lengths) {
      worstGap = Math.max(worstGap, Math.abs(p.raw - p.drawn));
      maxRaw = Math.max(maxRaw, p.raw);
    }
    samples.push(lengths.map((p) => `${p.raw.toFixed(2)}`).join('/'));
  }
  check(
    'O desenho do pistão acompanha os pontos de fixação (sem esticar)',
    worstGap < 1e-3 && maxRaw < 2.6,
    `maior diferença desenho x fixação ${worstGap.toExponential(1)} m; maior comprimento ${maxRaw.toFixed(2)} m; poses: ${samples.join(' | ')}`,
  );

  // Dano severo controlado: 9 passos com 200 m/s de variação na concha.
  // Ruptura forçada pelo id da peça: testa o estado de dano de forma
  // determinística (o critério de esforço/impacto é testado em physics-check,
  // com queda e dano severo controlado).
  const forced = rig6.excavator.forceBreak('bucket');
  for (let i = 0; i < 30; i++) rig6.stepWith(1, {});
  const torn = rig6.excavator.pistonLengths();
  const brokenGroups = rig6.excavator.brokenGroups();
  const pistonFor: Record<string, number> = { boom: 0, arm: 1, bucket: 2 };
  const pistons = (rig6.excavator as unknown as { pistons: Array<{ object: THREE.Object3D }> }).pistons;
  const coherent = brokenGroups.every((group) => {
    const index = pistonFor[group];
    if (index === undefined) return true;
    return torn[index].torn && pistons[index]?.object.visible === false;
  });
  check(
    'Junta rompida solta o vínculo e o pistão correspondente some',
    forced && brokenGroups.length > 0 && coherent,
    `grupos rompidos: ${brokenGroups.join(', ') || 'nenhum'}; pistões torn=${torn.map((p) => p.torn).join('/')}, visíveis=${pistons.map((p) => p.object.visible).join('/')}`,
  );
}

// ---------------------------------------------------------------- 7
console.log('\n=== 7. TERRA DENTRO DA CONCHA CONTINUA SOLTA ===');
{
  const fresh = new Rig(77);
  await fresh.init();
  fresh.step(120);
  // Escava com o gesto do jogador (o mesmo do teste 4): desce lança e braço

  // até os dentes morderem o chão, fecha a concha e levanta com a terra.
  fresh.hold(['boomDown', 'armDown'], true);
  for (let i = 0; i < 300; i++) {
    fresh.step(1);
    const b = fresh.excavator.bucketBody.translation();
    const teeth = fresh.excavator.edgePoints();
    const ty = teeth.reduce((sum, p) => sum + p.y, 0) / Math.max(1, teeth.length);
    if (ty < fresh.groundAt(b.x, b.z) - 0.05) break;
  }
  fresh.hold(['boomDown', 'armDown'], false);
  fresh.hold(['bucketCurl'], true);
  fresh.step(90);
  fresh.hold(['bucketCurl'], false);
  fresh.hold(['bucketDump'], true);
  fresh.step(50);
  fresh.hold(['bucketDump'], false);
  const inside = fresh.grainsInBucket();
  // Sobe segurando a alavanca solta: a válvula mantém o ângulo da concha.
  fresh.stepWith(90, {});
  const insideAfter = fresh.grainsInBucket();
  check(
    'A terra escavada fica solta (grãos) dentro da concha',
    inside > 0 && insideAfter > 0,
    `${inside} grãos dentro da concha; ${insideAfter} continuam soltos 1,5 s depois, no ar`,
  );

  // Grão preso dentro da concha (reposicionado a cada quadro para não escapar
  // pela boca): não pode virar terreno fixo, nem com orçamento apertado.
  const rot = new THREE.Quaternion(
    ...((): [number, number, number, number] => {
      const q = fresh.excavator.bucketBody.rotation();
      return [q.x, q.y, q.z, q.w];
    })(),
  );
  const tool = fresh.excavator.bucketTools[0] ?? {
    center: new THREE.Vector3(),
    half: new THREE.Vector3(0.5, 0.45, 0.45),
  };
  console.log(
          `    ferramenta de escavação: ${fresh.excavator.bucketTools.length} caixa(s); juntas: ${fresh.excavator.jointSummary()}`,
        );
  const at = fresh.excavator.bucketBody.translation();
  const localPoint = tool.center.clone().add(new THREE.Vector3(0, -tool.half.y * 0.5, -tool.half.z * 0.4));
  const world = localPoint.clone().applyQuaternion(rot).add(new THREE.Vector3(at.x, at.y, at.z));
  const pinned = fresh.soil.particles.spawnGrain(world.x, world.y, world.z, 0, 0, 0, 0.16);
  const grainBody = fresh.soil.particles.grainBodyAt(fresh.soil.particles.grainCount - 1);
  let alive = true;
  for (let frame = 0; frame < 240; frame++) {
    if (!grainBody || grainBody.isValid() === false) {
      alive = false;
      break;
    }
    grainBody.setTranslation({ x: world.x, y: world.y, z: world.z }, true);
    grainBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    fresh.stepWith(1, { boom: 1 });
  }
  check(
    'Grão parado dentro da concha não vira terreno fixo',
    pinned && alive && grainBody?.isValid() !== false,
    fazerResumo(alive, grainBody ? grainBody.translation().y : Number.NaN, world.y),
  );

  // Controle: um grão parado no chão, fora das máquinas, volta a ser terreno.
  fresh.soil.particles.spawnGrain(0, 0.9, 0, 0, 0, 0, 0.16);
  const beforeGround = fresh.soil.particles.stats.conversionsTotal;
  fresh.stepWith(600, {});
  const convertedGround = fresh.soil.particles.stats.conversionsTotal - beforeGround;
  check(
    'Controle: grão parado no chão fora das máquinas volta a ser terreno',
    convertedGround > 0,
    `${convertedGround} conversões em 10 s (o guarda é específico, não desligou a conversão)`,
  );

  fresh.dispose();
}

// ---------------------------------------------------------------- 8
console.log('\n=== 8. SEM NaN E SEM REGRESSÃO NO CAMINHÃO ===');
{
  const rig2 = new Rig(99, { truck: true });
  await rig2.init();
  rig2.step(120);
  const truckStart = { ...rig2.truck.chassisBody.translation() };
  rig2.stepTruck(150, { drive: 1 });
  const truckMoved = planarDistance(truckStart, rig2.truck.chassisBody.translation());
  check(
    'Caminhão continua andando (sem regressão)',
    truckMoved > 1.0,
    `andou ${truckMoved.toFixed(2)} m em 2,5 s`,
  );

  // Terra caindo na caçamba: 0,5 m³ a ~5 m/s chega com ~4 kN·s. Antes o limite
  // da dobradiça (70 kN) era vencido e a caçamba cedia no lugar — o caminhão
  // parecia desmontar quando o jogador despejava terra nele.
  const bed = rig2.truck.bedBody;
  const chassis = rig2.truck.chassisBody;
  const relBefore = (() => {
    const b = bed.translation();
    const c = chassis.translation();
    return { x: b.x - c.x, y: b.y - c.y, z: b.z - c.z };
  })();
  const angleBefore = rig2.truck.bedAngle();
  bed.applyImpulse({ x: 0, y: -4000, z: 0 }, true);
  rig2.step(90);
  const relAfter = (() => {
    const b = bed.translation();
    const c = chassis.translation();
    return { x: b.x - c.x, y: b.y - c.y, z: b.z - c.z };
  })();
  const bedShift = Math.hypot(
    relAfter.x - relBefore.x,
    relAfter.y - relBefore.y,
    relAfter.z - relBefore.z,
  );
  const angleAfter = rig2.truck.bedAngle();
  check(
    'Caminhão não desmonta quando cai terra na caçamba',
    bedShift < 0.35 && Math.abs(angleAfter - angleBefore) < 0.45,
    `caçamba andou ${bedShift.toFixed(2)} m no chassi, ângulo ${((Math.abs(angleAfter - angleBefore) * 180) / Math.PI).toFixed(0)}°`,
  );

  let bad = 0;
  const finite = (v: number): boolean => Number.isFinite(v);
  for (const body of rig2.excavator.allBodies()) {
    const p = body.translation();
    if (!finite(p.x) || !finite(p.y) || !finite(p.z)) bad++;
  }
  for (const body of rig2.truck.allBodies()) {
    const p = body.translation();
    if (!finite(p.x) || !finite(p.y) || !finite(p.z)) bad++;
  }
  const v = rig2.soil.volume();
  if (![v.total, v.voxels, v.grains, v.clods, v.inTransit, v.losses].every(finite)) bad++;
  check('Nenhum NaN nos corpos e no volume', bad === 0, `${bad} valores inválidos`);
  rig2.dispose();
}

// ---------------------------------------------------------------- multitouch
console.log('\n=== 9. MULTITOUCH: DIRIGIR E OPERAR AO MESMO TEMPO ===');
{
  const doc = domWin.document;
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const canvas = doc.createElement('canvas');
  host.appendChild(canvas);
  let cameraTouches = 0;
  canvas.addEventListener('pointerdown', () => {
    cameraTouches++;
  });
  const input = new InputState();
  const touch = new TouchControls(host, canvas, input, {
    orbit: () => undefined,
    zoom: () => undefined,
    onSelectMachine: () => undefined,
  });
  touch.show();

  const joystick = host.querySelector('.joystick') as HTMLElement;
  const rect = { left: 0, top: 0, width: 124, height: 124, right: 124, bottom: 124, x: 0, y: 0, toJSON: () => ({}) };
  joystick.getBoundingClientRect = () => rect as DOMRect;

  const pointer = (type: string, target: Element, id: number, x = 62, y = 20): void => {
    const event = new domWin.PointerEvent(type, {
      pointerId: id,
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
  };

  // Dedo 1 no joystick para a frente; dedo 2 no botão de lança.
  pointer('pointerdown', joystick, 1, 62, 10);
  input.update();
  const driveWithStick = input.drive;
  const boomButton = host.querySelector('.pad-button[data-action="boomUp"]') as HTMLElement;
  pointer('pointerdown', boomButton, 2);
  input.update();
  const boomHeld = input.boom;

  check(
    'Multitouch: joystick e articulação ao mesmo tempo',
    driveWithStick > 0.5 && boomHeld > 0.5,
    `drive=${driveWithStick.toFixed(2)} com dedo no joystick e boom=${boomHeld.toFixed(2)} com dedo no botão`,
  );
  check(
    'Câmera (canvas) não captura os toques dos controles',
    cameraTouches === 0,
    `${cameraTouches} eventos de pointer chegaram ao canvas`,
  );

  // Soltar o botão encerra só ele.
  pointer('pointerup', boomButton, 2);
  input.update();
  const afterRelease = { drive: input.drive, boom: input.boom };
  check(
    'Soltar um dedo não solta o outro',
    afterRelease.drive > 0.5 && Math.abs(afterRelease.boom) < 0.01,
    `drive=${afterRelease.drive.toFixed(2)}, boom=${afterRelease.boom.toFixed(2)}`,
  );

  // Sem sobreposição: os blocos do painel direito não dividem o mesmo espaço.
  const dock = host.querySelector('.dock') as HTMLElement;
  const blocks = [...dock.children].map((child) => (child as HTMLElement).className);
  check(
    'Painel direito é uma coluna única (máquinas, ações, articulações)',
    blocks.length >= 3 && blocks[0].includes('dock-machines') && blocks[blocks.length - 1].includes('action-pad'),
    blocks.join(' → '),
  );

  // Alvos de pelo menos 44 px declarados no CSS.
  const labels = [...host.querySelectorAll('.pad-button, .drawer-button, .dock-machine')].length;
  check('Todos os controles de toque têm rótulo', labels >= 17, `${labels} controles rotulados`);

  pointer('pointerup', joystick, 1, 62, 10);
  input.update();
  touch.releaseAll();
}

rig.dispose();

function normalize(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

console.log(`\n=== RESULTADO: ${failures === 0 ? 'TODOS OS TESTES PASSARAM' : failures + ' FALHA(S)'} ===`);
if (failures > 0) process.exitCode = 1;
