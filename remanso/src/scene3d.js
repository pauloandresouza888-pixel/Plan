/* scene3d.js — o lago em 2,5D: mundo 3D low-poly visto por uma câmera fixa de perseguição */
import {
  TAU, clamp, lerp, mixHex, rgba, mulberry32, vgrad, rgrad, shade, circle, poly,
} from './util.js';
import {
  makeCam, updateBasis, project, screenToWater, frame, drawMesh, addQuad, flush, fogMix, toView,
} from './g3d.js';
import * as M from './models3d.js';
import { drawAngler } from './scene.js';
import { computeRodPose } from './sim.js';

/* ---------- câmera ---------- */
const CAM = {
  back: 6.6,      // atrás do barco
  side: 2.75,     // deslocada para o lado: o barco fica no terço esquerdo
  height: 2.55,
  pitch: 0.2,
  fov: 50,
};

function boatCam(stage, boat, opt) {
  const C = opt ? { ...CAM, ...opt } : CAM;
  const ch = Math.cos(boat.head), sh = Math.sin(boat.head);
  const cam = makeCam({
    W: stage.W, H: stage.H, fov: C.fov, pitch: C.pitch,
    fogColor: stage.fog, fogDist: stage.fogDist,
  });
  cam.x = boat.x + C.side * ch - C.back * sh;
  cam.z = boat.z - C.side * sh - C.back * ch;
  cam.y = C.height;
  cam.yaw = boat.head;
  cam.shiftX = -stage.W * 0.075;
  cam.shiftY = stage.H * 0.055;
  updateBasis(cam);
  return cam;
}

/* âncoras de tela que a simulação 2D usa (linha, boia, peixe) */
export function computeView(W, H) {
  const scale = clamp(Math.min(H / 440, W / 780) * 1.14, 0.62, 1.8);
  const stage = { W, H, scale, fog: '#9fb9c4', fogDist: 210 };
  const cam = boatCam(stage, { x: 0, z: 0, head: 0 });
  const feet = project(cam, 0.1, 0.62, 0.1) || { x: W * 0.26, y: H * 0.55 };
  const water = project(cam, 0, 0, 0) || { x: W * 0.3, y: H * 0.56 };
  return {
    W, H, scale, mode3d: true,
    waterY: Math.round(water.y),
    deckY: Math.round(feet.y),
    charX: Math.round(feet.x),
    horizonY: Math.round(H * 0.5 + Math.tan(CAM.pitch) * (H * 0.5) / Math.tan((CAM.fov * Math.PI) / 360) + H * 0.055),
    cam,
    fogDist: 210,
    fog: '#9fb9c4',
  };
}

/* ---------- mundo ---------- */
export function buildScenery(view) {
  const rng = mulberry32(9137);
  const islands = [
    { x: -15, z: -29, r: 11.5, h: 5.2, trees: 7, rocks: 3, hut: true, name: 'margem' },
    { x: -34, z: 52, r: 13, h: 5.4, trees: 5, rocks: 2, name: 'garças' },
    { x: 96, z: 78, r: 22, h: 8.0, trees: 8, rocks: 4, hut: true },
    { x: 74, z: -118, r: 18, h: 6.2, trees: 5, rocks: 2 },
    { x: -186, z: -74, r: 40, h: 12.5, trees: 12, rocks: 6 },
    { x: -128, z: 246, r: 30, h: 9.4, trees: 8, rocks: 3 },
    { x: 246, z: 208, r: 52, h: 15.2, trees: 14, rocks: 7, hut: true },
    { x: 12, z: 320, r: 24, h: 8.6, trees: 6, rocks: 2 },
    { x: -320, z: 40, r: 38, h: 11.8, trees: 10, rocks: 5 },
    { x: 330, z: -140, r: 46, h: 13.2, trees: 11, rocks: 5 },
    { x: 96, z: 168, r: 9, h: 4.0, trees: 2, rocks: 1 },
    { x: -12, z: 150, r: 7, h: 3.2, trees: 1, rocks: 1 },
  ];
  const peaks = [];
  for (let i = 0; i < 90; i++) {
    peaks.push({
      a: (i / 90) * TAU + rng() * 0.05,
      h: 26 + rng() * 52 + Math.sin(i * 0.7) * 12,
      w: 0.06 + rng() * 0.05,
    });
  }
  const nearPeaks = [];
  for (let i = 0; i < 120; i++) {
    nearPeaks.push({
      a: (i / 120) * TAU + rng() * 0.04,
      h: 8 + rng() * 18 + Math.sin(i * 0.9) * 5,
      w: 0.035 + rng() * 0.03,
    });
  }
  const stars = [];
  for (let i = 0; i < 220; i++) {
    stars.push({ a: rng() * TAU, e: 0.05 + rng() * 0.8, r: rng() * 1.5 + 0.6, ph: rng() * TAU });
  }
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    clouds.push({ a: rng() * TAU, e: 0.22 + rng() * 0.3, s: 0.6 + rng() * 0.9, puffs: 3 + ((rng() * 3) | 0) });
  }
  const reeds = [];
  for (let i = 0; i < 26; i++) {
    const isl = islands[(rng() * islands.length) | 0];
    const a = rng() * TAU;
    reeds.push({ x: isl.x + Math.cos(a) * (isl.r + 2 + rng() * 4), z: isl.z + Math.sin(a) * (isl.r + 2 + rng() * 4), s: 0.8 + rng() * 0.5, a: rng() * TAU, ph: rng() * 9 });
  }
  const lilies = [];
  for (let i = 0; i < 40; i++) {
    const isl = islands[(rng() * islands.length) | 0];
    const a = rng() * TAU;
    const rr = isl.r + 1 + rng() * 8;
    lilies.push({ x: isl.x + Math.cos(a) * rr, z: isl.z + Math.sin(a) * rr, s: 0.6 + rng() * 0.7, a: rng() * TAU });
  }
  return { islands, peaks, nearPeaks, stars, clouds, reeds, lilies, pier: { x: -6.2, z: 0 }, worldR: 900 };
}

