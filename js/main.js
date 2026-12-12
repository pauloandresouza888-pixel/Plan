import * as THREE from 'three';
import { buildMap, resolveMovement } from './map.js';
import { EnemyManager } from './enemy.js';
import { WeaponSystem, WEAPONS } from './weapons.js';
import { AudioEngine } from './audio.js';

/* ============================== setup base ============================== */

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x3a2740, 55, 240);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.06, 420);
camera.rotation.order = 'YXZ';
scene.add(camera);

// luzes
scene.add(new THREE.HemisphereLight(0xff9b6a, 0x2b2230, 0.95));
scene.add(new THREE.AmbientLight(0x2c2138, 0.5));
const sun = new THREE.DirectionalLight(0xffb27a, 2.5);
sun.position.set(70, 85, -46);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -115;
sun.shadow.camera.right = 115;
sun.shadow.camera.top = 115;
sun.shadow.camera.bottom = -115;
sun.shadow.camera.far = 320;
sun.shadow.bias = -0.0006;
scene.add(sun);

// luz "de preenchimento" presa à câmera (ilumina o modelo da arma)
const camLight = new THREE.PointLight(0xffe0c0, 6, 4, 2);
camLight.position.set(0.3, 0.1, 0.2);
camera.add(camLight);

const world = buildMap(scene);

/* ============================== áudio ============================== */

const audio = new AudioEngine();

/* ============================== jogador ============================== */

const player = {
  position: new THREE.Vector3(0, 1.7, 58),
  velocity: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.02,
  health: 100,
  maxHealth: 100,
  onGround: true,
  radius: 0.42,
  speed: 0,
  lastDamageAt: -100,
};

const stats = { kills: 0, headshots: 0, shotsFired: 0, shotsHit: 0, score: 0, waves: 0 };

/* ============================== entrada ============================== */

const input = {
  keys: Object.create(null),
  firing: false,
  semiFired: false,
  ads: false,
  sens: 0.00215,
};

window.addEventListener('keydown', (e) => {
  input.keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
  if (state !== 'playing') return;
  if (e.code === 'KeyR') weapons.startReload();
  if (e.code === 'Digit1') weapons.switchSlot(1);
  if (e.code === 'Digit2') weapons.switchSlot(2);
  if (e.code === 'Digit3') weapons.switchSlot(3);
});
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });

canvas.addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  if (e.button === 0) { input.firing = true; input.semiFired = false; }
  if (e.button === 2) input.ads = true;
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) { input.firing = false; input.semiFired = false; }
  if (e.button === 2) input.ads = false;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * input.sens;
  player.pitch -= e.movementY * input.sens;
  player.pitch = Math.max(-1.53, Math.min(1.53, player.pitch));
});

/* ============================== armas ============================== */

const weapons = new WeaponSystem(camera, audio);

/* ============================== inimigos ============================== */

const enemyManager = new EnemyManager(scene, audio);
const losRaycaster = new THREE.Raycaster();
const shotRaycaster = new THREE.Raycaster();

function panFrom(worldPos) {
  const dir = worldPos.clone().sub(camera.position).normalize();
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  return THREE.MathUtils.clamp(right.dot(dir), -1, 1);
}

/* ============================== efeitos (traçantes / partículas) ============================== */

const tracers = [];
const particles = [];

function spawnTracer(from, to) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({
    color: 0xffdfae, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  tracers.push({ line, life: 0.07 });
}

function spawnParticles(point, color, count = 6, speed = 3.2) {
  if (particles.length > 130) return;
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.05),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
    );
    m.position.copy(point);
    scene.add(m);
    particles.push({
      mesh: m,
      vel: new THREE.Vector3(
        (Math.random() * 2 - 1) * speed,
        Math.random() * speed * 0.9,
        (Math.random() * 2 - 1) * speed
      ),
      life: 0.32 + Math.random() * 0.25,
    });
  }
}

function updateEffects(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    t.line.material.opacity = Math.max(0, t.life / 0.07) * 0.85;
    if (t.life <= 0) {
      scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      tracers.splice(i, 1);
    }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.vel.y -= 11 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.material.opacity = Math.max(0, p.life * 2.6);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      particles.splice(i, 1);
    }
  }
}

