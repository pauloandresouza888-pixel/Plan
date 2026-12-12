/**
 * Grupos de colisão.
 *
 * Cada máquina tem um bit próprio e não colide com as próprias peças: partes
 * montadas por juntas se sobrepõem de propósito (roda dentro do para-lama,
 * caçamba sobre o chassi, braço sobre a torre). Sem isso o solver tenta separar
 * peças que deveriam ficar juntas e a máquina "explode".
 *
 * As máquinas colidem entre si e com o mundo (terreno, rochas, toras).
 */
export const GROUP_WORLD = 1 << 0;
export const GROUP_MACHINE_A = 1 << 1;
export const GROUP_MACHINE_B = 1 << 2;
/**
 * Terra solta (grãos e torrões). Tem bit próprio para poder ser filtrada sem
 * mexer nos grupos das máquinas e do mundo: grãos e torrões colidem entre si
 * (é o que forma monte), com os chunks de terra, com as rochas e com a concha.
 */
export const GROUP_SOIL = 1 << 3;

/**
 * Chão escavável (chunks de voxels). Bit próprio porque a **concha** não colide
 * com ele: a casca é espessa e, se ela parasse na terra, a concha nunca entraria
 * no chão — era fisicamente impossível escavar (medido na bancada). A concha
 * continua colidindo com a terra solta (senão não seguraria nada), com as
 * rochas e com o anel de terreno.
 */
export const GROUP_VOXEL = 1 << 4;
/** Identifica a concha, que escava os chunks de voxel em vez de bater neles. */
export const GROUP_BUCKET = 1 << 5;

const ALL_GROUPS = GROUP_WORLD | GROUP_MACHINE_A | GROUP_MACHINE_B | GROUP_SOIL | GROUP_VOXEL | GROUP_BUCKET;

/** Monta o valor de `setCollisionGroups`: membros nos 16 bits altos, filtro nos baixos. */
export function interactionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const WORLD_GROUPS = interactionGroups(GROUP_WORLD, ALL_GROUPS);

/** Grupo da terra solta: colide com mundo, máquinas e consigo mesma. */
export const SOIL_GROUPS = interactionGroups(GROUP_SOIL, ALL_GROUPS);

/**
 * Chão escavável (chunks de voxels).
 *
 * **Não** colide com o chassi/esteiras: a máquina anda sobre o heightfield do
 * terreno, que continua embaixo da terra voxel. Com os dois colidindo, as
 * esteiras ficavam prensadas entre o heightfield e a malha de terra (a máquina
 * afundava ~7 cm e não saía do lugar na ré). Quem precisa da terra sólida é a
 * **concha** (resistência ao corte) e a terra solta.
 */
export const VOXEL_GROUPS = interactionGroups(GROUP_VOXEL, ALL_GROUPS);

/**
 * Concha: pertence à máquina (não colide com as próprias peças), colide com o
 * mundo, a terra solta, as rochas, a outra máquina **e com o chão escavável**.
 * A colisão com o chão é intencional: a concha apoia no terreno e só avança
 * onde a borda de corte já removeu material.
 */
export const BUCKET_GROUPS = interactionGroups(
  GROUP_MACHINE_B | GROUP_BUCKET,
  // A concha **colide** com o chão escavável: é o que dá resistência ao corte e
  // impede a casca de atravessar solo intacto. Quem abre caminho é o corte da
  // borda de dentes (ver world/soil.ts), não a ausência de colisão.
  ALL_GROUPS & ~(GROUP_MACHINE_B | GROUP_BUCKET),
);

/** Grupo de uma máquina: colide com o mundo e com as outras máquinas, nunca consigo mesma. */
export function machineGroups(machineBit: number): number {
  return interactionGroups(machineBit, ALL_GROUPS & ~machineBit);
}
