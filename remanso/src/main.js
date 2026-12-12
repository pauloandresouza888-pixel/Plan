/* main.js — junta tudo e liga o lago */
import {
  loadState, saveState, defaultState, grantCatch, sellCatch, releaseCatch,
  buy, equip, caughtCount, HOURS_PER_SEC, SAVE_KEY,
} from './state.js';
import { paletteAt, periodName } from './palette.js';
import {
  computeView as view3d, buildScenery as scenery3d, drawWorld as world3d,
} from './scene3d.js';
import {
  computeView as view2d, buildScenery as scenery2d, drawWorld as world2d,
} from './scene.js';
import { Boat, spotAt, dragToInput } from './sail.js';
import { drawMap } from './map.js';
import { LakeLife3D } from './life3d.js';
import { FishingSim } from './sim.js';
import { FX } from './fx.js';
import { LakeLife } from './life.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { EXTRAS, findGear } from './gear.js';
import { clamp, rand, fmtCoins } from './util.js';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d', { alpha: false });

let G = loadState();
const audio = new AudioEngine();
audio.muted = !!G.settings.muted;

const fx = new FX();
const life = new LakeLife();
const life3d = new LakeLife3D();

const is3d = () => G.settings.camera !== 'classic';
const boat = new Boat(G.boat);
boat.load(G.boat);
life3d.reset(boat);

const sailInput = { steer: 0, throttle: 0 };
let rowT = 0;
let pressedSchoolHint = false;
let lastJumpSfx = 0;
let dragging = false;
let dragX = 0;
let dragY = 0;
const keys = { left: false, right: false, up: false, down: false };

function buildView(W, H) {
  return is3d() ? view3d(W, H) : view2d(W, H);
}
function buildSceneryFor(v) {
  return is3d() ? scenery3d(v) : scenery2d(v);
}

let view = buildView(1, 1);
let scenery = buildSceneryFor(view);
let dpr = 1;
let shake = 0;
let pendingCatch = null;
let last = performance.now();
let saveAcc = 0;
let started = false;

/* ---------- sim ---------- */
const sim = new FishingSim(G, {
  onCharge: () => audio.sfx('charge'),
  onCast: () => audio.sfx('cast'),
  onSplash: (x, y, power) => {
    fx.splash(x, y, power);
    audio.sfx(power > 0.6 ? 'splash' : 'splashSmall');
  },
  onNibble: (x) => {
    audio.sfx('nibble');
    fx.ripple(x, view.waterY + 2, 15, 0.6, 0.28);
  },
  onBite: () => {
    audio.sfx('bite');
    vibrate([12, 36, 18]);
  },
  onHook: () => {
    audio.sfx('hook');
    fx.splash(sim.bobber.x, view.waterY, 0.75);
    vibrate(22);
  },
  onReelTick: () => audio.reelTick(),
  onDanger: () => {
    audio.sfx('creak');
    vibrate([16, 34, 20]);
  },
  onPull: () => {
    audio.reelTick(1.7);
    vibrate(8);
  },
  onSnap: (x) => {
    audio.sfx('snap');
    fx.splash(x, view.waterY, 0.9);
    shake = 0.55;
    ui.toast('A linha arrebentou...', 'bad', '💥');
  },
  onEscape: (reason) => {
    if (reason === 'slack') ui.toast('A linha ficou frouxa e ele fugiu', 'bad', '🐟');
    else ui.toast('Ele cansou você primeiro', 'bad', '🐟');
  },
  onMiss: () => {
    audio.sfx('nibble');
    ui.toast('Ele soltou a isca', '', '💦');
  },
  onReelIn: (reason, hadTarget) => {
    if (hadTarget) ui.toast('Recolhido', '', '🎣');
  },
  onWait: () => {},
  onCatch: (result, x, y) => {
    const flags = grantCatch(G, result);
    audio.sfx('catch');
    ui.flash(true);
    if (!result.junk) fx.catchJump(x, y, result.spec, clamp(30 + result.len * 0.55, 30, 78), -1, view.charX + 26 * view.scale);
    fx.sparkBurst(x, y - 6, result.rarity >= 3 ? '#ffd76a' : '#c9fff2', 14, 70);
    vibrate([14, 40, 18]);
    pendingCatch = { result, flags };
    saveState(G, true);
    setTimeout(() => {
      if (!pendingCatch) return;
      ui.showCatch(result, flags);
      if (flags.isNew) ui.toast('Nova espécie no diário!', 'gold', '📖');
    }, 900);
  },
});

