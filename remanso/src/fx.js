/* fx.js — respingos, ondulações, vaga-lumes, névoa */
import { TAU, rand, clamp, rgba, lerp, easeOutCubic, pick } from './util.js';
import { drawFish, sparkle } from './fishart.js';

export class FX {
  constructor() {
    this.ripples = [];
    this.drops = [];
    this.bubbles = [];
    this.sparks = [];
    this.fireflies = [];
    this.motes = [];
    this.mist = [];
    this.leaves = [];
    this.jumps = [];
    this.bubbleTimer = 0;
    this.W = 1; this.H = 1; this.waterY = 1;
  }

  reset(W, H, waterY) {
    this.W = W; this.H = H; this.waterY = waterY;
    this.fireflies = Array.from({ length: 20 }, () => ({
      x: rand(-W * 0.1, W * 1.1), y: rand(waterY - H * 0.22, waterY + H * 0.06),
      ph: rand(0, TAU), sp: rand(0.15, 0.45), rad: rand(1.4, 2.8), drift: rand(-8, 8),
    }));
    this.motes = Array.from({ length: 26 }, () => ({
      x: rand(0, W), y: rand(waterY - H * 0.4, waterY), ph: rand(0, TAU), sp: rand(2, 8), r: rand(0.6, 1.6),
    }));
    this.mist = Array.from({ length: 6 }, (_, i) => ({
      x: rand(-W * 0.2, W), y: waterY - H * 0.03 + i * H * 0.012, w: rand(W * 0.35, W * 0.8),
      h: rand(H * 0.05, H * 0.12), sp: rand(3, 11), a: rand(0.05, 0.14), ph: rand(0, TAU),
    }));
    this.leaves = Array.from({ length: 5 }, () => ({
      x: rand(0, W), y: rand(waterY + 3, waterY + H * 0.03), rot: rand(0, TAU), sp: rand(4, 12), s: rand(3, 7), ph: rand(0, TAU),
    }));
    this.ripples.length = 0; this.drops.length = 0; this.bubbles.length = 0; this.sparks.length = 0; this.jumps.length = 0;
  }

  ripple(x, y, max = 30, dur = 0.9, a = 0.5) {
    this.ripples.push({ x, y, r: 2, max, dur, life: 0, a });
    if (this.ripples.length > 40) this.ripples.shift();
  }

  splash(x, y, power = 1) {
    const n = Math.round(8 + power * 14);
    for (let i = 0; i < n; i++) {
      const ang = rand(-Math.PI * 0.82, -Math.PI * 0.18);
      const sp = rand(40, 150) * (0.5 + power * 0.7);
      this.drops.push({ x: x + rand(-6, 6), y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: rand(1.2, 3.4), life: 0, max: rand(0.35, 0.8) });
    }
    this.ripple(x, y, 26 + power * 30, 0.75, 0.55);
    if (power > 0.7) this.ripple(x, y, 46 + power * 40, 1.2, 0.3);
    if (this.drops.length > 220) this.drops.splice(0, this.drops.length - 220);
  }

