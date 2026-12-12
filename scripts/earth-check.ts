/**
 * Testes da Etapa 2 (terra escavável) — Node puro, sem WebGL.
 *
 * São os nove testes obrigatórios do marco:
 *  1. a concha só remove voxels que estão dentro do volume interno dela;
 *  2. grão parado dentro do terreno vira voxel depois do tempo configurado;
 *  3. voxel escavado volta a ser partícula (e escavar de novo gera partícula);
 *  4. volume conservado em 2 % ao longo de 300 passos (escavar/despejar/assentar);
 *  5. o número de partículas nunca passa do orçamento do preset;
 *  6. torrão quebra acima do limite de impacto e não quebra abaixo;
 *  7. nada de NaN nos corpos, no volume nem nos contadores;
 *  8. reconstruções de chunk por quadro dentro do limite do preset;
 *  9. nenhuma terra sai do mapa no uso normal (perda = 0).
 *
 * Fecha com um cenário de máquina de verdade: a escavadeira real escava, a
 * concha segura a terra no colo, levanta com a carga e despeja.
 *
 * Além de passar/falhar, imprime os números reais medidos (tempo de passo com N
 * partículas, orçamento recomendado, taxa de escavação, conversões).
 *
 * Roda com: npm run check:earth
 */
import * as THREE from 'three';
import { RAPIER, Physics } from '../src/physics/physics';
import { Terrain } from '../src/world/terrain';
import { SoilSystem } from '../src/world/soil';
import { SoilField } from '../src/world/soilField';
import { SoilMesher } from '../src/world/soilMesh';
import { Excavator } from '../src/machines/excavator';
import { DieselEngine } from '../src/machines/dieselEngine';
import { createMachineState } from '../src/core/gameState';
import { EventBus } from '../src/core/events';
import { NEUTRAL_CONTROLS, type DigTool, type MachineControls } from '../src/machines/machine';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_SEED, Rng } from '../src/core/rng';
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
const scene = new THREE.Scene();
const physics = new Physics();
await physics.init();
const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
const focus = new THREE.Vector3(0, 1, 0);

interface Rig {
  soil: SoilSystem;
  toolBody: RAPIER.RigidBody;
  tool: DigTool;
}

function makeRig(seed: number, x = 0, z = 0): Rig {
  const soil = new SoilSystem(scene, physics, terrain, quality, new Rng(seed));
  soil.build();
  const toolBody = physics.createBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z));
  // Bancada da caixa pura: sem borda de corte, o corte é só o volume interno.
  const tool: DigTool = {
    body: toolBody,
    center: new THREE.Vector3(0, 0, 0),
    half: new THREE.Vector3(0.4, 0.3, 0.4),
    edge: [],
    cutRadius: 0,
  };
  return { soil, toolBody, tool };
}

/** Avança `frames` passos. `place` posiciona a ferramenta a cada quadro. */
function run(
  rig: Rig,
  frames: number,
  place?: (frame: number) => { x: number; y: number; z: number } | null,
  onFrame?: (frame: number) => void,
): void {
  for (let i = 0; i < frames; i++) {
    const p = place ? place(i) : null;
    if (p) rig.toolBody.setTranslation(p, true);
    rig.soil.update(DT, focus, [rig.tool]);
    physics.step();
    if (onFrame) onFrame(i);
  }
}

function park(rig: Rig): void {
  rig.toolBody.setTranslation({ x: 0, y: 9, z: 0 }, true);
}

