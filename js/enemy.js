import * as THREE from 'three';
import { resolveMovement } from './map.js';

/* ------------------------------ construção do soldado ------------------------------ */

const MAT = {
  uniform: new THREE.MeshStandardMaterial({ color: 0x4a5240, roughness: 0.9 }),
  vest: new THREE.MeshStandardMaterial({ color: 0x2c3126, roughness: 0.85 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xb08a6a, roughness: 0.8 }),
  helmet: new THREE.MeshStandardMaterial({ color: 0x39412f, roughness: 0.75 }),
  gun: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.5, metalness: 0.6 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x22201c, roughness: 0.9 }),
};

function buildSoldier() {
  const g = new THREE.Group();

  const part = (geo, mat, x, y, z, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.userData.part = name;
    g.add(m);
    return m;
  };

  // pernas
  part(new THREE.BoxGeometry(0.26, 0.82, 0.26), MAT.uniform, -0.18, 0.41, 0, 'body');
  part(new THREE.BoxGeometry(0.26, 0.82, 0.26), MAT.uniform, 0.18, 0.41, 0, 'body');
  part(new THREE.BoxGeometry(0.28, 0.14, 0.32), MAT.boot, -0.18, 0.07, 0.04, 'body');
  part(new THREE.BoxGeometry(0.28, 0.14, 0.32), MAT.boot, 0.18, 0.07, 0.04, 'body');

  // tronco + colete
  part(new THREE.BoxGeometry(0.62, 0.72, 0.36), MAT.uniform, 0, 1.22, 0, 'body');
  part(new THREE.BoxGeometry(0.68, 0.5, 0.42), MAT.vest, 0, 1.28, 0, 'body');

  // braços
  part(new THREE.BoxGeometry(0.17, 0.58, 0.17), MAT.uniform, -0.42, 1.24, 0.06, 'body');
  part(new THREE.BoxGeometry(0.17, 0.58, 0.17), MAT.uniform, 0.42, 1.24, 0.06, 'body');

  // cabeça + capacete
  part(new THREE.BoxGeometry(0.3, 0.33, 0.3), MAT.skin, 0, 1.77, 0, 'head');
  part(new THREE.BoxGeometry(0.38, 0.17, 0.38), MAT.helmet, 0, 1.92, 0, 'head');

  // arma
  const gun = part(new THREE.BoxGeometry(0.09, 0.11, 0.86), MAT.gun, 0.34, 1.22, 0.34, 'body');
  gun.rotation.x = -0.06;
  part(new THREE.BoxGeometry(0.06, 0.06, 0.34), MAT.gun, 0.34, 1.24, 0.86, 'body');

  // ponta do cano (para o flash / tracer)
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.34, 1.24, 1.06);
  g.add(muzzle);

  return { group: g, muzzle };
}

/* ---------------------------------- inimigo ---------------------------------- */

export class Enemy {
  constructor(scene, position, opts = {}) {
    this.scene = scene;
    const { group, muzzle } = buildSoldier();
    this.group = group;
    this.muzzle = muzzle;
    this.group.position.copy(position);
    this.group.rotation.y = Math.random() * Math.PI * 2;

    this.health = opts.health ?? 100;
    this.speed = opts.speed ?? 3.3;
    this.damageMin = opts.damageMin ?? 7;
    this.damageMax = opts.damageMax ?? 14;
    this.fireInterval = opts.fireInterval ?? 1.5;
    this.preferredRange = 10 + Math.random() * 12;

    this.alive = true;
    this.dead = false;
    this.deadTime = 0;
    this.fireCooldown = 1.2 + Math.random() * 1.6;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1 + Math.random() * 3;
    this.alerted = false;
    this.lastSeen = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.radius = 0.5;

    this.group.traverse((o) => {
      if (o.isMesh) o.userData.enemyRef = this;
    });

    scene.add(this.group);
  }

