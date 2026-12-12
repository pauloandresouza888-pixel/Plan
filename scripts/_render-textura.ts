/**
 * Bancada da textura de terra (não faz parte do jogo).
 *
 * Escreve `.tmp/terra-textura.png` com o albedo repetido 2×2 (para conferir a
 * costura) e `.tmp/terra-normal.png` com o mapa de normal.
 */
import { createSoilTextures } from '../src/render/soilTexture';
import { writePng } from './_png';

const SIZE = 256;
const textures = createSoilTextures(SIZE);
const albedo = textures.map.image.data as Uint8Array;
const normal = textures.normalMap.image.data as Uint8Array;

// ---- preview iluminado (é assim que o jogo mostra: normal map + luz da cena)
const lit = new Uint8Array(SIZE * SIZE * 4);
const lx = -0.42;
const ly = 0.56;
const lz = 0.71;
for (let i = 0; i < SIZE * SIZE; i++) {
  const o = i * 4;
  const nx = (normal[o] / 255) * 2 - 1;
  const ny = (normal[o + 1] / 255) * 2 - 1;
  const nz = (normal[o + 2] / 255) * 2 - 1;
  const lambert = Math.max(0, nx * lx + ny * ly + nz * lz);
  const shade = 0.45 + 0.75 * lambert;
  lit[o] = Math.min(255, albedo[o] * shade);
  lit[o + 1] = Math.min(255, albedo[o + 1] * shade);
  lit[o + 2] = Math.min(255, albedo[o + 2] * shade);
  lit[o + 3] = 255;
}

const tile = 2;
const out = new Uint8Array(SIZE * tile * SIZE * tile * 4);
for (let y = 0; y < SIZE * tile; y++) {
  for (let x = 0; x < SIZE * tile; x++) {
    const s = ((y % SIZE) * SIZE + (x % SIZE)) * 4;
    const d = (y * SIZE * tile + x) * 4;
    out[d] = lit[s];
    out[d + 1] = lit[s + 1];
    out[d + 2] = lit[s + 2];
    out[d + 3] = 255;
  }
}
writePng('.tmp/terra-textura.png', SIZE * tile, SIZE * tile, out);
writePng('.tmp/terra-albedo.png', SIZE, SIZE, albedo);
writePng('.tmp/terra-normal.png', SIZE, SIZE, normal);
console.log(`textura ${SIZE}×${SIZE} → .tmp/terra-textura.png (2×2) e .tmp/terra-normal.png`);