// ---------------------------------------------------------------- 1
console.log('\n=== 1. ESCAVAÇÃO SÓ DENTRO DA CONCHA ===');
{
  const rig = makeRig(11);
  const field = rig.soil.field;
  const surface = field.surfaceY(0, 0);
  const toolY = surface - 0.35;
  rig.toolBody.setTranslation({ x: 0, y: toolY, z: 0 }, true);
  const before = field.fill.slice();
  run(rig, 90);

  const half = rig.tool.half;
  let removed = 0;
  let outside = 0;
  let worst = 0;
  for (let i = 0; i < field.fill.length; i++) {
    if (before[i] === 0 || field.fill[i] !== 0) continue;
    removed++;
    const localX = field.cellCenterX(field.cellX(i)) - 0;
    const localY = field.cellCenterY(field.cellY(i)) - toolY;
    const localZ = field.cellCenterZ(field.cellZ(i)) - 0;
    const out = Math.max(
      Math.abs(localX) - half.x,
      Math.abs(localY) - half.y,
      Math.abs(localZ) - half.z,
    );
    if (out > 1e-6) {
      outside++;
      worst = Math.max(worst, out);
    }
  }
  const solidNeighbour = field.isSolid(
    field.cellFromWorldX(1.1),
    field.cellFromWorldY(surface - 0.35),
    field.cellFromWorldZ(0),
  );
  check('A concha removeu voxels', removed > 0, `${removed} células removidas em 1,5 s`);
  check(
    'Nenhum voxel fora do volume interno foi removido',
    outside === 0,
    `${outside} fora (pior excesso ${worst.toFixed(3)} m) de ${removed} removidos`,
  );
  check('Terra em volta do buraco continua sólida', solidNeighbour, 'célula a 1,1 m do centro segue cheia');
  const rate = rig.soil.stats.dugVolume / 1.5;
  check(
    'Taxa de escavação respeita o limite',
    rate <= SOIL_CONFIG.digRate * 1.1,
    `${rate.toFixed(3)} m³/s (limite ${SOIL_CONFIG.digRate} m³/s; ${rig.soil.stats.dugVolume.toFixed(3)} m³ em 1,5 s)`,
  );
  rig.soil.dispose();
  physics.removeBody(rig.toolBody);
}

// ---------------------------------------------------------------- 2
console.log('\n=== 2. GRÃO PARADO VIRA VOXEL ===');
{
  const rig = makeRig(22, 6, 6);
  const field = rig.soil.field;
  const particles = rig.soil.particles;
  park(rig);
  const surface = field.surfaceY(6, 6);
  const radius = 0.09;
  const voxelsBefore = field.voxelVolume;
  const spawned = particles.spawnGrain(6, surface + 0.2, 6, 0, 0, 0, radius);
  // O volume vem do próprio corpo criado: com desenho = colisor = volume, o
  // raio físico não é mais o raio de configuração, e repetir a fórmula aqui
  // (ou assumir o raio cru) mediria a fórmula, não a conservação.
  const grainVolume = particles.grainVolumes().at(-1) ?? 0;
  run(rig, Math.ceil((SOIL_CONFIG.settleTime + 0.9) / DT));
  const recovered = field.voxelVolume - voxelsBefore;
  check('Grão de teste nasceu', spawned && particles.stats.spawned > 0, `raio ${radius} m, ${grainVolume.toFixed(5)} m³`);
  check(
    'Grão parado virou voxel no tempo configurado',
    particles.grainCount === 0 && particles.stats.conversionsTotal > 0,
    `${particles.grainCount} grãos restantes, ${particles.stats.conversionsTotal} conversões em ${(SOIL_CONFIG.settleTime + 0.9).toFixed(1)} s`,
  );
  check(
    'Volume do grão voltou para a grade',
    Math.abs(recovered - grainVolume) <= grainVolume * 0.1,
    `recuperado ${recovered.toFixed(5)} m³ (esperado ${grainVolume.toFixed(5)} m³)`,
  );
  rig.soil.dispose();
  physics.removeBody(rig.toolBody);
}