  damage(amount, partName) {
    if (this.dead) return { killed: false, headshot: false };
    const mult = partName === 'head' ? 2 : 1;
    this.health -= amount * mult;
    this.alerted = true;
    if (this.health <= 0) {
      this.die();
      return { killed: true, headshot: partName === 'head' };
    }
    return { killed: false, headshot: false };
  }

  die() {
    this.dead = true;
    this.alive = false;
    this.deadTime = 0;
    this.velocity.set(0, 0, 0);
    // colapsa para o lado
    this._fallDir = Math.random() > 0.5 ? 1 : -1;
    this._fallAxis = Math.random() > 0.5 ? 'x' : 'z';
  }

  update(dt, ctx) {
    if (this.dead) {
      this.deadTime += dt;
      const k = Math.min(1, this.deadTime / 0.45);
      const target = (Math.PI / 2) * 0.92 * this._fallDir;
      if (this._fallAxis === 'x') this.group.rotation.x += (target - this.group.rotation.x) * k * 0.35;
      else this.group.rotation.z += (target - this.group.rotation.z) * k * 0.35;
      if (this.deadTime > 5) {
        this.group.position.y -= dt * 0.55;
      }
      return this.deadTime > 7; // sinaliza remoção
    }

    const playerPos = ctx.playerPos;
    const toPlayer = new THREE.Vector3().subVectors(playerPos, this.group.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    // linha de visão
    let canSee = false;
    if (dist < 135) {
      const eye = new THREE.Vector3(this.group.position.x, 1.75, this.group.position.z);
      const dir = new THREE.Vector3().subVectors(playerPos, eye);
      const len = dir.length();
      dir.normalize();
      ctx.raycaster.set(eye, dir);
      ctx.raycaster.far = len;
      const hits = ctx.raycaster.intersectObjects(ctx.walls, false);
      canSee = hits.length === 0;
    }

    if (canSee) {
      this.alerted = true;
      this.lastSeen.copy(playerPos);
    }

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 1.2 + Math.random() * 2.6;
    }

    const move = new THREE.Vector3();
    if (this.alerted) {
      // vira para o jogador
      const desired = Math.atan2(toPlayer.x, toPlayer.z);
      let diff = desired - this.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.group.rotation.y += diff * Math.min(1, dt * 6);

      if (canSee && dist <= this.preferredRange) {
        // posição de tiro: strafe leve
        const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
        move.addScaledVector(side, this.strafeDir * 0.55);
      } else {
        // aproxima da última posição vista
        const toward = new THREE.Vector3().subVectors(this.lastSeen, this.group.position);
        toward.y = 0;
        if (toward.lengthSq() > 1) move.add(toward.normalize());
        const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
        move.addScaledVector(side, this.strafeDir * 0.25);
      }

      // tiro
      this.fireCooldown -= dt;
      if (canSee && dist < 85 && this.fireCooldown <= 0) {
        this.fireCooldown = this.fireInterval * (0.85 + Math.random() * 0.4);
        this.shoot(ctx, dist);
      }
    } else {
      // sem contato visual: avança em direção à área do jogador
      // (garante que toda onda seja encontrada e eliminada)
      this.fireCooldown = Math.max(this.fireCooldown, 0.8);
      const toward = new THREE.Vector3(
        playerPos.x - this.group.position.x, 0,
        playerPos.z - this.group.position.z
      );
      const d = toward.length();
      if (d > 16) {
        move.addScaledVector(toward.normalize(), 0.8);
      } else {
        if (!this._patrolTarget || this.group.position.distanceTo(this._patrolTarget) < 1.6) {
          this._patrolTarget = new THREE.Vector3(
            this.group.position.x + (Math.random() * 2 - 1) * 14,
            0,
            this.group.position.z + (Math.random() * 2 - 1) * 14
          );
        }
        move.subVectors(this._patrolTarget, this.group.position).normalize().multiplyScalar(0.45);
      }
    }

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(this.speed * (this.alerted ? 1 : 0.55));
      this.velocity.x = move.x;
      this.velocity.z = move.z;
    } else {
      this.velocity.x *= 0.8;
      this.velocity.z *= 0.8;
    }

