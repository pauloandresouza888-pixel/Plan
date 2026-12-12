/** Sonda descartável: altura do terreno (heightfield) x topo da terra (voxels). */
import { Terrain } from '../src/world/terrain';
import { SoilField } from '../src/world/soilField';
import { resolveQuality } from '../src/core/device';
import { DEFAULT_SEED } from '../src/core/rng';
import { SOIL_CONFIG } from '../src/config/terra';

const q = resolveQuality('low', true);
const terrain = new Terrain({ seed: DEFAULT_SEED, size: 64, cells: q.terrainCells });
const field = new SoilField({ originY: SOIL_CONFIG.originY, depthCells: SOIL_CONFIG.depthCells });
field.fillFromHeight((x, z) => terrain.heightAt(x, z));

let worst = -Infinity;
let worstAt = '';
for (let z = -18; z <= 18; z += 0.25) {
  for (let x = -18; x <= 18; x += 0.25) {
    const top = field.surfaceY(x, z);
    const h = terrain.heightAt(x, z);
    const d = top - h;
    if (d > worst) {
      worst = d;
      worstAt = `(${x.toFixed(2)}, ${z.toFixed(2)}) terra ${top.toFixed(3)} x terreno ${h.toFixed(3)}`;
    }
  }
}
console.log(`pior topo da terra acima do heightfield: ${worst.toFixed(3)} m em ${worstAt}`);
for (const p of [[-3.2, 4.5], [0, 0], [-3.2, 2.0]]) {
  console.log(`  (${p[0]}, ${p[1]}) terreno ${terrain.heightAt(p[0], p[1]).toFixed(3)} · terra ${field.surfaceY(p[0], p[1]).toFixed(3)}`);
}
