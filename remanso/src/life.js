/* life.js — peixinhos de fundo, patos e pássaros */
import { SPECIES } from './species.js';

const AMBIENT_IDS = ['lambari', 'piaba', 'tilapia', 'curimbata', 'traira', 'pacu', 'piapara'];
const AMBIENT = SPECIES.filter((s) => AMBIENT_IDS.includes(s.id));

import { drawFish } from './fishart.js';
import { rand, TAU, clamp, lerp, rgba, pick, chance } from './util.js';

export class LakeLife {
  constructor() {
    this.fish = [];
    this.ducks = [];
    this.birds = [];
    this.birdTimer = 5;
    this.W = 1; this.H = 1; this.waterY = 1;
  }

  reset(W, H, waterY) {
    this.W = W; this.H = H; this.waterY = waterY;
    this.fish = Array.from({ length: 13 }, (_, i) => this.makeFish(true, i));
    this.ducks = [
      { x: W * 0.7, y: waterY - 2, dir: -1, sp: 7, ph: 0, scale: 1 },
      { x: W * 0.88, y: waterY - 1, dir: -1, sp: 5, ph: 2.1, scale: 0.78 },
    ];
    this.birds = [];
    this.birdTimer = 4;
  }

  makeFish(initial = false, i = 0) {
    const def = pick(AMBIENT);
    const deep = rand(0, 1);
    const y = lerp(this.waterY + this.H * 0.05, this.H - 12, deep);
    const dir = chance(0.5) ? -1 : 1;
    return {
      def, spec: def.spec,
      x: initial ? rand(0, this.W) : dir > 0 ? -70 : this.W + 70,
      y, dir,
      size: rand(22, 42) * (0.82 + (def.spec.bh || 0.4)) * (1 - deep * 0.14),
      sp: rand(8, 22) * (1 - deep * 0.3),
      ph: rand(0, TAU),
      depthK: clamp((y - this.waterY) / (this.H - this.waterY), 0, 1),
      flees: rand(0.6, 1.4),
      i,
    };
  }