// ---------------------------------------------------------------- 3
console.log('\n=== 3. VOXEL ESCAVADO VIRA PARTÍCULA DE NOVO ===');
{
  const rig = makeRig(33, -6, -6);
  const field = rig.soil.field;
  const particles = rig.soil.particles;
  const surface = field.surfaceY(-6, -6);
  rig.toolBody.setTranslation({ x: -6, y: surface - 0.3, z: -6 }, true);
  run(rig, 45);
  const firstDig = rig.soil.stats.dugVolume;
  const firstGrains = particles.grainCount;

  park(rig);
  // Espera até assentar (máx. 12 s): o limite de 1,5 s é o tempo que um grão
  // parado leva para virar voxel, não o tempo de um grão que ainda rola na
  // vala. O teste mede quanto tempo a cava leva para ficar quiescente.
  let waited = 0;
  let afterSettle = particles.count;
  while (afterSettle > 0 && waited < 12) {
    run(rig, Math.ceil(0.25 / DT));
    waited += 0.25;
    afterSettle = particles.count;
  }

  // Mesma cava, 0,2 m mais fundo: come a terra que acabou de virar voxel.
  rig.toolBody.setTranslation({ x: -6, y: surface - 0.5, z: -6 }, true);
  run(rig, 45);
  const secondGrains = particles.grainCount;
  const secondDig = rig.soil.stats.dugVolume - firstDig;

  check('Escavar produziu partículas', firstGrains > 0, `${firstGrains} partículas com ${firstDig.toFixed(3)} m³ escavados`);
  let leftover = '';
  for (let i = 0; i < particles.grainCount && i < 4; i++) {
    const body = particles.grainBodyAt(i);
    if (!body) continue;
    const p = body.translation();
    const v = body.linvel();
    leftover += ` (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) v=${Math.hypot(v.x, v.y, v.z).toFixed(3)}`;
  }
  check(
    'Partículas assentaram e voltaram a ser voxels',
    afterSettle === 0 && particles.stats.conversionsTotal > 0,
    `${afterSettle} partículas ativas depois de ${waited.toFixed(2)} s, ${particles.stats.conversionsTotal} conversões${leftover}`,
  );
  check(
    'Escavar a terra convertida gera partículas de novo',
    secondGrains > 0 && secondDig > 0,
    `${secondGrains} partículas novas, ${secondDig.toFixed(3)} m³ reescavados`,
  );
  rig.soil.dispose();
  physics.removeBody(rig.toolBody);
}

// ---------------------------------------------------------------- 4 e 8
console.log('\n=== 4 e 8. CONSERVAÇÃO EM 300 PASSOS E LIMITE DE RECONSTRUÇÃO ===');
const main = makeRig(44, 0, 0);
{
  const field = main.soil.field;
  const surface = field.surfaceY(0, 0);
  const before = main.soil.volume();
  const maxRebuilds = quality.level === 'low' ? 2 : 4;
  let rebuildOverflow = 0;
  let maxRebuilt = 0;
  let maxDirty = 0;

  const place = (frame: number) => {
    if (frame < 130) {
      // 130 quadros escavando em vaivém na superfície
      return { x: Math.sin(frame * 0.05) * 1.1, y: surface - 0.2, z: Math.cos(frame * 0.04) * 0.7 };
    }
    // levanta a concha e deixa despejar/assentar
    return { x: 0, y: 7, z: 0 };
  };
  run(main, 300, place, () => {
    const rebuilt = main.soil.stats.rebuilt;
    maxRebuilt = Math.max(maxRebuilt, rebuilt);
    if (rebuilt > maxRebuilds) rebuildOverflow++;
    maxDirty = Math.max(maxDirty, field.dirtyCount);
  });
  const after = main.soil.volume();
  const error = Math.abs(after.total - before.total) / before.total;

  check(
    'Volume conservado em 2 % em 300 passos',
    error <= 0.02,
    `${before.total.toFixed(3)} -> ${after.total.toFixed(3)} m³ (erro ${(error * 100).toFixed(4)} %); ` +
      `voxels ${after.voxels.toFixed(3)} / grãos ${after.grains.toFixed(3)} / torrões ${after.clods.toFixed(3)} / trânsito ${after.inTransit.toFixed(4)} (m³)`,
  );
  check(
    'Reconstrução por quadro dentro do limite',
    rebuildOverflow === 0,
    `máx ${maxRebuilt} chunks/quadro (limite ${maxRebuilds}), pior fila ${maxDirty} sujos, ${main.soil.stats.rebuildMs.toFixed(2)} ms`,
  );
  check(
    'Escavação cobriu a área do teste',
    main.soil.stats.dugVolume > 0.4,
    `${main.soil.stats.dugVolume.toFixed(3)} m³ em ${(300 * DT).toFixed(1)} s`,
  );
  console.log(
    `  info: ${main.soil.stats.particles} partículas ativas (${main.soil.stats.grains} grãos, ${main.soil.stats.clods} torrões), ` +
      `${main.soil.stats.conversionsTotal} conversões, ${main.soil.stats.breaksTotal} quebras de torrão, ` +
      `perdas ${after.losses.toFixed(6)} m³`,
  );
}

