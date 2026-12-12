/**
 * Paleta e criação de materiais.
 *
 * Estilo: 3D cartoon, cores vivas, formas arredondadas, pouca especularidade.
 * Todos os materiais são compartilhados por tipo para reduzir trocas de estado
 * na GPU. Peças que piscam em falhas recebem material próprio (clonado).
 */
import * as THREE from 'three';

export const COLORS = {
  skyTop: 0x3f8ed6,
  skyHorizon: 0xcfeaff,
  sun: 0xfff3d6,
  grass: 0x8fc15c,
  grassDark: 0x76a94a,
  dirt: 0xb98a52,
  rock: 0x9aa1ad,
  rockDark: 0x7d8491,
  rockLight: 0xb9bec8,

  truckBody: 0xf4b942,
  truckBodyDark: 0xd99b28,
  truckBed: 0xe07a3a,
  chassis: 0x3a3c46,
  tire: 0x2b2d33,
  rim: 0xd7dbe4,
  glass: 0x7fd3ee,
  metal: 0x9aa3b2,
  steel: 0x848d9e,

  excavatorBody: 0xf2a51d,
  excavatorDark: 0xc9860f,
  tracks: 0x383a42,
  bucket: 0x8e97a6,
  warning: 0xff4d4d,
  piston: 0xbfc7d4,
  pistonRod: 0xe8edf4,

  cloud: 0xffffff,
  marker: 0xffd166,
} as const;

const materialCache = new Map<number, THREE.MeshLambertMaterial>();

/** Material fosco compartilhado (terreno, nuvens, pedras). */
export function matte(color: number): THREE.MeshLambertMaterial {
  let mat = materialCache.get(color);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ color });
    materialCache.set(color, mat);
  }
  return mat;
}

const phongCache = new Map<number, THREE.MeshPhongMaterial>();

/** Material das máquinas: aceita emissivo para o piscar de falha. */
export function machineMaterial(color: number): THREE.MeshPhongMaterial {
  let mat = phongCache.get(color);
  if (!mat) {
    mat = new THREE.MeshPhongMaterial({
      color,
      shininess: 28,
      specular: 0x333333,
      emissive: 0x000000,
      flatShading: false,
    });
    phongCache.set(color, mat);
  }
  return mat;
}

/** Material próprio para uma peça que precisa piscar (clone). */
export function uniqueMachineMaterial(color: number): THREE.MeshPhongMaterial {
  return new THREE.MeshPhongMaterial({
    color,
    shininess: 32,
    specular: 0x333333,
    emissive: 0x000000,
  });
}
