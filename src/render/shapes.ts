/**
 * Formas básicas desenhadas em código (sem assets externos).
 * Caixas arredondadas dão o visual cartoon; cilindros viram rodas e pistões.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export function meshBox(
  width: number,
  height: number,
  depth: number,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const minSide = Math.min(width, height, depth);
  const safeRadius = Math.max(0, Math.min(radius, minSide * 0.45));
  const geometry = safeRadius > 0.005
    ? new RoundedBoxGeometry(width, height, depth, 2, safeRadius)
    : new THREE.BoxGeometry(width, height, depth);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function meshCylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Posiciona e adiciona um filho dentro de um grupo de peça. */
export function place<T extends THREE.Object3D>(
  object: T,
  parent: THREE.Object3D,
  x = 0,
  y = 0,
  z = 0,
  rotation?: { x?: number; y?: number; z?: number },
): T {
  object.position.set(x, y, z);
  if (rotation) {
    object.rotation.set(rotation.x ?? 0, rotation.y ?? 0, rotation.z ?? 0);
  }
  parent.add(object);
  return object;
}
