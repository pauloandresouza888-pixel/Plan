/* fishart.js — peixes desenhados na mão, em código */
import { TAU, clamp, rgba, shade, mixHex, rand } from './util.js';

function bodyPath(ctx, L, h) {
  const nX = 0.5 * L;
  ctx.beginPath();
  ctx.moveTo(nX, 0);
  ctx.bezierCurveTo(0.34 * L, -0.44 * h, 0.04 * L, -0.52 * h, -0.22 * L, -0.43 * h);
  ctx.bezierCurveTo(-0.34 * L, -0.37 * h, -0.4 * L, -0.24 * h, -0.44 * L, -0.13 * h);
  ctx.lineTo(-0.44 * L, 0.13 * h);
  ctx.bezierCurveTo(-0.4 * L, 0.24 * h, -0.34 * L, 0.37 * h, -0.22 * L, 0.43 * h);
  ctx.bezierCurveTo(0.04 * L, 0.52 * h, 0.34 * L, 0.44 * h, nX, 0);
  ctx.closePath();
}

function tailPath(ctx, L, h, kind) {
  const bx = -0.42 * L;
  ctx.beginPath();
  if (kind === 'fork') {
    ctx.moveTo(bx, -0.1 * h);
    ctx.quadraticCurveTo(bx - 0.16 * L, -0.16 * h, bx - 0.3 * L, -0.52 * h);
    ctx.quadraticCurveTo(bx - 0.2 * L, -0.16 * h, bx - 0.1 * L, 0);
    ctx.quadraticCurveTo(bx - 0.2 * L, 0.16 * h, bx - 0.3 * L, 0.52 * h);
    ctx.quadraticCurveTo(bx - 0.16 * L, 0.16 * h, bx, 0.1 * h);
    ctx.closePath();
  } else if (kind === 'long') {
    ctx.moveTo(bx, -0.1 * h);
    ctx.quadraticCurveTo(bx - 0.3 * L, -0.3 * h, bx - 0.42 * L, -0.18 * h);
    ctx.quadraticCurveTo(bx - 0.3 * L, 0, bx - 0.42 * L, 0.18 * h);
    ctx.quadraticCurveTo(bx - 0.3 * L, 0.3 * h, bx, 0.1 * h);
    ctx.closePath();
  } else if (kind === 'round') {
    ctx.moveTo(bx, -0.12 * h);
    ctx.bezierCurveTo(bx - 0.26 * L, -0.34 * h, bx - 0.32 * L, 0.2 * h, bx, 0.12 * h);
    ctx.closePath();
  } else {
    // fan
    ctx.moveTo(bx, -0.14 * h);
    ctx.quadraticCurveTo(bx - 0.24 * L, -0.2 * h, bx - 0.3 * L, -0.5 * h);
    ctx.quadraticCurveTo(bx - 0.16 * L, -0.3 * h, bx - 0.02 * L, -0.02 * h);
    ctx.quadraticCurveTo(bx - 0.16 * L, 0.3 * h, bx - 0.3 * L, 0.5 * h);
    ctx.quadraticCurveTo(bx - 0.24 * L, 0.2 * h, bx, 0.14 * h);
    ctx.closePath();
  }
}

function dorsalPath(ctx, L, h, kind) {
  ctx.beginPath();
  if (kind === 'tall') {
    ctx.moveTo(0.16 * L, -0.42 * h);
    ctx.quadraticCurveTo(0.1 * L, -0.95 * h, -0.12 * L, -0.8 * h);
    ctx.quadraticCurveTo(-0.02 * L, -0.6 * h, -0.12 * L, -0.4 * h);
    ctx.closePath();
  } else if (kind === 'low') {
    ctx.moveTo(0.14 * L, -0.44 * h);
    ctx.quadraticCurveTo(0.0 * L, -0.72 * h, -0.2 * L, -0.44 * h);
    ctx.closePath();
  }
}

function analPath(ctx, L, h) {
  ctx.beginPath();
  ctx.moveTo(-0.18 * L, 0.42 * h);
  ctx.quadraticCurveTo(-0.26 * L, 0.72 * h, -0.36 * L, 0.4 * h);
  ctx.closePath();
}

