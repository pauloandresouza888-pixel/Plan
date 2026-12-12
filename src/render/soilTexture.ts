/**
 * Textura procedural da terra (sem arquivo, sem rede, sem DOM).
 *
 * A malha da terra é suave; uma cor lisa em cima dela continua com cara de
 * massinha. Esta textura dá grão: torrões pequenos, pedrisco e manchas de
 * umidade, em escala de ~1 m por repetição. Ela é multiplicada pela cor do
 * vértice (grama no topo, terra embaixo), então serve para os dois.
 *
 * Feita com `DataTexture` de propósito: `document.createElement('canvas')` não
 * existe no Node, e as bancadas constroem a terra sem navegador.
 */
import * as THREE from 'three';

/** Ruído de valor periódico (dá costura invisível ao repetir a textura). */
function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const wrap = (v: number, size: number): number => ((v % size) + size) % size;

  const hash = (ix: number, iy: number): number => {
    let h = Math.imul(wrap(ix, period) + 1, 374761393) ^ Math.imul(wrap(iy, period) + 1, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };

  const c00 = hash(xi, yi);
  const c10 = hash(xi + 1, yi);
  const c01 = hash(xi, yi + 1);
  const c11 = hash(xi + 1, yi + 1);
  const a = c00 + (c10 - c00) * sx;
  const b = c01 + (c11 - c01) * sx;
  return a + (b - a) * sy;
}

/**
 * Textura de terra: `size × size` RGBA, repetível.
 *
 * Três camadas: manchas grandes de umidade (período 8), torrões (período 24) e
 * pedrisco/grão fino (período 96, em quase todo pixel).
 */
export function createSoilTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const patch = periodicNoise(u * 8, v * 8, 8, 11);
      const clod = periodicNoise(u * 24, v * 24, 24, 23);
      const grain = periodicNoise(u * 96, v * 96, 96, 37);

      // Base clara (~1.0 = não escurece a cor do vértice) com sombra nos vãos
      // entre torrões — o contraste é o que dá volume sem normal map.
      let level = 0.78 + patch * 0.22 + (clod - 0.5) * 0.26 + (grain - 0.5) * 0.14;
      // Pedrisco: pontos escuros espalhados.
      const speck = periodicNoise(u * 220, v * 220, 220, 51);
      if (speck > 0.88) level *= 0.62;
      // Umidade: manchas escuras e quentes.
      const wet = patch > 0.72 ? 0.88 : 1;

      const r = Math.min(255, Math.max(0, level * 255 * 1.02 * wet));
      const g = Math.min(255, Math.max(0, level * 255 * 0.97 * wet));
      const b = Math.min(255, Math.max(0, level * 255 * 0.9 * wet));
      const o = (y * size + x) * 4;
      data[o] = r;
      data[o + 1] = g;
      data[o + 2] = b;
      data[o + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
