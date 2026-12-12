/**
 * Ponto de entrada do jogo.
 *
 * Ordem: save -> física (WASM) -> cena -> terreno -> rochas -> máquinas ->
 * entrada -> interface -> laço principal.
 *
 * O estado do jogo (GameState) é separado da renderização: as máquinas leem
 * entrada, atualizam o estado e movem corpos do Rapier; a cena apenas copia as
 * transformações físicas para as malhas.
 */
import './ui/styles.css';
import * as THREE from 'three';
import { EventBus } from './core/events';
import type { MachineId } from './core/gameState';
import { GameState } from './core/gameState';
import { defaultQualitySetting, isMobileDevice, resolveQuality, type QualitySetting } from './core/device';
import { GameLoop, FIXED_DT } from './core/loop';
import { DEFAULT_SEED, Rng } from './core/rng';
import { Physics } from './physics/physics';
import { Renderer } from './render/renderer';
import { Sky } from './render/sky';
import { CameraRig } from './render/cameraRig';
import { Terrain } from './world/terrain';
import { Rocks } from './world/rocks';
import { SoilSystem } from './world/soil';
import { SOIL_CONFIG } from './config/terra';
import { DieselEngine } from './machines/dieselEngine';
import { Truck } from './machines/truck';
import { Excavator } from './machines/excavator';
import { NEUTRAL_CONTROLS, type Machine } from './machines/machine';
import { InputState } from './input/inputState';
import { KeyboardInput } from './input/keyboard';
import { TouchControls } from './input/touch';
import { Hud } from './ui/hud';
import { MenuOverlay } from './ui/menu';
import { DebugPanel, deviceLabel } from './ui/debugPanel';
import { LoadingScreen } from './ui/loading';
import { PortraitGuard } from './ui/portraitGuard';
import { SaveStore } from './save/storage';
import { ptBR, tFormat } from './i18n/pt-BR';

const TERRAIN_SIZE = 64;
const APP = document.getElementById('app') ?? document.body;
const MACHINE_IDS: MachineId[] = ['truck', 'excavator'];