/* ============================== HUD ============================== */

const $ = (id) => document.getElementById(id);
const hud = $('hud'), menu = $('menu'), pause = $('pause'), gameover = $('gameover');
const healthBar = $('healthBar'), healthNum = $('healthNum');
const ammoMag = $('ammoMag'), ammoReserve = $('ammoReserve'), ammoWrap = $('ammoWrap');
const weaponName = $('weaponName'), reloadHint = $('reloadHint');
const waveLabel = $('waveLabel'), enemiesLeft = $('enemiesLeft');
const scoreEl = $('score'), killfeed = $('killfeed');
const dmgVignette = $('damageVignette');
const hitmarkerEl = $('hitmarker');
const crosshairEl = $('crosshair');
const scopeOverlay = $('scopeOverlay');
const waveBanner = $('waveBanner'), announcement = $('announcement');
const mmCanvas = $('minimap');
const mmCtx = mmCanvas.getContext('2d');

let hitmarkerTimer = 0;
let dmgFlash = 0;

function showHitmarker(kill) {
  hitmarkerEl.classList.remove('hidden');
  hitmarkerEl.classList.toggle('kill', !!kill);
  hitmarkerTimer = 0.14;
}

function banner(main, sub, ms = 2800) {
  waveBanner.textContent = main;
  waveBanner.classList.remove('hidden');
  waveBanner.style.animation = 'none';
  void waveBanner.offsetWidth;
  waveBanner.style.animation = '';
  if (sub) {
    announcement.textContent = sub;
    announcement.classList.remove('hidden');
    announcement.style.animation = 'none';
    void announcement.offsetWidth;
    announcement.style.animation = '';
  }
  clearTimeout(banner._t1);
  clearTimeout(banner._t2);
  banner._t1 = setTimeout(() => waveBanner.classList.add('hidden'), ms);
  if (sub) banner._t2 = setTimeout(() => announcement.classList.add('hidden'), ms);
}

function setAnnouncement(text) {
  if (announcement.textContent !== text) announcement.textContent = text;
  announcement.classList.remove('hidden');
}

function addKillFeed(headshot) {
  const div = document.createElement('div');
  div.className = 'kf-item';
  div.innerHTML = headshot
    ? 'VOCÊ <span class="hs">◆ HEADSHOT</span> soldado inimigo'
    : 'VOCÊ ✖ soldado inimigo';
  killfeed.prepend(div);
  while (killfeed.children.length > 5) killfeed.lastChild.remove();
  setTimeout(() => div.remove(), 5200);
}

function updateHUD() {
  const hpPct = Math.max(0, player.health / player.maxHealth) * 100;
  healthBar.style.width = hpPct + '%';
  healthNum.textContent = Math.ceil(player.health);
  healthNum.classList.toggle('low', player.health <= 35);

  const st = weapons.ammo;
  ammoMag.textContent = st.mag;
  ammoReserve.textContent = st.reserve;
  weaponName.textContent = weapons.config.name;
  ammoWrap.classList.toggle('low', st.mag <= weapons.config.magSize * 0.25);
  reloadHint.classList.toggle('hidden', !(st.mag === 0 && st.reserve > 0 && !weapons.isReloading));

  scoreEl.textContent = stats.score.toLocaleString('pt-BR');
  waveLabel.textContent = `ONDA ${Math.max(1, waveState.current)}`;
  enemiesLeft.textContent = `inimigos restantes: ${enemyManager.remaining}`;

  // mira dinâmica
  const gap = 3 + weapons.lastSpread * 850 + (player.speed > 1 ? player.speed * 0.9 : 0);
  crosshairEl.style.setProperty('--gap', gap + 'px');

  hitmarkerTimer -= 1 / 60;
  if (hitmarkerTimer <= 0) hitmarkerEl.classList.add('hidden');

  dmgFlash *= 0.9;
  dmgVignette.style.opacity = Math.min(0.9, dmgFlash).toFixed(3);

  // luneta
  const scoped = weapons.config.scope && weapons.adsT > 0.8;
  scopeOverlay.classList.toggle('hidden', !scoped);
  crosshairEl.style.opacity = scoped ? 0 : 1;
}

