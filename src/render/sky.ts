/**
 * Céu, nuvens e iluminação.
 *
 * O céu é uma esfera com gradiente pintado nos vértices (sem textura, sem
 * shader próprio). As nuvens são um InstancedMesh de esferas achatadas: um
 * único draw call para todas.
 */
import * as THREE from 'three';
import { COLORS, matte } from './palette';
import type { Rng } from '../core/rng';

export class Sky {
  readonly light: THREE.DirectionalLight;
  readonly group = new THREE.Group();
  private readonly hemi: THREE.HemisphereLight;
  private readonly shadowSize: number;
  private readonly shadowExtent = 34;

  constructor(scene: THREE.Scene, shadowSize: number, shadowsEnabled: boolean) {
    this.shadowSize = shadowSize;

    const skyGeom = new THREE.SphereGeometry(320, 24, 16);
    const colors = new Float32Array(skyGeom.attributes.position.count * 3);
    const top = new THREE.Color(COLORS.skyTop);
    const horizon = new THREE.Color(COLORS.skyHorizon);
    const position = skyGeom.attributes.position;
    const tmp = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / 320;
      const t = THREE.MathUtils.clamp((y + 0.15) / 0.9, 0, 1);
      tmp.copy(horizon).lerp(top, t);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    skyGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    const sky = new THREE.Mesh(skyGeom, skyMat);
    sky.name = 'sky';
    sky.renderOrder = -1;
    this.group.add(sky);

    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x7a8a55, 1.15);
    this.group.add(this.hemi);

    this.light = new THREE.DirectionalLight(COLORS.sun, 2.0);
    this.light.position.set(18, 26, 12);
    this.light.castShadow = shadowsEnabled;
    this.light.shadow.mapSize.set(shadowSize, shadowSize);
    this.light.shadow.camera.near = 1;
    this.light.shadow.camera.far = 90;
    this.light.shadow.camera.left = -this.shadowExtent;
    this.light.shadow.camera.right = this.shadowExtent;
    this.light.shadow.camera.top = this.shadowExtent;
    this.light.shadow.camera.bottom = -this.shadowExtent;
    this.light.shadow.bias = -0.0008;
    this.light.shadow.normalBias = 0.035;
    this.group.add(this.light);
    this.group.add(this.light.target);

    scene.add(this.group);
  }

  /** Mantém a sombra próxima da máquina ativa (mapa pequeno, mundo grande). */
  followTarget(x: number, z: number): void {
    this.light.position.set(x + 18, 26, z + 12);
    this.light.target.position.set(x, 0, z);
    this.light.target.updateMatrixWorld();
  }

  get shadowMapSize(): number {
    return this.shadowSize;
  }

  addClouds(scene: THREE.Scene, count: number, rng: Rng): void {
    if (count <= 0) return;
    const puff = new THREE.IcosahedronGeometry(1, 1);
    const material = matte(COLORS.cloud);
    material.fog = false;
    const mesh = new THREE.InstancedMesh(puff, material, count * 3);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    mesh.frustumCulled = false;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    let index = 0;
    for (let i = 0; i < count; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(70, 200);
      const baseX = Math.cos(angle) * radius;
      const baseZ = Math.sin(angle) * radius;
      const baseY = rng.range(38, 70);
      for (let p = 0; p < 3; p++) {
        pos.set(baseX + rng.range(-9, 9), baseY + rng.range(-2, 2), baseZ + rng.range(-9, 9));
        const s = rng.range(5, 11);
        scale.set(s, s * 0.55, s * 0.85);
        quat.setFromEuler(new THREE.Euler(0, rng.range(0, Math.PI), 0));
        matrix.compose(pos, quat, scale);
        mesh.setMatrixAt(index++, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  }
}
