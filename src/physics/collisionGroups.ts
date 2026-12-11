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

const ALL_GROUPS = GROUP_WORLD | GROUP_MACHINE_A | GROUP_MACHINE_B | GROUP_SOIL;

/** Monta o valor de `setCollisionGroups`: membros nos 16 bits altos, filtro nos baixos. */
export function interactionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const WORLD_GROUPS = interactionGroups(GROUP_WORLD, ALL_GROUPS);

/** Grupo da terra solta: colide com mundo, máquinas e consigo mesma. */
export const SOIL_GROUPS = interactionGroups(GROUP_SOIL, ALL_GROUPS);

/** Grupo de uma máquina: colide com o mundo e com as outras máquinas, nunca consigo mesma. */
export function machineGroups(machineBit: number): number {
  return interactionGroups(machineBit, ALL_GROUPS & ~machineBit);
}
