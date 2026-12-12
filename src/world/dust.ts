/**
 * Poeira e sombra de contato da terra solta.
 *
 * Duas coisas baratas que fazem muita diferença na leitura da cena:
 *
 * - **Poeira**: quando a terra cai, sai uma nuvem fina. Na foto de obra a
 *   penca caindo levanta pó; sem isso o despejo parece plástico.
 * - **Sombra de contato**: cada grão no chão tem uma mancha escura embaixo. Sem
 *   ela o grão parece colado no chão (flutuando, na verdade), por falta de
 *   oclusão — o projeto não tem SSAO.
 *
 * Nada aqui participa da física nem do volume: é só desenho.
 */
import * as THREE from 'three';

/** Capacidade de nuvens de poeira (cada nuvem tem até `PUFF_SPHERES` esferas). */
const MAX_PUFFS = 26;
const PUFF_SPHERES = 5;

interface PuffSphere {
  ox: number;
  oy: number;
  oz: number;
  /** Fração do tamanho final (varia por esfera: nuvem não é bola). */
  scale: number;
}

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  spheres: PuffSphere[];
  rng: () => number;
}

export class DustAndShadows {
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly puffMaterial: THREE.MeshBasicMaterial;
  private readonly shadowMesh: THREE.InstancedMesh;
  private readonly shadowMaterial: THREE.MeshBasicMaterial;
  private readonly puffs: Puff[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly shadowTexture: THREE.DataTexture;
  /** Contadores para a bancada conferir que existe e que está limitado. */
  readonly stats = { puffs: 0, puffsTotal: 0, puffsMax: 0, shadows: 0, shadowsMax: 0 };

  /** Gerador próprio: o sorteio do desenho não pode mexer no sorteio da física. */
  private seed = 0x2f6e2b1;
  private nextRandom(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Sorteio para decidir se solta poeira (não consome o RNG da terra). */
  chance(probability: number): boolean {
    return this.nextRandom() < probability;
  }

  constructor(scene: THREE.Scene, private readonly maxShadows: number) {
    const puffGeometry = new THREE.IcosahedronGeometry(1, 0);
    this.puffMaterial = new THREE.MeshBasicMaterial({
      color: 0xd9c9ae,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.puffMesh = new THREE.InstancedMesh(puffGeometry, this.puffMaterial, MAX_PUFFS * PUFF_SPHERES);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.count = 0;
    this.puffMesh.name = 'poeira';

    // sombra: disco com alfa radial (gerado aqui, sem canvas)
    this.shadowTexture = makeRadialTexture(32);
    const shadowGeometry = new THREE.CircleGeometry(1, 12);
    shadowGeometry.rotateX(-Math.PI / 2);
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      alphaMap: this.shadowTexture,
    });
    this.shadowMesh = new THREE.InstancedMesh(shadowGeometry, this.shadowMaterial, maxShadows);
    this.shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.count = 0;
    this.shadowMesh.name = 'sombra-graos';
    // A sombra fica acima do chão: sem isso ela "pisca" com o z-buffer do
    // trimesh do próprio terreno.
    this.shadowMesh.renderOrder = 1;

    scene.add(this.puffMesh, this.shadowMesh);
  }

  /** Levanta uma nuvem de poeira no ponto (m). `strength` 0..1. */
  puff(x: number, y: number, z: number, strength: number): void {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    const spheres: PuffSphere[] = [];
    for (let i = 0; i < PUFF_SPHERES; i++) {
      spheres.push({
        ox: (this.nextRandom() - 0.5) * 0.5,
        oy: (this.nextRandom() - 0.2) * 0.35,
        oz: (this.nextRandom() - 0.5) * 0.5,
        scale: 0.45 + this.nextRandom() * 0.75,
      });
    }
    this.stats.puffsTotal++;
    const spread = 0.5 + strength * 0.9;
    this.puffs.push({
      x,
      y: y + 0.06,
      z,
      vx: (this.nextRandom() - 0.5) * spread,
      vy: 0.22 + this.nextRandom() * 0.35 * (0.4 + strength),
      vz: (this.nextRandom() - 0.5) * spread,
      age: 0,
      life: 0.55 + this.nextRandom() * 0.5,
      size: 0.1 + strength * 0.16,
      spheres,
      rng: (): number => this.nextRandom(),
    });
  }

  /**
   * Reescreve as instâncias. `shadows` traz (x, z, raio) de cada grão/torrão que
   * está perto o bastante do chão para projetar sombra.
   */
  update(dt: number, shadows: readonly number[], surfaceAt: (x: number, z: number) => number): void {
    // ---- poeira
    let puffInstances = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.age += dt;
      if (puff.age >= puff.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      const t = puff.age / puff.life;
      // sobe devagar, perde velocidade e cresce; some encolhendo no fim
      puff.vy -= 0.35 * dt;
      puff.vx *= 1 - 1.6 * dt;
      puff.vz *= 1 - 1.6 * dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.z += puff.vz * dt;
      const grow = 0.35 + t * 1.5;
      const fade = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);
      for (const sphere of puff.spheres) {
        if (puffInstances >= MAX_PUFFS * PUFF_SPHERES) break;
        this.offset.set(puff.x + sphere.ox * grow, puff.y + sphere.oy * grow, puff.z + sphere.oz * grow);
        const radius = puff.size * sphere.scale * grow * fade;
        this.scale.set(radius, radius * 0.85, radius);
        this.matrix.compose(this.offset, this.quat.identity(), this.scale);
        this.puffMesh.setMatrixAt(puffInstances, this.matrix);
        puffInstances++;
      }
    }
    this.puffMesh.count = puffInstances;
    this.stats.puffs = this.puffs.length;
    if (this.puffs.length > this.stats.puffsMax) this.stats.puffsMax = this.puffs.length;
    this.puffMesh.instanceMatrix.needsUpdate = true;
    // a nuvem toda tem a mesma opacidade; a leitura vem do tamanho e da soma
    this.puffMaterial.opacity = 0.16 + Math.min(0.22, this.puffs.length * 0.012);

    // ---- sombra de contato
    let count = 0;
    for (let i = 0; i + 2 < shadows.length && count < this.maxShadows; i += 3) {
      const x = shadows[i];
      const z = shadows[i + 1];
      const radius = shadows[i + 2];
      const ground = surfaceAt(x, z);
      this.offset.set(x, ground + 0.012, z);
      this.scale.set(radius, 1, radius);
      this.matrix.compose(this.offset, this.quat.identity(), this.scale);
      this.shadowMesh.setMatrixAt(count, this.matrix);
      count++;
    }
    this.shadowMesh.count = count;
    this.stats.shadows = count;
    if (count > this.stats.shadowsMax) this.stats.shadowsMax = count;
    this.shadowMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.puffMesh.geometry.dispose();
    this.puffMaterial.dispose();
    this.shadowMesh.geometry.dispose();
    this.shadowMaterial.dispose();
    this.shadowTexture.dispose();
  }
}

/** Disco de alfa radial (1 no centro, 0 na borda), repetível não importa. */
function makeRadialTexture(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const center = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - center) / center;
      const dy = (y - center) / center;
      const d = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.round(Math.pow(1 - d, 1.6) * 255);
      const o = (y * size + x) * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = alpha;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