/* ---------- helpers ---------- */
function polyPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function horizonOf(cam) {
  const p = project(cam, cam.x + cam.fx * 6000, 0, cam.z + cam.fz * 6000);
  return p ? p.y : cam.H * 0.5;
}

function drawSky(ctx, env, cam, horizon) {
  const { pal, W, H } = env;
  const g = ctx.createLinearGradient(0, 0, 0, horizon + 4);
  g.addColorStop(0, pal.skyTop);
  g.addColorStop(0.55, pal.skyMid);
  g.addColorStop(1, pal.skyLow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, horizon + 4);
  ctx.fillStyle = pal.fog;
  ctx.fillRect(0, horizon - 2, W, H - horizon + 2);
  return g;
}

function drawStars(ctx, env, cam, horizon) {
  const { pal, scenery, t } = env;
  if (pal.starA <= 0.02) return;
  ctx.save();
  for (const s of scenery.stars) {
    const x = cam.x + Math.sin(s.a) * 900;
    const z = cam.z + Math.cos(s.a) * 900;
    const p = project(cam, x, s.e * 620, z);
    if (!p || p.y > horizon - 4) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + s.ph);
    ctx.globalAlpha = pal.starA * tw * clamp(1 - s.e * 0.6, 0.2, 1);
    ctx.fillStyle = '#f6fbff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.r * clamp(420 / p.z, 0.5, 1.6), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawMoonSun(ctx, env, cam, horizon) {
  const { pal, hour, W, H } = env;
  const dayT = (hour - 6) / 12; // 0 nascer, 1 poente
  const sunAz = -1.15 + dayT * 2.2;
  const sunEl = 0.1 + Math.sin(clamp(dayT, 0, 1) * Math.PI) * 0.34;
  const px = cam.x + Math.sin(sunAz + cam.yaw) * 1200;
  const pz = cam.z + Math.cos(sunAz + cam.yaw) * 1200;
  const p = project(cam, px, sunEl * 900, pz);
  const moonAz = sunAz + Math.PI;
  const mp = project(cam, cam.x + Math.sin(moonAz + cam.yaw) * 1200, 420, cam.z + Math.cos(moonAz + cam.yaw) * 1200);
  if (pal.sunA > 0.02 && p && p.y < horizon + 40) {
    const r = 30 * clamp(900 / p.z, 0.5, 1.1);
    const g = rgrad(ctx, p.x, p.y, r * 7, [
      [0, rgba(pal.sunGlow, 0.55 * pal.sunA)], [0.35, rgba(pal.sunGlow, 0.18 * pal.sunA)], [1, rgba(pal.sunGlow, 0)],
    ]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(pal.sunColor, 0.95 * pal.sunA);
    circle(ctx, p.x, p.y, r);
    ctx.fill();
  }
  if (pal.moonA > 0.02 && mp && mp.y < horizon) {
    const r = 26 * clamp(900 / mp.z, 0.5, 1.3);
    ctx.save();
    ctx.globalAlpha = pal.moonA;
    ctx.fillStyle = rgba('#e9f1ff', 0.16);
    ctx.beginPath(); ctx.arc(mp.x, mp.y, r * 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f2f7ff';
    circle(ctx, mp.x, mp.y, r);
    ctx.fill();
    ctx.fillStyle = 'rgba(210,222,240,0.5)';
    circle(ctx, mp.x - r * 0.28, mp.y - r * 0.2, r * 0.22); ctx.fill();
    circle(ctx, mp.x + r * 0.24, mp.y + r * 0.3, r * 0.16); ctx.fill();
    ctx.restore();
  }
}

function drawClouds(ctx, env, cam, horizon) {
  const { pal, scenery, t, W } = env;
  if (pal.birdA <= 0 && pal.starA > 0.5) return;
  for (const c of scenery.clouds) {
    const a = c.a + t * 0.004;
    const p = project(cam, cam.x + Math.sin(a) * 620, 55 + c.e * 120, cam.z + Math.cos(a) * 620);
    if (!p || p.y > horizon - 6) continue;
    const s = c.s * clamp(600 / p.z, 0.4, 1.5);
    ctx.save();
    ctx.globalAlpha = 0.2 + pal.gradeA * 1.4;
    for (let i = 0; i < Math.min(2, c.puffs); i++) {
      const ox = (i - 0.5) * 34 * s;
      const oy = Math.sin(i * 2.1 + c.a) * 5 * s;
      const rr = (34 + ((i * 17) % 22)) * s;
      const g = rgrad(ctx, p.x + ox, p.y + oy, rr, [
        [0, rgba(pal.cloudTop, 0.9)], [0.55, rgba(pal.cloudBottom, 0.55)], [1, rgba(pal.cloudBottom, 0)],
      ], p.x + ox, p.y + oy);
      ctx.save();
      ctx.scale(1, 0.62);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc((p.x + ox) / 1, (p.y + oy) / 0.62, rr, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawMountains(ctx, env, cam, horizon) {
  const { pal, W } = env;
  const layers = [
    { R: 2200, base: 26, amp: [70, 26, 10], freq: [2.2, 5.1, 11.7], ph: 0.7, color: pal.mtFar, haze: 0.62 },
    { R: 1300, base: 15, amp: [42, 16, 7], freq: [3.1, 7.3, 13.2], ph: 2.1, color: pal.mtMid, haze: 0.4 },
    { R: 760, base: 9, amp: [22, 9, 4], freq: [4.4, 9.1, 17.3], ph: 4.3, color: pal.mtNear, haze: 0.2, trees: true },
  ];
  const H = env.H;
  for (const L of layers) {
    const pts = [];
    const span = Math.PI * 0.62;
    const N = 110;
    for (let i = 0; i <= N; i++) {
      const a = cam.yaw - span + (span * 2 * i) / N;
      const x = cam.x + Math.sin(a) * L.R;
      const z = cam.z + Math.cos(a) * L.R;
      let h = L.base;
      for (let k = 0; k < L.amp.length; k++) h += L.amp[k] * (0.5 + 0.5 * Math.sin(a * L.freq[k] + L.ph + k));
      const top = project(cam, x, h, z);
      if (top) pts.push(top);
    }
    if (pts.length < 4) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0].x - 30, horizon + 8);
    for (const p of pts) ctx.lineTo(p.x, Math.min(p.y, horizon + 8));
    ctx.lineTo(pts[pts.length - 1].x + 30, horizon + 8);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, horizon - 120, 0, horizon + 8);
    g.addColorStop(0, mixHex(L.color, pal.skyLow, L.haze));
    g.addColorStop(1, mixHex(L.color, pal.fog, L.haze * 0.75));
    ctx.fillStyle = g;
    ctx.fill();

    // faixa de mata no pé da serra
    if (L.trees) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const hh = 6 + 5 * Math.sin(i * 1.7) + 4 * Math.sin(i * 0.41);
        ctx.lineTo(p.x, Math.min(horizon - hh, p.y + 6));
      }
      ctx.lineTo(pts[pts.length - 1].x + 30, horizon + 6);
      ctx.lineTo(pts[0].x - 30, horizon + 6);
      ctx.closePath();
      ctx.fillStyle = mixHex(pal.treeDark, pal.fog, 0.35);
      ctx.fill();
    }
  }
}

/* ---------- água ---------- */
function waveH(x, z, t) {
  return Math.sin(x * 0.34 + t * 0.85) * 0.05 + Math.sin(z * 0.42 - t * 1.05) * 0.035 +
    Math.sin((x + z) * 0.9 + t * 1.7) * 0.016;
}

function waterColor(env, d, fres, camY) {
  const { pal } = env;
  const far = clamp(d / 150, 0, 1);
  let c = mixHex(pal.waterTop, pal.waterMid, far * 0.9);
  c = mixHex(c, pal.waterReflect, clamp(fres * 0.75, 0, 0.6));
  if (d < 14) c = mixHex(c, pal.waterShallow, 0.16 * (1 - d / 14));
  return c;
}

function drawWater(ctx, env, cam, fr, horizon) {
  const { pal, W, H, t } = env;
  const skip = (k) => Array.isArray(env.skip) && env.skip.includes(k);
  const small = W < 900 || H < 430;
  const SECT = small ? 18 : 24;
  const RINGS = small ? 15 : 19;
  const cx = cam.x, cz = cam.z;
  const radii = [];
  let r = 1.2;
  for (let i = 0; i < RINGS; i++) { radii.push(r); r *= 1.32; }
  const far = radii[RINGS - 1];

  // base: gradiente de tela (longe claro, perto fundo)
  const farY = project(cam, cx, 0, cz + far) ? project(cam, cx, 0, cz + far).y : horizon;
  const g2 = ctx.createLinearGradient(0, horizon - 1, 0, H);
  g2.addColorStop(0, mixHex(pal.waterMid, pal.fog, 0.55));
  g2.addColorStop(0.12, mixHex(pal.waterTop, pal.fog, 0.42));
  g2.addColorStop(0.3, pal.waterTop);
  g2.addColorStop(0.68, mixHex(pal.waterMid, pal.waterTop, 0.35));
  g2.addColorStop(1, mixHex(pal.waterDeep, pal.waterMid, 0.45));
  ctx.fillStyle = g2;
  ctx.fillRect(0, horizon - 1, W, H - horizon + 2);

  // grade de água
  for (let i = 0; i < RINGS - 1; i++) {
    const r0 = radii[i], r1 = radii[i + 1];
    const a0 = (i / RINGS) * 0.6;
    for (let j = 0; j < SECT; j++) {
      const a = (j / SECT) * TAU + a0;
      const b = ((j + 1) / SECT) * TAU + a0;
      const sx = Math.sin(a), sz = Math.cos(a), bx = Math.sin(b), bz = Math.cos(b);
      const p00 = [cx + sx * r0, waveH(cx + sx * r0, cz + sz * r0, t), cz + sz * r0];
      const p10 = [cx + bx * r0, waveH(cx + bx * r0, cz + bz * r0, t), cz + bz * r0];
      const p11 = [cx + bx * r1, waveH(cx + bx * r1, cz + bz * r1, t), cz + bz * r1];
      const p01 = [cx + sx * r1, waveH(cx + sx * r1, cz + sz * r1, t), cz + sz * r1];
      const dm = (r0 + r1) / 2;
      const wy = (p00[1] + p11[1]) * 0.5;
      // só o brilho da onda, bem discreto: a cor vem do gradiente de tela
      const light = clamp(0.5 + wy * 7, 0, 1);
      let col = mixHex(pal.waterMid, mixHex(pal.waterReflect, pal.skyLow, 0.3), light * 0.75);
      col = fogMix({ fog: pal.fog, fogDist: 150 }, col, dm * 1.2);
      addQuad(fr, p00, p10, p11, p01, col, dm > 30 ? 0.055 : 0.08);
    }
  }
  flushWater(ctx, fr);
  if (!skip('ripples')) drawRipples(ctx, env, cam, horizon);
  if (!skip('reflections')) drawReflections(ctx, env, cam, horizon);

  // feixes de luz atravessando a superfície
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.03 + 0.05 * (1 - pal.starA);
  for (let i = 0; i < 8; i++) {
    const x = W * (0.14 + i * 0.1) + Math.sin(t * 0.25 + i) * 22;
    const w = 30 + (i % 3) * 24;
    const gg = ctx.createLinearGradient(x, horizon, x + 60, H);
    gg.addColorStop(0, rgba(pal.waterShallow, 0));
    gg.addColorStop(0.35, rgba(pal.waterShallow, 0.6));
    gg.addColorStop(1, rgba(pal.waterShallow, 0));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.35, horizon + 6);
    ctx.lineTo(x + w * 0.35, horizon + 6);
    ctx.lineTo(x + w + 70, H);
    ctx.lineTo(x + 24, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // brilho do sol
  if (pal.sunA > 0.05) {
    const dayT = (env.hour - 6) / 12;
    const sx = W * 0.5 + cam.shiftX + (clamp(dayT, 0, 1) - 0.5) * W * 0.8;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gg = rgrad(ctx, sx, farY + 6, W * 0.24, [
      [0, rgba(pal.sunGlow, 0.26 * pal.sunA)], [0.45, rgba(pal.sunGlow, 0.09 * pal.sunA)], [1, rgba(pal.sunGlow, 0)],
    ], sx, farY + 6);
    ctx.fillStyle = gg;
    ctx.save();
    ctx.scale(1, 0.55);
    ctx.fillRect(0, 0, W * 2, (H - horizon) * 2.6);
    ctx.restore();
    ctx.restore();
  }

  return { farY, radii };
}

function flushWater(ctx, fr) {
  const list = fr.list;
  list.sort((a, b) => b.d - a.d);
  ctx.save();
  ctx.globalAlpha = 1;
  for (const p of list) {
    const pts = p.pts;
    ctx.globalAlpha = p.alpha;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let j = 2; j < pts.length; j += 2) ctx.lineTo(pts[j], pts[j + 1]);
    ctx.closePath();
    ctx.fillStyle = p.col;
    ctx.fill();
  }
  ctx.restore();
  fr.list.length = 0;
}

/* ---------- ilhas, pedras, juncos ---------- */
function drawIsland(ctx, fr, env, cam, isl, pal, t) {
  const L = Math.hypot(isl.x - cam.x, isl.z - cam.z);
  const gy = isl.h * 0.62;
  // água rasa em volta
  const wp = project(cam, isl.x, 0, isl.z);
  if (wp) {
    const rr = isl.r * wp.s;
    const g = rgrad(ctx, wp.x, wp.y, rr * 1.5, [
      [0.35, rgba(pal.waterShallow, 0.5)], [1, rgba(pal.waterShallow, 0)],
    ], wp.x, wp.y);
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(wp.x, wp.y, rr * 1.5, rr * 1.5 * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  const seed = (isl.x * 0.013 + isl.z * 0.007) % 6;
  drawMesh(fr, M.islandMesh(seed, isl.r, isl.h), { x: isl.x, y: 0, z: isl.z }, { color: pal.rock, tintSolid: true, tint: pal.rock, tintAmt: 0.35 });

  const trees = isl.trees || 0;
  for (let i = 0; i < trees; i++) {
    const a = seed + i * 2.399;
    const rr = isl.r * (0.12 + ((i * 37) % 10) / 20);
    const tx = isl.x + Math.cos(a) * rr;
    const tz = isl.z + Math.sin(a) * rr;
    const ty = isl.h * (1 - (rr / isl.r) * 0.55) - 0.35;
    const sc = 1.1 + ((i * 53) % 10) / 10;
    drawMesh(fr, M.pineMesh((i % 3) * 0.3), { x: tx, y: ty, z: tz, ry: a, s: sc }, { color: pal.treeDark, tintSolid: true, tint: pal.treeDark, tintAmt: 0.35 });
  }
  for (let i = 0; i < (isl.rocks || 0); i++) {
    const a = seed * 1.7 + i * 2.1;
    const rr = isl.r * (0.55 + (i % 3) * 0.14);
    drawMesh(fr, M.rockMesh(i * 0.7), {
      x: isl.x + Math.cos(a) * rr, y: isl.h * 0.35, z: isl.z + Math.sin(a) * rr, ry: a, s: 0.35 + (i % 2) * 0.16,
    }, { color: pal.rock });
  }
  if (isl.hut) {
    drawMesh(fr, M.hutMesh(), { x: isl.x + 2, y: isl.h * 0.92, z: isl.z - 1, ry: 0.6, s: 0.6 }, { color: '#8b6b4b' });
  }
}

/* ---------- barco ---------- */
const boatModel = M.boatMesh({});
const boatInside = M.boatInsideMesh(boatModel.secs);
const anglerModel = M.anglerMesh({});

function drawBoat(ctx, fr, env, cam, boat, pal) {
  const ch = Math.cos(boat.head), sh = Math.sin(boat.head);
  const bob = Math.sin(env.t * 1.1) * 0.025 + Math.sin(env.t * 0.7 + 1) * 0.018;
  const roll = Math.sin(env.t * 0.9) * 0.016 + (boat.roll || 0) * 0.4;
  const pitch = (boat.pitch || 0) * 0.3;
  const xf = { x: boat.x, y: bob, z: boat.z, ry: boat.head, rz: roll, rx: pitch };
  const toWorld = (lx, lz) => ({
    x: boat.x + lx * ch + lz * sh,
    z: boat.z - lx * sh + lz * ch,
  });

  const sp = project(cam, boat.x, 0.01, boat.z);
  if (sp) {
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#062430';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 3, 104 * (sp.s / 170), 24 * (sp.s / 170), 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const wl = project(cam, boat.x, 0, boat.z);
  const wlY = wl ? wl.y : cam.H * 0.6;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, cam.W, wlY + 2);
  ctx.clip();
  const dbg = env.debugColors;
  drawMesh(fr, boatModel.mesh, xf, dbg ? { color: '#d02020' } : { color: '#b9834c', tintSolid: true });
  if (!env.noInside) drawMesh(fr, boatInside, xf, dbg ? { color: '#20c040' } : { color: '#c9a374', tintSolid: true });

  // banco
  const bw = toWorld(0, 0.5);
  drawMesh(fr, M.box(1.08, 0.07, 0.26, 0), { x: bw.x, y: bob + 0.1, z: bw.z, ry: boat.head }, { color: '#d9b485' });
  // remo encostado na borda
  const ow = toWorld(0.5, 0.1);
  drawMesh(fr, M.box(0.07, 0.05, 1.9, 0), { x: ow.x, y: bob + 0.26, z: ow.z, ry: boat.head + 0.05 }, { color: '#c49a6c' });
  // caixote na proa
  const cw = toWorld(0.02, 1.05);
  drawMesh(fr, M.box(0.34, 0.26, 0.34, 0), { x: cw.x, y: bob + 0.16, z: cw.z, ry: boat.head + 0.3 }, { color: '#a9764a' });

  // pescador (desenhado em 2D, ancorado no banco de popa)
  const ap = toWorld(0, -0.5);

  ctx.restore();
  // espuma na linha d'água
  if (wl) {
    const s2 = clamp(wl.s / 170, 0.35, 1.6);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = 'rgba(240,255,250,0.8)';
    ctx.lineWidth = 1.8 * s2;
    ctx.beginPath();
    ctx.ellipse(wl.x, wlY, 92 * s2, 17 * s2, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // lanterna na proa
  const lp = toWorld(0, 1.5);
  const lpp = project(cam, lp.x, bob + 0.62, lp.z);
  if (env.lantern && lpp) {
    const r = 8 * clamp(170 / lpp.z, 0.6, 2.2);
    const g = rgrad(ctx, lpp.x, lpp.y, r * 5, [
      [0, 'rgba(255,214,140,0.55)'], [0.4, 'rgba(255,190,110,0.15)'], [1, 'rgba(255,190,110,0)'],
    ]);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lpp.x, lpp.y, r * 5, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffe2a8';
    circle(ctx, lpp.x, lpp.y, r * 0.45); ctx.fill();
  }
  return { ax: ap.x, az: ap.z, ay: bob - 0.22 };
}

/* ---------- peixes ---------- */
function drawFish3D(ctx, fr, env, cam, fish, pal) {
  const depth = fish.depth || 1.2;
  const len = fish.len || 0.9;
  const bend = fish.bend || 0;
  const jumpY = fish.jump ? Math.sin(Math.PI * fish.jump) * 0.85 : 0;
  drawMesh(fr, fish.mesh, {
    x: fish.x, y: -depth + jumpY + Math.sin(env.t * 1.3 + fish.ph) * 0.06, z: fish.z, ry: fish.head, s: len,
  }, {
    color: fish.color,
    warp: (p) => {
      const z = p[2] - fish.z;
      p[0] += Math.sin(env.t * 7 * fish.speed + fish.ph + z * 3.2) * 0.14 * (0.5 - z) * len * (bend + 0.5);
      return p;
    },
  });
}

/* ---------- pescador em 2D sobre o barco 3D ---------- */
function drawAnglerSprite(ctx, env, cam, boat, ang, pal) {
  const feet = project(cam, ang.ax, ang.ay, ang.az);
  const head = project(cam, ang.ax, ang.ay + 1.05, ang.az);
  if (!feet || !head) return null;
  const hpx = Math.abs(feet.y - head.y) * 1.16;
  const s = clamp(hpx / 78, 0.5, 2.2);
  const view = {
    W: env.W, H: env.H, scale: s, charX: feet.x, deckY: feet.y,
    waterY: env.waterY, cam,
  };
  const sim = env.sim;
  const ghost = {
    ...sim,
    G: { ...sim.G, equipped: { ...sim.G.equipped, spot: 'boat' } },
  };
  drawAngler(ctx, { ...env, view, sim: ghost });
  return view;
}

/* ---------- vara e linha ---------- */
function drawFishingLine(ctx, env, cam, boat, ang, pal, view) {
  const sim = env.sim;
  const st = sim.state;
  const showRod = st !== 'idle' || sim.holding;
  const pose = computeRodPose(sim, view);
  const s = view.scale;
  const hand = pose.hand;
  const tip = pose.tip;

  // vara
  if (showRod) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(58,34,16,0.55)';
    ctx.lineWidth = Math.max(2.4, 5 * s);
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.quadraticCurveTo(pose.ctrl.x, pose.ctrl.y, tip.x, tip.y);
    ctx.stroke();
    ctx.strokeStyle = '#cf9358';
    ctx.lineWidth = Math.max(1.4, 2.8 * s);
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.quadraticCurveTo(pose.ctrl.x, pose.ctrl.y, tip.x, tip.y);
    ctx.stroke();
    // cabo e molinete
    ctx.strokeStyle = '#6b4a33';
    ctx.lineWidth = 5.4 * s;
    ctx.beginPath();
    ctx.moveTo(hand.x - 8 * s, hand.y + 7 * s);
    ctx.lineTo(hand.x + 3 * s, hand.y - 2 * s);
    ctx.stroke();
    ctx.fillStyle = '#93a1a6';
    circle(ctx, hand.x + 2.6 * s, hand.y + 5.4 * s, 3.4 * s);
    ctx.fill();
    ctx.restore();
  }

  // boia
  const bob = sim.bobber;
  if (!bob || st === 'idle' || st === 'caught') return;
  const w = screenToWater(cam, bob.x, env.waterY);
  if (!w) return;
  const p = project(cam, w.x, 0.03, w.z);
  if (!p) return;
  // linha
  if (tip) {
    ctx.save();
    ctx.strokeStyle = rgba('#f2fbff', st === 'fight' ? 0.72 : 0.45);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    const mx = (tip.x + p.x) / 2;
    const my = (tip.y + p.y) / 2 + (st === 'fight' ? 2 : 26);
    ctx.quadraticCurveTo(mx, my, p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }
  // boia: branca e vermelha
  const r = clamp(5.5 * (p.s / 140), 2.2, 7);
  ctx.save();
  ctx.fillStyle = rgba('#062431', 0.25);
  ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.5, r * 1.7, r * 0.6, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f6f1e6';
  circle(ctx, p.x, p.y, r); ctx.fill();
  ctx.fillStyle = '#d9534a';
  ctx.beginPath(); ctx.arc(p.x, p.y, r, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = rgba('#20343c', 0.5); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
  ctx.restore();
  return { x: p.x, y: p.y };
}

/* ---------- montagem ---------- */
export function drawWorld(ctx, env) {
  const { W, H, pal, sim, scenery, t } = env;
  const boat = env.boat || { x: 0, z: 0, head: 0, roll: 0 };
  const stage = { W, H, fog: pal.fog, fogDist: 200 };
  const cam = boatCam(stage, boat, env.camOpts);
  cam.fogColor = pal.fog;
  cam.fogDist = 200;
  const horizon = horizonOf(cam);
  if (env.debug) env.debug.horizon = horizon;

  const skip = (k) => Array.isArray(env.skip) && env.skip.includes(k);
  drawSky(ctx, env, cam, horizon);
  if (!skip('stars')) drawStars(ctx, env, cam, horizon);
  if (!skip('sun')) drawMoonSun(ctx, env, cam, horizon);
  if (!skip('clouds')) drawClouds(ctx, env, cam, horizon);
  if (!skip('mountains')) drawMountains(ctx, env, cam, horizon);

  if (skip('rest')) { return; }
  const frWater = frame(cam);
  const frTop = frame(cam);
  drawWater(ctx, env, cam, frWater, horizon);

  // peixes: aparecem através da superfície
  const frFish = frame(cam);
  if (env.fish3d) {
    for (const f of env.fish3d) {
      if (Math.hypot(f.x - cam.x, f.z - cam.z) > 80) continue;
      drawFish3D(ctx, frFish, env, cam, f, pal);
    }
  }
  ctx.save();
  ctx.globalAlpha = 0.62;
  flush(ctx, frFish);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = pal.waterMid;
  ctx.fillRect(0, horizon, W, H - horizon);
  ctx.restore();
  drawSurfaceLife(ctx, env, cam, pal);

  // ilhas, píer, juncos
  for (const isl of (skip('islands') ? [] : scenery.islands)) {
    const d = Math.hypot(isl.x - cam.x, isl.z - cam.z);
    if (d > 760) continue;
    drawIsland(ctx, frTop, env, cam, isl, pal, t);
  }
  drawPier(ctx, frTop, env, cam, scenery, pal);
  for (const r of scenery.reeds) {
    if (Math.hypot(r.x - cam.x, r.z - cam.z) > 160) continue;
    drawMesh(frTop, M.reedMesh(r.ph), { x: r.x, y: 0, z: r.z, ry: r.a, s: r.s }, { color: '#7a9b5e', tintSolid: true });
  }
  for (const l of scenery.lilies) {
    if (Math.hypot(l.x - cam.x, l.z - cam.z) > 90) continue;
    drawMesh(frTop, M.lilyMesh(), { x: l.x, y: 0.03, z: l.z, ry: l.a, s: l.s }, { color: '#468454', tintSolid: true });
  }

  const ang = drawBoat(ctx, frTop, env, cam, boat, pal);
  flush(ctx, frTop);

  const spriteView = drawAnglerSprite(ctx, env, cam, boat, ang, pal);
  if (spriteView) drawFishingLine(ctx, env, cam, boat, ang, pal, spriteView);
  drawWake(ctx, env, cam, boat);
  if (env.fx && sim) env.fx.draw?.(ctx, env);
  drawFireflies(ctx, env, cam, horizon);

  const vg = skip('vignette') ? null : rgrad(ctx, W / 2, H * 0.52, Math.max(W, H) * 0.78, [
    [0.55, 'rgba(0,0,0,0)'], [1, rgba('#06131c', 0.3 + pal.gradeA)],
  ]);
  if (vg) { ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); }
  if (pal.gradeA > 0.02 && !skip('grade')) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = pal.gradeA * 1.4;
    ctx.fillStyle = pal.grade;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

function drawPier(ctx, fr, env, cam, scenery, pal) {
  const p = scenery.pier;
  for (let i = 0; i < 13; i++) {
    const z = p.z + 4 - i * 2.0;
    drawMesh(fr, M.box(2.6, 0.13, 1.8, 0), { x: p.x, y: 0.58, z }, { color: i % 2 ? '#9c7748' : '#a8834f' });
    if (i % 3 === 0) {
      for (let s = -1; s <= 1; s += 2) {
        drawMesh(fr, M.cylinder(5, 0.1, 0.09, 2.4, -1.7), { x: p.x + s * 1.1, y: 0.58, z }, { color: '#6f5336' });
      }
    }
  }

}

function drawWake(ctx, env, cam, boat) {
  const p = project(cam, boat.x, 0.01, boat.z);
  if (!p) return;
  const s = clamp(p.s / 140, 0.4, 2);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = rgba('#eafff8', 0.55);
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 96 * s, 22 * s, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawFireflies(ctx, env, cam, horizon) {
  const { pal, t, W, H } = env;
  if (pal.fireflyA <= 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399 + t * 0.07;
    const rr = 8 + ((i * 31) % 26);
    const x = W * 0.42 + Math.sin(a) * W * 0.34;
    const y = horizon + 26 + Math.sin(t * 0.5 + i * 1.7) * 16 + (i % 5) * 14;
    if (y > H - 10) continue;
    const al = (0.25 + 0.55 * Math.abs(Math.sin(t * 1.4 + i * 1.3))) * pal.fireflyA;
    ctx.fillStyle = rgba('#ffe38a', al * 0.35);
    circle(ctx, x, y, 2.6); ctx.fill();
    ctx.fillStyle = rgba('#fff3bd', al * 0.9);
    circle(ctx, x, y, 1.0); ctx.fill();
  }
  ctx.restore();
}

/* ---------- textura fina da água ---------- */
function drawRipples(ctx, env, cam, horizon) {
  const { pal, W, H, t } = env;
  const n = W < 900 ? 54 : 90;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const seed = i * 12.9898;
    const depthT = ((Math.sin(seed) * 0.5 + 0.5) ** 1.7);
    const y = horizon + 6 + depthT * (H - horizon);
    const scale = 0.25 + depthT * 1.9;
    const x = ((Math.sin(seed * 1.7) * 0.5 + 0.5) * (W + 200) - 100 + Math.sin(t * 0.4 + i) * 14 * scale);
    const w = (14 + ((i * 37) % 40)) * scale;
    const a = (0.05 + depthT * 0.12) * (0.6 + 0.4 * Math.sin(t * 1.3 + i * 2.1));
    ctx.strokeStyle = rgba(mixHex(pal.waterReflect, pal.skyLow, 0.35), a);
    ctx.lineWidth = Math.max(0.7, 1.4 * scale);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x, y - 1.6 * scale, x + w / 2, y);
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- reflexo das ilhas ---------- */
function drawReflections(ctx, env, cam, horizon) {
  const { pal, scenery } = env;
  const fr = frame(cam);
  for (const isl of scenery.islands) {
    const d = Math.hypot(isl.x - cam.x, isl.z - cam.z);
    if (d > 420) continue;
    const seed = (isl.x * 0.013 + isl.z * 0.007) % 6;
    drawMesh(fr, M.islandMesh(seed, isl.r, isl.h), {
      x: isl.x, y: 0, z: isl.z, sy: -1,
    }, {
      color: mixHex(pal.rock, pal.waterTop, 0.5), alpha: 1, cull: false,
      warp: (p) => { p[1] += Math.sin(p[2] * 0.5 + env.t * 2.2) * 0.18; return p; },
    });
  }
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.rect(0, horizon, env.W, env.H - horizon);
  ctx.clip();
  flush(ctx, fr);
  ctx.restore();
}

/* ---------- superfície viva: ondas dos peixes e brilho do cardume ---------- */
function drawSurfaceLife(ctx, env, cam, pal) {
  const list = env.fish3d || [];
  ctx.save();
  // cardumes: mancha clara na água
  for (const s of (env.schools || [])) {
    const p = project(cam, s.x, 0.01, s.z);
    if (!p) continue;
    const r = s.r * p.s;
    if (r < 3) continue;
    const g = rgrad(ctx, p.x, p.y, r, [
      [0, rgba(pal.waterShallow, 0.16)], [0.6, rgba(pal.waterShallow, 0.07)], [1, rgba(pal.waterShallow, 0)],
    ], p.x, p.y);
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r, r * 0.38, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // anéis dos peixes que subiram
  for (const f of list) {
    if (!f.ring || f.ring <= 0) continue;
    const p = project(cam, f.x, 0.02, f.z);
    if (!p) continue;
    const t = 1 - f.ring;
    const rad = (0.45 + t * 2.6) * p.s;
    ctx.globalAlpha = f.ring * 0.42;
    ctx.strokeStyle = 'rgba(240,255,250,0.85)';
    ctx.lineWidth = Math.max(0.8, 1.6 * (p.s / 160));
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rad, rad * 0.36, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
