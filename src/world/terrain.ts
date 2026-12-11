/**
 * Terreno do canteiro.
 *
 * Chão com ondulação gerada por semente. A mesma função de altura alimenta a
 * malha visual e o colisor, então o que se vê é exatamente o que se pisa.
 *
 * Etapa 2 — dois modos:
 * - **com buraco** (`holeHalf` > 0): a malha e o colisor cobrem só o anel em
 *   volta da área escavável; quem manda dentro dela são os chunks de voxels.
 *   Foi o heightfield que saiu: com ele não dá para abrir buraco no chão.
 * - **sem buraco** (padrão): heightfield da Etapa 1, usado quando a terra
 *   escavável está desligada e nos testes de física que precisam de chão liso.
 */
import * as THREE from 'three';
import { RAPIER, type Physics } from '../physics/physics';
import { WORLD_GROUPS } from '../physics/collisionGroups';
import { COLORS } from '../render/palette';
import { Rng } from '../core/rng';

export interface TerrainOptions {
  seed: number;
  size: number;
  cells: number;
}

export class Terrain {
  readonly size: number;
  readonly cells: number;
  readonly heights: Float32Array;
  private readonly step: number;
  private mesh: THREE.Mesh | null = null;
  private body: RAPIER.RigidBody | null = null;
  readonly seed: number;
  private readonly offsets: [number, number, number, number];

  constructor(opts: TerrainOptions) {
    this.seed = opts.seed;
    this.size = opts.size;
    this.cells = opts.cells;
    this.step = this.size / this.cells;
    this.heights = new Float32Array((this.cells + 1) * (this.cells + 1));
    const rng = new Rng(opts.seed);
    this.offsets = [rng.range(0, 6.28), rng.range(0, 6.28), rng.range(0, 6.28), rng.range(0, 6.28)];

    for (let col = 0; col <= this.cells; col++) {
      for (let row = 0; row <= this.cells; row++) {
        const x = -this.size / 2 + col * this.step;
        const z = -this.size / 2 + row * this.step;
        this.heights[col * (this.cells + 1) + row] = this.rawHeight(x, z);
      }
    }
  }

  /** Altura analítica do terreno em (x, z), em metros. */
  private rawHeight(x: number, z: number): number {
    const [o1, o2, o3, o4] = this.offsets;
    const distance = Math.hypot(x, z);
    // Área plana no centro para o canteiro; ondulação cresce para fora.
    const flat = THREE.MathUtils.smoothstep(distance, 9, 22);
    const waves =
      Math.sin(x * 0.17 + o1) * 0.85 +
      Math.cos(z * 0.13 + o2) * 0.7 +
      Math.sin((x + z) * 0.09 + o3) * 1.05 +
      Math.sin(x * 0.045 - z * 0.06 + o4) * 1.3;
    return waves * flat;
  }

  /** Altura real por interpolação bilinear (usada para apoiar objetos). */
  heightAt(x: number, z: number): number {
    const half = this.size / 2;
    const fx = THREE.MathUtils.clamp((x + half) / this.step, 0, this.cells - 0.0001);
    const fz = THREE.MathUtils.clamp((z + half) / this.step, 0, this.cells - 0.0001);
    const col = Math.floor(fx);
    const row = Math.floor(fz);
    const tx = fx - col;
    const tz = fz - row;
    const n = this.cells + 1;
    const h00 = this.heights[col * n + row];
    const h10 = this.heights[(col + 1) * n + row];
    const h01 = this.heights[col * n + row + 1];
    const h11 = this.heights[(col + 1) * n + row + 1];
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * tz;
  }

  /** Célula da grade fica dentro do buraco escavável? */
  private insideHole(x: number, z: number, holeHalf: number): boolean {
    return holeHalf > 0 && Math.abs(x) < holeHalf && Math.abs(z) < holeHalf;
  }