/* ---------- ui ---------- */
const ui = new UI(G, audio, {
  onPress: () => {
    audio.init();
    if (!started) return;
    if (is3d() && sim.state === 'idle') {
      boat.speed *= 0.12;
      // arremessar em cima de um cardume dá sorte
      const dSchool = life3d.schoolNear(boat.x, boat.z);
      sim.luckBonus = dSchool < 13 ? 0.08 : 0;
      if (dSchool < 13 && !pressedSchoolHint) {
        pressedSchoolHint = true;
        ui.toast('Cardume por perto — boa hora', 'teal', '🐟');
      }
    }
    sim.press(view);
  },
  onRelease: () => {
    if (!started) return;
    sim.release(view);
  },
  onCatchChoice: (choice) => decideCatch(choice),
  onBuy: (cat, id) => doBuy(cat, id),
  onEquip: (cat, id) => {
    if (equip(G, cat, id)) {
      audio.sfx('ui');
      ui.renderShop();
      saveState(G, true);
    }
  },
  onStart: () => startGame(),
  onSoundChange: () => {
    audio.setMuted(G.settings.muted);
    saveState(G, true);
  },
  onMap: (mctx, MW, MH) => drawMap(mctx, MW, MH, {
    scenery, boat, schools: life3d.schools, day: G.day,
    spot: spotName(G.equipped.spot),
    captionEl: document.getElementById('mapCaption'),
  }),
  onCamera: () => {
    G.settings.camera = is3d() ? 'classic' : '25d';
    view = buildView(view.W, view.H);
    scenery = buildSceneryFor(view);
    fx.reset(view.W, view.H, view.waterY);
    life.reset(view.W, view.H, view.waterY);
    life3d.reset(boat);
    saveState(G, true);
    ui.toast(is3d() ? 'Câmera 2,5D: navegue pelo lago' : 'Câmera clássica de lado', 'teal', '🎥');
    handleOrientation();
  },
  onPhoto: () => savePhoto(),
  onReset: () => {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    location.reload();
  },
  onPlayAnyway: () => {
    G.settings.screen = 'forced';
    saveState(G, true);
  },
  onModal: (open) => {
    if (open) ui.el.hint.classList.add('hide');
    else ui.el.hint.classList.remove('hide');
  },
});

function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch (e) {}
}

/* ---------- fluxo ---------- */
function startGame() {
  audio.init();
  audio.setMuted(!!G.settings.muted);
  started = true;
  ui.hideStart();
  G.settings.seenIntro = true;
  saveState(G, true);
  ui.setHint(is3d() ? 'Arraste para navegar · segure o botão para pescar' : 'Segure o botão para arremessar');
  if (G.stats.catches === 0) setTimeout(() => ui.toast('Dica: segure, solte e espere o "!"', 'teal', '🎣'), 1400);
  else if (caughtCount(G) >= 18) setTimeout(() => ui.toast('Seu diário está completo. O lago agradece.', 'gold', '📖'), 1200);
  handleOrientation();
}

