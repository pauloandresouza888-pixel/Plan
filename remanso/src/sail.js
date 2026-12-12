/* sail.js — o barco, o leme e o lago enorme */
import { clamp, lerp, TAU } from './util.js';

export const LAKE_R = 420;

export class Boat {
  constructor(o = {}) {
    this.x = o.x || 0;
    this.z = o.z || 0;
    this.head = o.head == null ? Math.PI : o.head;
    this.speed = 0;
    this.roll = 0;
    this.pitch = 0;
    this.bob = 0;
    this.wake = 0;
    this.steer = 0;
    this.throttle = 0;
    this.t = 0;
  }

  get vx() { return Math.sin(this.head) * this.speed; }
  get vz() { return Math.cos(this.head) * this.speed; }

  /* entrada: -1..1 no leme, 0..1 no remo */
  update(dt, input, world) {
    this.t += dt;
    const steer = clamp(input.steer || 0, -1, 1);
    const thr = clamp(input.throttle || 0, 0, 1);
    this.steer = lerp(this.steer, steer, 1 - Math.pow(0.001, dt));
    this.throttle = lerp(this.throttle, thr, 1 - Math.pow(0.002, dt));

    // remada acelera, água freia
    const accel = this.throttle * 3.4;
    const drag = 1.9 * this.speed * this.speed * 0.32 + 0.55 * this.speed;
    this.speed = clamp(this.speed + (accel - drag) * dt, 0, 5.2);

    // leme (mais forte com o barco andando)
    const turn = this.steer * (0.65 + this.speed * 0.34);
    this.head += turn * dt * 1.5;

    // desloca
    this.x += Math.sin(this.head) * this.speed * dt;
    this.z += Math.cos(this.head) * this.speed * dt;

    // colisão com ilhas
    if (world && world.islands) {
      for (const isl of world.islands) {
        const dx = this.x - isl.x, dz = this.z - isl.z;
        const d = Math.hypot(dx, dz);
        const rad = isl.r + 1.6;
        if (d < rad && d > 0.001) {
          this.x = isl.x + (dx / d) * rad;
          this.z = isl.z + (dz / d) * rad;
          this.speed *= 0.35;
        }
      }
    }
    // limite do lago
    const dc = Math.hypot(this.x, this.z);
    if (dc > LAKE_R) {
      const k = LAKE_R / dc;
      this.x *= k; this.z *= k;
      this.speed *= 0.6;
    }

    // balanço
    const targetRoll = -this.steer * this.speed * 0.035 + Math.sin(this.t * 3.1) * 0.008;
    const targetPitch = clamp((this.throttle - 0.4) * 0.02 + Math.sin(this.t * 2.2) * 0.004, -0.03, 0.03);
    this.roll = lerp(this.roll, targetRoll, 1 - Math.pow(0.01, dt));
    this.pitch = lerp(this.pitch, targetPitch, 1 - Math.pow(0.02, dt));
    this.wake = lerp(this.wake, clamp(this.speed / 4, 0, 1), 1 - Math.pow(0.1, dt));
    this.bob = Math.sin(this.t * 1.6) * 0.03 + Math.sin(this.t * 1.1 + 1) * 0.02;
  }

  toJSON() { return { x: +this.x.toFixed(2), z: +this.z.toFixed(2), head: +this.head.toFixed(3) }; }
  load(o) {
    if (!o) return;
    this.x = o.x || 0; this.z = o.z || 0;
    this.head = o.head == null ? Math.PI : o.head;
  }
}

/* qual lugar é este? (o píer, o barco ou a ilha das garças) */
export function spotAt(x, z, world) {
  if (Math.hypot(x + 6, z - 2) < 26) return 'pier';
  if (world && world.islands) {
    for (const isl of world.islands) {
      if (isl.name === 'garças' && Math.hypot(x - isl.x, z - isl.z) < isl.r + 14) return 'island';
    }
  }
  return 'boat';
}

/* lugar mais próximo para "ancorar" */
export function nearestSpot(x, z, world) {
  let best = 'boat';
  let bd = 1e9;
  if (world && world.islands) {
    for (const isl of world.islands) {
      if (!isl.name) continue;
      const d = Math.hypot(x - isl.x, z - isl.z);
      if (d < bd) { bd = d; best = isl.name === 'garças' ? 'island' : 'boat'; }
    }
  }
  return best;
}

/* direção a partir do arrasto na tela */
export function dragToInput(dx, dy, mag) {
  if (mag < 6) return { steer: 0, throttle: 0 };
  const throttle = clamp(mag / 110, 0.15, 1);
  const steer = clamp(dx / 90, -1, 1);
  return { steer, throttle };
}
