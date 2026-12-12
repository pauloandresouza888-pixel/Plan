/* sim.js — arremesso, espera, fisgada e a briga */
import { clamp, lerp, rand, chance, smoothstep, easeOutCubic } from './util.js';
import { rollCatch, buildCatch, DEPTHS } from './species.js';
import { gearStats } from './gear.js';

export const DEPTH_KEY = { raso: 0.16, medio: 0.5, fundo: 0.9 };

export function computeRodPose(sim, view) {
  const s = view.scale;
  const hand = { x: view.charX + 15 * s, y: view.deckY - 47 * s };
  const ang = sim.rodAngle;
  const len = 80 * s;
  const bend = sim.rodBend;
  const tip = {
    x: hand.x + Math.cos(ang) * len,
    y: hand.y + Math.sin(ang) * len + bend * 0.42,
  };
  const ctrl = {
    x: hand.x + Math.cos(ang + 0.16) * len * 0.55,
    y: hand.y + Math.sin(ang + 0.16) * len * 0.55 + bend * 0.18,
  };
  return { hand, tip, ctrl, angle: ang, len, bend };
}

export class FishingSim {
  constructor(G, hooks = {}) {
    this.G = G;
    this.hooks = hooks;
    this.state = 'idle';
    this.power = 0;
    this.chargeT = 0;
    this.bobber = { x: 0, y: 0 };
    this.flight = null;
    this.target = null;
    this.fight = null;
    this.catchItem = null;
    this.depth = 'medio';
    this.baitY = 0;
    this.waitT = 0;
    this.biteT = 0;
    this.biteWindow = 1;
    this.nibbles = [];
    this.retryT = 0;
    this.fleeT = 0;
    this.needsTarget = false;
    this.rodAngle = -0.6;
    this.rodBend = 0;
    this.reelPhase = 0;
    this.holding = false;
    this.dip = 0;
    this.pose = null;
    this.snapT = 0;
    this.t = 0;
    this.castCount = 0;
    this.hookPoint = { x: 0, y: 0 };
    this.pendingTime = 0;
  }

  _stats() { return gearStats(this.G); }

  get busy() {
    return this.state === 'cast' || this.state === 'charging' || this.state === 'snapped';
  }

  press(view) {
    switch (this.state) {
      case 'idle':
        this.beginCharge();
        return 'charge';
      case 'waiting':
        this.reelIn('manual');
        return 'reel';
      case 'bite':
        this.hook(view);
        return 'hook';
      case 'fight':
        this.holding = true;
        return 'hold';
      default:
        return null;
    }
  }

  release(view) {
    if (this.state === 'charging') {
      this.cast(view);
      return 'cast';
    }
    if (this.state === 'fight') {
      this.holding = false;
      return 'release';
    }
    return null;
  }

  beginCharge() {
    this.state = 'charging';
    this.chargeT = 0;
    this.power = 0;
    this.hooks.onCharge?.();
  }

  cast(view) {
    const st = this._stats();
    const pose = computeRodPose(this, view);
    const p = clamp(this.power, 0.06, 1);
    const maxD = Math.min(view.W * 0.46, view.W - view.charX - 110) * st.reach;
    const endX = clamp(pose.tip.x + 60 * view.scale + p * maxD, pose.tip.x + 40, view.W - 32);
    const endY = view.waterY + 3;
    this.flight = {
      t: 0,
      dur: 0.42 + p * 0.38,
      x0: pose.tip.x, y0: pose.tip.y,
      x1: endX, y1: endY,
      arc: (46 + p * 78) * view.scale,
    };
    this.state = 'cast';
    this.rodAngle = 0.28;
    this.rodBend = 4;
    this.power = p;
    this.G.stats.casts += 1;
    this.castCount++;
    this.hooks.onCast?.(p, endX);
  }

  land(view) {
    const f = this.flight;
    this.bobber.x = f.x1;
    this.bobber.y = view.waterY;
    this.hookPoint = { x: f.x1, y: view.waterY };
    const p = this.power;
    this.depth = p < 0.4 ? 'raso' : p < 0.74 ? 'medio' : 'fundo';
    const waterH = view.H - view.waterY - 18;
    this.baitY = view.waterY + waterH * DEPTH_KEY[this.depth];
    this.flight = null;
    this.rodBend = 2;
    this.hooks.onSplash?.(f.x1, view.waterY, 0.35 + p * 0.5);
    this.startWait(view);
  }