async function bootstrap(): Promise<void> {
  const loading = new LoadingScreen();
  const save = new SaveStore();
  const mobile = isMobileDevice();
  const events = new EventBus();

  if (!Renderer.isSupported()) {
    loading.showError(Renderer.errorMessage());
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.id = 'game-canvas';
  APP.appendChild(canvas);

  // ---------- física (WASM) ----------
  loading.setText(ptBR.loading.wasm);
  loading.setProgress(0.12);
  await nextFrame();

  const physics = new Physics();
  await physics.init();

  // ---------- cena ----------
  loading.setText(ptBR.loading.scene);
  loading.setProgress(0.38);
  await nextFrame();

  const state = new GameState(DEFAULT_SEED, save.current.money);
  const qualitySetting: QualitySetting = save.current.settings.quality ?? defaultQualitySetting(mobile);
  let quality = resolveQuality(qualitySetting, mobile);
  const renderer = new Renderer(canvas, quality);
  const scene = renderer.scene;
  const sky = new Sky(scene, quality.shadowMapSize, quality.shadowsEnabled);
  const cameraRig = new CameraRig(renderer.camera);
  sky.addClouds(scene, quality.cloudCount, new Rng(state.seed ^ 0x5f3759df));

  // ---------- terreno ----------
  loading.setText(ptBR.loading.terrain);
  loading.setProgress(0.54);
  await nextFrame();

  // Etapa 2: o miolo do mapa é uma grade de voxels escavável, então a malha e o
  // colisor do terreno viram um anel em volta dela (heightfield não abre buraco).
  const holeHalf = SOIL_CONFIG.enabled ? SOIL_CONFIG.areaSize / 2 : 0;
  const terrain = new Terrain({ seed: state.seed, size: TERRAIN_SIZE, cells: quality.terrainCells });
  terrain.buildMesh(scene, holeHalf);
  terrain.buildCollider(physics, holeHalf);

  const soil = SOIL_CONFIG.enabled
    ? new SoilSystem(scene, physics, terrain, quality, new Rng(state.seed ^ 0x51ed270b))
    : null;
  if (soil) {
    loading.setText(ptBR.loading.soil);
    loading.setProgress(0.6);
    await nextFrame();
    soil.build();
  }

  // ---------- rochas ----------
  const rocks = new Rocks(scene, physics, terrain);
  rocks.build(quality.rockCount, new Rng(state.seed ^ 0x9e3779b9));

  // ---------- máquinas ----------
  loading.setText(ptBR.loading.machines);
  loading.setProgress(0.72);
  await nextFrame();

  const truck = new Truck(
    physics,
    events,
    state.machines.truck,
    new DieselEngine(state.machines.truck.engine, state.tankLiters),
    scene,
    terrain,
    { x: -3.2, z: 4.5, yaw: 0 },
  );
  const excavator = new Excavator(
    physics,
    events,
    state.machines.excavator,
    new DieselEngine(state.machines.excavator.engine, state.tankLiters),
    scene,
    terrain,
    { x: 4.8, z: -3.5, yaw: 0 },
  );
  const machines: Record<MachineId, Machine> = { truck, excavator };

  // ---------- entrada ----------
  const input = new InputState();
  new KeyboardInput(input, save.current.settings.bindings);

  // ---------- interface ----------
  const debug = new DebugPanel(APP);
  const hud = new Hud(APP, {
    onSelectMachine: (id) => selectMachine(id),
    onTitleTripleTap: () => debug.toggle(),
  });
  const menu = new MenuOverlay(APP, {
    onResume: () => setMenuVisible(false),
    onQuality: (setting) => applyQuality(setting),
    onTow: () => towActiveMachine(),
    onResetWorld: () => resetWorld(),
    onToggleDebug: () => debug.toggle(),
  });
  const portrait = new PortraitGuard(APP, mobile);
  const touch = new TouchControls(APP, canvas, input, {
    orbit: (dx, dy) => cameraRig.orbit(dx, dy),
    zoom: (delta) => cameraRig.zoom(delta),
    onSelectMachine: (id) => selectMachine(id),
  });
  if (mobile) touch.show();
  // No celular quem escolhe a máquina é o painel de toque (um painel só).
  hud.setMachineSelectorVisible(!mobile);

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      cameraRig.zoom(event.deltaY);
    },
    { passive: false },
  );

  // ---------- eventos -> interface ----------
  events.on('jointBroken', (payload) => {
    hud.notifyJointBroken(payload.partLabel);
  });
  events.on('jointWarning', (payload) => hud.notifyJointWarning(payload.partLabel));

  // ---------- ações ----------
  function selectMachine(id: MachineId): void {
    state.activeMachine = id;
    // Trocar de máquina limpa os comandos: sem isso o joystick/um botão que
    // ficou pressionado continuava acelerando a máquina nova.
    input.releaseAll();
    touch.releaseAll();
    touch.setMachine(id);
    events.emit('machineSwitched', { machineId: id });
  }

  function activeMachine(): Machine {
    return machines[state.activeMachine];
  }

  function towActiveMachine(): void {
    const machine = activeMachine();
    machine.tow();
    events.emit('machineTowed', { machineId: machine.id });
    hud.notifyMessage(ptBR.hud.tow);
  }

  function resetWorld(): void {
    for (const id of MACHINE_IDS) machines[id].tow();
    rocks.dispose();
    rocks.build(quality.rockCount, new Rng(state.seed ^ 0x9e3779b9));
    soil?.reset();
    events.emit('worldReset', {});
    hud.notifyMessage(ptBR.menu.resetWorld);
  }

  /** Alterna caminhão <-> escavadeira (Tab ou botão "Trocar" no celular). */
  function switchMachine(): void {
    const next: MachineId = state.activeMachine === 'truck' ? 'excavator' : 'truck';
    selectMachine(next);
    // A máquina anterior continua onde está, apenas sem comandos (NEUTRAL).
    cameraRig.snap();
    hud.notifyMessage(tFormat(ptBR.hud.switched, { machine: ptBR.machines[next] }));
  }

  function setMenuVisible(visible: boolean): void {
    if (visible) {
      menu.show();
      input.releaseAll();
      touch.releaseAll();
    } else {
      menu.hide();
    }
  }

  function applyQuality(setting: QualitySetting): void {
    save.setQuality(setting);
    quality = resolveQuality(setting, mobile);
    renderer.applyQuality(quality);
    menu.setQuality(setting);
    rocks.dispose();
    rocks.build(quality.rockCount, new Rng(state.seed ^ 0x9e3779b9));
    soil?.applyQuality(quality);
  }

  function handleActions(): void {
    if (portrait.blocking) {
      input.releaseAll();
      touch.releaseAll();
      return;
    }
    if (input.consume('menu')) setMenuVisible(!menu.visible);
    if (input.consume('switchMachine')) switchMachine();
    if (input.consume('debug')) save.setDebug(debug.toggle());
    if (input.consume('ignition')) {
      const machine = activeMachine();
      machine.engine.toggleIgnition();
      if (machine.engine.running) events.emit('engineStarted', { machineId: machine.id });
      else events.emit('engineStopped', { machineId: machine.id, reason: 'ignition' });
    }
    if (input.consume('tow')) towActiveMachine();
    if (input.consume('follow')) cameraRig.toggleFollow();
    if (input.consume('cabin')) cameraRig.toggleCabin();
  }

  // ---------- inicialização visual ----------
  selectMachine('truck');
  menu.setQuality(qualitySetting);
  menu.setMoney(state.money);
  if (save.current.settings.debug) debug.show();

  // ---------- laço ----------
  const focusPoint = new THREE.Vector3();
  const soilFocus = new THREE.Vector3();
  const cabinPos = new THREE.Vector3();
  const cabinQuat = new THREE.Quaternion();
  let frameDt = FIXED_DT;
  let lastFrameTime = performance.now();
  const fuelEmptyAnnounced: Record<MachineId, boolean> = { truck: false, excavator: false };

  const loop = new GameLoop(
    (dt) => {
      input.update();
      const blocked = menu.visible || portrait.blocking;
      const controls = blocked ? NEUTRAL_CONTROLS : input.toControls();

      for (const id of MACHINE_IDS) {
        const machine = machines[id];
        machine.update(dt, id === state.activeMachine ? controls : NEUTRAL_CONTROLS);
      }

      physics.step();

      for (const id of MACHINE_IDS) machines[id].postStep(dt);

      // Terra: escava com a concha, move partículas e reconstrói chunks sujos.
      if (soil) {
        soil.update(dt, soilFocus, excavator.digTools);
        // Marca da esteira no chão (compactação só visual).
        excavator.soilOnTracks(soil.markTracks(excavator.trackContacts(), dt), dt);
        // Lama na boca da concha: a foto mostra o dente sujo de terra.
        excavator.soilOnTeeth(soil.stats.dugStep, dt);
      }

      for (const id of MACHINE_IDS) {
        const engine = machines[id].engine;
        if (engine.state.fuel <= 0 && !fuelEmptyAnnounced[id]) {
          fuelEmptyAnnounced[id] = true;
          events.emit('fuelEmpty', { machineId: id });
          if (id === state.activeMachine) hud.notifyMessage(ptBR.hud.noFuelHint);
        }
        if (engine.state.fuel > 0.01) fuelEmptyAnnounced[id] = false;
      }
    },
    () => {
      const now = performance.now();
      frameDt = Math.min(0.1, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      handleActions();
      for (const id of MACHINE_IDS) machines[id].syncVisuals(frameDt);
      rocks.sync();

      const machine = activeMachine();
      machine.focusPoint(focusPoint);
      soilFocus.copy(focusPoint);
      machine.cabinTransform(cabinPos, cabinQuat);
      cameraRig.update(frameDt, focusPoint, cabinPos, cabinQuat);
      sky.followTarget(focusPoint.x, focusPoint.z);

      const engine = machine.engine;
      const broken = machine.state.brokenJoints.length > 0;
      const hint = engine.state.fuel <= 0
        ? ptBR.hud.noFuelHint
        : broken
          ? ptBR.hud.brokenHint
          : mobile
            ? ptBR.controls.touchHelp
            : ptBR.controls.keyboardHelp;

      hud.update({
        machine: machine.id,
        fuel: engine.state.fuel,
        pressure: engine.state.hydraulicPressure,
        running: engine.running,
        speed: machine.speedKmh(),
        hint,
      });
      touch.setIgnition(engine.running);

      if (soil) soil.autoTune(loop.stats.fps, frameDt, loop.stats.physicsMs);

      if (debug.visible) {
        const soilStats = soil?.stats;
        debug.update({
          fps: loop.stats.fps,
          frameMs: loop.stats.frameMs,
          physicsMs: loop.stats.physicsMs,
          bodies: physics.bodyCount,
          joints: physics.jointCount,
          draws: renderer.drawCalls,
          quality: quality.level,
          device: deviceLabel(mobile),
          particles: soilStats?.particles,
          clods: soilStats?.clods,
          dirtyChunks: soilStats?.dirtyChunks,
          rebuilt: soilStats?.rebuilt,
          conversions: soilStats?.conversions,
          soilVolume: soil?.volume().total,
          budget: soilStats?.budget,
          extra: machine.jointSummary(),
        });
      }

      renderer.render();
    },
    () => quality.maxSubSteps,
  );

  loading.setText(ptBR.loading.ready);
  loading.setProgress(1);
  await nextFrame();
  loading.hide();
  loop.start();

  window.addEventListener('orientationchange', () => renderer.resize());
}

/**
 * Registra o service worker que permite abrir o jogo como app (ícone na tela
 * inicial) e jogar offline depois do primeiro carregamento. Só em produção: em
 * desenvolvimento o Vite usa HMR e um cache atrapalharia.
 */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error: unknown) => {
      // Falhar aqui não quebra o jogo: ele só continua sem modo offline.
      console.warn('[Obra Torta] service worker não registrado', error);
    });
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

registerServiceWorker();

bootstrap().catch((error: unknown) => {
  console.error('[Obra Torta] falha ao iniciar', error);
  const loadingText = document.getElementById('loading-text');
  if (loadingText) loadingText.textContent = 'Falha ao iniciar. Recarregue a página.';
});