function drawMinimap() {
  const W = 200, S = 1; // 1 px por metro (mapa de 200m)
  mmCtx.clearRect(0, 0, W, W);
  mmCtx.fillStyle = 'rgba(14,16,22,0.92)';
  mmCtx.fillRect(0, 0, W, W);

  const cx = (x) => W / 2 + x * S;
  const cy = (z) => W / 2 + z * S;

  for (const r of world.minimap) {
    mmCtx.fillStyle = r.color;
    mmCtx.fillRect(cx(r.x - r.w / 2), cy(r.z - r.d / 2), r.w * S, r.d * S);
  }

  for (const e of enemyManager.enemies) {
    if (!e.alive) continue;
    mmCtx.fillStyle = e.alerted ? '#ff4646' : 'rgba(255,120,90,0.65)';
    mmCtx.beginPath();
    mmCtx.arc(cx(e.group.position.x), cy(e.group.position.z), 3.1, 0, Math.PI * 2);
    mmCtx.fill();
    mmCtx.strokeStyle = 'rgba(0,0,0,0.65)';
    mmCtx.stroke();
  }

  // jogador
  mmCtx.save();
  mmCtx.translate(cx(player.position.x), cy(player.position.z));
  mmCtx.rotate(Math.atan2(-Math.sin(player.yaw), -(-Math.cos(player.yaw))));
  mmCtx.fillStyle = '#7dff8a';
  mmCtx.beginPath();
  mmCtx.moveTo(0, -7);
  mmCtx.lineTo(5, 6);
  mmCtx.lineTo(-5, 6);
  mmCtx.closePath();
  mmCtx.fill();
  mmCtx.restore();

  // borda
  mmCtx.strokeStyle = 'rgba(255,179,71,0.35)';
  mmCtx.strokeRect(0.5, 0.5, W - 1, W - 1);
}

/* ============================== ondas ============================== */

const waveState = { current: 0, countdown: 6, active: false, intermission: true };

function startWave(n) {
  waveState.current = n;
  enemyManager.startWave(n);
  waveState.active = true;
  waveState.intermission = false;
  stats.waves = n - 1;
  banner(`ONDA ${n}`, 'INIMIGOS A CAMINHO — SEGURE A POSIÇÃO');
  audio.waveStart();
}

function updateWaves(dt) {
  if (!waveState.active) {
    waveState.countdown -= dt;
    if (waveState.countdown <= 0) {
      startWave(waveState.current + 1);
    } else {
      setAnnouncement(`PRÓXIMA ONDA EM ${Math.ceil(waveState.countdown)}S`);
    }
    return;
  }
  if (enemyManager.remaining === 0 && enemyManager.toSpawn === 0) {
    waveState.active = false;
    waveState.intermission = true;
    waveState.countdown = 9;
    stats.score += 250;
    stats.waves = waveState.current;
    banner('ÁREA LIMPA', `BÔNUS DE ONDA +250`, 2600);
    audio.waveClear();
  }
}

/* ============================== dano / morte ============================== */

function damagePlayer(amount, fromPos) {
  if (state !== 'playing') return;
  player.health -= amount;
  player.lastDamageAt = perfNow();
  dmgFlash = Math.min(0.85, dmgFlash + 0.28 + amount * 0.012);
  audio.hurt();
  if (player.health <= 0) {
    player.health = 0;
    gameOver();
  }
}

function onKill(headshot, enemy) {
  stats.kills++;
  if (headshot) stats.headshots++;
  const pts = headshot ? 250 : 100;
  stats.score += pts;
  addKillFeed(headshot);
  audio.kill();
  spawnParticles(enemy.group.position.clone().setY(1.4), 0xb3352a, 8, 2.6);
}

/* ============================== tiro (hitscan) ============================== */

