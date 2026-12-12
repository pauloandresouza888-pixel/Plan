/* gear.js — varas, linhas, iscas e lugares */
const svg = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

export const RODS = [
  {
    id: 'bambu', name: 'Vara de Bambu', price: 0, reach: 1, tension: 1, hook: 0.92,
    desc: 'Leve, honesta e um pouco curvada. Toda história começa com uma dessas.',
    stat: 'Arremesso padrão',
    icon: svg('<path d="M4 20c6-1 11-6 15-15"/><path d="M4 20l2-3M9 17l1.5-2.4M14 12l1.3-2.2"/><circle cx="19" cy="5" r="1"/>'),
  },
  {
    id: 'fibra', name: 'Vara de Fibra', price: 320, reach: 1.16, tension: 0.94, hook: 1.04,
    desc: 'Aguenta um peixe grande sem drama. Aposentadoria da bambu.',
    stat: '+16% alcance · linha mais estável',
    icon: svg('<path d="M3 20c7-2 12-7 16-16"/><path d="M3 20l2-2.5M8 18l1-2M13 14l1-2M17 9l1-2"/><path d="M17 20a3 3 0 106 0"/>'),
  },
  {
    id: 'carbono', name: 'Vara de Carbono', price: 1100, reach: 1.32, tension: 0.87, hook: 1.16,
    desc: 'Fina como um pensamento. Sente cada suspiro do peixe.',
    stat: '+32% alcance · +16% janela de fisga',
    icon: svg('<path d="M3 21L21 3"/><path d="M3 21l2-1M7 17l2-1M12 12l2-1M16 8l2-1"/><path d="M13 21h8v-8"/>'),
  },
  {
    id: 'remanso', name: 'Vara do Remanso', price: 3200, reach: 1.5, tension: 0.78, hook: 1.3,
    desc: 'Madeira escura de outra época. Dizem que ela escolhe quem segura.',
    stat: 'Alcance máximo · linha muito macia',
    icon: svg('<path d="M4 20C9 19 15 13 20 3"/><path d="M4 20c1-3 2-4 4-5"/><path d="M20 3l-2 5-2-2z"/><circle cx="17" cy="8" r=".6"/>'),
  },
];

export const LINES = [
  {
    id: 'fina', name: 'Linha Fina', price: 0, snap: 0.96, gain: 1,
    desc: 'Suficiente para o dia a dia. Não abuse da paciência dela.',
    stat: 'Tensão suportada: normal',
    icon: svg('<path d="M3 12c4-6 8-6 9 0s5 6 9 0"/><circle cx="12" cy="12" r="1"/>'),
  },
  {
    id: 'trancada', name: 'Linha Trançada', price: 260, snap: 1.06, gain: 0.97,
    desc: 'Aguenta puxão de peixe grande. Um pouco mais áspera na mão.',
    stat: 'Tensão suportada: alta',
    icon: svg('<path d="M3 14c5-4 8 3 12-2s4-5 6-6"/><path d="M3 18c5-4 8 3 12-2s4-5 6-6"/>'),
  },
  {
    id: 'fluoro', name: 'Fluorcarbono', price: 900, snap: 1.16, gain: 0.94,
    desc: 'Quase invisível na água. Os peixes mordem sem desconfiar.',
    stat: 'Tensão suportada: muito alta',
    icon: svg('<path d="M2 16c6-1 10-8 20-8"/><path d="M4 12l3 1M9 9l2 1.5M14 6.5l2 1"/>'),
  },
];

