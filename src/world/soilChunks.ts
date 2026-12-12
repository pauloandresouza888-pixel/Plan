/**
 * Malha e colisor dos chunks de terra.
 *
 * Cada chunk de 16 x 16 x 16 células gera **uma** malha suave (isosuperfície de
 * 50 % de preenchimento, ver `soilMesh.ts`) e um colisor `trimesh` do Rapier com
 * exatamente os mesmos triângulos — o que se vê é o que colide.
 *
 * A textura (`soilTexture.ts`) multiplica a cor do vértice: grama no topo, terra
 * embaixo, com grão e manchas. Antes era um cubo por célula com cor chapada, e
 * o resultado tinha cara de Minecraft.
 *
 * Só os chunks marcados como sujos são reconstruídos, e o número de
 * reconstruções por quadro é limitado pelo preset (2 no celular, 4 no desktop).
 */
import * as THREE from 'three';
import { RAPIER, type Collider, type Physics } from '../physics/physics';
import { VOXEL_GROUPS } from '../physics/collisionGroups';
import { createSoilTextures, type SoilTextures } from '../render/soilTexture';
import { SoilMesher } from './soilMesh';
import type { SoilField } from './soilField';

interface ChunkEntry {
  mesh: THREE.Mesh | null;
  collider: Collider | null;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export class SoilChunks {
  private readonly entries: ChunkEntry[] = [];
  private readonly mesher: SoilMesher;
  private readonly textures: SoilTextures;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly body: RAPIER.RigidBody;
  private readonly group = new THREE.Group();

  // Buffers reaproveitados entre reconstruções (evita lixo por quadro).
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  constructor(
    private readonly field: SoilField,
    scene: THREE.Scene,
    private readonly physics: Physics,
  ) {
    // Terra com relevo de verdade: albedo + normal + rugosidade do mesmo campo
    // de altura (torrões e pedrisco). Lambert não aceita normal map — daí o
    // Standard, que com 58 mil triângulos no total continua barato no celular.
    this.textures = createSoilTextures();
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.map,
      normalMap: this.textures.normalMap,
      roughnessMap: this.textures.roughnessMap,
      roughness: 1,
      metalness: 0,
    });
    this.material.normalScale.set(0.85, 0.85);
    this.mesher = new SoilMesher(field);
    this.group.name = 'solo';
    scene.add(this.group);
    this.body = physics.createBody(RAPIER.RigidBodyDesc.fixed());
    for (let i = 0; i < field.chunkCount; i++) this.entries.push({ mesh: null, collider: null });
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
    const positions = this.positions;
    const normals = this.normals;
    const colors = this.colors;
    const uvs = this.uvs;
    const indices = this.indices;
    positions.length = 0;
    normals.length = 0;
    colors.length = 0;
    uvs.length = 0;
    indices.length = 0;

    this.mesher.build(index, {
      positions,
      normals,
      colors,
      uvs,
      indices,
    });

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
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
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

    // ---- colisor trimesh: os mesmos triângulos que aparecem na tela ----
    if (entry.collider) {
      this.physics.removeCollider(entry.collider);
      entry.collider = null;
    }
    if (indices.length > 0) {
      const vertices = new Float32Array(positions);
      const tris = new Uint32Array(indices);
      const desc = RAPIER.ColliderDesc.trimesh(vertices, tris)
        .setFriction(0.7)
        .setRestitution(0)
        .setCollisionGroups(VOXEL_GROUPS);
      entry.collider = this.physics.createCollider(desc, this.body);
    }

    return indices.length > 0;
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
    // Texturas compartilhadas com grãos e torrões (singleton): não são liberadas
    // aqui, senão a pá perde o mapa no meio do jogo.
    this.group.removeFromParent();
    this.physics.removeBody(this.body);
  }
}