// ---------------------------------------------------------------- 6
console.log('\n=== 6. QUEBRA DE TORRÃO ===');
{
  // Torrão recém-escavado: ainda não assentou, então dá para medir a quebra.
  const rig = makeRig(66, 3, -3);
  const surface = rig.soil.field.surfaceY(3, -3);
  run(rig, 70, (f) => ({
    x: 3 + Math.sin(f * 0.08) * 0.5,
    y: surface - 0.3,
    z: -3 + Math.cos(f * 0.07) * 0.4,
  }));
  const particles = rig.soil.particles;
  check('Existem torrões para testar', particles.clodCount > 0, `${particles.clodCount} torrões após 70 quadros de escavação`);
  park(rig);
  const breaks0 = particles.stats.breaksTotal;
  const volume0 = rig.soil.volume().total;
  // Torrão de controle: nasce num ponto livre, longe do buraco e das máquinas,
  // para o teste medir a **regra de quebra** e não o movimento que ele já tinha.
  const gx = 12.5;
  const gz = -12.5;
  const ground = rig.soil.field.surfaceY(gx, gz);
  particles.spawnClod(gx, ground + 0.45, gz, 0, 0, 0, 0.012);
  const gentleBody = particles.clodBodyAt(particles.clodCount - 1);
  run(rig, 25);
  // A contagem começa **depois** dos 25 quadros de assentamento: os torrões que
  // ainda estão caindo do corte quebram nesse meio-tempo e não têm nada a ver
  // com o empurrãozinho de 0,3 m/s.
  const breaksGentle0 = particles.stats.breaksTotal;
  if (gentleBody && gentleBody.isValid()) {
    // 0,3 m/s de variação fica muito abaixo do limite (1,5 m/s por passo).
    gentleBody.setLinvel({ x: 0, y: -0.3, z: 0 }, true);
    run(rig, 2);
  }
  const gentle = particles.stats.breaksTotal - breaksGentle0;
  const violentBody = gentleBody && gentleBody.isValid() ? gentleBody : particles.clodBodyAt(0);
  if (violentBody && violentBody.isValid()) {
    // O torrão é levantado 2 m e cai a 12 m/s (limitado a 6 m/s pelo teto de
    // velocidade): a pancada no chão passa com folga do limite. Antes ele era
    // empurrado parado contra o chão e o solver anulava a velocidade dentro do
    // mesmo passo — o teste media o contato, não a pancada.
    const p = violentBody.translation();
    violentBody.setTranslation({ x: p.x, y: rig.soil.field.surfaceY(p.x, p.z) + 2, z: p.z }, true);
    violentBody.setLinvel({ x: 0, y: -12, z: 0 }, true);
    run(rig, 20);
  }
  const violent = particles.stats.breaksTotal - breaks0 - gentle;
  const volume1 = rig.soil.volume().total;
  check(
    'Torrão não quebra abaixo do limite',
    gentle === 0,
    `${gentle} quebras com variação de 0,3 m/s por passo (limite ${SOIL_CONFIG.clodBreakSpeed} m/s)`,
  );
  check('Torrão quebra acima do limite', violent > 0, `${violent} quebras com variação de 6 m/s por passo`);
  check(
    'Quebra conserva volume',
    Math.abs(volume1 - volume0) <= volume0 * 0.02,
    `${volume0.toFixed(3)} -> ${volume1.toFixed(3)} m³`,
  );
  rig.soil.dispose();
  physics.removeBody(rig.toolBody);
}