  startWait(view, extra = 0) {
    const st = this._stats();
    const res = rollCatch({
      hour: this.G.hour,
      depth: this.depth,
      bait: this.G.equipped.bait,
      spot: this.G.equipped.spot,
      luck: this.G.luck + st.rareBonus,
      rod: st.reach,
    });
    const def = res.def;
    const sizeBoost = 0.9 + (st.reach - 1) * 0.4;
    const size = def.junk
      ? clamp(rand(def.len[0], def.len[1]), 8, 40) * 1.9
      : clamp(rand(def.len[0], def.len[1]) * 0.72, 22, 62) * sizeBoost * (0.92 + (def.spec?.bh || 0.4) * 0.45);

    const fromRight = chance(0.62);
    const startX = fromRight
      ? clamp(this.bobber.x + rand(90, 220), 0, view.W + 80)
      : clamp(this.bobber.x - rand(90, 220), -80, view.W);
    const baseDelay = (2.1 + rand(0, 2.3)) / st.baitSpeed + (def.rarity || 0) * 0.28 + extra;
    const delay = clamp(baseDelay, 1.1, 8.5);
    const dist = Math.abs(startX - this.bobber.x);
    const speed = clamp(dist / Math.max(0.8, delay * 0.85), 14, 90);

    this.target = {
      def,
      junk: !!def.junk,
      junkType: def.junk,
      spec: def.spec,
      size,
      x: startX,
      y: this.baitY + rand(-26, 26),
      dir: startX > this.bobber.x ? -1 : 1,
      speed,
      phase: rand(0, 6),
      arrived: false,
      flee: false,
      rarity: def.rarity || 0,
    };
    this.state = 'waiting';
    this.waitT = delay;
    this.biteT = 0;
    this.dip = 0;
    this.nibbles = [];
    if (chance(0.55)) {
      const n = chance(0.55) ? 1 : 2;
      for (let i = 0; i < n; i++) this.nibbles.push(rand(0.5, Math.max(0.7, delay - 0.45)));
      this.nibbles.sort((a, b) => a - b);
    }
    this.hooks.onWait?.(def);
  }

  reelIn(reason = 'manual') {
    const hadTarget = !!this.target;
    this.state = 'idle';
    this.target = null;
    this.flight = null;
    this.fight = null;
    this.nibbles = [];
    this.rodBend = 0;
    this.holding = false;
    this.hooks.onReelIn?.(reason, hadTarget);
  }

  hook(view) {
    const t = this.target;
    if (!t) { this.reelIn('empty'); return; }
    const st = this._stats();
    const result = buildCatch(t.def, { luck: this.G.luck + st.rareBonus + (this.luckBonus || 0), bigBonus: st.bigBonus });
    this.catchItem = result;
    const diff = t.def.junk ? 0.1 : clamp((t.def.diff || 0.3) + (result.len / Math.max(1, t.def.len[1])) * 0.08, 0.08, 1);
    this.fight = {
      tension: 0.34,
      progress: 0.05,
      time: 0,
      maxTime: 22,
      diff,
      pulling: false,
      pullT: 0,
      struggleT: rand(1.4, 2.6) * (1.3 - diff * 0.5),
      slack: 0,
      flash: 0,
      reel: 0,
      dangerT: 0,
      warned: false,
    };
    this.state = 'fight';
    this.biteT = 0;
    this.rodAngle = -0.75;
    this.rodBend = 16;
    this.hooks.onHook?.(t, result);
  }

