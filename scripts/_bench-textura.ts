import { createSoilTextures } from '../src/render/soilTexture';
for (let i = 0; i < 3; i++) {
  const t = performance.now();
  createSoilTextures();
  console.log(`geração da textura (256², 3 mapas): ${(performance.now() - t).toFixed(0)} ms`);
}