function fireHitscan(spread) {
  stats.shotsFired++;
  const cfg = weapons.config;
  const origin = camera.position.clone();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  dir.x += (Math.random() * 2 - 1) * spread;
  dir.y += (Math.random() * 2 - 1) * spread;
  dir.z += (Math.random() * 2 - 1) * spread;
  dir.normalize();

  shotRaycaster.set(origin, dir);
  shotRaycaster.far = cfg.range;

  const targets = world.walls.concat(world.ground ? [world.ground] : []);
  const enemyMeshes = enemyManager.hitMeshes();
  const hits = shotRaycaster.intersectObjects(targets.concat(enemyMeshes), false);

  const muzzleModel = weapons.models[weapons.current].group;
  const muzzle = new THREE.Vector3(0, 0, weapons.models[weapons.current].muzzleZ);
  muzzleModel.localToWorld(muzzle);

  let end = origin.clone().addScaledVector(dir, cfg.range);
  if (hits.length > 0) {
    const h = hits[0];
    end = h.point.clone();
    const eRef = h.object.userData.enemyRef;
    if (eRef && !eRef.dead) {
      stats.shotsHit++;
      const part = h.object.userData.part;
      const res = eRef.damage(cfg.damage, part);
      showHitmarker(res.killed);
      if (res.killed) onKill(res.headshot, eRef);
      else audio.hitmarker();
      spawnParticles(h.point, 0x8f2d22, 5, 2.4);
    } else {
      spawnParticles(h.point, 0xd8c49a, 4, 2.2);
    }
  }
  spawnTracer(muzzle, end);
}

/* ============================== estados do jogo ============================== */

let state = 'menu';
const perfNow = () => performance.now() / 1000;

function setState(s) {
  state = s;
  menu.classList.toggle('hidden', s !== 'menu');
  pause.classList.toggle('hidden', s !== 'paused');
  gameover.classList.toggle('hidden', s !== 'gameover');
  hud.classList.toggle('hidden', !(s === 'playing' || s === 'paused'));
  if (s !== 'playing') {
    input.firing = false;
    input.ads = false;
    for (const k of Object.keys(input.keys)) input.keys[k] = false;
  }
}

function requestLock() {
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && typeof p.catch === 'function') {
      p.catch(() => setTimeout(() => { try { canvas.requestPointerLock(); } catch (_) {} }, 1300));
    }
  } catch (_) {
    try { canvas.requestPointerLock(); } catch (_) {
      setTimeout(() => { try { canvas.requestPointerLock(); } catch (_) {} }, 1300);
    }
  }
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) {
    if (state === 'menu' || state === 'paused') setState('playing');
  } else if (state === 'playing') {
    setState('paused');
  }
});

$('btnStart').addEventListener('click', () => {
  audio.init();
  audio.resume();
  if (state === 'menu' && waveState.current === 0) {
    banner('PREPARE-SE', 'A PRIMEIRA ONDA CHEGA EM 6S', 3000);
  }
  requestLock();
});
$('btnResume').addEventListener('click', () => {
  audio.resume();
  requestLock();
});
$('btnRestartPause').addEventListener('click', () => location.reload());
$('btnRestart').addEventListener('click', () => location.reload());

function gameOver() {
  setState('gameover');
  audio.death();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  $('statScore').textContent = stats.score.toLocaleString('pt-BR');
  $('statWaves').textContent = waveState.current;
  $('statKills').textContent = stats.kills;
  $('statHeadshots').textContent = stats.headshots;
  const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
  $('statAccuracy').textContent = acc + '%';
  $('statKpm').textContent = stats.kills;
}