  buildMesh(scene: THREE.Scene, holeHalf = 0): THREE.Mesh {
    const n = this.cells + 1;
    const vertexCount = n * n;
    const positions = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const grass = new THREE.Color(COLORS.grass);
    const grassDark = new THREE.Color(COLORS.grassDark);
    const dirt = new THREE.Color(COLORS.dirt);
    const color = new THREE.Color();

    let p = 0;
    for (let col = 0; col < n; col++) {
      for (let row = 0; row < n; row++) {
        const x = -this.size / 2 + col * this.step;
        const z = -this.size / 2 + row * this.step;
        const h = this.heights[col * n + row];
        positions[p * 3] = x;
        positions[p * 3 + 1] = h;
        positions[p * 3 + 2] = z;

        // Manchas de terra batida dão variação sem textura.
        const patch = Math.sin(x * 0.31) * Math.cos(z * 0.27) + Math.sin((x + z) * 0.13) * 0.6;
        const t = THREE.MathUtils.clamp(patch * 0.45 + 0.35, 0, 1);
        color.copy(grass).lerp(grassDark, t);
        if (patch > 0.75) color.lerp(dirt, 0.6);
        colors[p * 3] = color.r;
        colors[p * 3 + 1] = color.g;
        colors[p * 3 + 2] = color.b;
        p++;
      }
    }

    // Com buraco, só as células fora da área escavável entram na malha.
    const quadCount = this.quadsOutside(holeHalf);
    const indices = new Uint32Array(quadCount * 6);
    let i = 0;
    for (let col = 0; col < this.cells; col++) {
      for (let row = 0; row < this.cells; row++) {
        const cx = -this.size / 2 + (col + 0.5) * this.step;
        const cz = -this.size / 2 + (row + 0.5) * this.step;
        if (this.insideHole(cx, cz, holeHalf)) continue;
        const a = col * n + row;
        const b = (col + 1) * n + row;
        const c = col * n + row + 1;
        const d = (col + 1) * n + row + 1;
        indices[i++] = a;
        indices[i++] = c;
        indices[i++] = b;
        indices[i++] = b;
        indices[i++] = c;
        indices[i++] = d;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    scene.add(mesh);
    this.mesh = mesh;
    return mesh;
  }

  /** Quantos quads da grade caem fora do buraco. */
  private quadsOutside(holeHalf: number): number {
    if (holeHalf <= 0) return this.cells * this.cells;
    let count = 0;
    for (let col = 0; col < this.cells; col++) {
      const cx = -this.size / 2 + (col + 0.5) * this.step;
      for (let row = 0; row < this.cells; row++) {
        const cz = -this.size / 2 + (row + 0.5) * this.step;
        if (!this.insideHole(cx, cz, holeHalf)) count++;
      }
    }
    return count;
  }

  /**
   * Colisor do chão. Sem buraco: heightfield (Etapa 1). Com buraco: trimesh só
   * do anel, porque o miolo escavável é dos chunks de voxels.
   */
  buildCollider(physics: Physics, holeHalf = 0): void {
    const body = physics.createBody(RAPIER.RigidBodyDesc.fixed());
    if (holeHalf <= 0) {
      const collider = RAPIER.ColliderDesc.heightfield(
        this.cells,
        this.cells,
        this.heights,
        { x: this.size, y: 1, z: this.size },
      )
        .setFriction(1.1)
        .setRestitution(0.02)
        .setCollisionGroups(WORLD_GROUPS);
      physics.createCollider(collider, body);
      this.body = body;
      return;
    }

    const n = this.cells + 1;
    const vertices = new Float32Array(n * n * 3);
    for (let col = 0; col < n; col++) {
      for (let row = 0; row < n; row++) {
        const p = (col * n + row) * 3;
        vertices[p] = -this.size / 2 + col * this.step;
        vertices[p + 1] = this.heights[col * n + row];
        vertices[p + 2] = -this.size / 2 + row * this.step;
      }
    }
    const outQuads = this.quadsOutside(holeHalf);
    const indices = new Uint32Array(outQuads * 6);
    let i = 0;
    for (let col = 0; col < this.cells; col++) {
      const cx = -this.size / 2 + (col + 0.5) * this.step;
      for (let row = 0; row < this.cells; row++) {
        const cz = -this.size / 2 + (row + 0.5) * this.step;
        if (this.insideHole(cx, cz, holeHalf)) continue;
        const a = col * n + row;
        const b = (col + 1) * n + row;
        const c = col * n + row + 1;
        const d = (col + 1) * n + row + 1;
        indices[i++] = a;
        indices[i++] = c;
        indices[i++] = b;
        indices[i++] = b;
        indices[i++] = c;
        indices[i++] = d;
      }
    }
    const collider = RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setFriction(1.1)
      .setRestitution(0.02)
      .setCollisionGroups(WORLD_GROUPS);
    physics.createCollider(collider, body);
    this.body = body;
  }

  dispose(scene: THREE.Scene, physics: Physics): void {
    if (this.mesh) {
      scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
      this.mesh = null;
    }
    if (this.body) {
      physics.removeBody(this.body);
      this.body = null;
    }
  }
}