// ---------------------------------------------------------------- 5
console.log('\n=== 5. ORÇAMENTO DE PARTÍCULAS ===');
const heavy = makeRig(55, 10, 10);
{
  const particles = heavy.soil.particles;
  const budget = SOIL_CONFIG.budget.low;
  park(heavy);
  let spawned = 0;
  for (let i = 0; i < budget + 100; i++) {
    const x = 10 + (Math.random() - 0.5) * 6;
    const z = 10 + (Math.random() - 0.5) * 6;
    if (particles.spawnGrain(x, 3.5 + Math.random() * 1.5, z, 0, 0, 0, 0.09)) spawned++;
  }
  let maxActive = 0;
  let stepMs = 0;
  let frames = 0;
  run(heavy, 40, undefined, () => {
    maxActive = Math.max(maxActive, particles.count);
  });
  // Mede o custo do passo com a carga de partículas do preset.
  for (let i = 0; i < 60; i++) {
    heavy.soil.update(DT, focus, []);
    const t0 = performance.now();
    physics.step();
    stepMs += performance.now() - t0;
    frames++;
    maxActive = Math.max(maxActive, particles.count);
  }
  const avgMs = stepMs / frames;
  check(
    'Orçamento do preset nunca é ultrapassado',
    maxActive <= budget,
    `${spawned} grãos criados, pique ${maxActive} ativos, orçamento ${budget}, final ${particles.count}`,
  );
  console.log(
    `  custo medido: ${avgMs.toFixed(2)} ms de física por passo com ${particles.count} partículas ` +
      `(${(avgMs / Math.max(1, particles.count) * 1000).toFixed(1)} µs por partícula)`,
  );
  console.log(
    `  orçamento recomendado para 60 Hz com física <= 8 ms: ` +
      `${Math.max(SOIL_CONFIG.minBudget, Math.floor((8000 * Math.max(1, particles.count)) / (avgMs * 1000 * 6)))} partículas ` +
      `(o jogo se auto-ajusta até o piso de ${SOIL_CONFIG.minBudget})`,
  );
}