  update(dt, view) {
    this.t += dt;
    const st = this._stats();

    // pose do braço / vara
    switch (this.state) {
      case 'charging':
        this.rodAngle = lerp(-0.6, -1.3, smoothstep(this.power));
        this.rodBend = -this.power * 6;
        break;
      case 'cast':
        this.rodAngle = lerp(0.3, -0.35, clamp((this.flight?.t || 0) / (this.flight?.dur || 1), 0, 1));
        break;
      case 'waiting':
        this.rodAngle = lerp(this.rodAngle, -0.62, 1 - Math.pow(0.001, dt));
        this.rodBend = lerp(this.rodBend, 2, 1 - Math.pow(0.02, dt));
        break;
      case 'bite':
        this.rodAngle = lerp(this.rodAngle, -0.75, 1 - Math.pow(0.001, dt));
        this.rodBend = 8;
        break;
      case 'fight': {
        const f = this.fight;
        const target = -0.85 - (f?.tension || 0) * 0.4;
        this.rodAngle = lerp(this.rodAngle, target, 1 - Math.pow(0.02, dt));
        this.rodBend = 12 + (f?.tension || 0) * 26;
        this.reelPhase += dt * (this.holding ? 14 : 3);
        break;
      }
      case 'idle':
        this.rodAngle = lerp(this.rodAngle, -0.6 + Math.sin(this.t * 0.9) * 0.02, 1 - Math.pow(0.05, dt));
        this.rodBend = lerp(this.rodBend, 0, 1 - Math.pow(0.02, dt));
        break;
      default:
        break;
    }

    if (this.state === 'charging') {
      this.chargeT += dt;
      this.power = clamp(this.chargeT / 1.05, 0, 1);
      if (this.chargeT > 1.05) this.power = 1;
    }

    if (this.state === 'cast' && this.flight) {
      const f = this.flight;
      f.t += dt;
      const u = clamp(f.t / f.dur, 0, 1);
      this.bobber.x = lerp(f.x0, f.x1, u);
      this.bobber.y = lerp(f.y0, f.y1, u) - Math.sin(Math.PI * u) * f.arc;
      if (u >= 1) this.land(view);
    }

    if (this.state === 'waiting') {
      this.bobber.y = view.waterY + Math.sin(this.t * 2.4) * 1.2 + this.dip;
      this.bobber.x = this.hookPoint.x;
      this.dip *= Math.pow(0.02, dt);
      const tg = this.target;

      if (tg && tg.flee) {
        tg.x += tg.dir * 85 * dt;
        tg.y += 26 * dt;
        tg.phase += dt * 4;
        this.fleeT -= dt;
        if (this.fleeT <= 0) this.startWait(view, rand(0.2, 1.0));
      } else {
        this.waitT -= dt;
        for (let i = this.nibbles.length - 1; i >= 0; i--) {
          this.nibbles[i] -= dt;
          if (this.nibbles[i] <= 0) {
            this.nibbles.splice(i, 1);
            this.dip = 3.4;
            this.hooks.onNibble?.(this.bobber.x);
          }
        }
        if (tg) {
          const dx = this.bobber.x - tg.x;
          const dy = this.baitY - tg.y;
          const d = Math.hypot(dx, dy);
          if (d > 12) {
            const sp = tg.speed;
            tg.x += (dx / (d || 1)) * sp * dt;
            tg.y += (dy / (d || 1)) * sp * 0.55 * dt;
            tg.dir = dx > 0 ? 1 : -1;
            tg.phase += dt * 5;
          } else {
            tg.arrived = true;
            tg.dir = this.bobber.x > tg.x ? 1 : -1;
            tg.phase += dt * 2.2;
            tg.y = this.baitY + Math.sin(this.t * 3) * 2;
          }
        }
        if (this.waitT <= 0) {
          this.state = 'bite';
          this.biteT = 0.9 * st.hookWindow;
          this.biteWindow = this.biteT;
          this.dip = 7;
          this.hooks.onBite?.(this.bobber.x, this.target);
        }
      }
    }

    if (this.state === 'bite') {
      this.biteT -= dt;
      this.bobber.y = view.waterY + 6 + Math.sin(this.t * 22) * 1.6;
      const tg = this.target;
      if (tg) {
        tg.x = lerp(tg.x, this.bobber.x - 6, 1 - Math.pow(0.001, dt));
        tg.y = lerp(tg.y, this.baitY - 4, 1 - Math.pow(0.001, dt));
        tg.phase += dt * 9;
      }
      if (this.biteT <= 0) {
        this.miss();
      }
    }

    if (this.state === 'fight' && this.fight) {
      this.updateFight(dt, view, st);
    }

    if (this.state === 'snapped') {
      this.snapT -= dt;
      this.rodBend *= Math.pow(0.05, dt);
      this.rodAngle = lerp(this.rodAngle, -0.5, 1 - Math.pow(0.05, dt));
      if (this.snapT <= 0) {
        this.state = 'idle';
        this.target = null;
        this.fight = null;
        this.catchItem = null;
      }
    }

    this.pose = computeRodPose(this, view);
  }

