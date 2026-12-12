import * as THREE from 'three';

/* ---------------- texturas procedurais (sem assets externos) ---------------- */

function makeTexture(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function speckle(ctx, w, h, count, colors, sizeMin, sizeMax) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = sizeMin + Math.random() * (sizeMax - sizeMin);
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function sandTexture() {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a9865c';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 2600, ['#b8936a', '#96744c', '#c09a70', '#8a6a45'], 1, 4);
    // manchas suaves
    for (let i = 0; i < 26; i++) {
      const g = ctx.createRadialGradient(
        Math.random() * w, Math.random() * h, 2,
        Math.random() * w, Math.random() * h, 24 + Math.random() * 42
      );
      g.addColorStop(0, 'rgba(120,95,62,0.16)');
      g.addColorStop(1, 'rgba(120,95,62,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }, 22, 22);
}

function concreteTexture(base = '#7d7870') {
  return makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 1900, ['#8a857c', '#6e6962', '#928d84', '#615c55'], 1, 5);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(40,38,34,0.12)';
      ctx.fillRect(Math.random() * w, 0, 1 + Math.random() * 3, h);
    }
  }, 3, 2);
}

function crateTexture() {
  return makeTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7a5a36';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? '#8a6840' : '#6c4e2e';
      ctx.fillRect(0, y, w, 14);
      ctx.fillStyle = 'rgba(30,20,10,0.35)';
      ctx.fillRect(0, y + 14, w, 2);
    }
    speckle(ctx, w, h, 500, ['#5c4226', '#96744c'], 1, 3);
  }, 1, 1);
}

function metalTexture(base = '#4d5a48') {
  return makeTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 10) {
      ctx.fillStyle = x % 20 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, 0, 5, h);
    }
    speckle(ctx, w, h, 320, ['rgba(255,255,255,0.06)', 'rgba(20,15,10,0.18)'], 1, 4);
  }, 2, 1);
}

/* ------------------------------- construção -------------------------------- */

