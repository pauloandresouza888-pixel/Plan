/* life3d.js — peixes de verdade no lago 3D */
import { clamp, lerp, rand, TAU } from './util.js';
import { fishMesh } from './models3d.js';

const COLORS = [
  { body: '#6f8f7c', back: '#4a6b5a', belly: '#e6ddc2', fin: '#c9b07e' },
  { body: '#8a9aa8', back: '#5b6d7c', belly: '#e2e6e3', fin: '#b9c0bd' },
  { body: '#c2a468', back: '#8f7440', belly: '#f0e6c8', fin: '#d9b978' },
  { body: '#7f9c8e', back: '#4f7360', belly: '#dfe8d8', fin: '#a9c0a0' },
  { body: '#a98a7a', back: '#7b5a4a', belly: '#eadfd2', fin: '#caa892' },
];

function makeFish(x, z, depth, len) {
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
  };
}

export class LakeLife3D {
  constructor() { this.fish = []; this.t = 0; }

  reset() {
    this.fish = [];
    for (let i = 0; i < 16; i++) {
      this.fish.push(makeFish(rand(-40, 40), rand(-40, 40), rand(0.8, 3.4), rand(0.35, 1.1)));
    }
  }

  update(dt, env) {
    const boat = env.boat || { x: 0, z: 0, speed: 0 };
    this.t += dt;
    const keep = 15;
    for (let i = this.fish.length - 1; i >= 0; i--) {
      const f = this.fish[i];
      const d = Math.hypot(f.x - boat.x, f.z - boat.z);
      if (d > 78) { this.fish.splice(i, 1); continue; }
      // foge do barco
      if (d < 5) {
        const a = Math.atan2(f.x - boat.x, f.z - boat.z);
        f.head = lerp(f.head, a, 1 - Math.pow(0.02, dt));
        f.scared = 1;
      }
      if (Math.random() < dt * 0.22) f.turn = rand(-0.9, 0.9);
      f.head += f.turn * dt;
      const sp = f.speed * (f.scared > 0 ? 2.1 : 1);
      f.scared = Math.max(0, f.scared - dt * 0.9);
      f.x += Math.sin(f.head) * sp * dt;
      f.z += Math.cos(f.head) * sp * dt;
      f.depth += Math.sin(this.t * 0.8 + f.ph) * 0.09 * dt * 8;
      f.depth = clamp(f.depth, 0.55, 4.6);
      // volta pro lado do barco
      if (d > 55) {
        const a = Math.atan2(boat.x - f.x, boat.z - f.z);
        f.head = lerp(f.head, a, 1 - Math.pow(0.4, dt));
      }
    }
    while (this.fish.length < keep) {
      const a = rand(0, TAU), r = rand(14, 50);
      this.fish.push(makeFish(boat.x + Math.sin(a) * r, boat.z + Math.cos(a) * r, rand(0.8, 3.4), rand(0.35, 1.1)));
    }
  }
}