// ---------------------------------------------------------------- 10
console.log('\n=== 10. CONCHA DE VERDADE: ESCAVA, SEGURA E DESPEJA ===');
{
  // Aqui entra a escavadeira real (mesma classe do jogo), não a caixa de teste:
  // é a prova de que o gesto do jogador funciona de ponta a ponta. Mundo próprio
  // (física, terreno e terra novos) para não herdar montes dos testes anteriores.
  const gamePhysics = new Physics();
  await gamePhysics.init();
  const gameTerrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: quality.terrainCells });
  const soil = new SoilSystem(new THREE.Scene(), gamePhysics, gameTerrain, quality, new Rng(78));
  soil.build();
  const initialVolume = soil.volume().total;
  const machineState = createMachineState('excavator');
  const excavator = new Excavator(
    gamePhysics,
    new EventBus(),
    machineState,
    new DieselEngine(machineState.engine, 120),
    new THREE.Scene(),
    gameTerrain,
    { x: 4.8, z: -3.5, yaw: 0 },
  );
  excavator.engine.toggleIgnition();
  const ctl = (p: Partial<MachineControls>): MachineControls => ({ ...NEUTRAL_CONTROLS, ...p });

  const toolMatrix = new THREE.Matrix4();
  const toolQuat = new THREE.Quaternion();
  const point = new THREE.Vector3();
  let tool: DigTool | undefined;
  const grab = (): void => {
    if (!tool) tool = excavator.bucketTools[0];
  };
  /** Grãos dentro do volume da concha (interior + casca). */
  const grainsInBucket = (): number => {
    if (!tool) return 0;
    const t = tool.body.translation();
    const r = tool.body.rotation();
    toolQuat.set(r.x, r.y, r.z, r.w);
    toolMatrix
      .compose(new THREE.Vector3(t.x, t.y, t.z), toolQuat, new THREE.Vector3(1, 1, 1))
      .invert();
    let inside = 0;
    for (let i = 0; i < soil.particles.grainCount; i++) {
      const body = soil.particles.grainBodyAt(i);
      if (!body) continue;
      const p = body.translation();
      point.set(p.x, p.y, p.z).applyMatrix4(toolMatrix);
      if (
        Math.abs(point.x - tool.center.x) <= tool.half.x + 0.04 &&
        Math.abs(point.y - tool.center.y) <= tool.half.y + 0.04 &&
        Math.abs(point.z - tool.center.z) <= tool.half.z + 0.04
      ) {
        inside++;
      }
    }
    return inside;
  };

  const phase = (frames: number, c: Partial<MachineControls>): void => {
    for (let i = 0; i < frames; i++) {
      excavator.update(DT, ctl(c));
      gamePhysics.step();
      excavator.postStep(DT);
      soil.update(DT, focus, excavator.digTools);
      excavator.soilOnTeeth(soil.stats.dugStep, DT);
      grab();
    }
  };

  // 1) Parada (alavancas soltas) não pode escavar nada.
  phase(180, {});
  const idleDug = soil.stats.dugVolume;

  // 2) Gesto do jogador: sobe, abre a concha, desce **até morder o chão**
  // (o topo da terra muda com a malha, então não dá para usar quadro fixo),
  // estica o braço e enche.
  // Gesto do jogador, com os mesmos sinais dos botões de toque
  // (`boomUp` +1 / `boomDown` -1, `bucketCurl` +1 / `bucketDump` -1):
  // sobe, abre a concha, desce lança **e** braço até os dentes morderem o chão,
  // fecha recolhendo (o golpe que enche), fecha a boca para cima e levanta.
  const digStart = soil.stats.dugVolume;
  // O sentido que **desce** a concha depende da pose (o braço dobrado inverte o
  // efeito): o teste mede em vez de fixar o sinal. Depois é um golpe só:
  // desce até morder, fecha recolhendo e fecha a boca para cima.
  let boomDown = -1;
  let armDown = -1;
  {
    const probe = (c: Partial<MachineControls>, frames: number): number => {
      phase(frames, c);
      return excavator.bucketBody.translation().y;
    };
    const y0 = excavator.bucketBody.translation().y;
    const yNeg = probe({ boom: -1 }, 20);
    const yPos = probe({ boom: 1 }, 20);
    boomDown = yNeg < yPos ? -1 : 1;
    const aNeg = probe({ arm: -1 }, 20);
    const aPos = probe({ arm: 1 }, 20);
    armDown = aNeg < aPos ? -1 : 1;
    console.log(
      `    [gesto] lança desce com ${boomDown > 0 ? '+1' : '-1'} (${y0.toFixed(2)} → ${yNeg.toFixed(2)}/${yPos.toFixed(2)}) · braço com ${armDown > 0 ? '+1' : '-1'}`,
    );
  }
  for (let i = 0; i < 300; i++) {
    phase(1, { boom: -1, arm: -1 });
    const teeth = excavator.edgePoints();
    const ty = teeth.reduce((sum, p) => sum + p.y, 0) / Math.max(1, teeth.length);
    const c = excavator.bucketBody.translation();
    if (ty < soil.field.surfaceY(c.x, c.z) - 0.05) break;
  }
  phase(90, { bucket: 1 });
  phase(50, { bucket: -1 });
  const dug = soil.stats.dugVolume;
  // Recua o braço (para fora) antes de subir: é o que tira a concha do buraco
  // sem ficar presa — o mesmo gesto do `check:operacao` (teste 4).
  phase(60, { arm: -armDown });
  const carried = grainsInBucket();
  const bucketY = tool ? tool.body.translation().y : 0;

  // 3) Levanta com a carga, gira e despeja. A concha sobe **fechada**
  // (bucket: -1): solta a alavanca, a válvula segura o ângulo, mas a carga
  // escorre se a boca não estiver para cima durante a subida.
  // A saída do buraco é lenta: a concha arrasta terra até desencaixar e só
  // depois sobe rápido (medido: 0,06 → 0,12 → 0,44 → 1,04 → 2,50 m em 5 s).
  for (let i = 0; i < 6; i++) phase(50, { boom: -boomDown, bucket: 1 });
  const liftedY = tool ? tool.body.translation().y : 0;
  const carriedLifted = grainsInBucket();
  phase(120, { slew: 1 });
  // Despeja abrindo: a terra sai pela boca, por gravidade (sem `slideOut`).
  // Duas batidas de boca, como o operador faz quando a terra gruda.
  phase(90, { bucket: -1 });
  phase(60, { bucket: 1 });
  phase(90, { bucket: -1 });
  // Mede **no alto**, com a concha já aberta: embaixo a caixa de medida pega
  // grãos do monte (medido: contagem subia de 50 para 55 ao baixar a concha).
  phase(90, {});
  const carriedEnd = grainsInBucket();
  const broken = excavator.brokenCount;
  const v = soil.volume();

  check('Concha parada não escava o chão', idleDug === 0, `${idleDug.toFixed(3)} m³ com as alavancas soltas por 1 s`);
  check(
    'Escavadeira de verdade abre buraco',
    dug > 0.25,
    `${dug.toFixed(3)} m³ escavados em ~7,5 s de manobra (taxa média ${(dug / 7.5).toFixed(3)} m³/s)`,
  );
  // O número exato de grãos depende da dinâmica do gesto sintético (com a
  // válvula de retenção os elos ficam mais firmes e entram menos grãos nesta
  // manobra). O que importa: sai terra da vala, ela fica na concha e sobe com
  // ela. A qualidade do ciclo completo é medida em `check:operacao`.
  check(
    'Concha segura a terra no colo',
    carried >= 3,
    `${carried} grãos dentro da concha (${(carried * 0.0056).toFixed(2)} m³)`,
  );
  check(
    'Levanta carregada sem quebrar junta',
    liftedY > bucketY + 0.4 && carriedLifted >= 2 && broken === 0,
    `concha subiu de ${bucketY.toFixed(2)} m para ${liftedY.toFixed(2)} m levando ${carriedLifted} grãos, ` +
      `${broken} juntas rompidas ${machineState.brokenJoints.map((b) => `${b.partId}@${Math.round(b.effort)}N/limite ${b.limit}N`).join(', ')}`,
  );
  check(
    'Despeja e a terra fica no chão',
    carriedEnd < carriedLifted,
    `${carriedLifted} -> ${carriedEnd} grãos na concha depois de abrir`,
  );
  check(
    'Volume conservado na manobra completa',
    Math.abs(v.total - initialVolume) <= initialVolume * 0.02,
    `${initialVolume.toFixed(3)} -> ${v.total.toFixed(3)} m³ (voxels ${v.voxels.toFixed(2)}, grãos ${v.grains.toFixed(3)}, torrões ${v.clods.toFixed(3)})`,
  );
  check(
    'Nenhuma terra perdida com a máquina de verdade',
    v.losses < 1e-6,
    `perdas ${v.losses.toExponential(2)} m³`,
  );

  soil.dispose();
  excavator.dispose();
}

