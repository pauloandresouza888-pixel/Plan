/**
 * Malha e colisor dos chunks de terra.
 *
 * Cada chunk de 16 x 16 x 16 células gera:
 * - uma `THREE.Mesh` com apenas as faces expostas (as internas entre voxels
 *   sólidos são omitidas) e cor por face (grama em cima, terra nas laterais);
 * - um colisor `trimesh` do Rapier com exatamente os mesmos triângulos.
 *
 * Só os chunks marcados como sujos são reconstruídos, e o número de
 * reconstruções por quadro é limitado pelo preset (2 no celular, 4 no desktop).
 * O colisor trimesh substitui o heightfield da Etapa 1 na área escavável: com
 * heightfield não seria possível abrir buraco.
 */
import * as THREE from 'three';
import { RAPIER, type Collider, type Physics } from '../physics/physics';
import { WORLD_GROUPS } from '../physics/collisionGroups';
import { COLORS } from '../render/palette';
import type { SoilField } from './soilField';

/** Faces do cubo: normal (nx, ny, nz) e 4 cantos em ordem anti-horária. */
const FACES: ReadonlyArray<{
  nx: number;
  ny: number;
  nz: number;
  corners: readonly [number, number, number][];
}> = [
  { nx: 1, ny: 0, nz: 0, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { nx: -1, ny: 0, nz: 0, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { nx: 0, ny: 1, nz: 0, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { nx: 0, ny: -1, nz: 0, corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  { nx: 0, ny: 0, nz: 1, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { nx: 0, ny: 0, nz: -1, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

interface ChunkEntry {
  mesh: THREE.Mesh | null;
  collider: Collider | null;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class SoilChunks {
  private readonly entries: ChunkEntry[] = [];
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.MeshLambertMaterial;
  private readonly body: RAPIER.RigidBody;
  private readonly group = new THREE.Group();

  // Buffers reaproveitados entre reconstruções (evita lixo por quadro).
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  private readonly grass = new THREE.Color(COLORS.grass);
  private readonly grassDark = new THREE.Color(COLORS.grassDark);
  private readonly dirt = new THREE.Color(COLORS.dirt);
  private readonly color = new THREE.Color();

  constructor(
    private readonly field: SoilField,
    scene: THREE.Scene,
    private readonly physics: Physics,
  ) {
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.group.name = 'solo';
    scene.add(this.group);
    this.body = physics.createBody(RAPIER.RigidBodyDesc.fixed());
    for (let i = 0; i < field.chunkCount; i++) this.entries.push({ mesh: null, collider: null });
    void this.geometry;
  }

  get groupObject(): THREE.Group {
    return this.group;
  }

  /** Diagnóstico: o chunk tem colisor ativo? */
  hasCollider(index: number): boolean {
    return this.entries[index]?.collider !== null && this.entries[index]?.collider !== undefined;
  }

  get meshCount(): number {
    let count = 0;
    for (const entry of this.entries) if (entry.mesh) count++;
    return count;
  }

  /** Reconstrói um chunk. Devolve true se o chunk ficou com geometria. */
  rebuild(index: number): boolean {
    const field = this.field;
    const b = field.boundsOfChunk(index);
    const cs = field.cellSize;

    const positions = this.positions;
    const normals = this.normals;
    const colors = this.colors;
    const indices = this.indices;
    positions.length = 0;
    normals.length = 0;
    colors.length = 0;
    indices.length = 0;

    for (let cz = b.z0; cz < b.z1; cz++) {
      for (let cy = b.y0; cy < b.y1; cy++) {
        const rowBase = field.cellIndex(0, cy, cz);
        for (let cx = b.x0; cx < b.x1; cx++) {
          const index = rowBase + cx;
          if (!field.isSolidIndex(index)) continue;

          const x0 = field.cellCenterX(cx) - cs / 2;
          const y0 = field.cellCenterY(cy) - cs / 2;
          const z0 = field.cellCenterZ(cz) - cs / 2;

          for (let f = 0; f < FACES.length; f++) {
            const face = FACES[f];
            const nx = cx + face.nx;
            const ny = cy + face.ny;
            const nz = cz + face.nz;
            // Fora da grade: embaixo é "sólido" (sem face de fundo), nas
            // laterais é vazio (gera parede, fechando o buraco na borda do mapa).
            if (field.inBounds(nx, ny, nz) && field.isSolid(nx, ny, nz)) continue;
            if (ny < 0) continue;

            const base = positions.length / 3;
            // Cor: topo com grama, laterais/fundo com terra.
            if (face.ny > 0) {
              const patch = Math.sin((x0 + 0.1) * 0.31) * Math.cos((z0 + 0.1) * 0.27);
              const t = THREE.MathUtils.clamp(patch * 0.45 + 0.35, 0, 1);
              this.color.copy(this.grass).lerp(this.grassDark, t);
            } else {
              this.color.copy(this.dirt);
            }
            for (const corner of face.corners) {
              positions.push(x0 + corner[0] * cs, y0 + corner[1] * cs, z0 + corner[2] * cs);
              normals.push(face.nx, face.ny, face.nz);
              colors.push(this.color.r, this.color.g, this.color.b);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }

    const entry = this.entries[index];

    // ---- malha visual ----
    if (positions.length === 0) {
      if (entry.mesh) {
        this.group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh = null;
      }
    } else {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      if (entry.mesh) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = geometry;
      } else {
        const mesh = new THREE.Mesh(geometry, this.material);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.matrixAutoUpdate = false;
        mesh.name = `solo-${index}`;
        this.group.add(mesh);
        entry.mesh = mesh;
      }
    }

    // ---- colisor trimesh ----
    if (entry.collider) {
      this.physics.removeCollider(entry.collider);
      entry.collider = null;
    }
    if (positions.length > 0) {
      const vertices = new Float32Array(positions);
      const tris = new Uint32Array(indices);
      const desc = RAPIER.ColliderDesc.trimesh(vertices, tris)
        .setFriction(1.1)
        .setRestitution(0)
        .setCollisionGroups(WORLD_GROUPS);
      entry.collider = this.physics.createCollider(desc, this.body);
    }

    return positions.length > 0;
  }

  /** Tempo gasto na última chamada de `rebuildDirty` (ms) — diagnóstico. */
  lastRebuildMs = 0;

  /**
   * Reconstrói chunks sujos respeitando **dois** tetos: quantidade por quadro
   * (2 no celular, 4 no desktop) e tempo por quadro. O tempo é o que segura o
   * pico: um chunk grande pode custar 1 ms, e quatro deles num quadro já
   * estouram o orçamento de 16 ms.
   */
  rebuildDirty(maxPerFrame: number, budgetMs = 3): number {
    const start = now();
    let count = 0;
    while (count < maxPerFrame) {
      const index = this.field.takeNextDirty();
      if (index < 0) break;
      this.rebuild(index);
      count++;
      if (now() - start >= budgetMs) break;
    }
    this.lastRebuildMs = now() - start;
    return count;
  }

  /** Carga inicial: reconstrói tudo o que está sujo, sem limite de quadro. */
  rebuildAll(): void {
    const dirty = this.field.takeAllDirty();
    for (const index of dirty) this.rebuild(index);
  }

  dispose(): void {
    for (const entry of this.entries) {
      if (entry.mesh) {
        this.group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh = null;
      }
      if (entry.collider) {
        this.physics.removeCollider(entry.collider);
        entry.collider = null;
      }
    }
    this.material.dispose();
    this.geometry.dispose();
    this.group.removeFromParent();
    this.physics.removeBody(this.body);
  }
}