function decideCatch(choice) {
  const pc = pendingCatch;
  if (!pc) return;
  const { result } = pc;
  pendingCatch = null;
  if (choice === 'sell') {
    const gained = sellCatch(G, result);
    audio.sfx('coin');
    ui.toast(`+${fmtCoins(gained)} moedas`, 'gold', '◎');
  } else {
    releaseCatch(G);
    audio.sfx('release');
    ui.toast('De volta ao lago · sorte aumentou', 'teal', '🌿');
  }
  ui.hideCatch();
  sim.finishCatch();
  saveState(G, true);
}

function doBuy(cat, id) {
  const item = cat === 'extra' ? EXTRAS.find((e) => e.id === id) : findGear(cat, id);
  if (!item) return;
  if (buy(G, cat, id)) {
    audio.sfx('buy');
    if (cat !== 'extra') equip(G, cat, id);
    ui.toast(`${item.name} desbloqueado`, 'gold', '✦');
    ui.renderShop();
    saveState(G, true);
  } else {
    audio.sfx('error');
    ui.toast(`Faltam ${fmtCoins(Math.max(0, item.price - G.coins))} moedas`, 'bad', '◎');
  }
}

function savePhoto() {
  try {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `remanso-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    ui.toast('Foto do lago salva', 'teal', '📷');
  } catch (e) {
    ui.toast('Não deu para salvar aqui', 'bad', '📷');
  }
}

/* ---------- resize ---------- */
function resize() {
  const W = Math.max(320, window.innerWidth);
  const H = Math.max(280, window.innerHeight);
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view = buildView(W, H);
  scenery = buildSceneryFor(view);
  fx.reset(W, H, view.waterY);
  life.reset(W, H, view.waterY);
  handleOrientation();
}

function handleOrientation() {
  const portrait = window.innerHeight > window.innerWidth * 1.02;
  if (portrait && G.settings.screen !== 'forced' && started) ui.showRotate();
  else ui.hideRotate();
}

/* ---------- loop ---------- */
function update(dt) {
  G.stats.playTime += dt;
  G.hour += dt * HOURS_PER_SEC;
  if (G.hour >= 24) {
    G.hour -= 24;
    G.day += 1;
  }

  const pal = paletteAt(G.hour);
  const paused = ui.anyOpen();

  if (started && !paused) {
    // barco: só navega quando não está pescando
    const sailing = is3d() && sim.state === 'idle';
    let inp = { steer: 0, throttle: 0 };
    if (sailing) {
      inp = { ...sailInput };
      if (keys.left) inp.steer = -1;
      if (keys.right) inp.steer = 1;
      if (keys.up) inp.throttle = Math.max(inp.throttle, 1);
      if (keys.down) inp.throttle = 0;
    }
    boat.update(dt, inp, scenery);
    if (is3d()) {
      // som do casco e das remadas
      const sp = boat.speed;
      audio.setHull(clamp(boat.throttle * 0.45 + sp / 5.2 * 0.8, 0, 1), sp);
      if (sailing && sp > 0.35) {
        rowT -= dt;
        if (rowT <= 0) {
          audio.sfx('row');
          setTimeout(() => audio.sfx('dip'), 150);
          rowT = clamp(1.2 - sp * 0.1, 0.55, 1.15);
        }
      } else {
        rowT = 0.2;
      }
      const spot = spotAt(boat.x, boat.z, scenery);
      if (spot !== G.equipped.spot && sim.state === 'idle') {
        G.equipped.spot = spot;
        ui.toast(`Chegando em ${spotName(spot)}`, 'teal', '📍');
      }
    }
    sim.update(dt, view);
  } else if (is3d()) {
    boat.update(dt, { steer: 0, throttle: 0 }, scenery);
    audio.setHull(0, boat.speed);
  }
  if (is3d()) {
    life3d.update(dt, { boat });
    const evs = life3d.takeEvents();
    if (evs) {
      const now = performance.now();
      for (const e of evs) {
        const d = Math.hypot(e.x - boat.x, e.z - boat.z);
        if (d < 34 && now - lastJumpSfx > 320) {
          lastJumpSfx = now;
          audio.sfx(e.type === 'splash' ? 'splashSmall' : 'nibble');
          break;
        }
      }
    }
  } else {
    life3d.update(dt, { boat });
  }

  const env = {
    W: view.W, H: view.H, waterY: view.waterY, scale: view.scale,
    charX: view.charX, deckY: view.deckY, view, pal, t: performance.now() / 1000,
    hour: G.hour, scenery, sim, fx, life, lantern: !!G.unlocks.lantern,
    boat, fish3d: life3d.fish, schools: life3d.schools,
  };
  fx.update(dt, env);
  life.update(dt, env);
  audio.update(dt, { dayness: pal.dayness, nightness: pal.nightness });
  if (shake > 0) shake = Math.max(0, shake - dt * 1.8);

  ui.update({ G, sim, pal, hour: G.hour, period: periodName(G.hour) });

  saveAcc += dt;
  if (saveAcc > 5) {
    saveAcc = 0;
    if (is3d()) G.boat = boat.toJSON();
    saveState(G);
  }
  envRef = env;
}

let envRef = null;

function render() {
  const env = envRef;
  if (!env) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.W, view.H);
  ctx.save();
  if (shake > 0.01) {
    ctx.translate(rand(-1, 1) * shake * 10, rand(-1, 1) * shake * 7);
  }
  if (is3d()) world3d(ctx, env);
  else world2d(ctx, env);
  ctx.restore();
}

function spotName(id) {
  return { pier: 'Píer do Remanso', boat: 'águas abertas', island: 'Ilha das Garças' }[id] || 'o lago';
}

function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

/* ---------- boot ---------- */
function boot() {
  const btnStart = document.getElementById('btnStart');
  if (G.settings.seenIntro && btnStart) btnStart.textContent = 'Continuar pescando';

  resize();
  window.addEventListener('resize', () => {
    clearTimeout(boot._t);
    boot._t = setTimeout(resize, 80);
  });
  window.addEventListener('orientationchange', () => setTimeout(resize, 220));

  window.addEventListener('beforeunload', () => saveState(G, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveState(G, true);
    else last = performance.now();
  });

  /* navegar: arrasto na tela (celular) e setas (desktop) */
  const resetDrag = () => {
    dragging = false;
    sailInput.steer = 0;
    sailInput.throttle = 0;
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!started || ui.anyOpen() || !is3d()) return;
    dragging = true;
    dragX = e.clientX;
    dragY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragX;
    const dy = e.clientY - dragY;
    const inp = dragToInput(dx, dy, Math.hypot(dx, dy));
    sailInput.steer = inp.steer;
    sailInput.throttle = inp.throttle;
    // arrastar mais de 60px reancorou o "manche": segue o dedo
    if (Math.hypot(dx, dy) > 70) {
      dragX = e.clientX - dx * 0.35;
      dragY = e.clientY - dy * 0.35;
    }
  });
  canvas.addEventListener('pointerup', resetDrag);
  canvas.addEventListener('pointercancel', resetDrag);
  canvas.addEventListener('pointerleave', resetDrag);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = true;
    else if (e.key === 'ArrowRight' || e.key === 'd') keys.right = true;
    else if (e.key === 'ArrowUp' || e.key === 'w') keys.up = true;
    else if (e.key === 'ArrowDown' || e.key === 's') keys.down = true;
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
    else if (e.key === 'ArrowUp' || e.key === 'w') keys.up = false;
    else if (e.key === 'ArrowDown' || e.key === 's') keys.down = false;
  });

  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => {
    if (e.target === canvas) e.preventDefault();
  });
  document.addEventListener('pointerdown', () => {
    if (!audio.ctx) audio.init();
    if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
  }, { passive: true });

  if (!G.settings.seenIntro) ui.setHint('Toque em começar');
  window.remanso = { G, sim, ui, audio, boat, view: () => view, scenery, save: () => saveState(G, true) };
  requestAnimationFrame(frame);
}

boot();
