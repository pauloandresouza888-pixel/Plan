/**
 * Textura procedural da terra (sem arquivo, sem rede, sem DOM).
 *
 * A referência é terra de obra de verdade: **torrões** redondos de tamanhos
 * diferentes, cada um com sombra no vão e cor própria, pedrisco e grão fino por
 * cima. Cor lisa na malha suave continua com cara de massinha — o que dá a
 * leitura de "terra" é o contraste entre torrão, sombra e vão.
 *
 * Gera **três** mapas do mesmo campo de altura:
 * - `map`: cor (albedo) com a iluminação do torrão já embutida;
 * - `normalMap`: relevo para o material reagir à luz da cena;
 * - `roughnessMap`: seco (rugoso) × úmido (menos rugoso).
 *
 * Feito com `DataTexture` de propósito: `document.createElement('canvas')` não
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
    let h =
      Math.imul(wrap(ix, period) + 1, 374761393) ^
      Math.imul(wrap(iy, period) + 1, 668265263) ^
      Math.imul(seed, 1274126177);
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

/** Hash determinístico de célula da grade (para sortear torrões). */
function hashCell(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix + 1013, 374761393) ^ Math.imul(iy + 7919, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Torrões: grade de células com centro e raio sorteados (repetível na borda).
 *
 * Devolve a altura do torrão no ponto e a "identidade" da célula que manda ali
 * (serve para dar cor própria a cada torrão).
 */
function clodField(
  u: number,
  v: number,
  cells: number,
  seed: number,
): { height: number; id: number; tint: number } {
  const wrap = (value: number, size: number): number => ((value % size) + size) % size;
  const cx = u * cells;
  const cy = v * cells;
  const baseX = Math.floor(cx);
  const baseY = Math.floor(cy);
  let height = 0;
  let id = 0;
  let tint = 0.5;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ix = wrap(baseX + dx, cells);
      const iy = wrap(baseY + dy, cells);
      const jx = hashCell(ix, iy, seed);
      const jy = hashCell(ix, iy, seed + 17);
      const jr = hashCell(ix, iy, seed + 31);
      const jt = hashCell(ix, iy, seed + 53);
      // centro do torrão dentro da célula
      const px = baseX + dx + 0.2 + jx * 0.6;
      const py = baseY + dy + 0.2 + jy * 0.6;
      // raio: torrões pequenos e grandes lado a lado
      const radius = 0.18 + jr * jr * 0.5;
      const dist = Math.hypot(cx - px, cy - py) / radius;
      if (dist >= 1) continue;
      // Perfil achatado com borda viva: torrão de terra não é bolha, é
      // fragmento com face plana e quina.
      const bump = Math.pow(1 - dist, 0.34);
      if (bump > height) {
        height = bump;
        id = ix * 131 + iy;
        tint = jt;
      }
    }
  }
  return { height, id, tint };
}

let cachedTextures: SoilTextures | null = null;

/**
 * Texturas compartilhadas (uma geração só por página).
 *
 * Terra, grãos e torrões usam a **mesma** textura: é o que faz o material que
 * sai da pá parecer o mesmo chão de onde saiu.
 */
export function getSoilTextures(): SoilTextures {
  if (!cachedTextures) cachedTextures = createSoilTextures();
  return cachedTextures;
}

export interface SoilTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

/**
 * Texturas de terra: `size × size`, repetíveis.
 *
 * Ordem de grandeza: um repetição ≈ 1,2 m no mundo (ver escala de UV em
 * `soilMesh`), então o torrão maior tem ~8 cm — o tamanho que se vê na pá.
 */