  update(dt, env) {
    const { W, H, waterY, pal, sim } = env;
    this.W = W; this.H = H; this.waterY = waterY;
    const night = pal.nightness;

    for (let k = 0; k < this.fish.length; k++) {
      let f = this.fish[k];
      f.ph += dt * (0.8 + f.sp * 0.04);
      const targetY = f.y + Math.sin(f.ph * 0.7) * 6 * dt;
      f.y = clamp(lerp(f.y, targetY, 0.5), waterY + 10, H - 10);

      // foge do anzol
      if (sim && (sim.state === 'waiting' || sim.state === 'bite') && sim.bobber) {
        const bx = sim.bobber.x;
        if (Math.abs(f.x - bx) < 90 && Math.abs(f.y - sim.baitY) < 70) {
          f.dir = f.x < bx ? -1 : 1;
          f.x += f.dir * f.flees * 40 * dt;
        }
      }
      f.x += f.dir * f.sp * dt;
      if (Math.random() < 0.0015) f.dir *= -1;

      if (f.x < -90 || f.x > W + 90) {
        this.fish[k] = this.makeFish(false, k);
      }
      if (Math.random() < 0.0009) {
        this.fish[k] = { ...f, y: rand(waterY + 14, H - 14) };
      }
    }

    for (const d of this.ducks) {
      const speed = d.sp * (1 - night * 0.7);
      d.x += d.dir * speed * dt;
      d.ph += dt * 1.6;
      if (d.x < W * 0.45) d.dir = 1;
      if (d.x > W + 60) { d.x = -60; }
      if (d.x > W * 0.98 && d.dir > 0) d.dir = -1;
      if (Math.random() < 0.006 && env.fx) {
        env.fx.ripple(d.x + d.dir * 16, waterY + 2, 22, 1.6, 0.18);
      }
    }

    // pássaros
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = rand(6, 16);
      if (pal.birdA > 0.35) {
        const n = 3 + Math.floor(rand(0, 4));
        const y = rand(waterY * 0.12, waterY * 0.5);
        const dir = chance(0.5) ? 1 : -1;
        const baseX = dir > 0 ? -80 : W + 80;
        for (let i = 0; i < n; i++) {
          this.birds.push({ x: baseX - dir * i * rand(18, 34), y: y + rand(-14, 14), dir, sp: rand(34, 54), ph: rand(0, TAU), s: rand(0.7, 1.2) });
        }
      }
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i];
      b.x += b.dir * b.sp * dt;
      b.y += Math.sin(b.ph + b.x * 0.01) * 4 * dt;
      b.ph += dt * 7;
      if (b.x < -120 || b.x > W + 120) this.birds.splice(i, 1);
    }
  }

  drawUnder(ctx, env) {
    const sorted = [...this.fish].sort((a, b) => a.depthK - b.depthK);
    for (const f of sorted) {
      const fog = 0.42 + f.depthK * 0.4;
      const alpha = clamp(0.97 - f.depthK * 0.22, 0.6, 0.97) * (1 - env.pal.nightness * 0.18);
      if (env.pal.nightness > 0.6 && !env.lantern) {
        drawFish(ctx, f.spec, f.x, f.y, f.size, f.dir, f.ph, { alpha: alpha * 0.55, phase: f.ph, silhouette: true });
      } else {
        drawFish(ctx, f.spec, f.x, f.y, f.size, f.dir, f.ph, { alpha, phase: f.ph });
      }
      // névoa de profundidade
      if (f.depthK > 0.3) {
        ctx.globalAlpha = (f.depthK - 0.3) * 0.14;
        ctx.fillStyle = env.pal.fog;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.size * 0.5, f.size * 0.28, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  drawSurfaceLife(ctx, env) {
    const { pal, waterY } = env;
    for (const d of this.ducks) {
      const bob = Math.sin(d.ph) * 1.6;
      const y = waterY - 8 * d.scale + bob;
      ctx.save();
      ctx.translate(d.x, y);
      ctx.scale(d.dir, 1);
      ctx.scale(d.scale, d.scale);
      // reflexo
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = pal.waterDeep;
      ctx.beginPath();
      ctx.ellipse(0, 9, 15, 3, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      // corpo
      const body = '#f2e6cd';
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 8.5, -0.06, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba('#6b5a44', 0.35);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      // cauda
      ctx.fillStyle = '#e2d2b4';
      ctx.beginPath();
      ctx.moveTo(-13, -3);
      ctx.lineTo(-22, -7);
      ctx.quadraticCurveTo(-19, 0, -22, 4);
      ctx.lineTo(-13, 4);
      ctx.closePath();
      ctx.fill();
      // asa
      ctx.fillStyle = '#d8c2a0';
      ctx.beginPath();
      ctx.ellipse(-1, -1.5, 8, 4.6, -0.12, 0, TAU);
      ctx.fill();
      // pescoço e cabeça
      ctx.strokeStyle = body;
      ctx.lineWidth = 5.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(10, -2);
      ctx.quadraticCurveTo(15, -10, 13, -14);
      ctx.stroke();
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(13, -15, 5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba('#6b5a44', 0.3);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(13, -15, 5, 0, TAU);
      ctx.stroke();
      // bico
      ctx.fillStyle = '#e8a23c';
      ctx.beginPath();
      ctx.moveTo(17, -16);
      ctx.lineTo(24, -14.5);
      ctx.lineTo(17.4, -12.6);
      ctx.closePath();
      ctx.fill();
      // olho
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath();
      ctx.arc(15, -16, 1.1, 0, TAU);
      ctx.fill();
      ctx.restore();
      // marolinha
      ctx.strokeStyle = rgba('#e8fffb', 0.2 * (1 - pal.nightness * 0.6));
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(d.x - d.dir * 18, waterY + 2, 28, 3, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
    }
  }

  drawSky(ctx, env) {
    const { pal } = env;
    if (pal.birdA <= 0.05) return;
    ctx.save();
    ctx.globalAlpha = clamp(pal.birdA, 0, 1) * 0.7;
    ctx.strokeStyle = rgba('#3a3b45', 0.8);
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    for (const b of this.birds) {
      const flap = Math.sin(b.ph) * 1;
      const s = b.s * 4.4;
      ctx.beginPath();
      ctx.moveTo(b.x - s, b.y + flap * 1.6);
      ctx.quadraticCurveTo(b.x - s * 0.4, b.y - s * 0.5 + flap, b.x, b.y);
      ctx.quadraticCurveTo(b.x + s * 0.4, b.y - s * 0.5 + flap, b.x + s, b.y + flap * 1.6);
      ctx.stroke();
    }
    ctx.restore();
  }
}