// aviso para dispositivos touch
if ('ontouchstart' in window && !window.matchMedia('(pointer:fine)').matches) {
  $('touchWarning').classList.remove('hidden');
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ============================== movimento do jogador ============================== */

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

function updatePlayer(dt) {
  const k = input.keys;
  const adsFactor = weapons.adsT;

  _fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  _right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let mx = 0, mz = 0;
  if (k['KeyW'] || k['ArrowUp']) mz += 1;
  if (k['KeyS'] || k['ArrowDown']) mz -= 1;
  if (k['KeyD'] || k['ArrowRight']) mx += 1;
  if (k['KeyA'] || k['ArrowLeft']) mx -= 1;

  const moving = mx !== 0 || mz !== 0;
  const wantSprint = (k['ShiftLeft'] || k['ShiftRight']) && mz > 0 && adsFactor < 0.4;
  const sprinting = wantSprint && moving;
  const speed = 6.1 * (sprinting ? 1.62 : 1) * (1 - adsFactor * 0.42);

  const wish = new THREE.Vector3()
    .addScaledVector(_fwd, mz)
    .addScaledVector(_right, mx);
  if (wish.lengthSq() > 0) wish.normalize();

  const accel = player.onGround ? 46 : 12;
  player.velocity.x += (wish.x * speed - player.velocity.x) * Math.min(1, accel * dt);
  player.velocity.z += (wish.z * speed - player.velocity.z) * Math.min(1, accel * dt);

  if (!moving && player.onGround) {
    player.velocity.x *= Math.exp(-dt * 12);
    player.velocity.z *= Math.exp(-dt * 12);
  }

  // pulo / gravidade
  if ((k['Space']) && player.onGround) {
    player.velocity.y = 7.6;
    player.onGround = false;
  }
  player.velocity.y -= 22 * dt;

  resolveMovement(player.position, player.velocity, dt, player.radius, world.colliders, 91);

  player.position.y += player.velocity.y * dt;
  if (player.position.y <= 1.7) {
    player.position.y = 1.7;
    player.velocity.y = 0;
    player.onGround = true;
  }

  player.speed = Math.hypot(player.velocity.x, player.velocity.z);

  // câmera
  camera.position.copy(player.position);
  const bobSpeed = player.speed / 6.1;
  if (player.onGround && player.speed > 0.6) {
    player._bobT = (player._bobT || 0) + dt * (sprinting ? 11 : 8.2);
    camera.position.y += Math.sin(player._bobT) * 0.038 * bobSpeed * (1 - adsFactor * 0.8);
    camera.position.x += Math.cos(player._bobT * 0.5) * 0.017 * bobSpeed * (1 - adsFactor * 0.8);
  }

  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch + weapons.recoilPitch;

  // FOV
  const cfg = weapons.config;
  const baseFov = 75 + (sprinting ? 6 : 0);
  const targetFov = THREE.MathUtils.lerp(baseFov, cfg.adsFov, adsFactor);
  if (Math.abs(camera.fov - targetFov) > 0.02) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 12);
    camera.updateProjectionMatrix();
  }

  return { moving, sprinting };
}

/* ============================== passo de áudio (pisadas) ============================== */

let stepTimer = 0;
function updateFootsteps(dt, moving, sprinting) {
  if (!moving || !player.onGround) return;
  stepTimer -= dt;
  if (stepTimer <= 0) {
    stepTimer = sprinting ? 0.31 : 0.44;
    audio.footstep(0);
  }
}

/* ============================== regeneração ============================== */

function updateRegen(dt) {
  if (player.health <= 0 || player.health >= player.maxHealth) return;
  if (perfNow() - player.lastDamageAt > 5) {
    player.health = Math.min(player.maxHealth, player.health + 30 * dt);
  }
}

/* ============================== loop principal ============================== */

const clock = new THREE.Clock();

function updateGame(dt) {
  const { moving, sprinting } = updatePlayer(dt);

  // disparo
  const cfg = weapons.config;
  if (input.firing) {
    if (cfg.auto) {
      if (weapons.tryFire()) fireHitscan(weapons.lastSpread);
    } else if (!input.semiFired) {
      input.semiFired = true;
      if (weapons.tryFire()) fireHitscan(weapons.lastSpread);
    }
  }

  const spread = weapons.update(dt, {
    moving, sprinting, adsHeld: input.ads, onGround: player.onGround,
  });

  // inimigos
  enemyManager.update(dt, {
    playerPos: camera.position,
    playerSpeed: player.speed,
    colliders: world.colliders,
    walls: world.walls,
    raycaster: losRaycaster,
    damagePlayer,
    spawnPoints: world.spawnPoints,
    onEnemyShot: ({ from, to }) => {
      spawnTracer(from, to);
      audio.shot('enemy', panFrom(from));
    },
  });

  updateWaves(dt);
  updateEffects(dt);
  updateRegen(dt);
  updateFootsteps(dt, moving, sprinting);
  updateHUD();
  drawMinimap();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  if (state === 'playing') {
    updateGame(dt);
  } else {
    updateEffects(dt);
  }
  renderer.render(scene, camera);
}

setState('menu');
animate();
