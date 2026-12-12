/* life3d.js — cardumes de verdade no lago 3D */
import { clamp, lerp, rand, TAU } from './util.js';
import { fishMesh } from './models3d.js';

const COLORS = [
  { body: '#6f8f7c', back: '#4a6b5a', belly: '#e6ddc2', fin: '#c9b07e' },
  { body: '#8a9aa8', back: '#5b6d7c', belly: '#e2e6e3', fin: '#b9c0bd' },
  { body: '#c2a468', back: '#8f7440', belly: '#f0e6c8', fin: '#d9b978' },
  { body: '#7f9c8e', back: '#4f7360', belly: '#dfe8d8', fin: '#a9c0a0' },
  { body: '#a98a7a', back: '#7b5a4a', belly: '#eadfd2', fin: '#caa892' },
];

function makeFish(x, z, depth, len, school) {
  const c = COLORS[(Math.random() * COLORS.length) | 0];
  return {
    x, z, depth, len,
    head: rand(0, TAU),
    speed: rand(0.55, 1.35),
    turn: rand(-0.5, 0.5),
    ph: rand(0, 9),
    mesh: fishMesh({ rings: 5, sides: 5, back: c.back, belly: c.belly, fin: c.fin }),
    color: c.body,
    scared: 0,
    school,
    ring: 0,
    jump: 0,
    jumpV: 0,
    surfaceT: rand(0.5, 6),
  };
}

export class LakeLife3D {
  constructor() {
    this.fish = [];
    this.schools = [];
    this.events = [];
    this.t = 0;
  }

  reset(boat) {
    const bx = boat ? boat.x : 0;
    const bz = boat ? boat.z : 0;
    this.fish = [];
    this.schools = [];
    this.events = [];
    for (let i = 0; i < 3; i++) {
      const a = rand(0, TAU), r = rand(18, 48);
      this.schools.push({
        x: bx + Math.sin(a) * r, z: bz + Math.cos(a) * r,
        head: rand(0, TAU), speed: rand(0.12, 0.34), r: rand(5, 9), ph: rand(0, 9),
      });
    }
    for (let i = 0; i < 18; i++) {
      const s = this.schools[i % this.schools.length];
      this.fish.push(makeFish(
        s.x + rand(-5, 5), s.z + rand(-5, 5),
        i % 5 === 0 ? rand(0.35, 0.75) : rand(0.9, 3.6),
        rand(0.35, 1.05), i % this.schools.length,
      ));
    }
  }

  takeEvents() {
    if (!this.events.length) return null;
    const out = this.events;
    this.events = [];
    return out;
  }

  /* distância até o cardume mais próximo (para a sorte do arremesso) */
  schoolNear(x, z) {
    let best = 1e9;
    for (const s of this.schools) best = Math.min(best, Math.hypot(x - s.x, z - s.z));
    return best;
  }

  update(dt, env) {
    const boat = env.boat || { x: 0, z: 0, speed: 0 };
    this.t += dt;

    // cardumes passeiam devagar
    for (const s of this.schools) {
      s.head += Math.sin(this.t * 0.2 + s.ph) * dt * 0.32;
      s.x += Math.sin(s.head) * s.speed * dt;
      s.z += Math.cos(s.head) * s.speed * dt;
      const d = Math.hypot(s.x - boat.x, s.z - boat.z);
      if (d > 90) {
        s.head = Math.atan2(boat.x - s.x, boat.z - s.z);
        s.speed = 0.62;
      } else {
        s.speed = lerp(s.speed, 0.22, dt * 0.5);
      }
      const dc = Math.hypot(s.x, s.z);
      if (dc > 340) s.head += Math.PI * dt * 0.6;
    }

    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      const d = Math.hypot(f.x - boat.x, f.z - boat.z);
      if (d > 82) { this.fish.splice(i, 1); continue; }
      const s = this.schools[f.school] || this.schools[0];

      // foge do barco
      if (d < 5.5) {
        const a = Math.atan2(f.x - boat.x, f.z - boat.z);
        f.head = lerp(f.head, a, 1 - Math.pow(0.02, dt));
        f.scared = 1;
      }
      // volta pro cardume
      const ds = Math.hypot(f.x - s.x, f.z - s.z);
      if (ds > s.r && f.scared <= 0) {
        const a = Math.atan2(s.x - f.x, s.z - f.z);
        const diff = ((a - f.head + Math.PI * 3) % TAU) - Math.PI;
        f.head += diff * dt * 0.7;
      }
      if (Math.random() < dt * 0.24) f.turn = rand(-0.9, 0.9);
      f.head += f.turn * dt;
      const sp = f.speed * (f.scared > 0 ? 2.1 : 1);
      f.scared = Math.max(0, f.scared - dt * 0.9);
      f.x += Math.sin(f.head) * sp * dt;
      f.z += Math.cos(f.head) * sp * dt;

      // profundidade
      if (f.jump > 0) {
        f.jump += dt * 1.5;
        if (f.jump >= 1) {
          this.events.push({ type: 'splash', x: f.x, z: f.z, size: f.len });
          f.ring = 1;
          f.jump = 0;
          f.surfaceT = rand(3, 10);
        }
      } else {
        f.depth += Math.sin(this.t * 0.8 + f.ph) * 0.09 * dt * 8;
        f.depth = clamp(f.depth, 0.4, 4.6);
        f.surfaceT -= dt;
        if (f.surfaceT <= 0 && f.depth < 1.1 && f.jump === 0) {
          if (Math.random() < 0.45) {
            f.jump = 0.001;
            this.events.push({ type: 'jump', x: f.x, z: f.z, size: f.len });
          } else {
            f.ring = 1;
            f.surfaceT = rand(1.5, 4.5);
          }
        }
      }
      if (f.ring > 0) f.ring = Math.max(0, f.ring - dt * 1.15);
    }

    while (this.fish.length < 18) {
      const s = this.schools[(Math.random() * this.schools.length) | 0];
      this.fish.push(makeFish(
        s.x + rand(-s.r, s.r), s.z + rand(-s.r, s.r),
        Math.random() < 0.2 ? rand(0.35, 0.8) : rand(0.9, 3.4),
        rand(0.35, 1.05), this.schools.indexOf(s),
      ));
    }
  }
}
