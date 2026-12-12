/**
 * Concha da escavadeira desenhada como **chapa curva** (sem asset externo).
 *
 * A caçamba de verdade não é uma caixa: a chapa de fundo é um arco que sai da
 * borda de corte, sobe pelo fundo e vira parede traseira, com as laterais
 * fechando o cesto. Aqui a superfície é uma elipse varrida no plano z-y
 * (frente = +z, como no resto da máquina), extrudada na largura e com espessura
 * de chapa — o mesmo envelope dos colisores, então o que se vê continua sendo o
 * que colide.
 */
import * as THREE from 'three';

export interface ScoopOptions {
  /** Meia largura (x). */
  halfX: number;
  /** Raio do arco em z e em y (elipse). */
  radiusZ: number;
  radiusY: number;
  /** Centro do arco no plano z-y (z, y). */
  centerZ: number;
  centerY: number;
  /** Arco varrido, em radianos, a partir do eixo +z. */
  sweep: number;
  /** Espessura da chapa. */
  thickness: number;
  /** Segmentos do arco. */
  segments?: number;
}

export function scoopShellGeometry(opts: ScoopOptions): THREE.BufferGeometry {
  const { halfX, radiusZ, radiusY, centerZ, centerY, sweep, thickness } = opts;
  const n = Math.max(4, opts.segments ?? 18);
  const innerZ = radiusZ - thickness;
  const innerY = radiusY - thickness;
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];

  const point = (t: number, outer: boolean): [number, number] => {
    const angle = t * sweep;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // A chapa interna é o mesmo arco com raio menor (espessura constante).
    return [centerZ + (outer ? radiusZ : innerZ) * cos, centerY + (outer ? radiusY : innerY) * sin];
  };

  const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const [z0o, y0o] = point(t0, true);
    const [z1o, y1o] = point(t1, true);
    const [z0i, y0i] = point(t0, false);
    const [z1i, y1i] = point(t1, false);
    // chapa externa e interna
    quad([-halfX, y0o, z0o], [halfX, y0o, z0o], [halfX, y1o, z1o], [-halfX, y1o, z1o]);
    quad([halfX, y0i, z0i], [-halfX, y0i, z0i], [-halfX, y1i, z1i], [halfX, y1i, z1i]);
    // laterais (fecham o cesto nas duas pontas)
    quad([-halfX, y0i, z0i], [-halfX, y0o, z0o], [-halfX, y1o, z1o], [-halfX, y1i, z1i]);
    quad([halfX, y0o, z0o], [halfX, y0i, z0i], [halfX, y1i, z1i], [halfX, y1o, z1o]);
  }
  // bordas da chapa (na boca e no fim do arco)
  const [ze0, ye0] = point(0, true);
  const [zi0, yi0] = point(0, false);
  const [ze1, ye1] = point(1, true);
  const [zi1, yi1] = point(1, false);
  quad([-halfX, yi0, zi0], [halfX, yi0, zi0], [halfX, ye0, ze0], [-halfX, ye0, ze0]);
  quad([halfX, yi1, zi1], [-halfX, yi1, zi1], [-halfX, ye1, ze1], [halfX, ye1, ze1]);

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
