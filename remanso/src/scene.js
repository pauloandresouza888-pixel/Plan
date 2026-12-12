/* scene.js — o lago, do céu ao fundo */
import {
  TAU, clamp, lerp, rand, rgba, mixHex, shade, mulberry32, vgrad, rgrad, rr, circle,
} from './util.js';
import { drawFish, drawJunk, drawBait } from './fishart.js';
import { computeRodPose } from './sim.js';

export function computeView(W, H) {
  const scale = clamp(Math.min(H / 440, W / 780) * 1.14, 0.62, 1.8);
  const waterY = Math.round(H * 0.46);
  return {
    W, H, scale,
    waterY,
    deckY: waterY - 4 * scale,
    charX: W * 0.245,
    sunX: W * 0.5, sunY: H * 0.14, moonX: W * 0.7, moonY: H * 0.16,
    sunP: 0.5, moonP: 0.5,
  };
}

function ridge(rng, W, baseY, amp, step) {
  const peaks = [];
  let x = -70;
  while (x < W + 90) {
    const w = step * (0.5 + rng() * 0.95);
    x += w;
    peaks.push([x, baseY - amp * (0.3 + rng() * 0.7)]);
    x += w * (0.25 + rng() * 0.5);
  }
  return peaks;
}

function ridgeShape(ctx, baseY, peaks, fill) {
  ctx.beginPath();
  ctx.moveTo(-60, baseY + 40);
  ctx.lineTo(-60, peaks[0][1]);
  for (let i = 1; i < peaks.length; i++) {
    const [x0, y0] = peaks[i - 1];
    const [x1, y1] = peaks[i];
    const mx = (x0 + x1) / 2;
    ctx.quadraticCurveTo(x0, y0, mx, (y0 + y1) / 2);
  }
  const last = peaks[peaks.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.lineTo(last[0] + 70, baseY + 40);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function snowCaps(ctx, peaks, baseY, color, minH) {
  ctx.fillStyle = color;
  for (const [x, y] of peaks) {
    const h = baseY - y;
    if (h < minH) continue;
    const w = h * 0.19;
    ctx.beginPath();
    ctx.moveTo(x, y - 2);
    ctx.lineTo(x + w, y + h * 0.24);
    ctx.lineTo(x + w * 0.42, y + h * 0.16);
    ctx.lineTo(x + w * 0.18, y + h * 0.3);
    ctx.lineTo(x - w * 0.12, y + h * 0.15);
    ctx.lineTo(x - w * 0.5, y + h * 0.26);
    ctx.lineTo(x - w, y + h * 0.2);
    ctx.closePath();
    ctx.fill();
  }
}

export function buildScenery(view) {
  const { W, H, waterY, scale } = view;
  const rng = mulberry32(77345);
  const stars = Array.from({ length: 110 }, () => ({
    x: rng() * W, y: rng() * waterY * 0.88, r: 0.5 + rng() * 1.7, ph: rng() * TAU, sp: 0.4 + rng() * 1.7,
  }));
  const clouds = Array.from({ length: 7 }, () => ({
    x: rng() * W * 1.3 - W * 0.15,
    y: waterY * (0.09 + rng() * 0.48),
    s: (0.55 + rng() * 1.05) * clamp(W / 1050, 0.65, 1.5),
    sp: 2 + rng() * 5.5,
    puffs: Array.from({ length: 5 + Math.floor(rng() * 3) }, () => ({
      dx: (rng() - 0.5) * 2.4, dy: (rng() - 0.5) * 0.7, r: 0.5 + rng() * 0.75,
    })),
  }));
  const mtnFar = ridge(rng, W, waterY, waterY * 0.62, W * 0.11);
  const mtnMid = ridge(rng, W, waterY, waterY * 0.4, W * 0.085);
  const mtnNear = ridge(rng, W, waterY, waterY * 0.22, W * 0.07);
  const shoreTrees = [];
  for (let x = -30; x < W + 40; x += rand(11, 34)) {
    shoreTrees.push({
      x, h: rand(8, 30) * scale, w: rand(5, 14) * scale,
      kind: rng() < 0.45 ? 'round' : 'pine', tone: rng(),
    });
  }
  const glints = Array.from({ length: 60 }, () => ({
    x: rng(), y: rng(), len: 0.4 + rng() * 1.6, ph: rng() * TAU, sp: 0.7 + rng() * 1.8,
  }));
  const plants = [];
  for (let i = 0; i < 22; i++) {
    const deep = rng();
    plants.push({
      x: rng() * W,
      h: (24 + rng() * 100) * scale * (0.7 + deep * 0.6),
      ph: rng() * TAU,
      depth: deep,
      kind: deep > 0.72 ? 'leaf' : deep > 0.56 ? 'coral' : 'grass',
      tone: rng(),
    });
  }
  const pebbles = Array.from({ length: 44 }, () => ({
    x: rng() * W, y: rand(0.74, 0.99), r: rand(1, 4.6) * scale, tone: rng(),
  }));
  const rocks = [
    { x: W * 0.06, y: H * 0.94, r: 30 * scale, tone: 0.2 },
    { x: W * 0.93, y: H * 0.98, r: 52 * scale, tone: 0.6 },
    { x: W * 0.55, y: H * 1.02, r: 26 * scale, tone: 0.35 },
  ];
  const lily = Array.from({ length: 8 }, () => ({
    x: W * (0.5 + rng() * 0.48), y: waterY + rand(1, 8) * scale,
    s: rand(8, 16) * scale, ph: rng() * TAU, flower: rng() < 0.45, rot: rng() * TAU,
  }));
  const reeds = Array.from({ length: 9 }, (_, i) => {
    const left = i < 5;
    return {
      x: left ? -6 + rng() * W * 0.075 : W * (0.945 + rng() * 0.055),
      h: rand(34, 88) * scale,
      ph: rng() * TAU,
      w: rand(1.3, 2.3) * scale,
      leaves: Math.floor(rand(1, 3)),
      side: left ? 1 : -1,
    };
  });
  const grassTufts = Array.from({ length: 26 }, () => ({
    x: rng() * W, ph: rng() * TAU, h: rand(6, 16) * scale,
    edge: rng(),
  }));
  const bottom = Array.from({ length: 14 }, (_, i) => ({
    x: (i / 13) * W, y: H - (12 + rng() * 32) * scale,
  }));
  return {
    stars, clouds, mtnFar, mtnMid, mtnNear, shoreTrees, glints, plants, pebbles, rocks,
    lily, reeds, grassTufts, bottom,
    cabin: { x: W * 0.815, y: waterY - 3 * scale },
    sail: { x: W * 0.57, y: waterY - 1, s: scale * 0.9, ph: 1.2 },
  };
}

/* ---------------- céu ---------------- */
function drawSky(ctx, env) {
  const { W, waterY, pal } = env;
  ctx.fillStyle = vgrad(ctx, 0, 0, waterY, [
    [0, pal.skyTop], [0.5, pal.skyMid], [0.88, mixHex(pal.skyMid, pal.skyLow, 0.75)], [1, pal.skyLow],
  ]);
  ctx.fillRect(0, 0, W, waterY + 2);

  if (pal.starA > 0.02) {
    for (const s of env.scenery.stars) {
      const tw = 0.55 + 0.45 * Math.sin(env.t * s.sp + s.ph);
      const a = pal.starA * tw;
      if (a < 0.04) continue;
      ctx.fillStyle = `rgba(255,250,232,${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
      if (s.r > 1.8) {
        ctx.strokeStyle = `rgba(255,250,232,${a * 0.3})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(s.x - s.r * 3, s.y);
        ctx.lineTo(s.x + s.r * 3, s.y);
        ctx.moveTo(s.x, s.y - s.r * 3);
        ctx.lineTo(s.x, s.y + s.r * 3);
        ctx.stroke();
      }
    }
  }

  // halo do horizonte
  const glowSrc = pal.sunA >= pal.moonA ? env.sunX : env.moonX;
  const haloCol = pal.sunA >= pal.moonA ? pal.sunGlow : '#9fb6e8';
  const haloA = Math.max(pal.sunA, pal.moonA) * 0.3;
  if (haloA > 0.03) {
    const hg = ctx.createRadialGradient(glowSrc, waterY, 0, glowSrc, waterY, W * 0.5);
    hg.addColorStop(0, rgba(haloCol, haloA));
    hg.addColorStop(0.6, rgba(haloCol, haloA * 0.25));
    hg.addColorStop(1, rgba(haloCol, 0));
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, waterY);
  }

  // sol
  if (pal.sunA > 0.03) {
    const sx = env.sunX, sy = env.sunY;
    const R = waterY * 0.65;
    const g = rgrad(ctx, sx, sy, R, [
      [0, rgba(pal.sunGlow, 0.34 * pal.sunA)],
      [0.14, rgba(pal.sunGlow, 0.2 * pal.sunA)],
      [0.5, rgba(pal.sunGlow, 0.06 * pal.sunA)],
      [1, rgba(pal.sunGlow, 0)],
    ]);
    ctx.fillStyle = g;
    ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
    const r = env.view.scale * (15 + pal.warm * 8);
    ctx.globalAlpha = pal.sunA;
    const dg = rgrad(ctx, sx, sy, r * 1.02, [
      [0, '#fffdf2'], [0.62, pal.sunColor], [1, pal.sunGlow],
    ]);
    ctx.fillStyle = dg;
    circle(ctx, sx, sy, r);
    ctx.fill();
    ctx.fillStyle = rgba('#ffffff', 0.55 * pal.sunA);
    circle(ctx, sx, sy, r * 0.82);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // lua cheia
  if (pal.moonA > 0.03) {
    const mx = env.moonX, my = env.moonY;
    const R = waterY * 0.5;
    const g = rgrad(ctx, mx, my, R, [
      [0, `rgba(200,218,255,${0.24 * pal.moonA})`],
      [0.4, `rgba(180,205,255,${0.08 * pal.moonA})`],
      [1, 'rgba(170,195,255,0)'],
    ]);
    ctx.fillStyle = g;
    ctx.fillRect(mx - R, my - R, R * 2, R * 2);
    const r = env.view.scale * 16;
    ctx.globalAlpha = pal.moonA;
    const mg = rgrad(ctx, mx, my, r, [[0, '#fffdf0'], [0.7, '#eef2ff'], [1, '#c9d6f2']]);
    ctx.fillStyle = mg;
    circle(ctx, mx, my, r);
    ctx.fill();
    ctx.fillStyle = 'rgba(176,192,220,.42)';
    for (const [dx, dy, rr2] of [[-0.32, 0.18, 0.17], [0.2, 0.34, 0.12], [-0.05, -0.34, 0.1], [0.36, -0.12, 0.09]]) {
      ctx.beginPath();
      ctx.arc(mx + dx * r, my + dy * r, rr2 * r, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,245,.5)';
    ctx.beginPath();
    ctx.arc(mx - r * 0.24, my - r * 0.26, r * 0.34, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawCloud(ctx, c, pal, t, W) {
  const span = W + 480;
  const x = (((c.x + t * c.sp) % span) + span) % span - 240;
  const s = c.s;
  ctx.save();
  ctx.translate(x, c.y);
  // sombra (base)
  ctx.fillStyle = pal.cloudBottom;
  for (const p of c.puffs) {
    ctx.beginPath();
    ctx.ellipse(p.dx * s * 26, p.dy * s * 11 + 5 * s, p.r * s * 23, p.r * s * 10, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillRect(-46 * s, 0, 92 * s, 5 * s);
  // topo iluminado
  ctx.fillStyle = pal.cloudTop;
  for (const p of c.puffs) {
    ctx.beginPath();
    ctx.ellipse(p.dx * s * 26, p.dy * s * 11 - 3.4 * s, p.r * s * 22, p.r * s * 9.4, 0, 0, TAU);
    ctx.fill();
  }
  // brilho quente do sol
  if (pal.warm > 0.15) {
    ctx.fillStyle = rgba(pal.sunGlow, 0.22 * pal.warm);
    for (const p of c.puffs) {
      if (p.dx > 0) continue;
      ctx.beginPath();
      ctx.ellipse(p.dx * s * 26 + 3 * s, p.dy * s * 11 - 7 * s, p.r * s * 13, p.r * s * 5.6, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ---------------- margens ---------------- */
function drawFarShore(ctx, env) {
  const { W, waterY, pal, view, scenery } = env;

  // montanhas distantes
  ridgeShape(ctx, waterY, scenery.mtnFar, pal.mtFar);
  // névoa entre camadas
  ctx.fillStyle = rgba(pal.skyLow, 0.22);
  ctx.fillRect(0, waterY - waterY * 0.22, W, waterY * 0.22);

  ridgeShape(ctx, waterY, scenery.mtnMid, pal.mtMid);
  ctx.fillStyle = rgba(pal.skyLow, 0.14);
  ctx.fillRect(0, waterY - waterY * 0.12, W, waterY * 0.12);

  ridgeShape(ctx, waterY, scenery.mtnNear, pal.mtNear);

  // margem verde
  ctx.fillStyle = pal.hillFar;
  ctx.beginPath();
  ctx.moveTo(-10, waterY + 3);
  for (let x = -10; x <= W + 20; x += 26) {
    const y = waterY - 9 * view.scale - Math.sin(x * 0.009 + 1.2) * 5 * view.scale - Math.sin(x * 0.041) * 2.4 * view.scale;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W + 20, waterY + 3);
  ctx.closePath();
  ctx.fill();

  // faixa de terra clara na margem
  ctx.fillStyle = rgba(mixHex(pal.sand, pal.hillFar, 0.35), 0.55);
  ctx.fillRect(0, waterY - 2.5 * view.scale, W, 2.5 * view.scale);

  for (const tr of scenery.shoreTrees) {
    const baseY = waterY - 2;
    if (tr.kind === 'pine') {
      ctx.fillStyle = tr.tone > 0.5 ? pal.treeMid : pal.treeDark;
      const tiers = 3;
      for (let i = 0; i < tiers; i++) {
        const k = 1 - i / (tiers + 0.6);
        ctx.beginPath();
        ctx.moveTo(tr.x, baseY - tr.h * (0.35 + k * 0.65));
        ctx.lineTo(tr.x + tr.w * 0.62 * k, baseY - tr.h * (0.1 + k * 0.3));
        ctx.lineTo(tr.x - tr.w * 0.62 * k, baseY - tr.h * (0.1 + k * 0.3));
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = tr.tone > 0.55 ? pal.treeMid : pal.treeDark;
      circle(ctx, tr.x, baseY - tr.h * 0.62, tr.w * 0.62);
      ctx.fill();
      circle(ctx, tr.x - tr.w * 0.35, baseY - tr.h * 0.44, tr.w * 0.42);
      ctx.fill();
      ctx.fillRect(tr.x - tr.w * 0.1, baseY - tr.h * 0.6, tr.w * 0.2, tr.h * 0.6);
    }
  }

  // cabana na outra margem
  const cab = scenery.cabin;
  const s = view.scale;
  ctx.fillStyle = mixHex(pal.treeDark, pal.hillFar, 0.3);
  ctx.fillRect(cab.x - 10 * s, cab.y - 15 * s, 20 * s, 15 * s);
  ctx.beginPath();
  ctx.moveTo(cab.x - 15 * s, cab.y - 14 * s);
  ctx.lineTo(cab.x, cab.y - 26 * s);
  ctx.lineTo(cab.x + 15 * s, cab.y - 14 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(255,206,116,${0.3 + pal.lanternA * 0.65})`;
  ctx.fillRect(cab.x - 4.5 * s, cab.y - 11 * s, 4.5 * s, 4.5 * s);
  if (pal.lanternA > 0.4) {
    const g = rgrad(ctx, cab.x - 2 * s, cab.y - 9 * s, 26 * s, [
      [0, `rgba(255,200,110,${0.3 * pal.lanternA})`], [1, 'rgba(255,200,110,0)'],
    ]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cab.x - 2 * s, cab.y - 9 * s, 26 * s, 0, TAU);
    ctx.fill();
  }

  // barquinho distante
  const sail = scenery.sail;
  const bob = Math.sin(env.t * 0.7 + sail.ph) * 1.3;
  ctx.fillStyle = rgba('#f9f3e2', 0.85);
  ctx.beginPath();
  ctx.moveTo(sail.x, sail.y - 20 * sail.s + bob);
  ctx.lineTo(sail.x + 11 * sail.s, sail.y + bob);
  ctx.lineTo(sail.x - 1 * sail.s, sail.y + bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgba('#8a7256', 0.5);
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = rgba(pal.treeDark, 0.8);
  ctx.fillRect(sail.x - 8 * sail.s, sail.y + bob, 18 * sail.s, 2.4 * sail.s);
}

/* ---------------- superfície ---------------- */
function waterLinePath(ctx, W, waterY, amp, phase, step = 12) {
  ctx.beginPath();
  ctx.moveTo(-12, waterY);
  for (let x = -12; x <= W + 12; x += step) {
    const y = waterY + Math.sin(x * 0.017 + phase) * amp + Math.sin(x * 0.0058 + phase * 0.7) * amp * 0.85;
    ctx.lineTo(x, y);
  }
}

function drawWaterSurface(ctx, env) {
  const { W, H, waterY, pal, view, scenery } = env;
  const reflectH = H * 0.042;

  // faixa de reflexo do céu
  ctx.fillStyle = vgrad(ctx, 0, waterY, waterY + reflectH, [
    [0, pal.waterReflect],
    [0.6, mixHex(pal.waterReflect, pal.waterTop, 0.6)],
    [1, pal.waterTop],
  ]);
  ctx.fillRect(0, waterY, W, reflectH + 1);

  // montanhas refletidas
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, waterY, W, reflectH);
  ctx.clip();
  ctx.globalAlpha = 0.13;
  ridgeShape(ctx, waterY + reflectH * 2.1, scenery.mtnMid, pal.mtMid);
  ctx.globalAlpha = 0.07;
  ridgeShape(ctx, waterY + reflectH * 1.5, scenery.mtnNear, pal.mtNear);
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 7; i++) ctx.fillRect(0, waterY + 2 + i * (reflectH / 7), W, 1.2);
  ctx.restore();

  // brilho do sol / lua
  const sunDom = pal.sunA >= pal.moonA;
  const glowA = (sunDom ? pal.sunA * 0.95 : pal.moonA * 0.4);
  if (glowA > 0.04) {
    const sx = sunDom ? env.sunX : env.moonX;
    const col = sunDom ? pal.sunGlow : '#cfe0ff';
    const colW = W * 0.17;
    const g = vgrad(ctx, 0, waterY, waterY + reflectH * 3.4, [
      [0, rgba(col, 0.4 * glowA)], [0.5, rgba(col, 0.12 * glowA)], [1, rgba(col, 0)],
    ]);
    ctx.fillStyle = g;
    ctx.fillRect(sx - colW / 2, waterY, colW, reflectH * 3.4);
    for (const gl of scenery.glints) {
      const flick = 0.4 + 0.6 * Math.sin(env.t * gl.sp + gl.ph);
      const x = sx - colW / 2 + gl.x * colW;
      const y = waterY + 2 + gl.y * reflectH * 3.2;
      const w = gl.len * 8 * view.scale * (0.5 + flick * 0.8);
      ctx.fillStyle = rgba(col, 0.4 * glowA * flick);
      ctx.fillRect(x - w / 2, y, w, 1.4);
    }
  }

  // linha d'água
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba('#0a2a35', 0.2);
  ctx.lineWidth = 3.2;
  waterLinePath(ctx, W, waterY + 1.6, 1.9, env.t * 0.9);
  ctx.stroke();
  ctx.strokeStyle = rgba(pal.waterLine, 0.85);
  ctx.lineWidth = 2.1;
  waterLinePath(ctx, W, waterY, 1.9, env.t * 0.9);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 1;
  waterLinePath(ctx, W, waterY - 1.4, 2.3, env.t * 0.9 + 1.2);
  ctx.stroke();

  // vitórias-régias
  for (const l of scenery.lily) {
    const bob = Math.sin(env.t * 1.1 + l.ph) * 1.2;
    ctx.save();
    ctx.translate(l.x, l.y + bob);
    ctx.rotate(Math.sin(env.t * 0.4 + l.ph) * 0.05 + l.rot * 0.08);
    ctx.fillStyle = 'rgba(10,30,35,.16)';
    ctx.beginPath();
    ctx.ellipse(2, 3.4, l.s * 1.02, l.s * 0.46, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = mixHex(pal.plantA, '#2f7a52', 0.4);
    ctx.beginPath();
    ctx.ellipse(0, 0, l.s, l.s * 0.42, 0, 0.42, TAU - 0.08);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(pal.treeLight, 0.45);
    ctx.beginPath();
    ctx.ellipse(-l.s * 0.2, -l.s * 0.1, l.s * 0.5, l.s * 0.16, -0.2, 0, TAU);
    ctx.fill();
    if (l.flower) {
      ctx.fillStyle = '#ffdbe4';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * l.s * 0.26, Math.sin(a) * l.s * 0.12 - 2.5, l.s * 0.22, l.s * 0.12, a, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe49a';
      ctx.beginPath();
      ctx.arc(0, -2.5, l.s * 0.13, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ---------------- fundo do lago ---------------- */
function drawUnderwaterBase(ctx, env) {
  const { W, H, waterY, pal, view, scenery } = env;
  const top = waterY + H * 0.04;
  const deepY = H * 0.62;

  ctx.fillStyle = vgrad(ctx, 0, top, H, [
    [0, pal.waterTop], [0.38, pal.waterMid], [0.78, mixHex(pal.waterMid, pal.waterDeep, 0.72)], [1, pal.waterDeep],
  ]);
  ctx.fillRect(0, top, W, H - top);

  // raios de luz
  const sunDom = pal.sunA >= pal.moonA;
  const lightX = sunDom ? env.sunX : env.moonX;
  const strength = sunDom ? pal.sunA * 0.7 : pal.moonA * 0.3;
  if (strength > 0.04) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const col = sunDom ? pal.sunGlow : '#b8ccff';
    for (let i = 0; i < 7; i++) {
      const ph = env.t * 0.2 + i * 1.9;
      const sway = Math.sin(ph) * W * 0.035;
      const x0 = lightX + sway + (i - 3) * W * 0.05;
      const spread = W * (0.05 + 0.03 * Math.sin(ph * 1.3)) * (1 + i * 0.16);
      const g = ctx.createLinearGradient(x0, waterY, x0 + spread, H);
      g.addColorStop(0, rgba(col, 0.14 * strength));
      g.addColorStop(0.5, rgba(col, 0.05 * strength));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0 - 9, waterY);
      ctx.lineTo(x0 + 9, waterY);
      ctx.lineTo(x0 + spread * 2.6, H);
      ctx.lineTo(x0 + spread * 0.5, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // cáusticas
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 4; k++) {
    ctx.strokeStyle = rgba(pal.waterShallow, 0.075 - k * 0.012);
    ctx.lineWidth = 2;
    const yy = top + 9 + k * 15;
    for (let x = -60; x <= W; x += 74) {
      const off = Math.sin(x * 0.05 + env.t * 0.9 + k) * 24;
      ctx.beginPath();
      for (let i = 0; i <= 7; i++) {
        const px = x + off + i * 6;
        const y = yy + Math.sin(px * 0.03 + env.t * 1.1 + k * 2.1) * 4 + Math.sin(px * 0.01 - env.t * 0.6) * 2.4;
        if (i === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // pedras grandes
  for (const r of scenery.rocks) {
    const rockBase = mixHex(pal.rock, pal.waterDeep, 0.34);
    ctx.fillStyle = rockBase;
    ctx.beginPath();
    ctx.moveTo(r.x - r.r * 1.55, r.y);
    ctx.quadraticCurveTo(r.x - r.r * 1.1, r.y - r.r * 1.2, r.x - r.r * 0.2, r.y - r.r * 1.05);
    ctx.quadraticCurveTo(r.x + r.r * 0.9, r.y - r.r * 1.05, r.x + r.r * 1.5, r.y);
    ctx.lineTo(r.x + r.r * 1.5, r.y + r.r);
    ctx.lineTo(r.x - r.r * 1.55, r.y + r.r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(mixHex(pal.rock, '#ffffff', 0.22), 0.45);
    ctx.beginPath();
    ctx.ellipse(r.x - r.r * 0.25, r.y - r.r * 0.78, r.r * 0.72, r.r * 0.24, -0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(pal.plantB, 0.28);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(r.x - r.r * 0.6 + i * r.r * 0.55, r.y - r.r * 0.5, r.r * 0.18, 0, TAU);
      ctx.fill();
    }
  }

  // areia (dunas)
  ctx.beginPath();
  ctx.moveTo(-10, H + 10);
  ctx.lineTo(-10, scenery.bottom[0].y);
  const b = scenery.bottom;
  for (let i = 1; i < b.length; i++) {
    const p = b[i - 1], q = b[i];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.lineTo(W + 10, b[b.length - 1].y);
  ctx.lineTo(W + 10, H + 10);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 0, H - 88 * view.scale, H, [
    [0, mixHex(pal.sand, pal.waterMid, 0.28)],
    [0.55, mixHex(pal.sand, pal.waterDeep, 0.35)],
    [1, mixHex(pal.sand, pal.waterDeep, 0.55)],
  ]);
  ctx.fill();

  // crista iluminada da duna
  ctx.strokeStyle = rgba(mixHex(pal.sand, '#ffffff', 0.4), 0.35);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-10, b[0].y);
  for (let i = 1; i < b.length; i++) {
    const p = b[i - 1], q = b[i];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.stroke();

  // manchas de luz na areia
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const px = ((env.t * 8 + i * W * 0.31) % (W + 200)) - 100;
    const g = rgrad(ctx, px, H - 26 * view.scale, 80 * view.scale, [
      [0, rgba(pal.waterShallow, 0.07)], [1, 'rgba(255,255,255,0)'],
    ]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(px, H - 26 * view.scale, 80 * view.scale, 16 * view.scale, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // pedrinhas e conchas
  for (const p of scenery.pebbles) {
    const y = H * p.y + Math.sin(p.x + p.tone * 9) * 2;
    const col = mixHex(pal.rock, p.tone > 0.6 ? pal.sand : pal.waterDeep, 0.4);
    ctx.fillStyle = rgba(col, 0.65);
    ctx.beginPath();
    ctx.ellipse(p.x, y, p.r, p.r * 0.6, p.tone * 2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba('#ffffff', 0.16);
    ctx.beginPath();
    ctx.ellipse(p.x - p.r * 0.2, y - p.r * 0.2, p.r * 0.5, p.r * 0.26, 0, 0, TAU);
    ctx.fill();
  }

  drawLog(ctx, env);
  drawChest(ctx, env);
}

function drawLog(ctx, env) {
  const { H, W, pal, view } = env;
  const s = view.scale;
  ctx.save();
  ctx.translate(W * 0.2, H - 30 * s);
  ctx.rotate(-0.1);
  ctx.fillStyle = 'rgba(6,20,25,.18)';
  ctx.beginPath();
  ctx.ellipse(0, 10 * s, 56 * s, 8 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = mixHex('#7a5236', pal.waterDeep, 0.3);
  rr(ctx, -52 * s, -8 * s, 104 * s, 16 * s, 8 * s);
  ctx.fill();
  ctx.fillStyle = mixHex('#9a6a44', pal.waterDeep, 0.25);
  rr(ctx, -50 * s, -8 * s, 90 * s, 6 * s, 3 * s);
  ctx.fill();
  ctx.strokeStyle = rgba('#3b2a20', 0.4);
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-38 * s + i * 24 * s, -4 * s);
    ctx.lineTo(-33 * s + i * 24 * s, 5 * s);
    ctx.stroke();
  }
  // galho
  ctx.strokeStyle = mixHex('#7a5236', pal.waterDeep, 0.3);
  ctx.lineWidth = 7 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-50 * s, -2 * s);
  ctx.quadraticCurveTo(-66 * s, -12 * s, -70 * s, -30 * s);
  ctx.stroke();
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(-64 * s, -18 * s);
  ctx.lineTo(-78 * s, -22 * s);
  ctx.stroke();
  // musgo
  ctx.fillStyle = rgba(pal.plantA, 0.5);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(-30 * s + i * 20 * s, -7 * s, 7 * s, 3 * s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // garrafa com bilhete
  ctx.save();
  ctx.translate(W * 0.36, H - 18 * s);
  ctx.rotate(-1.15);
  drawJunk(ctx, 'bottle', 0, 0, 26 * s, 0, 0.8);
  ctx.restore();
}

function drawChest(ctx, env) {
  const { H, W, pal, view } = env;
  const s = view.scale;
  const x = W * 0.79, y = H - 24 * s;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(5,18,22,.2)';
  ctx.beginPath();
  ctx.ellipse(0, 11 * s, 30 * s, 6 * s, 0, 0, TAU);
  ctx.fill();
  const wood = mixHex('#a06b3c', pal.waterDeep, 0.24);
  const woodDark = mixHex('#7a4a2a', pal.waterDeep, 0.24);
  ctx.fillStyle = wood;
  rr(ctx, -19 * s, -14 * s, 38 * s, 19 * s, 3 * s);
  ctx.fill();
  ctx.fillStyle = woodDark;
  ctx.beginPath();
  ctx.moveTo(-19 * s, -14 * s);
  ctx.quadraticCurveTo(0, -29 * s, 19 * s, -14 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(242,181,68,.9)';
  ctx.fillRect(-3 * s, -14 * s, 6 * s, 11 * s);
  ctx.fillRect(-19 * s, -7 * s, 38 * s, 2.4 * s);
  ctx.fillStyle = 'rgba(255,240,200,.5)';
  ctx.fillRect(-15 * s, -11 * s, 10 * s, 2 * s);
  // moedinhas
  ctx.fillStyle = '#f2b544';
  for (const [dx, dy, r] of [[-22, 8, 2.2], [-16, 9.4, 1.8], [24, 8.6, 2], [-26, 10.5, 1.5]]) {
    ctx.beginPath();
    ctx.ellipse(dx * s, dy * s, r * s, r * 0.7 * s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  const tw = Math.sin(env.t * 2.1) * 0.5 + 0.5;
  if (tw > 0.6) {
    const a = (tw - 0.6) / 0.4;
    const g = rgrad(ctx, x - 12 * s, y - 20 * s, 22 * s, [
      [0, `rgba(255,232,160,${0.5 * a})`], [1, 'rgba(255,232,160,0)'],
    ]);
    ctx.fillStyle = g;
    ctx.fillRect(x - 40 * s, y - 48 * s, 60 * s, 44 * s);
  }
}

function drawPlants(ctx, env) {
  const { H, W, pal, view } = env;
  const s = view.scale;
  for (const p of env.scenery.plants) {
    const baseY = H - 6;
    const sway = Math.sin(env.t * 0.85 + p.ph) * (4 + p.depth * 8) * s;
    const fog = p.depth * 0.35;
    const toneA = mixHex(pal.plantA, pal.waterDeep, fog + p.tone * 0.12);
    const toneB = mixHex(pal.plantB, pal.waterDeep, fog + 0.08);

    if (p.kind === 'grass') {
      const blades = 5;
      for (let i = 0; i < blades; i++) {
        const off = (i - (blades - 1) / 2) * 5 * s;
        const hh = p.h * (0.7 + 0.3 * Math.sin(i * 2.1 + p.ph));
        const bend = sway + off * 1.6;
        ctx.strokeStyle = rgba(i % 2 ? toneA : toneB, 0.9);
        ctx.lineWidth = (1.7 + (i % 2) * 0.8) * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x + off, baseY);
        ctx.quadraticCurveTo(p.x + off + bend * 0.4, baseY - hh * 0.55, p.x + off + bend, baseY - hh);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.strokeStyle = rgba('#ffffff', 0.08);
          ctx.lineWidth = 0.9 * s;
          ctx.beginPath();
          ctx.moveTo(p.x + off, baseY);
          ctx.quadraticCurveTo(p.x + off + bend * 0.35, baseY - hh * 0.5, p.x + off + bend * 0.9, baseY - hh * 0.94);
          ctx.stroke();
        }
      }
    } else if (p.kind === 'leaf') {
      ctx.strokeStyle = rgba(toneB, 0.85);
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.moveTo(p.x, baseY);
      ctx.quadraticCurveTo(p.x + sway * 0.4, baseY - p.h * 0.5, p.x + sway, baseY - p.h);
      ctx.stroke();
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t = 0.22 + (i / n) * 0.75;
        const lx = p.x + sway * t * t;
        const ly = lerp(baseY, baseY - p.h, t);
        const side = i % 2 ? 1 : -1;
        const ang = side * (0.85 + Math.sin(env.t * 1.1 + i + p.ph) * 0.12);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.fillStyle = rgba(i % 2 ? toneA : toneB, 0.92);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(11 * s, -7 * s, 22 * s, 0);
        ctx.quadraticCurveTo(11 * s, 7 * s, 0, 0);
        ctx.fill();
        ctx.strokeStyle = rgba('#ffffff', 0.1);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(2 * s, 0);
        ctx.lineTo(19 * s, 0);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // leque de alga
      const col = mixHex(p.tone > 0.5 ? '#c98a86' : '#d9a862', pal.waterDeep, fog + 0.18);
      const blades = 5;
      for (let i = 0; i < blades; i++) {
        const k = (i - (blades - 1) / 2);
        ctx.strokeStyle = rgba(col, 0.6);
        ctx.lineWidth = 2.2 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, baseY);
        ctx.quadraticCurveTo(
          p.x + k * 9 * s + sway * 0.3,
          baseY - p.h * 0.5,
          p.x + k * 17 * s + sway,
          baseY - p.h * (0.7 + 0.1 * Math.cos(i)),
        );
        ctx.stroke();
      }
    }
  }
}

/* ---------------- vida ---------------- */
function drawUnderwaterLife(ctx, env) {
  const { waterY, pal, view, H } = env;
  const sim = env.sim;
  const s = view.scale;

  if (sim && (sim.state === 'waiting' || sim.state === 'bite' || sim.state === 'fight')) {
    const bx = sim.bobber.x;
    const baitY = sim.state === 'fight' ? Math.min(sim.baitY, waterY + H * 0.1) : sim.baitY;
    ctx.strokeStyle = 'rgba(235,250,246,.32)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(bx, waterY);
    ctx.quadraticCurveTo(bx + Math.sin(env.t * 2) * 5, (waterY + baitY) / 2, bx, baitY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,255,250,.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(bx - 3 * s, baitY + 6 * s, 4 * s, -0.35, Math.PI * 0.9);
    ctx.stroke();
    // brilhinho na isca
    const glow = rgrad(ctx, bx + 2 * s, baitY + 2 * s, 22 * s, [
      [0, 'rgba(255,246,200,.22)'], [1, 'rgba(255,246,200,0)'],
    ]);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(bx + 2 * s, baitY + 2 * s, 22 * s, 0, TAU);
    ctx.fill();
    drawBait(ctx, sim.G?.equipped?.bait || 'minhoca', bx + 2 * s, baitY + 2 * s, env.t, 12 * s);
    if (pal.nightness > 0.35 && env.lantern) {
      const g = rgrad(ctx, bx, baitY, 34 * s, [
        [0, 'rgba(255,226,150,.2)'], [1, 'rgba(255,226,150,0)'],
      ]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, baitY, 34 * s, 0, TAU);
      ctx.fill();
    }
  }

  const tg = sim?.target;
  if (tg && (sim.state === 'waiting' || sim.state === 'bite' || sim.state === 'fight')) {
    const depthK = clamp((tg.y - waterY) / (H - waterY), 0, 1);
    const alpha = clamp(0.99 - depthK * 0.16, 0.7, 1);
    if (tg.junk) {
      ctx.save();
      ctx.translate(tg.x, tg.y);
      ctx.rotate(Math.sin(env.t * 3 + tg.phase) * 0.15);
      drawJunk(ctx, tg.junkType, 0, 0, Math.max(24, tg.size), 0, alpha);
      ctx.restore();
    } else {
      if (tg.rarity >= 2) {
        const col = tg.rarity >= 4 ? 'rgba(255,170,210,' : tg.rarity >= 3 ? 'rgba(255,220,150,' : 'rgba(170,225,255,';
        const g = rgrad(ctx, tg.x, tg.y, tg.size * 1.15, [[0, col + '0.18)'], [1, col + '0)']]);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(tg.x, tg.y, tg.size * 1.15, 0, TAU);
        ctx.fill();
      }
      drawFish(ctx, tg.spec, tg.x, tg.y, tg.size, tg.dir, env.t, { alpha, phase: tg.phase });
    }
  }

  env.life.drawUnder(ctx, env);
}

/* ---------------- plataformas ---------------- */
function drawDock(ctx, env) {
  const { view, pal } = env;
  const { charX, deckY, waterY, scale: s } = view;
  const x0 = -12;
  const x1 = charX + 86 * s;
  const postTop = deckY - 2 * s;
  const depth = (env.H - deckY) * 0.42;

  // reflexo na água
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, waterY - 1, x1 - x0, env.H * 0.05);
  ctx.clip();
  ctx.fillStyle = rgba(pal.waterDeep, 0.22);
  for (let x = x0 + 20 * s; x < x1; x += 50 * s) {
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(x + Math.sin(env.t * 1.6 + i) * 2, waterY + i * 3.4, 5.4 * s, 2.2);
    }
  }
  ctx.restore();

  // postes (atrás)
  for (let x = x0 + 26 * s; x < x1 - 10 * s; x += 52 * s) {
    const wob = Math.sin(env.t * 0.7 + x * 0.01) * 0.6;
    ctx.fillStyle = mixHex('#7a5233', pal.waterDeep, 0.18);
    ctx.fillRect(x - 4 * s, postTop + 2 * s, 8 * s, depth);
    ctx.fillStyle = rgba('#3b2a20', 0.28);
    ctx.fillRect(x + 1.6 * s, postTop + 2 * s, 2.6 * s, depth);
    ctx.fillStyle = rgba(pal.waterDeep, 0.18);
    ctx.fillRect(x - 4 * s + wob, deckY + depth * 0.55, 8 * s, depth * 0.45);
  }

  // lanterna no fim do píer
  const lx = x1 - 15 * s;
  ctx.fillStyle = mixHex('#5b4030', pal.waterDeep, 0.16);
  ctx.fillRect(lx - 2.6 * s, deckY - 60 * s, 5.2 * s, 60 * s);
  ctx.fillStyle = mixHex('#8a5732', pal.waterDeep, 0.14);
  ctx.fillRect(lx - 10 * s, deckY - 62 * s, 20 * s, 3.4 * s);
  const lanternY = deckY - 48 * s;
  const glowA = 0.2 + pal.lanternA * 0.8;
  if (glowA > 0.25) {
    const gg = rgrad(ctx, lx, lanternY, 74 * s, [
      [0, `rgba(255,208,120,${0.34 * glowA})`],
      [0.35, `rgba(255,190,90,${0.13 * glowA})`],
      [1, 'rgba(255,180,80,0)'],
    ]);
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(lx, lanternY, 74 * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = mixHex('#3b2a20', pal.waterDeep, 0.12);
  rr(ctx, lx - 5.5 * s, lanternY - 8 * s, 11 * s, 15 * s, 2 * s);
  ctx.fill();
  ctx.fillStyle = `rgba(255,214,130,${0.72 + pal.lanternA * 0.28})`;
  rr(ctx, lx - 3.8 * s, lanternY - 6.2 * s, 7.6 * s, 10.6 * s, 1.6 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,238,.55)';
  ctx.fillRect(lx - 1.1 * s, lanternY - 5 * s, 1.8 * s, 8 * s);

  // deck
  ctx.fillStyle = mixHex('#b9804c', pal.waterDeep, 0.12);
  rr(ctx, x0, deckY - 5.4 * s, x1 - x0, 13 * s, 4 * s);
  ctx.fill();
  ctx.fillStyle = mixHex('#d9a468', pal.waterDeep, 0.06);
  ctx.fillRect(x0, deckY - 5.4 * s, x1 - x0, 4.6 * s);
  ctx.fillStyle = rgba('#4a2e17', 0.22);
  ctx.fillRect(x0, deckY + 6.6 * s, x1 - x0, 2.2 * s);
  ctx.strokeStyle = 'rgba(60,38,22,.17)';
  ctx.lineWidth = 1.1;
  for (let x = x0 + 17 * s; x < x1; x += 18 * s) {
    ctx.beginPath();
    ctx.moveTo(x, deckY - 5 * s);
    ctx.lineTo(x, deckY + 6.4 * s);
    ctx.stroke();
  }
  // corda
  ctx.strokeStyle = 'rgba(226,206,164,.55)';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.ellipse(charX - 34 * s, deckY + 2 * s, 9 * s, 3.2 * s, 0.1, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(charX - 34 * s, deckY + 0.4 * s, 7 * s, 2.6 * s, 0.1, 0, TAU);
  ctx.stroke();

  // balde
  const bx = charX - 56 * s;
  ctx.fillStyle = '#93a8a6';
  ctx.beginPath();
  ctx.moveTo(bx - 8.4 * s, deckY - 13 * s);
  ctx.lineTo(bx + 8.4 * s, deckY - 13 * s);
  ctx.lineTo(bx + 6.2 * s, deckY - 1 * s);
  ctx.lineTo(bx - 6.2 * s, deckY - 1 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.3)';
  ctx.fillRect(bx - 6.4 * s, deckY - 11 * s, 1.8 * s, 8 * s);
  ctx.strokeStyle = 'rgba(40,60,60,.55)';
  ctx.lineWidth = 1.4 * s;
  ctx.beginPath();
  ctx.arc(bx, deckY - 13 * s, 8 * s, Math.PI, TAU);
  ctx.stroke();

  // cesto de peixe
  const kx = charX - 82 * s;
  ctx.fillStyle = mixHex('#b98a58', pal.waterDeep, 0.2);
  rr(ctx, kx - 10 * s, deckY - 15 * s, 20 * s, 13 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,50,25,.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(kx - 8 * s, deckY - 12 * s + i * 3.6 * s);
    ctx.lineTo(kx + 8 * s, deckY - 12 * s + i * 3.6 * s);
    ctx.stroke();
  }
  ctx.fillStyle = '#9fc3bf';
  ctx.beginPath();
  ctx.ellipse(kx + 4 * s, deckY - 16 * s, 6 * s, 2.4 * s, -0.5, 0, TAU);
  ctx.fill();

  // sombra do pescador
  ctx.fillStyle = 'rgba(30,18,8,.2)';
  ctx.beginPath();
  ctx.ellipse(charX + 2 * s, deckY + 2 * s, 26 * s, 4.6 * s, 0, 0, TAU);
  ctx.fill();
}

function drawBoatPlatform(ctx, env) {
  const { view, pal, H } = env;
  const s = view.scale;
  const { charX, waterY } = view;
  const bob = Math.sin(env.t * 1.1) * 1.8 * s;
  ctx.save();
  ctx.translate(charX, waterY + bob);

  // reflexo
  ctx.fillStyle = 'rgba(8,22,28,.2)';
  ctx.beginPath();
  ctx.ellipse(0, 16 * s, 84 * s, 10 * s, 0, 0, TAU);
  ctx.fill();

  // casco
  ctx.fillStyle = mixHex('#c08148', pal.waterDeep, 0.14);
  ctx.beginPath();
  ctx.moveTo(-86 * s, -14 * s);
  ctx.quadraticCurveTo(-84 * s, 18 * s, -30 * s, 27 * s);
  ctx.quadraticCurveTo(34 * s, 33 * s, 88 * s, -6 * s);
  ctx.quadraticCurveTo(94 * s, -16 * s, 96 * s, -24 * s);
  ctx.quadraticCurveTo(62 * s, 2 * s, 10 * s, 2 * s);
  ctx.quadraticCurveTo(-48 * s, 2 * s, -86 * s, -14 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgba('#5b3218', 0.55);
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();

  ctx.strokeStyle = rgba('#5b3218', 0.4);
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(-86 * s, -14 * s);
  ctx.quadraticCurveTo(-48 * s, 2 * s, 10 * s, 2 * s);
  ctx.quadraticCurveTo(62 * s, 2 * s, 96 * s, -24 * s);
  ctx.stroke();
  // faixa clara
  ctx.fillStyle = mixHex('#f2e3c4', pal.waterDeep, 0.16);
  ctx.beginPath();
  ctx.moveTo(-80 * s, -8 * s);
  ctx.quadraticCurveTo(0, 1 * s, 90 * s, -11 * s);
  ctx.lineTo(90 * s, -5 * s);
  ctx.quadraticCurveTo(0, 7 * s, -80 * s, -2 * s);
  ctx.closePath();
  ctx.fill();

  // tábuas
  ctx.strokeStyle = 'rgba(90,55,25,.22)';
  ctx.lineWidth = 1;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 24 * s, 6 * s);
    ctx.lineTo(i * 20 * s, 18 * s);
    ctx.stroke();
  }

  // banco
  ctx.fillStyle = mixHex('#9a6238', pal.waterDeep, 0.12);
  rr(ctx, -34 * s, -15 * s, 68 * s, 5.6 * s, 2.4 * s);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,230,190,.22)';
  ctx.fillRect(-32 * s, -14.6 * s, 64 * s, 1.8 * s);

  // remo
  ctx.save();
  ctx.translate(58 * s, -8 * s);
  ctx.rotate(0.42 + Math.sin(env.t * 0.8) * 0.03);
  ctx.fillStyle = '#c9a06a';
  rr(ctx, 0, -2.2 * s, 52 * s, 4.4 * s, 2.2 * s);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(54 * s, 0, 10 * s, 5 * s, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // lanterninha na proa
  const lx = 78 * s, ly = -18 * s;
  const glowA = 0.2 + pal.lanternA * 0.8;
  if (glowA > 0.3) {
    const gg = rgrad(ctx, lx, ly, 60 * s, [
      [0, `rgba(255,206,120,${0.32 * glowA})`], [1, 'rgba(255,190,90,0)'],
    ]);
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(lx, ly, 60 * s, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60,40,20,.6)';
  ctx.lineWidth = 1.4 * s;
  ctx.beginPath();
  ctx.moveTo(lx, ly - 12 * s);
  ctx.lineTo(lx, ly - 5 * s);
  ctx.stroke();
  ctx.fillStyle = mixHex('#3b2a20', pal.waterDeep, 0.1);
  rr(ctx, lx - 4 * s, ly - 5 * s, 8 * s, 11 * s, 2 * s);
  ctx.fill();
  ctx.fillStyle = `rgba(255,214,130,${0.7 + pal.lanternA * 0.3})`;
  rr(ctx, lx - 2.8 * s, ly - 3.6 * s, 5.6 * s, 8 * s, 1.2 * s);
  ctx.fill();

  // cesto no fundo do barco
  ctx.fillStyle = mixHex('#b98a58', pal.waterDeep, 0.14);
  rr(ctx, -66 * s, -12 * s, 22 * s, 12 * s, 4 * s);
  ctx.fill();
  ctx.restore();

  // sombra do pescador
  ctx.fillStyle = 'rgba(30,18,8,.18)';
  ctx.beginPath();
  ctx.ellipse(charX, waterY + 2 * s, 22 * s, 4 * s, 0, 0, TAU);
  ctx.fill();
}

function drawIslandPlatform(ctx, env) {
  const { view, pal, H } = env;
  const s = view.scale;
  const { charX, deckY, waterY } = view;
  const topY = deckY - 9 * s;

  // reflexo
  ctx.fillStyle = rgba(pal.waterDeep, 0.18);
  ctx.beginPath();
  ctx.ellipse(charX + 2 * s, waterY + 8 * s, 104 * s, 11 * s, 0, 0, TAU);
  ctx.fill();

  const rockGrad = vgrad(ctx, 0, topY - 8 * s, H, [
    [0, mixHex(pal.rock, pal.waterDeep, 0.12)],
    [0.35, mixHex(pal.rock, pal.waterDeep, 0.42)],
    [1, mixHex(pal.rock, pal.waterDeep, 0.78)],
  ]);

  // massa de pedra
  ctx.fillStyle = rockGrad;
  ctx.beginPath();
  ctx.moveTo(charX - 80 * s, waterY + 6 * s);
  ctx.quadraticCurveTo(charX - 78 * s, topY + 4 * s, charX - 42 * s, topY);
  ctx.lineTo(charX + 36 * s, topY - 2 * s);
  ctx.quadraticCurveTo(charX + 74 * s, topY + 4 * s, charX + 86 * s, waterY + 16 * s);
  ctx.quadraticCurveTo(charX + 76 * s, H * 0.72, charX + 34 * s, H * 0.9);
  ctx.quadraticCurveTo(charX - 22 * s, H * 0.95, charX - 56 * s, H * 0.72);
  ctx.closePath();
  ctx.fill();

  // facetas
  ctx.fillStyle = rgba(mixHex(pal.rock, '#ffffff', 0.22), 0.3);
  ctx.beginPath();
  ctx.moveTo(charX - 72 * s, waterY + 16 * s);
  ctx.quadraticCurveTo(charX - 62 * s, topY + 10 * s, charX - 28 * s, topY + 4 * s);
  ctx.lineTo(charX - 20 * s, topY + 22 * s);
  ctx.quadraticCurveTo(charX - 46 * s, topY + 30 * s, charX - 58 * s, waterY + 30 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = rgba('#08161d', 0.16);
  ctx.beginPath();
  ctx.moveTo(charX + 34 * s, topY + 2 * s);
  ctx.quadraticCurveTo(charX + 74 * s, topY + 10 * s, charX + 86 * s, waterY + 18 * s);
  ctx.quadraticCurveTo(charX + 66 * s, H * 0.7, charX + 34 * s, H * 0.84);
  ctx.closePath();
  ctx.fill();
  // fissuras
  ctx.strokeStyle = rgba('#10232b', 0.25);
  ctx.lineWidth = 1.4 * s;
  for (const [ax, ay, bx, by, cx2, cy] of [
    [-40, 0.18, -22, 0.4, -30, 0.62],
    [18, 0.24, 34, 0.46, 26, 0.7],
  ]) {
    ctx.beginPath();
    ctx.moveTo(charX + ax * s, lerp(topY, H, ay));
    ctx.quadraticCurveTo(charX + bx * s, lerp(topY, H, (ay + by) / 2), charX + cx2 * s, lerp(topY, H, cy));
    ctx.stroke();
  }

  // grama no topo
  ctx.fillStyle = mixHex(pal.plantA, pal.waterDeep, 0.1);
  ctx.beginPath();
  ctx.ellipse(charX - 4 * s, topY - 1 * s, 66 * s, 9 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = mixHex(pal.treeMid, pal.waterDeep, 0.16);
  ctx.beginPath();
  ctx.ellipse(charX - 6 * s, topY - 4 * s, 58 * s, 6.4 * s, 0, 0, TAU);
  ctx.fill();

  // capim
  for (let i = 0; i < 12; i++) {
    const gx = charX - 56 * s + i * 10 * s;
    const gh = (6 + Math.sin(i * 1.7) * 4) * s;
    const sway = Math.sin(env.t * 1.2 + i) * 1.8 * s;
    ctx.strokeStyle = rgba(i % 2 ? mixHex(pal.plantA, '#ffffff', 0.08) : pal.plantA, 0.9);
    ctx.lineWidth = 1.6 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx, topY - 3 * s);
    ctx.quadraticCurveTo(gx + sway * 0.4, topY - gh * 0.6, gx + sway, topY - gh);
    ctx.stroke();
  }

  // pinheiro
  const tx = charX + 44 * s;
  ctx.fillStyle = mixHex('#6b4a33', pal.waterDeep, 0.2);
  ctx.fillRect(tx - 2.4 * s, topY - 32 * s, 4.8 * s, 30 * s);
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const k = 1 - i / (layers + 1.2);
    ctx.fillStyle = mixHex(i % 2 ? pal.treeMid : pal.treeDark, pal.waterDeep, 0.12);
    ctx.beginPath();
    ctx.moveTo(tx, topY - 66 * s + i * 11 * s);
    ctx.lineTo(tx + 19 * s * k, topY - 32 * s + i * 9 * s);
    ctx.lineTo(tx - 19 * s * k, topY - 32 * s + i * 9 * s);
    ctx.closePath();
    ctx.fill();
  }

  // pedras soltas e flores
  ctx.fillStyle = rgba(mixHex(pal.rock, '#ffffff', 0.18), 0.85);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(charX - 32 * s + i * 21 * s, topY + 1.4 * s, (4.4 + i) * s * 0.7, 2.2 * s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ffd9e2';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(charX - 44 * s + i * 7 * s, topY - 5 * s, 1.8 * s, 0, TAU);
    ctx.fill();
  }
  // musgo / algas na pedra submersa
  ctx.fillStyle = rgba(mixHex(pal.plantB, pal.waterDeep, 0.3), 0.4);
  for (const [mx, my, mr] of [[-52, 0.24, 16], [-30, 0.42, 12], [28, 0.3, 14], [46, 0.5, 10], [-8, 0.62, 9]]) {
    ctx.beginPath();
    ctx.ellipse(charX + mx * s, lerp(topY, H, my), mr * s, mr * 0.42 * s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = rgba(mixHex(pal.plantA, pal.waterDeep, 0.25), 0.55);
  ctx.lineWidth = 2.2 * s;
  for (const [wx, wy, wh] of [[-56, 0.35, 26], [34, 0.44, 20], [6, 0.7, 30]]) {
    const bx = charX + wx * s;
    const by = lerp(topY, H, wy);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + Math.sin(env.t * 0.8 + wx) * 6 * s, by - wh * s * 0.6, bx + Math.sin(env.t * 0.8 + wx) * 10 * s, by - wh * s);
    ctx.stroke();
  }
  // pedras na base submersa
  ctx.fillStyle = mixHex(pal.rock, pal.waterDeep, 0.6);
  ctx.beginPath();
  ctx.ellipse(charX - 92 * s, H - 18 * s, 26 * s, 14 * s, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(charX + 96 * s, H - 26 * s, 20 * s, 11 * s, 0, 0, TAU);
  ctx.fill();
}

/* ---------------- pescador ---------------- */
export function drawAngler(ctx, env) {
  const { view, pal } = env;
  const sim = env.sim;
  const s = view.scale;
  const { charX } = view;
  const spot = sim?.G?.equipped?.spot;
  const sit = spot === 'boat';
  const feetOff = spot === 'boat' ? 12 * s : spot === 'island' ? -9 * s : 0;
  const feet = view.deckY + feetOff + Math.sin(env.t * 1.25) * 0.7 * s;
  const lean = sim && sim.state === 'fight' ? -0.06 - (sim.fight?.tension || 0) * 0.05 : sim?.state === 'charging' ? -0.035 : 0;

  const skin = '#f3c79c';
  const skinDark = '#dbaa7c';
  const shirt = '#f7ecd7';
  const shirtDark = '#e2d2b6';
  const denim = mixHex('#5d8291', pal.waterDeep, 0.1);
  const denimDark = mixHex('#4a6b7a', pal.waterDeep, 0.12);
  const boot = '#63452f';
  const hat = '#eec47c';
  const hatDark = '#cf9f52';
  const ink = 'rgba(48,30,18,.32)';

  ctx.save();
  ctx.translate(charX, feet);
  ctx.fillStyle = 'rgba(20,12,6,.16)';
  ctx.beginPath();
  ctx.ellipse(2 * s, 2 * s, 22 * s, 4 * s, 0, 0, TAU);
  ctx.fill();
  ctx.rotate(lean);

  // pernas
  if (sit) {
    ctx.fillStyle = denim;
    rr(ctx, -14 * s, -32 * s, 24 * s, 14 * s, 5 * s);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1 * s;
    ctx.stroke();
    ctx.fillStyle = boot;
    rr(ctx, 8 * s, -26 * s, 13 * s, 8 * s, 3 * s);
    ctx.fill();
  } else {
    ctx.fillStyle = denim;
    rr(ctx, -12 * s, -32 * s, 10.4 * s, 29 * s, 4.4 * s);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1 * s;
    ctx.stroke();
    ctx.fillStyle = denimDark;
    rr(ctx, 2 * s, -32 * s, 10.4 * s, 29 * s, 4.4 * s);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = boot;
    rr(ctx, -14.4 * s, -6 * s, 13.6 * s, 6.4 * s, 3.2 * s);
    ctx.fill();
    rr(ctx, 2 * s, -6 * s, 14.4 * s, 6.4 * s, 3.2 * s);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();
    // bainha
    ctx.fillStyle = rgba('#f2c49b', 0.22);
    ctx.fillRect(-12 * s, -9 * s, 10.4 * s, 1.6 * s);
  }

  const torsoY = -58 * s;
  // tronco
  ctx.fillStyle = shirt;
  rr(ctx, -13.4 * s, torsoY, 28 * s, 31 * s, 8.4 * s);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  // sombra da camisa
  ctx.fillStyle = shirtDark;
  ctx.beginPath();
  ctx.ellipse(-6 * s, torsoY + 18 * s, 4 * s, 8 * s, -0.2, 0, TAU);
  ctx.fill();
  // macacão
  ctx.fillStyle = denim;
  rr(ctx, -12.4 * s, torsoY + 13 * s, 26 * s, 20 * s, 6 * s);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.1 * s;
  ctx.stroke();
  ctx.fillStyle = denimDark;
  ctx.fillRect(-9.4 * s, torsoY + 5 * s, 5 * s, 12 * s);
  ctx.fillRect(5.6 * s, torsoY + 5 * s, 5 * s, 12 * s);
  ctx.fillStyle = '#f2c14e';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(-1.4 * s, torsoY + 15 * s + i * 6 * s, 1.3 * s, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = denimDark;
  rr(ctx, -4.2 * s, torsoY + 18 * s, 9.4 * s, 7.4 * s, 2 * s);
  ctx.fill();

  // cabeça
  const headY = torsoY - 12.5 * s;
  ctx.fillStyle = skin;
  circle(ctx, 1.4 * s, headY, 11.4 * s);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.1 * s;
  ctx.stroke();
  // orelha
  ctx.fillStyle = skinDark;
  circle(ctx, -7.4 * s, headY + 1 * s, 2.7 * s);
  ctx.fill();
  // nariz
  ctx.fillStyle = skinDark;
  circle(ctx, 10.8 * s, headY + 1.8 * s, 2.3 * s);
  ctx.fill();
  // barba
  ctx.fillStyle = '#eadfc8';
  ctx.beginPath();
  ctx.ellipse(3.4 * s, headY + 7.8 * s, 7.8 * s, 5.2 * s, 0.1, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath();
  ctx.ellipse(1 * s, headY + 6.4 * s, 4 * s, 1.6 * s, 0.1, 0, Math.PI);
  ctx.fill();
  // olho
  ctx.fillStyle = '#2b2b2b';
  circle(ctx, 6.6 * s, headY - 1.6 * s, 1.4 * s);
  ctx.fill();
  // sobrancelha
  ctx.strokeStyle = '#8a7256';
  ctx.lineWidth = 1.7 * s;
  ctx.beginPath();
  ctx.moveTo(3.6 * s, headY - 4.8 * s);
  ctx.lineTo(8.8 * s, headY - 4.4 * s);
  ctx.stroke();
  // sorriso
  ctx.strokeStyle = 'rgba(90,60,40,.55)';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.arc(4.6 * s, headY + 4.2 * s, 3.6 * s, 0.2, Math.PI - 0.5);
  ctx.stroke();

  // chapéu
  ctx.fillStyle = hat;
  ctx.beginPath();
  ctx.ellipse(1.2 * s, headY - 8.8 * s, 20 * s, 5.6 * s, -0.03, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba(hatDark, 0.85);
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = hatDark;
  ctx.beginPath();
  ctx.ellipse(1.2 * s, headY - 9 * s, 11.4 * s, 3 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = hat;
  rr(ctx, -8.8 * s, headY - 16.6 * s, 20 * s, 9.4 * s, 4.4 * s);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.fillStyle = mixHex('#3f7f7a', pal.waterDeep, 0.08);
  ctx.fillRect(-8.8 * s, headY - 11 * s, 20 * s, 3.2 * s);
  ctx.fillStyle = 'rgba(255,255,255,.2)';
  ctx.beginPath();
  ctx.ellipse(-3 * s, headY - 13.4 * s, 6 * s, 1.8 * s, -0.12, 0, TAU);
  ctx.fill();

  // braço de trás
  ctx.strokeStyle = shirt;
  ctx.lineWidth = 6.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6.4 * s, torsoY + 7 * s);
  ctx.quadraticCurveTo(-15 * s, torsoY + 15 * s, -10.4 * s, torsoY + 21 * s);
  ctx.stroke();
  ctx.fillStyle = skin;
  circle(ctx, -10.4 * s, torsoY + 21 * s, 3.6 * s);
  ctx.fill();
  ctx.restore();
}

function drawRodAndLine(ctx, env) {
  const sim = env.sim;
  if (!sim) return;
  const pose = computeRodPose(sim, env.view);
  const s = env.view.scale;
  const { hand, tip, ctrl } = pose;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba('#4a2c16', 0.5);
  ctx.lineWidth = Math.max(2.4, 5.2 * s);
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.quadraticCurveTo(ctrl.x, ctrl.y, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = '#cf9358';
  ctx.lineWidth = Math.max(1.4, 3 * s);
  ctx.beginPath();
  ctx.moveTo(hand.x, hand.y);
  ctx.quadraticCurveTo(ctrl.x, ctrl.y, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,238,196,.55)';
  ctx.lineWidth = Math.max(0.8, 1.1 * s);
  ctx.beginPath();
  ctx.moveTo(hand.x + 2 * s, hand.y - 1.8 * s);
  ctx.quadraticCurveTo(ctrl.x + 1.4 * s, ctrl.y - 1.8 * s, tip.x, tip.y);
  ctx.stroke();
  // cabo
  ctx.strokeStyle = '#6b4a33';
  ctx.lineWidth = 5.8 * s;
  ctx.beginPath();
  ctx.moveTo(hand.x - 9 * s, hand.y + 8 * s);
  ctx.lineTo(hand.x + 4 * s, hand.y - 3 * s);
  ctx.stroke();
  // molinete
  ctx.fillStyle = '#93a1a6';
  circle(ctx, hand.x + 3 * s, hand.y + 6 * s, 3.8 * s);
  ctx.fill();
  ctx.strokeStyle = '#58666b';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.arc(hand.x + 3 * s, hand.y + 6 * s, 6 * s, 0.6, 4.4);
  ctx.stroke();
  if (sim.state === 'fight' && sim.holding) {
    const ang = sim.reelPhase;
    ctx.strokeStyle = 'rgba(240,250,255,.7)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(hand.x + 3 * s, hand.y + 6 * s);
    ctx.lineTo(hand.x + 3 * s + Math.cos(ang) * 7 * s, hand.y + 6 * s + Math.sin(ang) * 7 * s);
    ctx.stroke();
  }
  ctx.restore();

  // braço da frente segurando a vara
  const shoulder = { x: env.view.charX + 6 * s, y: env.view.deckY - 48 * s + (sim.G?.equipped?.spot === 'boat' ? 12 * s : sim.G?.equipped?.spot === 'island' ? -9 * s : 0) };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(48,30,18,.25)';
  ctx.lineWidth = 8.4 * s;
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.quadraticCurveTo(shoulder.x + 10 * s, shoulder.y + 8 * s, hand.x, hand.y);
  ctx.stroke();
  ctx.strokeStyle = '#f7ecd7';
  ctx.lineWidth = 7 * s;
  ctx.beginPath();
  ctx.moveTo(shoulder.x, shoulder.y);
  ctx.quadraticCurveTo(shoulder.x + 10 * s, shoulder.y + 8 * s, hand.x, hand.y);
  ctx.stroke();
  ctx.fillStyle = '#f3c79c';
  circle(ctx, hand.x, hand.y, 4.2 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(48,30,18,.28)';
  ctx.lineWidth = 1 * s;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.25)';
  circle(ctx, hand.x - 1 * s, hand.y - 1.2 * s, 1.6 * s);
  ctx.fill();
  ctx.restore();

  const showLine = sim.state === 'cast' || sim.state === 'waiting' || sim.state === 'bite' || sim.state === 'fight';
  if (!showLine) return;
  const b = sim.bobber;
  const taut = sim.state === 'fight' || sim.state === 'bite';
  const sag = taut ? 0 : 9 * s;

  ctx.strokeStyle = taut ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  const mx = (tip.x + b.x) / 2;
  const my = (tip.y + b.y) / 2 + sag;
  ctx.quadraticCurveTo(mx, my, b.x, b.y);
  ctx.stroke();

  if (sim.state === 'cast') return;

  // boia
  ctx.save();
  ctx.translate(b.x, b.y + (sim.dip || 0) * 0.5);
  const tilt = sim.state === 'fight' ? Math.sin(env.t * 14) * 0.25 : Math.sin(env.t * 2.2) * 0.06;
  ctx.rotate(tilt);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath();
  ctx.ellipse(0, 9 * s, 8 * s, 2.4 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f7f2e4';
  ctx.beginPath();
  ctx.ellipse(0, 1.4 * s, 5.4 * s, 7.6 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e2574c';
  ctx.beginPath();
  ctx.ellipse(0, -2.6 * s, 5.4 * s, 4.8 * s, 0, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = '#2f3a3f';
  ctx.beginPath();
  ctx.arc(-1.4 * s, -1.8 * s, 1.2 * s, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f7f2e4';
  ctx.fillRect(-1.2 * s, -11.4 * s, 2.4 * s, 4.6 * s);
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath();
  ctx.ellipse(-1.8 * s, -3.4 * s, 1.6 * s, 1 * s, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (sim.state === 'waiting' || sim.state === 'bite' || sim.state === 'fight') {
    const k = sim.state === 'bite' ? 1.7 : 1.1;
    ctx.strokeStyle = 'rgba(232,255,250,.3)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(b.x, env.waterY + 2, 17 * s * k + Math.sin(env.t * 3) * 2, 3.6 * s, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232,255,250,.16)';
    ctx.beginPath();
    ctx.ellipse(b.x, env.waterY + 2, 27 * s * k, 5 * s, 0, 0, TAU);
    ctx.stroke();
    if (sim.state === 'fight') {
      const fo = 0.5 + Math.sin(env.t * 9) * 0.5;
      ctx.fillStyle = `rgba(235,255,250,${0.4 + fo * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(b.x, env.waterY + 3, (14 + fo * 8) * s, (3 + fo * 2) * s, 0, 0, TAU);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = env.t * 5 + i * 1.7;
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * 15 * s, env.waterY + Math.sin(a) * 3 * s, (1.4 + (i % 2) * 0.9) * s, 0, TAU);
        ctx.fill();
      }
    }
  }
}

function drawForeground(ctx, env) {
  const { H, waterY, pal, view, scenery } = env;
  const s = view.scale;

  for (const r of scenery.reeds) {
    const sway = Math.sin(env.t * 0.8 + r.ph) * 7 * s;
    const topY = waterY - r.h;
    ctx.strokeStyle = rgba(mixHex(pal.treeDark, '#1a2a22', 0.2), 0.95);
    ctx.lineWidth = r.w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r.x, waterY + 24 * s);
    ctx.quadraticCurveTo(r.x + sway * 0.35, waterY - r.h * 0.5, r.x + sway, topY);
    ctx.stroke();
    // folhas
    for (let i = 0; i < r.leaves; i++) {
      const t = 0.25 + i * 0.16;
      const lx = r.x + sway * t;
      const ly = lerp(waterY + 18 * s, topY, t);
      const dir = i % 2 ? 1 : -1;
      ctx.strokeStyle = rgba(mixHex(pal.treeDark, '#2a4a30', 0.3), 0.9);
      ctx.lineWidth = r.w * 0.8;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(lx + dir * 12 * s, ly - 6 * s, lx + dir * 22 * s, ly - 16 * s);
      ctx.stroke();
    }
    // espiga
    ctx.fillStyle = rgba(mixHex(pal.treeDark, '#4a3a22', 0.35), 0.95);
    ctx.beginPath();
    ctx.ellipse(r.x + sway, topY - 3 * s, 2.2 * s, 8 * s, 0.08, 0, TAU);
    ctx.fill();
  }

  // tufos de grama nas bordas
  for (const g of scenery.grassTufts) {
    if (g.edge < 0.55) continue;
    const sway = Math.sin(env.t * 1.4 + g.ph) * 2 * s;
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = rgba(mixHex(pal.treeDark, '#223a2a', 0.3), 0.85);
      ctx.lineWidth = 1.5 * s;
      ctx.beginPath();
      ctx.moveTo(g.x + (i - 1.5) * 3 * s, H);
      ctx.quadraticCurveTo(g.x + (i - 1.5) * 5 * s + sway, H - g.h * 0.6, g.x + (i - 1.5) * 7 * s + sway, H - g.h);
      ctx.stroke();
    }
  }

  // canto inferior esquerdo
  ctx.fillStyle = rgba(pal.waterDeep, 0.42);
  ctx.beginPath();
  ctx.ellipse(-10 * s, H + 12 * s, view.W * 0.17, H * 0.15, 0, 0, TAU);
  ctx.fill();
}

/* ---------------- composição ---------------- */
export function drawWorld(ctx, env) {
  const { W, H, waterY, pal, sim } = env;
  const sc = env.scenery;

  const hour = env.hour;
  const sunP = (hour - 5.6) / 12.8;
  env.sunP = sunP;
  env.sunX = W * (0.04 + 0.92 * clamp(sunP, -0.08, 1.08));
  env.sunY = waterY - Math.pow(Math.max(0, Math.sin(clamp(sunP, 0, 1) * Math.PI)), 0.62) * waterY * 0.88 - 8;
  let mp = ((hour - 18.1 + 24) % 24) / 12.6;
  env.moonP = mp;
  env.moonX = W * (0.94 - 0.88 * clamp(mp, 0, 1));
  env.moonY = waterY - Math.pow(Math.max(0, Math.sin(clamp(mp, 0, 1) * Math.PI)), 0.7) * waterY * 0.8 - 6;

  drawSky(ctx, env);
  for (const c of sc.clouds) drawCloud(ctx, c, pal, env.t, W);
  env.life.drawSky(ctx, env);
  drawFarShore(ctx, env);
  drawWaterSurface(ctx, env);
  drawUnderwaterBase(ctx, env);
  drawPlants(ctx, env);

  const spot = sim?.G?.equipped?.spot || 'pier';
  if (spot === 'island') drawIslandPlatform(ctx, env);

  drawUnderwaterLife(ctx, env);
  env.fx.drawUnder(ctx, env);

  if (spot === 'pier') drawDock(ctx, env);
  if (spot === 'boat') drawBoatPlatform(ctx, env);
  drawAngler(ctx, env);
  drawRodAndLine(ctx, env);
  env.life.drawSurfaceLife(ctx, env);
  env.fx.drawSurface(ctx, env);

  if (pal.gradeA > 0.001) {
    ctx.fillStyle = rgba(pal.grade, pal.gradeA);
    ctx.fillRect(0, 0, W, H);
  }

  env.fx.drawOver(ctx, env);
  drawForeground(ctx, env);

  // vinheta
  const vg = ctx.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
  vg.addColorStop(0, 'rgba(6,14,20,0)');
  vg.addColorStop(1, 'rgba(6,14,20,.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  const topG = vgrad(ctx, 0, 0, H * 0.16, [[0, 'rgba(8,18,26,.2)'], [1, 'rgba(8,18,26,0)']]);
  ctx.fillStyle = topG;
  ctx.fillRect(0, 0, W, H * 0.16);
}