  sparkBurst(x, y, color = '#ffe9a6', count = 8, spread = 40) {
    for (let i = 0; i < count; i++) {
      const ang = rand(0, TAU);
      const sp = rand(10, spread);
      this.sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 12, r: rand(1.4, 3.4), life: 0, max: rand(0.6, 1.3), color });
    }
    if (this.sparks.length > 140) this.sparks.splice(0, this.sparks.length - 140);
  }

  bubblesAt(x, y, n = 5) {
    for (let i = 0; i < n; i++) {
      this.bubbles.push({ x: x + rand(-10, 10), y: y + rand(-6, 6), r: rand(1, 3.2), vy: rand(-26, -12), ph: rand(0, TAU), life: 0, max: rand(1.4, 3) });
    }
    if (this.bubbles.length > 90) this.bubbles.splice(0, this.bubbles.length - 90);
  }

  catchJump(x, y, spec, size, dir = -1, endX = null) {
    const x1 = endX != null ? endX : x + dir * rand(110, 170);
    this.jumps.push({
      x0: x, y0: y, x1, t: 0, dur: 1.15,
      h: rand(90, 140) + Math.min(90, Math.abs(x1 - x) * 0.22), spec, size,
      spin: (Math.random() < 0.5 ? -1 : 1) * rand(3, 6), dir,
    });
  }

  update(dt, env) {
    const { W, H, waterY } = env;
    this.W = W; this.H = H; this.waterY = waterY;

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life += dt;
      if (r.life > r.dur) { this.ripples.splice(i, 1); continue; }
      r.r = lerp(2, r.max, easeOutCubic(r.life / r.dur));
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life += dt;
      d.vy += 620 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life > d.max || d.y > waterY + 40) this.drops.splice(i, 1);
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.life += dt;
      b.y += b.vy * dt;
      b.x += Math.sin(b.life * 3 + b.ph) * 8 * dt;
      if (b.y < waterY + 4 || b.life > b.max) this.bubbles.splice(i, 1);
    }
    this.bubbleTimer -= dt;
    if (this.bubbleTimer <= 0) {
      this.bubbleTimer = rand(0.4, 1.6);
      this.bubblesAt(rand(0, W), H - rand(2, 30), 1 + (Math.random() < 0.4 ? 1 : 0));
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      s.vy += 90 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.98;
      if (s.life > s.max) this.sparks.splice(i, 1);
    }
    for (const f of this.fireflies) {
      f.ph += dt * f.sp * 2;
      f.x += Math.sin(f.ph * 0.6) * f.drift * dt;
      f.y += Math.cos(f.ph * 0.45) * 10 * dt;
      if (f.x < -30) f.x = W + 30;
      if (f.x > W + 30) f.x = -30;
      f.y = clamp(f.y, waterY - H * 0.3, waterY + H * 0.05);
    }
    for (const m of this.motes) {
      m.ph += dt * 0.6;
      m.x += (m.sp + Math.sin(m.ph) * 4) * dt;
      m.y += Math.cos(m.ph * 0.7) * 5 * dt;
      if (m.x > W + 10) m.x = -10;
    }
    for (const m of this.mist) {
      m.x += m.sp * dt;
      m.ph += dt * 0.25;
      if (m.x > W + m.w) m.x = -m.w;
    }
    for (const l of this.leaves) {
      l.x += l.sp * dt;
      l.rot += dt * 0.3;
      l.ph += dt;
      if (l.x > W + 20) l.x = -20;
    }
    for (let i = this.jumps.length - 1; i >= 0; i--) {
      const j = this.jumps[i];
      j.t += dt / j.dur;
      if (j.t >= 1) {
        this.splash(j.x1, waterY, 0.6);
        this.jumps.splice(i, 1);
      }
    }
  }

  drawUnder(ctx, env) {
    const { waterY } = env;
    for (const b of this.bubbles) {
      const a = clamp(1 - b.life / b.max, 0, 1) * 0.55;
      ctx.strokeStyle = `rgba(220,250,245,${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.stroke();
      if (b.r > 2.2) {
        ctx.fillStyle = `rgba(255,255,255,${a * 0.35})`;
        ctx.beginPath();
        ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.3, 0, TAU);
        ctx.fill();
      }
      if (b.y < waterY + 6) {
        ctx.fillStyle = `rgba(230,255,250,${a * 0.5})`;
        ctx.beginPath();
        ctx.ellipse(b.x, waterY + 1, b.r * 1.6, 1, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  drawSurface(ctx, env) {
    const { waterY, pal } = env;
    for (const r of this.ripples) {
      const k = r.life / r.dur;
      const a = (1 - k) * r.a;
      ctx.strokeStyle = rgba('#dffaf4', a * 0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, Math.max(1.2, r.r * 0.22), 0, 0, TAU);
      ctx.stroke();
    }
    for (const l of this.leaves) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(l.x, l.y + Math.sin(l.ph) * 1.4);
      ctx.rotate(l.rot);
      ctx.fillStyle = pal.treeMid;
      ctx.beginPath();
      ctx.ellipse(0, 0, l.s, l.s * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(pal.treeDark, 0.5);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-l.s, 0);
      ctx.lineTo(l.s, 0);
      ctx.stroke();
      ctx.restore();
    }
    for (const d of this.drops) {
      const a = clamp(1 - d.life / d.max, 0, 1);
      ctx.fillStyle = `rgba(226,250,246,${a * 0.9})`;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 0.85, d.r * 1.15, 0, 0, TAU);
      ctx.fill();
    }
    // espuma na superfície
    if (this.ripples.length) {
      const r = this.ripples[this.ripples.length - 1];
      if (r.r < r.max * 0.5) {
        ctx.fillStyle = rgba('#f4fffb', 0.24);
        ctx.beginPath();
        ctx.ellipse(r.x, waterY + 1, r.r * 0.6, 2.2, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  drawOver(ctx, env) {
    const { W, waterY, pal } = env;
    // névoa
    if (pal.mistA > 0.02) {
      for (const m of this.mist) {
        const a = pal.mistA * m.a * (0.7 + Math.sin(m.ph) * 0.3);
        const g = ctx.createRadialGradient(m.x + m.w / 2, m.y, 0, m.x + m.w / 2, m.y, m.w / 2);
        g.addColorStop(0, rgba(pal.skyLow, a));
        g.addColorStop(1, rgba(pal.skyLow, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(m.x + m.w / 2, m.y, m.w / 2, m.h, 0, 0, TAU);
        ctx.fill();
      }
    }
    // poeira de sol / pólen
    if (pal.dayness > 0.2) {
      for (const m of this.motes) {
        const a = 0.14 * pal.dayness * (0.5 + Math.sin(m.ph) * 0.5);
        ctx.fillStyle = rgba('#fff6d8', a);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      }
    }
    // vaga-lumes
    if (pal.fireflyA > 0.05) {
      for (const f of this.fireflies) {
        const pulse = 0.5 + Math.sin(f.ph * 1.7) * 0.5;
        const a = pal.fireflyA * pulse;
        if (a < 0.05) continue;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 10);
        g.addColorStop(0, `rgba(255,246,170,${a * 0.8})`);
        g.addColorStop(0.35, `rgba(240,255,150,${a * 0.28})`);
        g.addColorStop(1, 'rgba(220,255,140,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 10, 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(255,255,220,${a})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.rad * 0.55, 0, TAU);
        ctx.fill();
      }
    }
    // brilhos
    for (const s of this.sparks) {
      const a = clamp(1 - s.life / s.max, 0, 1);
      ctx.globalAlpha = a;
      sparkle(ctx, s.x, s.y, s.r * (0.6 + a * 0.8), s.color, a);
    }
    ctx.globalAlpha = 1;
    // peixe saltando
    for (const j of this.jumps) {
      const t = clamp(j.t, 0, 1);
      const x = lerp(j.x0, j.x1, t);
      const y = waterY - Math.sin(Math.PI * t) * j.h;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * Math.PI * 2) * 0.5 * j.spin * 0.4 + (j.spin > 0 ? t * j.spin : -t * j.spin) * 0.5);
      drawFish(ctx, j.spec, 0, 0, j.size, j.dir, t * 4, { alpha: 1, phase: 1 });
      ctx.restore();
    }
  }
}