  miss() {
    const tg = this.target;
    if (tg) {
      tg.flee = true;
      tg.dir = tg.x < this.bobber.x ? -1 : 1;
    }
    this.state = 'waiting';
    this.fleeT = 0.9;
    this.waitT = 0;
    this.nibbles = [];
    this.hooks.onMiss?.(this.bobber.x);
  }

  updateFight(dt, view, st) {
    const f = this.fight;
    const tg = this.target;
    f.time += dt;
    f.flash = Math.max(0, f.flash - dt * 3);

    if (f.pulling) {
      f.pullT -= dt;
      if (f.pullT <= 0) {
        f.pulling = false;
        f.struggleT = (1.3 + rand(0, 1.1)) * (1.45 - f.diff * 0.7);
      }
    } else {
      f.struggleT -= dt;
      if (f.struggleT <= 0) {
        f.pulling = true;
        f.pullT = (0.3 + rand(0, 0.4)) * (0.8 + f.diff * 0.8);
        f.flash = 1;
        this.hooks.onPull?.(f.diff);
      }
    }

    const gain = st.tensionGain * (0.72 + f.diff * 0.34);
    if (this.holding) {
      f.tension += gain * dt * (f.pulling ? 1.8 : 1);
      const lineBoost = 0.86 + (st.snap - 0.96) * 0.9;
      const reel = (0.45 * (1 - f.diff) + 0.12) * lineBoost * (f.pulling ? 0.45 : 1);
      f.progress += reel * dt;
      f.reel += dt;
      this.hooks.onReelTick?.();
    } else {
      f.tension -= 0.75 * dt;
      f.progress -= 0.03 * dt;
      if (f.pulling) f.tension -= 0.1 * dt;
    }
    f.tension = clamp(f.tension, 0, 1.12);
    f.progress = clamp(f.progress, 0, 1);

    const snapAt = st.snap + 0.02;
    if (f.tension > 0.84 && !f.warned) {
      f.warned = true;
      this.hooks.onDanger?.(f.tension);
    }
    if (f.tension >= snapAt) {
      f.dangerT += dt;
      if (f.dangerT > 0.16) {
        this.snap();
        return;
      }
    } else {
      f.dangerT = Math.max(0, f.dangerT - dt * 2);
    }

    // linha frouxa demais por muito tempo
    if (f.tension < 0.07) f.slack += dt;
    else f.slack = Math.max(0, f.slack - dt * 0.6);

    // posição do float / peixe
    const bx = lerp(this.hookPoint.x, view.charX + 70 * view.scale, easeOutCubic(f.progress));
    this.bobber.x = bx + Math.sin(this.t * 9) * (f.pulling ? 7 : 2.5);
    this.bobber.y = view.waterY + 2 + Math.sin(this.t * 12) * (f.pulling ? 4 : 1.5);
    if (tg) {
      tg.x = lerp(tg.x, this.bobber.x - 10, 1 - Math.pow(0.002, dt));
      tg.y = lerp(tg.y, view.waterY + 12 + Math.sin(this.t * 7) * 5, 1 - Math.pow(0.0002, dt));
      tg.dir = this.bobber.x > tg.x ? 1 : -1;
      tg.phase += dt * (f.pulling ? 14 : 7);
    }

    if (f.slack > 4.2) {
      this.escape('slack');
      return;
    }
    if (f.progress >= 1) {
      this.landCatch(view);
      return;
    }
    if (f.time > f.maxTime) {
      this.escape('time');
    }
  }

  landCatch(view) {
    const result = this.catchItem;
    this.state = 'caught';
    this.holding = false;
    this.fight = null;
    this.rodBend = 14;
    this.hooks.onCatch?.(result, this.hookPoint.x, view.waterY);
  }

  snap() {
    this.state = 'snapped';
    this.snapT = 1.5;
    this.holding = false;
    this.hooks.onSnap?.(this.bobber.x);
    this.fight = null;
  }

  escape(reason) {
    this.state = 'snapped';
    this.snapT = 1.2;
    this.holding = false;
    this.hooks.onEscape?.(reason, this.bobber.x);
    this.fight = null;
  }

  finishCatch() {
    this.state = 'idle';
    this.target = null;
    this.catchItem = null;
    this.bobber.x = 0;
    this.bobber.y = 0;
    this.rodBend = 0;
  }
}