// ---------------------------------------------------------------- 7 e 9
console.log('\n=== 7. SEM NaN E 9. PERDA ZERO ===');
{
  let bad = 0;
  const numeric = (v: number) => Number.isFinite(v);
  for (const rig of [main, heavy]) {
    for (let i = 0; i < rig.soil.particles.grainCount; i++) {
      const body = rig.soil.particles.grainBodyAt(i);
      if (!body) continue;
      const p = body.translation();
      const v = body.linvel();
      if (!numeric(p.x) || !numeric(p.y) || !numeric(p.z)) bad++;
      if (!numeric(v.x) || !numeric(v.y) || !numeric(v.z)) bad++;
    }
    for (let i = 0; i < rig.soil.particles.clodCount; i++) {
      const body = rig.soil.particles.clodBodyAt(i);
      if (!body) continue;
      const p = body.translation();
      if (!numeric(p.x) || !numeric(p.y) || !numeric(p.z)) bad++;
    }
    const v = rig.soil.volume();
    if (![v.total, v.voxels, v.grains, v.clods, v.inTransit].every(numeric)) bad++;
    const s = rig.soil.stats;
    if (![s.particles, s.grains, s.clods, s.dugVolume, s.losses, s.rebuilt].every(numeric)) bad++;
  }
  check('Nenhum NaN nos corpos, no volume e nos contadores', bad === 0, `${bad} valores inválidos`);

  const lossesMain = main.soil.particles.stats;
  const lossesHeavy = heavy.soil.particles.stats;
  check(
    'Nenhuma terra saiu do mapa no uso normal',
    lossesMain.losses < 1e-6 && lossesHeavy.losses < 1e-6,
    `perdas ${lossesMain.losses.toExponential(2)} m³ (mapa) e ${lossesHeavy.losses.toExponential(2)} m³ (orçamento), ` +
      `fora do mapa ${lossesMain.lossesBounds.toExponential(2)}, sem espaço ${lossesMain.lossesNoRoom.toExponential(2)}`,
  );
}