export function createSoilTextures(size = 256): SoilTextures {
  const pixels = size * size;
  const height = new Float32Array(pixels);
  const tint = new Float32Array(pixels);
  const wet = new Float32Array(pixels);

  // ---- 1. campo de altura: torrões + grão + pedrisco ----
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const u = x / size;
      const v = y / size;
      // Terra de obra: a maior parte é **farelo fino**; torrão grande é exceção.
      const clod = clodField(u, v, 30, 7);
      const clodSmall = clodField(u, v, 68, 91);
      const patch = periodicNoise(u * 5, v * 5, 5, 11);
      const patchFine = periodicNoise(u * 11, v * 11, 11, 29);
      const grain = periodicNoise(u * 72, v * 72, 72, 37);
      const crumb = periodicNoise(u * 150, v * 150, 150, 61);
      // pedrisco: ponto pequeno e alto
      const stone = periodicNoise(u * 190, v * 190, 190, 97);
      const stoneMask = stone > 0.9 ? (stone - 0.9) / 0.1 : 0;
      // Nem toda a área é de torrão: onde a terra foi raspada/pisada o agregado é
      // fino. A máscara de baixa frequência é o que tira o ar de "pipoca".
      const clodMask = Math.min(1, Math.max(0, (patchFine - 0.28) * 2.2));
      // Grão fino e farelo **não** entram na altura: em 256 px eles viram
      // ruído de normal e a terra fica granulada demais. Eles entram na cor.
      height[i] =
        clod.height * 0.34 * (0.15 + 0.85 * clodMask) +
        clodSmall.height * 0.3 +
        patch * 0.26 +
        stoneMask * 0.1 +
        (grain - 0.5) * 0.05 +
        (crumb - 0.5) * 0.03;
      tint[i] = clod.height > clodSmall.height * 0.8 ? clod.tint : tint[i] * 0.85 + clodSmall.tint * 0.15;
      wet[i] = Math.min(1, Math.max(0, patch * 0.7 + patchFine * 0.5));
    }
  }

  const albedo = new Uint8Array(pixels * 4);
  const normal = new Uint8Array(pixels * 4);
  const rough = new Uint8Array(pixels * 4);

  // luz da "foto": vem de cima e de trás à esquerda
  const lightX = -0.48;
  const lightY = 0.62;
  const lightZ = 0.62;
  const lightLen = Math.hypot(lightX, lightY, lightZ);
  const lx = lightX / lightLen;
  const ly = lightY / lightLen;
  const lz = lightZ / lightLen;
  const relief = size * 0.008;

  const wrapIndex = (value: number, max: number): number => ((value % max) + max) % max;

  // ---- 2. normal + cor + rugosidade ----
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const o = i * 4;
      const u = x / size;
      const v = y / size;

      // estêncil de 2 px: normal suave, sem ruído de pixel
      const xl = wrapIndex(x - 2, size);
      const xr = wrapIndex(x + 2, size);
      const yu = wrapIndex(y - 2, size);
      const yd = wrapIndex(y + 2, size);
      const dhx = (height[y * size + xr] - height[y * size + xl]) * relief;
      const dhy = (height[yd * size + x] - height[yu * size + x]) * relief;
      const nlen = Math.hypot(-dhx, -dhy, 1);
      const nx = -dhx / nlen;
      const ny = -dhy / nlen;
      const nz = 1 / nlen;

      normal[o] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round((-ny * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;

      // O albedo leva só um pouco da luz do relevo: quem mostra o torrão é o
      // mapa de normal, com a luz da cena. Assar sombra forte no albedo (o que
      // havia antes) deixava a terra com cara de feijão.
      const lambert = Math.max(0, nx * lx + ny * ly + nz * lz);
      const occl = 0.9 + 0.14 * lambert;
      const up = 0.97 + 0.08 * Math.max(0, height[i]);

      // A textura é **tom** (claro/escuro), não cor: a cor vem do vértice
      // (topo seco × fundo úmido). Fazer as duas coisas pinta duas vezes e a
      // terra fica escura e suja. Aqui fica só a variação de valor, com um
      // toque quente para não parecer cimento.
      const t = tint[i];
      const dryness = 0.35 + wet[i] * 0.65;
      const heightTone = 0.9 + 0.2 * Math.min(1, height[i]);
      const clodTone = 0.92 + t * 0.16;
      const level = occl * up * heightTone * clodTone * (0.86 + dryness * 0.2);
      // Média ~0,62: o albedo final é textura × cor do vértice e a cor do
      // vértice já é escura (0,72/0,60/0,43). Textura sem esse desconto deixava
      // a terra estourada de clara.
      const value = level * 208;
      const r = value * 1.0;
      const g = value * 0.965;
      const b = value * 0.915;
      albedo[o] = Math.max(0, Math.min(255, Math.round(r)));
      albedo[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
      albedo[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
      albedo[o + 3] = 255;

      // rugosidade: seco e empoeirado é rugoso; úmido é menos
      const roughness = 0.99 - (1 - wet[i]) * 0.14;
      const roughValue = Math.round(roughness * 255);
      rough[o] = roughValue;
      rough[o + 1] = roughValue;
      rough[o + 2] = roughValue;
      rough[o + 3] = 255;
    }
  }

  const make = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 4;
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.needsUpdate = true;
    return texture;
  };

  return {
    map: make(albedo, true),
    normalMap: make(normal, false),
    roughnessMap: make(rough, false),
  };
}
