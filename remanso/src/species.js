/* species.js — quem vive no Remanso, quando e onde */
import { clamp, rand, pick, hourInWindow, RARITY } from './util.js';

export const DEPTHS = ['raso', 'medio', 'fundo'];
export const DEPTH_LABEL = { raso: 'raso', medio: 'meia água', fundo: 'fundo' };

const S = (o) => o;

export const SPECIES = [
  S({
    id: 'lambari', name: 'Lambari', rarity: 0, len: [7, 17], wf: 0.0000095, base: 7,
    hours: [[5, 21]], depth: 'raso', baits: ['minhoca', 'massa', 'milho'],
    spots: ['pier', 'boat', 'island'], diff: 0.18,
    hint: 'Perto da superfície, quase o dia todo.',
    desc: 'Pequeno, prateado e sempre com fome. O primeiro amigo de todo pescador — e o mais fácil de agradar.',
    spec: { bh: 0.36, body: '#bcd6d2', belly: '#eef7ef', fin: '#8fb3ac', pattern: 'pinkline', patternColor: '#7fa8b8', tail: 'fork', dorsal: 'low' },
  }),
  S({
    id: 'piaba', name: 'Piaba', rarity: 0, len: [8, 20], wf: 0.000011, base: 9,
    hours: [[5, 21]], depth: 'raso', baits: ['minhoca', 'milho'],
    spots: ['pier', 'boat', 'island'], diff: 0.2,
    hint: 'Águas rasas, de manhã à noite.',
    desc: 'Dourada de sol, curiosa de natureza. Costuma chegar primeiro, como quem abre a porta.',
    spec: { bh: 0.42, body: '#d9c48a', belly: '#f7efd2', fin: '#c2a468', pattern: 'spots', patternColor: '#a88b52', tail: 'round', dorsal: 'low' },
  }),
  S({
    id: 'tilapia', name: 'Tilápia', rarity: 0, len: [18, 42], wf: 0.000013, base: 26,
    hours: [[7, 18]], depth: 'medio', baits: ['massa', 'milho', 'minhoca'],
    spots: ['pier', 'boat'], diff: 0.32,
    hint: 'Meia água, com sol alto.',
    desc: 'Robusta e desconfiada. Dá uma briga curta, mas honesta — e um filé que o Zé adora.',
    spec: { bh: 0.52, body: '#7f9a8a', belly: '#dbe6d9', fin: '#5e7a6b', pattern: 'stripes', patternColor: '#4d6357', tail: 'fan', dorsal: 'tall' },
  }),
  S({
    id: 'curimbata', name: 'Curimbatá', rarity: 0, len: [18, 45], wf: 0.000011, base: 24,
    hours: [[5, 20]], depth: 'medio', baits: ['massa', 'milho'],
    spots: ['pier', 'boat', 'island'], diff: 0.34,
    hint: 'Meia água, quase sempre. Adora massa.',
    desc: 'Um cavalheiro do fundo. Nada devagar, come devagar e parece sempre pensando em outra coisa.',
    spec: { bh: 0.32, body: '#b9c6c9', belly: '#eff3ee', fin: '#8c9ea3', pattern: 'spots', patternColor: '#93a1a4', tail: 'fork', dorsal: 'low', barbels: true },
  }),
  S({
    id: 'traira', name: 'Traíra', rarity: 1, len: [22, 58], wf: 0.0000095, base: 34,
    hours: [[5, 9], [16, 20]], depth: 'raso', baits: ['viva', 'colher', 'minhoca'],
    spots: ['pier', 'boat'], diff: 0.5,
    hint: 'Raso, no amanhecer e no fim da tarde. Isca viva é irresistível.',
    desc: 'Dentes afiados e mau humor. Fica parada fingindo ser tronco até você se distrair.',
    spec: { bh: 0.3, body: '#6b7a4e', belly: '#d6d2a8', fin: '#4f5c38', pattern: 'spots', patternColor: '#48542f', tail: 'round', dorsal: 'low', teeth: true },
  }),
  S({
    id: 'piapara', name: 'Piapara', rarity: 1, len: [24, 52], wf: 0.000013, base: 40,
    hours: [[6, 19]], depth: 'medio', baits: ['milho', 'massa'],
    spots: ['boat', 'island'], diff: 0.45,
    hint: 'Meia água, do barco pra fora.',
    desc: 'Faixas escuras no corpo prateado. Desconfia de tudo, menos de milho doce.',
    spec: { bh: 0.4, body: '#b8b9ae', belly: '#f1f0e2', fin: '#8d8f84', pattern: 'bands', patternColor: '#6e7066', tail: 'fork', dorsal: 'low' },
  }),
  S({
    id: 'pacu', name: 'Pacu', rarity: 1, len: [24, 58], wf: 0.000016, base: 48,
    hours: [[7, 18]], depth: 'medio', baits: ['milho', 'massa'],
    spots: ['boat', 'island'], diff: 0.52,
    hint: 'Meia água, perto das plantas.',
    desc: 'Redondo, pacífico e vegetariano. Se você ouvir um "ploc" alto, foi ele comendo fruta.',
    spec: { bh: 0.62, body: '#8f9a86', belly: '#e9dfc0', fin: '#6f7d66', pattern: 'none', tail: 'fan', dorsal: 'low' },
  }),
  S({
    id: 'piranha', name: 'Piranha', rarity: 1, len: [14, 34], wf: 0.000014, base: 30,
    hours: [[6, 20]], depth: 'medio', baits: ['viva', 'colher'],
    spots: ['boat', 'island'], diff: 0.62,
    hint: 'Meia água, onde a isca viva mexer.',
    desc: 'Pequena, mas é toda dentes. Não perca o dedo nem o respeito.',
    spec: { bh: 0.5, body: '#9aa8ac', belly: '#e8cfc4', fin: '#7c8a8e', pattern: 'spots', patternColor: '#5a6a70', tail: 'fork', dorsal: 'low', teeth: true, eye: '#7a2420' },
  }),
  S({
    id: 'tucunare', name: 'Tucunaré', rarity: 2, len: [28, 72], wf: 0.000011, base: 85,
    hours: [[16, 19]], depth: 'raso', baits: ['colher', 'viva'],
    spots: ['boat', 'island'], diff: 0.74,
    hint: 'Raso, no entardecer. Persegue iscas que brilham.',
    desc: 'A hora dourada é dele. Explode na superfície como se o lago tivesse batido palmas.',
    spec: { bh: 0.46, body: '#c9a24e', belly: '#f4e4b8', fin: '#9a7430', pattern: 'bands', patternColor: '#4a3a22', tail: 'fork', dorsal: 'tall' },
  }),
  S({
    id: 'dourado', name: 'Dourado', rarity: 2, len: [32, 88], wf: 0.00001, base: 110,
    hours: [[6, 10], [16, 19]], depth: 'medio', baits: ['viva', 'colher'],
    spots: ['island', 'boat'], diff: 0.8,
    hint: 'Meia água, nas primeiras horas do sol.',
    desc: 'Ouro líquido com barbatana. Salta, corre, cansa — e te deixa contar a história pra sempre.',
    spec: { bh: 0.36, body: '#e8bf5a', belly: '#fff0bd', fin: '#c99a34', pattern: 'none', tail: 'fork', dorsal: 'low', glow: '#ffcf6a' },
  }),
  S({
    id: 'bagre', name: 'Bagre', rarity: 2, len: [28, 85], wf: 0.000009, base: 70,
    hours: [[19, 5]], depth: 'fundo', baits: ['minhoca', 'massa'],
    spots: ['pier', 'boat'], diff: 0.6,
    hint: 'No fundo, de noite. Bigode é o charme.',
    desc: 'O cavalheiro bigodudo da madrugada. Toca o fundo com calma e sobe pesado.',
    spec: { bh: 0.34, body: '#7a8794', belly: '#dfe3e2', fin: '#5c6a75', pattern: 'none', tail: 'round', dorsal: 'low', barbels: true },
  }),
  S({
    id: 'truta', name: 'Truta Arco-Íris', rarity: 2, len: [22, 52], wf: 0.000011, base: 65,
    hours: [[4.5, 8]], depth: 'medio', baits: ['massa', 'milho', 'viva'],
    spots: ['island'], diff: 0.66,
    hint: 'Na ilha, bem cedo, com a água ainda fria.',
    desc: 'Uma faixa rosa atravessada no corpo. Só aparece quando o mundo ainda está bocejando.',
    spec: { bh: 0.36, body: '#a9b6a4', belly: '#f0ede0', fin: '#8a9585', pattern: 'pinkline', patternColor: '#e08a9a', tail: 'fork', dorsal: 'low' },
  }),
  S({
    id: 'enguia', name: 'Enguia Prateada', rarity: 2, len: [40, 105], wf: 0.0000045, base: 95,
    hours: [[21, 4]], depth: 'fundo', baits: ['minhoca'],
    spots: ['pier', 'boat', 'island'], diff: 0.58,
    hint: 'Fundo, madrugada. Só minhoca convence.',
    desc: 'Comprida, lisa e antiga. Parece um pensamento que não termina nunca.',
    spec: { bh: 0.2, body: '#6b7b5c', belly: '#d3cfa6', fin: '#4e5c42', pattern: 'none', tail: 'long', dorsal: 'low' },
  }),
  S({
    id: 'carpa', name: 'Carpa Dourada', rarity: 3, len: [38, 92], wf: 0.000016, base: 190,
    hours: [[4.5, 7]], depth: 'fundo', baits: ['massa', 'milho'],
    spots: ['pier', 'island'], diff: 0.82,
    hint: 'Fundo, no amanhecer. Massa caseira, paciência de monge.',
    desc: 'Dizem que ela já viu o lago nascer. Escamas de cobre e um jeito de olhar que perdoa.',
    spec: { bh: 0.52, body: '#e09a4a', belly: '#ffe3b0', fin: '#c6752d', pattern: 'scales', patternColor: '#b4712c', tail: 'fan', dorsal: 'low', barbels: true, glow: '#ffb45a' },
  }),
  S({
    id: 'pintado', name: 'Pintado', rarity: 3, len: [38, 110], wf: 0.0000085, base: 140,
    hours: [[20, 4]], depth: 'fundo', baits: ['viva', 'minhoca'],
    spots: ['boat', 'island'], diff: 0.86,
    hint: 'Fundo, noite alta. Isca viva no escuro.',
    desc: 'Um céu noturno com barbatanas. Cada pintinha é uma estrela que ele carrega pro fundo.',
    spec: { bh: 0.38, body: '#6f7d80', belly: '#e7e7df', fin: '#52605f', pattern: 'spots', patternColor: '#f2f0e2', tail: 'fork', dorsal: 'low', barbels: true },
  }),
  S({
    id: 'pirarucu', name: 'Pirarucu', rarity: 4, len: [80, 200], wf: 0.000012, base: 420,
    hours: [[21, 4]], depth: 'fundo', baits: ['viva'],
    spots: ['island'], diff: 0.96,
    hint: 'O fundo da Ilha, de madrugada. Não é para qualquer um.',
    desc: 'O gigante tranquilo. Sobe como um país, olha nos seus olhos e decide se deixa ser pescado.',
    spec: { bh: 0.34, body: '#6d5c58', belly: '#e8d8c8', fin: '#8c3f34', pattern: 'scales', patternColor: '#5a4a46', tail: 'round', dorsal: 'low', glow: '#ff8a6a' },
  }),
  S({
    id: 'lua', name: 'Peixe-Lua', rarity: 3, len: [18, 44], wf: 0.00002, base: 160,
    hours: [[22, 4]], depth: 'raso', baits: ['colher', 'viva'],
    spots: ['boat', 'island'], diff: 0.78,
    hint: 'Raso, noite alta. Ele reflete a lua.',
    desc: 'Uma lua pequena que aprendeu a nadar. Brilha tanto que ilumina o anzol antes de morder.',
    spec: { bh: 0.66, body: '#cfe6ef', belly: '#ffffff', fin: '#a9d4e6', pattern: 'none', tail: 'fan', dorsal: 'low', glow: '#8fe6ff' },
  }),
  S({
    id: 'fantasma', name: 'Peixe-Fantasma', rarity: 4, len: [26, 64], wf: 0.000012, base: 300,
    hours: [[0, 4]], depth: 'medio', baits: ['colher'],
    spots: ['island'], diff: 0.94,
    hint: 'Ilha, entre 0h e 4h. Só a colher prateada o chama.',
    desc: 'Ninguém sabe se ele existe. Aparece na névoa, encara a isca e desaparece — ou não.',
    spec: { bh: 0.4, body: '#e6e4ff', belly: '#ffffff', fin: '#c9c2f0', pattern: 'none', tail: 'long', dorsal: 'low', glow: '#b49aff' },
  }),
];