export const BAITS = [
  {
    id: 'minhoca', name: 'Minhoca', price: 0, luck: 1, speed: 1,
    desc: 'A clássica. Funciona com quase tudo que tem boca no lago.',
    stat: 'Atrai peixes de todas as horas',
    icon: svg('<path d="M4 15c3-6 7-6 8 0s5 4 8-2"/><path d="M8 12c2-2 4-2 5 1"/>'),
  },
  {
    id: 'milho', name: 'Milho Doce', price: 140, luck: 1.1, speed: 1.08,
    desc: 'Amarelinho, docinho. Pacu, piapara e tilápia não resistem.',
    stat: 'Fisgadas 8% mais rápidas',
    icon: svg('<ellipse cx="9" cy="13" rx="3" ry="4"/><ellipse cx="15" cy="10" rx="2.6" ry="3.6"/><path d="M8 9l-2-3M16 6l1-3"/>'),
  },
  {
    id: 'massa', name: 'Massa Caseira', price: 340, luck: 1.22, speed: 1.14,
    desc: 'Receita do Zé, com farinha e um segredo. Fica no anzol como cola.',
    stat: 'Mais peixes raros · fisgadas rápidas',
    icon: svg('<circle cx="12" cy="13" r="5"/><path d="M9 11c1-1 2-1 3 0M12 16c1.5 1 3 .5 3-.5"/><path d="M12 8V4"/>'),
  },
  {
    id: 'viva', name: 'Isca Viva', price: 700, luck: 1.4, speed: 1.22,
    desc: 'Um peixinho nervoso que nada sozinho. Atrai caçadores.',
    stat: 'Peixes grandes e predadores',
    icon: svg('<path d="M4 12c3-4 8-4 11 0-3 4-8 4-11 0z"/><path d="M15 12l4-3v6z"/><circle cx="7.5" cy="11.5" r=".6"/>'),
  },
  {
    id: 'colher', name: 'Colher Giratória', price: 1400, luck: 1.6, speed: 1.3,
    desc: 'Metal que brilha e gira. Tucunaré e dourado perdem a cabeça.',
    stat: 'Os peixes mais raros do lago',
    icon: svg('<ellipse cx="12" cy="9" rx="3" ry="5"/><path d="M12 14v4"/><path d="M10 20a2.5 2.5 0 004 0"/><path d="M4 5l2 2M20 5l-2 2"/>'),
  },
];

export const SPOTS = [
  {
    id: 'pier', name: 'Píer do Remanso', price: 0,
    desc: 'Onde tudo começa. Madeira quentinha, lanterna e águas calmas.',
    stat: 'Peixes de beira e meia água',
    icon: svg('<path d="M3 15h18M5 15v5M19 15v5"/><path d="M4 9h16M6 9V6h3v3M15 9V6h3v3"/>'),
  },
  {
    id: 'boat', name: 'Barco do Zé', price: 900,
    desc: 'Um barco de madeira e um remo. O centro do lago é outro mundo.',
    stat: 'Desbloqueia peixes do fundo',
    icon: svg('<path d="M3 14h18l-3 5H6z"/><path d="M8 14V7l7 5"/><path d="M12 19v2"/>'),
  },
  {
    id: 'island', name: 'Ilha das Garças', price: 2400,
    desc: 'Pedra, capim e muito silêncio. O território dos peixes lendários.',
    stat: 'Lendários e míticos',
    icon: svg('<path d="M12 20c-5 0-8-2-8-4s3-3 5-4c1-4 5-6 7-3 3 0 5 2 5 4s-4 7-9 7z"/><path d="M13 5v3M11 3l2-1 2 1"/>'),
  },
];

export const EXTRAS = [
  {
    id: 'lantern', name: 'Lanterna de Querosene', price: 400,
    desc: 'Uma luz morna na noite. Os peixes chegam mais perto pra ver.',
    stat: 'Noite: +sorte e peixes mais visíveis',
    icon: svg('<path d="M8 7h8v11a2 2 0 01-2 2h-4a2 2 0 01-2-2z"/><path d="M9 7V5a3 3 0 016 0v2"/><path d="M11 13h2M12 11v4"/><path d="M10 20v1M14 20v1"/>'),
  },
];

export const ALL_GEAR = { rod: RODS, line: LINES, bait: BAITS, spot: SPOTS, extra: EXTRAS };

export function findGear(cat, id) {
  return (ALL_GEAR[cat] || []).find((g) => g.id === id);
}

export function gearStats(G) {
  const rod = findGear('rod', G.equipped.rod) || RODS[0];
  const line = findGear('line', G.equipped.line) || LINES[0];
  const bait = findGear('bait', G.equipped.bait) || BAITS[0];
  return {
    rod, line, bait,
    reach: rod.reach,
    hookWindow: rod.hook,
    tensionGain: line.gain * rod.tension * 0.3,
    snap: line.snap,
    luck: bait.luck,
    baitSpeed: bait.speed,
    bigBonus: (rod.reach - 1) * 0.45 + (bait.luck - 1) * 0.35,
    rareBonus: (bait.luck - 1) * 0.06 + (G.unlocks.lantern ? 0.05 : 0),
  };
}