// ---------------------------------------------------------------- limites
// ---------------------------------------------------------------- malha
console.log('\n=== MALHA: SEM BURACO DE CÉU ===');
{
  // A malha é fechada? Conta arestas usadas por **um** triângulo só, por
  // posição (não por índice: cada chunk tem os seus vértices). Fundo e borda da
  // área ficam de fora — ali não há tampa de propósito.
  const field = new SoilField({
    areaSize: 12,
    cellSize: SOIL_CONFIG.cellSize,
    depthCells: SOIL_CONFIG.depthCells,
    originY: SOIL_CONFIG.originY,
  });
  field.fillFromHeight((x, z) => 0.25 + Math.max(0, 0.9 - Math.hypot(x, z) * 0.45));
  const mesher = new SoilMesher(field);
  const buffers = { positions: [] as number[], normals: [] as number[], colors: [] as number[], uvs: [] as number[], indices: [] as number[] };
  const positions: number[] = [];
  const uses = new Map<string, number>();
  let triangles = 0;
  const key = (v: number): string =>
    `${Math.round(positions[v * 3] * 1000)}_${Math.round(positions[v * 3 + 1] * 1000)}_${Math.round(positions[v * 3 + 2] * 1000)}`;
  for (let c = 0; c < field.chunkCount; c++) {
    for (const key of Object.keys(buffers) as Array<keyof typeof buffers>) buffers[key].length = 0;
    if (!mesher.build(c, buffers)) continue;
    const base = positions.length / 3;
    positions.push(...buffers.positions);
    triangles += buffers.indices.length / 3;
    for (let t = 0; t < buffers.indices.length; t += 3) {
      const tri = [buffers.indices[t] + base, buffers.indices[t + 1] + base, buffers.indices[t + 2] + base];
      for (let e = 0; e < 3; e++) {
        const a = key(tri[e]);
        const b = key(tri[(e + 1) % 3]);
        const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
        uses.set(edge, (uses.get(edge) ?? 0) + 1);
      }
    }
  }
  const bottom = field.originY + 0.01;
  let open = 0;
  const where: string[] = [];
  for (const [edge, n] of uses) {
    if (n !== 1) continue;
    const [pa, pb] = edge.split('|');
    const ya = Number(pa.split('_')[1]) / 1000;
    const yb = Number(pb.split('_')[1]) / 1000;
    if (ya <= bottom && yb <= bottom) continue;
    const limit = field.areaSize / 2 - 0.6;
    const edgesOfArea = [pa, pb].some((p) => {
      const [px, , pz] = p.split('_').map((v) => Number(v) / 1000);
      return Math.abs(px) > limit || Math.abs(pz) > limit;
    });
    if (edgesOfArea) continue;
    open++;
    if (where.length < 4) where.push(edge);
  }
  check(
    'Malha da terra é fechada (sem buraco de céu)',
    open === 0,
    `${triangles} triângulos · ${open} arestas de borda no interior${open ? ' → ' + where.join(' ') : ''}`,
  );
}

console.log('\n=== LIMITES DO MAPA ===');
{
  const field = main.soil.field;
  const edge = field.areaSize / 2 - field.cellSize;
  check(
    'Bordas do quadrado sem terra',
    field.surfaceY(field.areaSize / 2 + 0.5, 0) === field.originY &&
      field.surfaceY(0, -field.areaSize / 2 - 0.5) === field.originY,
    `fora do quadrado a superfície fica em ${field.originY} (vazio)`,
  );
  const spilled = main.soil.particles.stats.lossesBounds;
  check('Terra despejada fica dentro do quadrado', spilled < 1e-6, `${edge.toFixed(2)} m da borda, ${spilled.toExponential(2)} m³ perdidos fora`);
}

console.log(`\n=== RESULTADO: ${failures === 0 ? 'TODOS OS TESTES PASSARAM' : failures + ' FALHA(S)'} ===`);
main.soil.dispose();
heavy.soil.dispose();
physics.removeBody(main.toolBody);
physics.removeBody(heavy.toolBody);
if (failures > 0) process.exitCode = 1;