export const FISH_COUNT = SPECIES.length;
export const SPECIES_BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));

export const JUNK = [
  { id: 'bota', name: 'Bota Velha', junk: 'boot', rarity: 0, len: [24, 30], wf: 0.00002, base: 4,
    desc: 'Alguém perdeu a bota. E o pé, esperamos que não.' },
  { id: 'garrafa', name: 'Garrafa com Bilhete', junk: 'bottle', rarity: 0, len: [22, 28], wf: 0.00002, base: 6,
    desc: 'O bilhete está ilegível. O lago guarda segredos.' },
  { id: 'lata', name: 'Lata Enferrujada', junk: 'can', rarity: 0, len: [12, 16], wf: 0.00003, base: 3,
    desc: 'Uma lata enferrujada. O lago agradece por tirar ela daqui.' },
  { id: 'concha', name: 'Concha Nacarada', junk: 'shell', rarity: 0, len: [10, 14], wf: 0.00003, base: 14,
    desc: 'Não vale muito, mas é do jeito que o mar faria se morasse num lago.' },
  { id: 'moeda', name: 'Moeda Antiga', junk: 'coin', rarity: 0, len: [2.4, 3.2], wf: 0.004, base: 50,
    desc: 'Verde de tempo. Alguém pescou aqui muito antes de você.' },
];