function drawPattern(ctx, L, h, spec, seed) {
  const pat = spec.pattern || 'none';
  if (pat === 'none') return;
  ctx.save();
  bodyPath(ctx, L, h);
  ctx.clip();
  const c = spec.patternColor || shade(spec.body, -0.35);
  if (pat === 'spots') {
    const r = Math.max(1, L * 0.028);
    for (let i = 0; i < 12; i++) {
      const sx = (Math.sin(i * 2.3 + seed) * 0.5 + Math.cos(i * 1.7) * 0.5) * 0.36 * L + 0.02 * L;
      const sy = Math.sin(i * 3.1 + seed * 2) * 0.36 * h;
      ctx.fillStyle = rgba(c, 0.72);
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * (0.8 + (i % 3) * 0.22), r * (1.05 - (i % 2) * 0.2), i, 0, TAU);
      ctx.fill();
    }
  } else if (pat === 'stripes' || pat === 'bands') {
    const n = pat === 'bands' ? 6 : 9;
    const w = (pat === 'bands' ? 0.045 : 0.022) * L;
    for (let i = 0; i < n; i++) {
      const x = 0.34 * L - (i + 0.5) * (0.78 * L / n);
      ctx.fillStyle = rgba(c, pat === 'bands' ? 0.62 : 0.42);
      ctx.beginPath();
      ctx.moveTo(x, -0.55 * h);
      ctx.quadraticCurveTo(x + w * 1.6, 0, x, 0.55 * h);
      ctx.lineTo(x + w, 0.55 * h);
      ctx.quadraticCurveTo(x + w * 2.4, 0, x + w, -0.55 * h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pat === 'scales') {
    ctx.strokeStyle = rgba(c, 0.3);
    ctx.lineWidth = Math.max(0.6, L * 0.008);
    for (let row = -2; row <= 2; row++) {
      for (let col = -3; col <= 3; col++) {
        const sx = col * L * 0.12 + (row % 2 ? L * 0.06 : 0);
        const sy = row * h * 0.18;
        ctx.beginPath();
        ctx.arc(sx, sy, L * 0.062, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
    }
  } else if (pat === 'pinkline') {
    ctx.fillStyle = rgba(c, 0.55);
    ctx.beginPath();
    ctx.ellipse(0, 0.02 * h, 0.44 * L, 0.1 * h, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawFish(ctx, spec, x, y, size, dir = 1, t = 0, opts = {}) {
  const L = Math.max(6, size);
  const h = L * (spec.bh || 0.42);
  const alpha = opts.alpha != null ? opts.alpha : 1;
  if (alpha <= 0.01) return;
  const phase = opts.phase || 0;
  const wig = opts.freeze ? 0 : Math.sin(t * 5.4 + phase) * (opts.wiggle != null ? opts.wiggle : 0.16);
  const silhouette = !!opts.silhouette;

  ctx.save();
  ctx.globalAlpha = alpha;

  if (spec.glow && !silhouette && opts.noGlow !== true) {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, L * 0.92);
    gr.addColorStop(0, rgba(spec.glow, 0.28 + (opts.glowPulse || 0) * 0.14));
    gr.addColorStop(0.55, rgba(spec.glow, 0.09));
    gr.addColorStop(1, rgba(spec.glow, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, L * 0.92, 0, TAU);
    ctx.fill();
  }

  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.rotate(wig * 0.05);

  const body = silhouette ? '#2a3b45' : spec.body || '#a8c4cc';
  const belly = silhouette ? '#2a3b45' : spec.belly || mixHex(body, '#ffffff', 0.55);
  const fin = silhouette ? '#2a3b45' : spec.fin || shade(body, -0.2);
  const line = silhouette ? '#2a3b45' : (spec.outline || shade(body, -0.5));
  const lw = Math.max(1, L * 0.022);

  // cauda
  ctx.save();
  ctx.translate(-0.4 * L, 0);
  ctx.rotate(wig * 0.55);
  tailPath(ctx, L, h, spec.tail || 'fan');
  ctx.fillStyle = fin;
  ctx.globalAlpha = alpha * (silhouette ? 1 : 0.95);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = rgba(line, 0.55);
  ctx.lineWidth = lw * 0.8;
  ctx.stroke();
  ctx.restore();

  // nadadeira dorsal / anal
  if (spec.dorsal && spec.dorsal !== 'none') {
    dorsalPath(ctx, L, h, spec.dorsal);
    ctx.fillStyle = fin;
    ctx.fill();
    ctx.strokeStyle = rgba(line, 0.4);
    ctx.lineWidth = lw * 0.7;
    ctx.stroke();
  }
  analPath(ctx, L, h);
  ctx.fillStyle = fin;
  ctx.globalAlpha = alpha * 0.8;
  ctx.fill();
  ctx.globalAlpha = alpha;

  // corpo
  bodyPath(ctx, L, h);
  const bg = ctx.createLinearGradient(0, -0.5 * h, 0, 0.55 * h);
  bg.addColorStop(0, silhouette ? '#2a3b45' : mixHex(body, '#08161c', 0.3));
  bg.addColorStop(0.34, silhouette ? '#2a3b45' : body);
  bg.addColorStop(1, silhouette ? '#2a3b45' : mixHex(body, belly, 0.8));
  ctx.fillStyle = bg;
  ctx.fill();

  if (!silhouette) {
    drawPattern(ctx, L, h, spec, opts.seed || 1);

    // barriga
    ctx.save();
    bodyPath(ctx, L, h);
    ctx.clip();
    const bgr = ctx.createLinearGradient(0, 0, 0, 0.55 * h);
    bgr.addColorStop(0, rgba(belly, 0));
    bgr.addColorStop(1, rgba(belly, 0.85));
    ctx.fillStyle = bgr;
    ctx.fillRect(-0.5 * L, -0.1 * h, L, 0.7 * h);

    // linha lateral
    ctx.strokeStyle = rgba(shade(body, -0.32), 0.32);
    ctx.lineWidth = Math.max(0.8, L * 0.012);
    ctx.beginPath();
    ctx.moveTo(0.34 * L, -0.02 * h);
    ctx.quadraticCurveTo(0, -0.12 * h, -0.32 * L, -0.02 * h);
    ctx.stroke();

    // reflexo de luz
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath();
    ctx.ellipse(0.06 * L, -0.24 * h, 0.3 * L, 0.1 * h, -0.12, 0, TAU);
    ctx.fill();
    ctx.restore();

    // nadadeira peitoral
    ctx.save();
    ctx.translate(0.16 * L, 0.2 * h);
    ctx.rotate(0.42 + wig * 0.2);
    ctx.fillStyle = rgba(fin, 0.9);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.16 * L, 0.055 * L, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(line, 0.3);
    ctx.lineWidth = lw * 0.6;
    ctx.stroke();
    ctx.restore();

    // guelra
    ctx.strokeStyle = rgba(line, 0.25);
    ctx.lineWidth = lw * 0.8;
    ctx.beginPath();
    ctx.arc(0.18 * L, 0, 0.2 * h, -1.15, 1.15);
    ctx.stroke();

    // olho
    const ex = 0.3 * L, ey = -0.13 * h, er = Math.max(1.5, L * 0.058);
    ctx.fillStyle = '#fdfaf0';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, TAU);
    ctx.fill();
    ctx.fillStyle = spec.eye || '#17252c';
    ctx.beginPath();
    ctx.arc(ex + er * 0.16, ey + er * 0.06, er * 0.62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.arc(ex + er * 0.4, ey - er * 0.3, er * 0.22, 0, TAU);
    ctx.fill();

    // boca
    ctx.strokeStyle = rgba('#20140f', 0.55);
    ctx.lineWidth = Math.max(1, L * 0.017);
    ctx.beginPath();
    ctx.moveTo(0.48 * L, 0.02 * h);
    ctx.quadraticCurveTo(0.42 * L, 0.14 * h, 0.35 * L, 0.1 * h);
    ctx.stroke();

    if (spec.teeth) {
      ctx.fillStyle = '#fffdf2';
      for (let i = 0; i < 4; i++) {
        const tx = 0.44 * L - i * L * 0.032;
        ctx.beginPath();
        ctx.moveTo(tx, 0.035 * h);
        ctx.lineTo(tx - L * 0.012, 0.09 * h);
        ctx.lineTo(tx - L * 0.024, 0.035 * h);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (spec.barbels) {
      ctx.strokeStyle = rgba(line, 0.6);
      ctx.lineWidth = Math.max(1, L * 0.012);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0.46 * L, 0.06 * h * s);
        ctx.quadraticCurveTo(0.58 * L, 0.2 * h * s + wig * h * 0.15, 0.52 * L, 0.42 * h * s);
        ctx.stroke();
      }
    }
  }

  // contorno
  bodyPath(ctx, L, h);
  ctx.strokeStyle = rgba(line, silhouette ? 0.9 : 0.7);
  ctx.lineWidth = lw * 1.15;
  ctx.stroke();
  ctx.restore();
}

export function drawJunk(ctx, type, x, y, size, rot = 0, alpha = 1) {
  const s = size;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineJoin = 'round';
  const ink = 'rgba(30,24,20,.45)';
  if (type === 'boot') {
    ctx.fillStyle = '#6b4a33';
    ctx.beginPath();
    ctx.moveTo(-0.2 * s, -0.5 * s);
    ctx.lineTo(0.16 * s, -0.5 * s);
    ctx.lineTo(0.2 * s, 0.05 * s);
    ctx.quadraticCurveTo(0.55 * s, 0.1 * s, 0.5 * s, 0.34 * s);
    ctx.lineTo(-0.28 * s, 0.34 * s);
    ctx.quadraticCurveTo(-0.34 * s, 0.0 * s, -0.2 * s, -0.1 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a3324';
    ctx.fillRect(-0.3 * s, 0.28 * s, 0.84 * s, 0.1 * s);
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.03;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,220,190,.5)';
    ctx.lineWidth = s * 0.02;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-0.1 * s, (-0.42 + i * 0.11) * s);
      ctx.lineTo(0.08 * s, (-0.44 + i * 0.11) * s);
      ctx.stroke();
    }
  } else if (type === 'bottle') {
    ctx.fillStyle = 'rgba(150,200,180,.65)';
    ctx.beginPath();
    ctx.moveTo(-0.14 * s, -0.5 * s);
    ctx.lineTo(0.14 * s, -0.5 * s);
    ctx.lineTo(0.14 * s, -0.3 * s);
    ctx.quadraticCurveTo(0.3 * s, -0.2 * s, 0.3 * s, 0.05 * s);
    ctx.lineTo(0.3 * s, 0.42 * s);
    ctx.quadraticCurveTo(0.3 * s, 0.5 * s, 0.2 * s, 0.5 * s);
    ctx.lineTo(-0.2 * s, 0.5 * s);
    ctx.quadraticCurveTo(-0.3 * s, 0.5 * s, -0.3 * s, 0.42 * s);
    ctx.lineTo(-0.3 * s, 0.05 * s);
    ctx.quadraticCurveTo(-0.3 * s, -0.2 * s, -0.14 * s, -0.3 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,150,130,.6)';
    ctx.lineWidth = s * 0.035;
    ctx.stroke();
    ctx.fillStyle = '#c8a06a';
    ctx.fillRect(-0.16 * s, -0.58 * s, 0.32 * s, 0.1 * s);
    ctx.fillStyle = 'rgba(255,250,225,.9)';
    ctx.save();
    ctx.rotate(0.12);
    ctx.fillRect(-0.14 * s, -0.06 * s, 0.28 * s, 0.3 * s);
    ctx.fillStyle = 'rgba(120,110,90,.7)';
    for (let i = 0; i < 3; i++) ctx.fillRect(-0.1 * s, (0.02 + i * 0.07) * s, 0.2 * s, s * 0.015);
    ctx.restore();
  } else if (type === 'can') {
    ctx.fillStyle = '#9aa8ad';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-0.26 * s, -0.34 * s, 0.52 * s, 0.68 * s, 0.06 * s) : ctx.rect(-0.26 * s, -0.34 * s, 0.52 * s, 0.68 * s);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = s * 0.03;
    ctx.stroke();
    ctx.fillStyle = 'rgba(180,90,60,.6)';
    ctx.fillRect(-0.26 * s, -0.08 * s, 0.52 * s, 0.2 * s);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillRect(-0.2 * s, -0.28 * s, 0.08 * s, 0.5 * s);
    ctx.fillStyle = '#8f6a4a';
    ctx.beginPath();
    ctx.ellipse(0.1 * s, -0.2 * s, 0.12 * s, 0.07 * s, 0.4, 0, TAU);
    ctx.fill();
  } else if (type === 'shell') {
    ctx.fillStyle = '#f3dcc4';
    ctx.beginPath();
    ctx.moveTo(0, 0.34 * s);
    ctx.quadraticCurveTo(-0.5 * s, 0.04 * s, -0.34 * s, -0.36 * s);
    ctx.quadraticCurveTo(0, -0.5 * s, 0.34 * s, -0.36 * s);
    ctx.quadraticCurveTo(0.5 * s, 0.04 * s, 0, 0.34 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,150,120,.65)';
    ctx.lineWidth = s * 0.025;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 0.3 * s);
      ctx.quadraticCurveTo(i * 0.1 * s, -0.1 * s, i * 0.09 * s, -0.4 * s);
      ctx.stroke();
    }
  } else if (type === 'coin') {
    const g = ctx.createLinearGradient(-0.3 * s, -0.3 * s, 0.3 * s, 0.3 * s);
    g.addColorStop(0, '#ffe9a6');
    g.addColorStop(0.5, '#f2b544');
    g.addColorStop(1, '#b97b1e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 0.38 * s, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,70,10,.45)';
    ctx.lineWidth = s * 0.03;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,70,10,.5)';
    ctx.beginPath();
    ctx.arc(0, 0, 0.26 * s, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath();
    ctx.arc(-0.1 * s, -0.12 * s, 0.1 * s, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawBait(ctx, kind, x, y, t, s = 10) {
  ctx.save();
  ctx.translate(x, y);
  const wig = Math.sin(t * 2.6) * 0.3;
  if (kind === 'minhoca') {
    ctx.strokeStyle = '#e6a0a8';
    ctx.lineWidth = s * 0.42;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, s * 0.2);
    ctx.quadraticCurveTo(-s * 0.1, -s * 0.5 + wig * s * 0.3, s * 0.2, s * 0.1);
    ctx.quadraticCurveTo(s * 0.42, s * 0.4, s * 0.5, s * 0.05 + wig * s * 0.1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = s * 0.1;
    ctx.beginPath();
    ctx.moveTo(-s * 0.4, s * 0.12);
    ctx.quadraticCurveTo(-s * 0.1, -s * 0.3, s * 0.12, s * 0.04);
    ctx.stroke();
  } else if (kind === 'milho') {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 ? '#ffcf4a' : '#ffdf7a';
      ctx.beginPath();
      ctx.ellipse((i - 1) * s * 0.34, Math.sin(t * 2 + i) * s * 0.08, s * 0.22, s * 0.3, 0.4, 0, TAU);
      ctx.fill();
    }
  } else if (kind === 'massa') {
    ctx.fillStyle = '#f6e0b0';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.42, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(210,170,110,.5)';
    ctx.beginPath();
    ctx.arc(s * 0.1, s * 0.08, s * 0.16, 0, TAU);
    ctx.fill();
  } else if (kind === 'viva') {
    drawFish(ctx, { bh: 0.4, body: '#bccbd2', belly: '#f0f4f2', fin: '#93a9b3', tail: 'fork', pattern: 'none', dorsal: 'low' }, 0, 0, s * 1.25, 1, t, { alpha: 0.95, wiggle: 0.3 });
  } else if (kind === 'colher') {
    const g = ctx.createLinearGradient(-s * 0.4, -s * 0.4, s * 0.4, s * 0.4);
    g.addColorStop(0, '#fff4c8');
    g.addColorStop(0.5, '#ffd05a');
    g.addColorStop(1, '#d99a2a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.3, s * 0.46, wig * 0.4, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,20,.5)';
    ctx.lineWidth = s * 0.06;
    ctx.stroke();
    ctx.strokeStyle = '#8b8f96';
    ctx.lineWidth = s * 0.09;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.44);
    ctx.lineTo(0, s * 0.66);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, s * 0.72, s * 0.12, 0.4, Math.PI - 0.4);
    ctx.stroke();
  }
  ctx.restore();
}

/* brilho / bolha genérica */
export function sparkle(ctx, x, y, r, color, a = 1) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.22, y - r * 0.22, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.22, y + r * 0.22, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.22, y + r * 0.22, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.22, y - r * 0.22, x, y - r);
  ctx.fill();
  ctx.restore();
}