export function buildMap(scene) {
  const colliders = [];   // AABBs { minX, maxX, minZ, maxZ }
  const walls = [];       // meshes para raycast (balas / linha de visão)
  const minimap = [];     // retângulos para o minimapa
  const spawnPoints = [];

  const sand = sandTexture();
  const concrete = concreteTexture();
  const concreteDark = concreteTexture('#5f5a52');
  const crateTex = crateTexture();
  const greenMetal = metalTexture('#46523c');
  const redMetal = metalTexture('#6e4034');
  const blueMetal = metalTexture('#3c4658');

  // ---- chão
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({ map: sand, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- céu (textura em degradê)
  const skyTex = makeTexture(2, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1c1230');
    g.addColorStop(0.42, '#4a2a4e');
    g.addColorStop(0.72, '#c96b45');
    g.addColorStop(1, '#f2a15c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, 1, 1);
  skyTex.wrapS = skyTex.wrapT = THREE.ClampToEdgeWrapping;
  scene.background = skyTex;

  const addBox = (x, y, z, w, h, d, material, opts = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (opts.collide !== false) {
      colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minZ: z - d / 2, maxZ: z + d / 2,
      });
      walls.push(mesh);
    } else if (opts.raycast !== false) {
      walls.push(mesh);
    }
    if (opts.mapColor) {
      minimap.push({ x, z, w, d, color: opts.mapColor });
    }
    return mesh;
  };

  const wallMat = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.95 });
  const darkWallMat = new THREE.MeshStandardMaterial({ map: concreteDark, roughness: 0.95 });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.9 });
  const greenMat = new THREE.MeshStandardMaterial({ map: greenMetal, roughness: 0.65, metalness: 0.35 });
  const redMat = new THREE.MeshStandardMaterial({ map: redMetal, roughness: 0.65, metalness: 0.35 });
  const blueMat = new THREE.MeshStandardMaterial({ map: blueMetal, roughness: 0.65, metalness: 0.35 });

  const mapGray = 'rgba(190,185,175,0.85)';
  const mapGreen = 'rgba(110,130,95,0.9)';
  const mapRed = 'rgba(150,90,75,0.9)';

  // ---- muralha externa (arena 190x190)
  const P = 95;
  addBox(0, 0, -P, 192, 7, 2, darkWallMat, { mapColor: mapGray });
  addBox(0, 0, P, 192, 7, 2, darkWallMat, { mapColor: mapGray });
  addBox(-P, 0, 0, 2, 7, 192, darkWallMat, { mapColor: mapGray });
  addBox(P, 0, 0, 2, 7, 192, darkWallMat, { mapColor: mapGray });

  // ---- edifício central (QUARTEL) — paredes com portas
  // eixos: caixa externa 26 x 18 em (0, -18)
  const HQ = { x: 0, z: -18, w: 26, d: 18 };
  // parede norte (com porta no meio)
  addBox(HQ.x - 9, 0, HQ.z - HQ.d / 2, 8, 5, 1, wallMat, { mapColor: mapGray });
  addBox(HQ.x + 9, 0, HQ.z - HQ.d / 2, 8, 5, 1, wallMat, { mapColor: mapGray });
  // parede sul (com porta)
  addBox(HQ.x - 9, 0, HQ.z + HQ.d / 2, 8, 5, 1, wallMat, { mapColor: mapGray });
  addBox(HQ.x + 9, 0, HQ.z + HQ.d / 2, 8, 5, 1, wallMat, { mapColor: mapGray });
  // paredes leste/oeste
  addBox(HQ.x - HQ.w / 2, 0, HQ.z, 1, 5, HQ.d, wallMat, { mapColor: mapGray });
  addBox(HQ.x + HQ.w / 2, 0, HQ.z, 1, 5, HQ.d, wallMat, { mapColor: mapGray });
  // teto (só raycast — balas não atravessam)
  addBox(HQ.x, 5, HQ.z, HQ.w, 0.5, HQ.d, darkWallMat, { collide: false, cast: true, raycast: true });
  // parede interna divisória
  addBox(HQ.x, 0, HQ.z - 3, 0.8, 4.2, 11, wallMat, { mapColor: 'rgba(160,155,145,0.7)' });

  // ---- galpão (WAREHOUSE) em (-48, 26)
  const WH = { x: -48, z: 26, w: 24, d: 15 };
  addBox(WH.x - WH.w / 2, 0, WH.z, 1, 6, WH.d, wallMat, { mapColor: mapGray });
  addBox(WH.x + WH.w / 2, 0, WH.z, 1, 6, WH.d, wallMat, { mapColor: mapGray });
  addBox(WH.x, 0, WH.z - WH.d / 2, WH.w, 6, 1, wallMat, { mapColor: mapGray });
  // sul aberto (portão)
  addBox(WH.x - 9, 0, WH.z + WH.d / 2, 6, 6, 1, wallMat, { mapColor: mapGray });
  addBox(WH.x + 9, 0, WH.z + WH.d / 2, 6, 6, 1, wallMat, { mapColor: mapGray });
  addBox(WH.x, 6, WH.z, WH.w, 0.5, WH.d, darkWallMat, { collide: false, raycast: true });

  // ---- bunker (BUNKER) em (48, -40)
  const BK = { x: 48, z: -40, w: 14, d: 12 };
  addBox(BK.x - BK.w / 2, 0, BK.z, 1, 3.6, BK.d, darkWallMat, { mapColor: mapGray });
  addBox(BK.x + BK.w / 2, 0, BK.z, 1, 3.6, BK.d, darkWallMat, { mapColor: mapGray });
  addBox(BK.x, 0, BK.z + BK.d / 2, BK.w, 3.6, 1, darkWallMat, { mapColor: mapGray });
  addBox(BK.x - 5, 0, BK.z - BK.d / 2, 4, 3.6, 1, darkWallMat, { mapColor: mapGray });
  addBox(BK.x + 5, 0, BK.z - BK.d / 2, 4, 3.6, 1, darkWallMat, { mapColor: mapGray });
  addBox(BK.x, 3.6, BK.z, BK.w, 0.4, BK.d, darkWallMat, { collide: false, raycast: true });

  // ---- torres de vigia nos cantos
  const tower = (x, z) => {
    addBox(x, 0, z, 2.2, 11, 2.2, darkWallMat, { mapColor: mapGray });
    addBox(x, 11, z, 6.5, 0.5, 6.5, darkWallMat, { collide: false, raycast: true });
    addBox(x, 11.5, z - 2.9, 6.5, 1.1, 0.5, darkWallMat, { collide: false, raycast: true });
    addBox(x, 11.5, z + 2.9, 6.5, 1.1, 0.5, darkWallMat, { collide: false, raycast: true });
  };
  tower(-62, -58);
  tower(62, 58);
  tower(62, -58);
  tower(-62, 58);

  // ---- containers espalhados
  const container = (x, z, rot, mat, color) => {
    // sempre alinhados ao eixo; rot alterna dimensões
    const w = rot ? 2.6 : 7, d = rot ? 7 : 2.6;
    addBox(x, 0, z, w, 2.8, d, mat, { mapColor: color });
  };
  container(-20, 8, 0, greenMat, mapGreen);
  container(-14, 12, 1, redMat, mapRed);
  container(28, 18, 0, blueMat, mapGreen);
  container(33, 24, 1, greenMat, mapGreen);
  container(-30, -34, 1, redMat, mapRed);
  container(18, -52, 0, greenMat, mapGreen);
  container(-58, -12, 0, blueMat, mapGreen);
  container(64, 8, 1, redMat, mapRed);
  container(-32, 52, 0, greenMat, mapGreen);
  container(4, 44, 1, blueMat, mapGreen);

  // ---- caixotes (cobertura)
  const crate = (x, z, s = 1.7, stack = 1) => {
    for (let i = 0; i < stack; i++) {
      addBox(x, i * s, z, s, s, s, crateMat, {
        mapColor: 'rgba(170,130,85,0.9)',
        collide: i === 0,
      });
    }
  };
  crate(-8, 6); crate(-6.2, 6); crate(-7, 7.9);
  crate(12, -8, 1.7, 2); crate(14, -8);
  crate(-26, 2); crate(-24.2, 2, 1.7, 2);
  crate(40, -16); crate(41.9, -16); crate(41, -14.2);
  crate(-44, 42, 1.7, 2); crate(-42.1, 42);
  crate(24, 38); crate(25.8, 38); crate(24.9, 39.8);
  crate(-16, -46, 1.7, 2); crate(-14.2, -46);
  crate(56, 30); crate(57.8, 30, 1.7, 2);
  crate(-60, 12); crate(-58.2, 12);

  // ---- barris
  const barrel = (x, z) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 1.25, 14),
      Math.random() > 0.5 ? redMat : blueMat
    );
    mesh.position.set(x, 0.625, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    colliders.push({ minX: x - 0.55, maxX: x + 0.55, minZ: z - 0.55, maxZ: z + 0.55 });
    walls.push(mesh);
  };
  [[-10, -2], [-9, -3.2], [8, 4], [9.1, 4.8], [-36, 18], [30, -28], [31.3, -27],
   [-52, -40], [46, 20], [47.2, 21], [0, 22], [1, 23.1], [-22, -18], [70, -20]]
    .forEach(([x, z]) => barrel(x, z));

  // ---- muros de sacos de areia
  const sandbag = (x, z, w, d) => {
    addBox(x, 0, z, w, 1.15, d, new THREE.MeshStandardMaterial({
      color: 0x8d7c5e, roughness: 1,
    }), { mapColor: 'rgba(150,130,95,0.8)' });
  };
  sandbag(-4, 12, 9, 1.1);
  sandbag(20, -2, 1.1, 9);
  sandbag(-24, -22, 8, 1.1);
  sandbag(38, 4, 1.1, 7);
  sandbag(-52, 58, 9, 1.1);
  sandbag(10, 58, 1.1, 8);
  sandbag(-70, -26, 1.1, 8);
  sandbag(70, 38, 8, 1.1);

  // ---- postes de luz
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.7, metalness: 0.4 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffcf8f, emissive: 0xffb35c, emissiveIntensity: 2.2, roughness: 0.4,
  });
  const lamp = (x, z) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6, 8), lampMat);
    pole.position.set(x, 3, z);
    pole.castShadow = true;
    scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.6), glowMat);
    head.position.set(x, 6.1, z);
    scene.add(head);
    const light = new THREE.PointLight(0xffb35c, 28, 30, 2);
    light.position.set(x, 5.8, z);
    scene.add(light);
    colliders.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25 });
  };
  lamp(-12, 30);
  lamp(26, -34);
  lamp(-40, -8);
  lamp(52, 44);

  // ---- pedaços de concreto / ruínas
  const rubble = (x, z, w, h, d) => addBox(x, 0, z, w, h, d, darkWallMat, { mapColor: mapGray });
  rubble(-18, -30, 6, 1.6, 2);
  rubble(22, 26, 2, 1.2, 6);
  rubble(-40, 8, 4, 1.4, 4);
  rubble(60, -8, 3, 1.8, 3);
  rubble(-64, -44, 5, 1.3, 2);

  // ---- spawn points dos inimigos (borda + entre edifícios)
  const sp = [
    [-80, -80], [80, -80], [-80, 80], [80, 80],
    [-80, 0], [80, 0], [0, -80], [0, 80],
    [-40, -60], [40, 60], [-60, 36], [60, -30],
    [-30, 70], [34, -68], [-70, -20], [70, 22],
  ];
  for (const [x, z] of sp) spawnPoints.push(new THREE.Vector3(x, 0, z));

  return { colliders, walls, minimap, spawnPoints, ground };
}

/* --------------------------- utilidades de colisão --------------------------- */

export function aabbBlocked(x, z, radius, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (x > c.minX - radius && x < c.maxX + radius &&
        z > c.minZ - radius && z < c.maxZ + radius) {
      return true;
    }
  }
  return false;
}

export function resolveMovement(pos, vel, dt, radius, colliders, bounds = 92) {
  // eixo X
  let nx = pos.x + vel.x * dt;
  nx = Math.max(-bounds, Math.min(bounds, nx));
  if (!aabbBlocked(nx, pos.z, radius, colliders)) {
    pos.x = nx;
  } else {
    vel.x = 0;
  }
  // eixo Z
  let nz = pos.z + vel.z * dt;
  nz = Math.max(-bounds, Math.min(bounds, nz));
  if (!aabbBlocked(pos.x, nz, radius, colliders)) {
    pos.z = nz;
  } else {
    vel.z = 0;
  }
}