const RARITY_WEIGHT = [100, 32, 10, 3.4, 0.8];

export function rollCatch({ hour = 12, depth = 'medio', bait = 'minhoca', spot = 'pier', luck = 0, rod = 0 }) {
  const baitDef = { minhoca: 1, milho: 1.12, massa: 1.25, viva: 1.45, colher: 1.6 }[bait] || 1;
  const junkChance = clamp(0.1 / baitDef - rod * 0.012, 0.025, 0.11);
  if (Math.random() < junkChance) {
    return { junk: true, def: pick(JUNK) };
  }

  const dIdx = DEPTHS.indexOf(depth);
  let total = 0;
  const table = [];
  for (const s of SPECIES) {
    if (!s.spots.includes(spot)) continue;
    let w = RARITY_WEIGHT[s.rarity];
    if (!s.hours.some((win) => hourInWindow(hour, win))) w *= 0.035;
    const sd = DEPTHS.indexOf(s.depth);
    const dd = Math.abs(sd - dIdx);
    w *= dd === 0 ? 2.7 : dd === 1 ? 1.15 : 0.22;
    if (s.baits.includes(bait)) w *= 2.3;
    else w *= 0.62;
    w *= 1 + luck * s.rarity * 1.5 + rod * 0.03;
    w *= 1 + baitDef * 0.05 * s.rarity;
    if (w <= 0) continue;
    total += w;
    table.push([s, w]);
  }
  if (!total) return { junk: true, def: pick(JUNK) };
  let r = Math.random() * total;
  for (const [s, w] of table) {
    r -= w;
    if (r <= 0) return { junk: false, def: s };
  }
  return { junk: false, def: table[table.length - 1][0] };
}

export function buildCatch(def, { luck = 0, bigBonus = 0 } = {}) {
  const [minL, maxL] = def.len;
  const t = Math.pow(Math.random(), 1.55 - luck * 0.9);
  const len = minL + (maxL - minL) * clamp(t * (1 + bigBonus), 0, 1);
  const weight = Math.pow(len, 3) * def.wf * rand(0.94, 1.06);
  const norm = clamp((len - minL) / (maxL - minL), 0, 1);
  const price = Math.max(1, Math.round(def.base * (0.5 + norm * 1.9)));
  return {
    id: def.id,
    name: def.name,
    len,
    weight,
    price,
    rarity: def.rarity,
    rarityName: RARITY[def.rarity].name,
    rarityColor: RARITY[def.rarity].color,
    desc: def.desc,
    hint: def.hint,
    spec: def.spec,
    bait: def.baits ? def.baits[0] : null,
    diff: def.diff,
    junk: !!def.junk,
    junkType: def.junk,
    spots: def.spots || [],
  };
}

export function speciesName(id) {
  const s = SPECIES_BY_ID[id];
  return s ? s.name : '???';
}