    resolveMovement(this.group.position, this.velocity, dt, this.radius, ctx.colliders, 90);
    return false;
  }

  shoot(ctx, dist) {
    const from = new THREE.Vector3();
    this.muzzle.getWorldPosition(from);

    // chance de acerto cai com a distância; jogador em movimento erra mais
    const playerSpeed = ctx.playerSpeed ?? 0;
    let hitChance = 0.62 - dist * 0.011 - playerSpeed * 0.028;
    hitChance = Math.max(0.10, Math.min(0.55, hitChance));
    const hit = Math.random() < hitChance;

    const target = ctx.playerPos.clone();
    if (!hit) {
      target.x += (Math.random() * 2 - 1) * (1.2 + dist * 0.045);
      target.y += (Math.random() * 2 - 1) * 1.1;
      target.z += (Math.random() * 2 - 1) * (1.2 + dist * 0.045);
    } else {
      target.y -= 0.35;
    }

    ctx.onEnemyShot({ from, to: target, hit, dist });

    if (hit) {
      const dmg = this.damageMin + Math.random() * (this.damageMax - this.damageMin);
      ctx.damagePlayer(dmg, this.group.position);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
      }
    });
  }
}

/* -------------------------------- gerenciador -------------------------------- */

export class EnemyManager {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;
    this.enemies = [];
    this.wave = 0;
    this.toSpawn = 0;
    this.maxAlive = 8;
    this.spawnTimer = 0;
    this.difficulty = { health: 100, speed: 3.3, fireInterval: 1.5, damageMax: 14 };
  }

  startWave(n) {
    this.wave = n;
    this.toSpawn = Math.min(26, 5 + (n - 1) * 3);
    this.maxAlive = Math.min(14, 7 + n);
    this.spawnTimer = 0.5;
    this.difficulty = {
      health: 100 + (n - 1) * 12,
      speed: Math.min(4.7, 3.3 + (n - 1) * 0.16),
      fireInterval: Math.max(0.72, 1.5 - (n - 1) * 0.09),
      damageMax: Math.min(22, 14 + (n - 1) * 1.1),
    };
  }

  spawnOne(ctx) {
    const pts = ctx.spawnPoints;
    // escolhe um ponto distante do jogador
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 5; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      const d = p.distanceTo(ctx.playerPos);
      if (d > 42 && d > bestScore && d < 120) {
        bestScore = d;
        best = p;
      }
    }
    if (!best) best = pts[(Math.random() * pts.length) | 0];
    const pos = new THREE.Vector3(best.x + (Math.random() * 2 - 1) * 3, 0, best.z + (Math.random() * 2 - 1) * 3);
    const e = new Enemy(this.scene, pos, { ...this.difficulty });
    this.enemies.push(e);
    return e;
  }

  get aliveCount() {
    return this.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);
  }

  get remaining() {
    return this.toSpawn + this.aliveCount;
  }

  update(dt, ctx) {
    // spawn
    if (this.toSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.aliveCount < this.maxAlive) {
        this.spawnOne(ctx);
        this.toSpawn--;
        this.spawnTimer = Math.max(0.9, 2.4 - this.wave * 0.12);
      }
    }

    // update + limpeza
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const remove = e.update(dt, ctx);
      if (remove) {
        e.dispose();
        this.enemies.splice(i, 1);
      }
    }
  }

  // raycast contra inimigos vivos
  hitMeshes() {
    const arr = [];
    for (const e of this.enemies) {
      if (!e.dead) {
        e.group.traverse((o) => { if (o.isMesh) arr.push(o); });
      }
    }
    return arr;
  }

  reset() {
    for (const e of this.enemies) e.dispose();
    this.enemies = [];
    this.toSpawn = 0;
    this.wave = 0;
  }
}
