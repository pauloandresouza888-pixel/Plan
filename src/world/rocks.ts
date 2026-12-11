/**
 * Rochas de teste: caixas arredondadas com massa alta, usadas para empilhar,
 * pesar e bater. Cada pedra é um corpo rígido comum; a remoção/recriação é feita
 * em `dispose` para permitir reiniciar o canteiro.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RAPIER, type Physics } from '../physics/physics';
import { WORLD_GROUPS } from '../physics/collisionGroups';
import { COLORS } from '../render/palette';
import { Rng } from '../core/rng';
import type { Terrain } from './terrain';

interface RockEntry {
  body: RAPIER.RigidBody;
  mesh: THREE.Mesh;
  material: THREE.MeshLambertMaterial;
}

const ROCK_GEOMETRY = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);

export class Rocks {
  private readonly entries: RockEntry[] = [];
  readonly group = new THREE.Group();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: Physics,
    private readonly terrain: Terrain,
  ) {
    this.group.name = 'rocks';
    scene.add(this.group);
  }

  build(count: number, rng: Rng): void {
    const positions = this.layout(count, rng);
    for (let i = 0; i < positions.length; i++) {
      const spec = positions[i];
      const size = spec.size;
      const material = new THREE.MeshLambertMaterial({
        color: i % 3 === 0 ? COLORS.rockLight : i % 3 === 1 ? COLORS.rock : COLORS.rockDark,
      });
      const mesh = new THREE.Mesh(ROCK_GEOMETRY, material);
      mesh.scale.set(size * spec.stretch, size, size * (2 - spec.stretch));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      const body = this.physics.createBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spec.x, spec.y, spec.z)
          .setRotation(spec.rotation)
          .setLinearDamping(0.08)
          .setAngularDamping(0.4),
      );
      const collider = RAPIER.ColliderDesc.cuboid(size * spec.stretch * 0.5, size * 0.5, size * (2 - spec.stretch) * 0.5)
        .setDensity(1500)
        .setFriction(1.1)
        .setRestitution(0.05)
        .setCollisionGroups(WORLD_GROUPS);
      this.physics.createCollider(collider, body);
      this.entries.push({ body, mesh, material });
    }
  }

  private layout(count: number, rng: Rng): Array<{
    x: number;
    y: number;
    z: number;
    size: number;
    stretch: number;
    rotation: { x: number; y: number; z: number; w: number };
  }> {
    const specs: Array<{
      x: number;
      y: number;
      z: number;
      size: number;
      stretch: number;
      rotation: { x: number; y: number; z: number; w: number };
    }> = [];
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();

    // Pilha principal: três níveis de pedras grandes para teste de peso.
    const stackX = 9;
    const stackZ = -7;
    const baseY = this.terrain.heightAt(stackX, stackZ);
    for (let i = 0; i < 3; i++) {
      const size = 1.6 - i * 0.18;
      euler.set(0, rng.range(0, 0.5), 0);
      quat.setFromEuler(euler);
      specs.push({
        x: stackX + (i === 2 ? 0.1 : rng.range(-0.25, 0.25)),
        y: baseY + size * 0.5 + i * 1.55,
        z: stackZ + rng.range(-0.2, 0.2),
        size,
        stretch: 1.05,
        rotation: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
      });
    }

    // Pedras soltas em volta do canteiro.
    for (let i = specs.length; i < count; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(6, 16);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius - 2;
      const size = rng.range(0.6, 1.35);
      euler.set(rng.range(-0.2, 0.2), rng.range(0, Math.PI), rng.range(-0.2, 0.2));
      quat.setFromEuler(euler);
      specs.push({
        x,
        y: this.terrain.heightAt(x, z) + size * 0.6 + 0.1,
        z,
        size,
        stretch: rng.range(0.8, 1.2),
        rotation: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
      });
    }
    return specs;
  }

  /** Copia as transformações físicas para as malhas (chamado a cada quadro). */
  sync(): void {
    for (const entry of this.entries) {
      const t = entry.body.translation();
      const r = entry.body.rotation();
      entry.mesh.position.set(t.x, t.y, t.z);
      entry.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  dispose(): void {
    for (const entry of this.entries) {
      this.group.remove(entry.mesh);
      this.physics.removeBody(entry.body);
      entry.material.dispose();
    }
    this.entries.length = 0;
  }

  get count(): number {
    return this.entries.length;
  }
}
