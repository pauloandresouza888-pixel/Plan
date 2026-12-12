/* state.js — progresso, moedas, diário e salvamento */
import { clamp, RARITY } from './util.js';
import { ALL_GEAR, findGear } from './gear.js';
import { FISH_COUNT } from './species.js';

export const SAVE_KEY = 'remanso.save.v2';
export const HOURS_PER_SEC = 24 / 480; // um dia a cada 8 minutos

export function defaultState() {
  return {
    v: 2,
    coins: 60,
    hour: 6.6,
    day: 1,
    caught: {},
    unlocks: { rod: ['bambu'], line: ['fina'], bait: ['minhoca'], spot: ['pier'], lantern: false },
    equipped: { rod: 'bambu', line: 'fina', bait: 'minhoca', spot: 'pier' },
    luck: 0,
    stats: { casts: 0, catches: 0, releases: 0, sold: 0, bestPrice: 0, playTime: 0 },
    settings: { muted: false, seenIntro: false, screen: 'auto', camera: '25d' },
    boat: { x: 0, z: 6, head: Math.PI },
    flags: {},
  };
}

function normalize(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const G = { ...d, ...raw };
  G.settings = { ...d.settings, ...(raw.settings || {}) };
  G.stats = { ...d.stats, ...(raw.stats || {}) };
  G.flags = { ...d.flags, ...(raw.flags || {}) };
  G.boat = {
    x: Number(raw.boat?.x) || 0,
    z: Number.isFinite(raw.boat?.z) ? Number(raw.boat.z) : 6,
    head: Number.isFinite(raw.boat?.head) ? Number(raw.boat.head) : Math.PI,
  };
  G.caught = raw.caught && typeof raw.caught === 'object' ? raw.caught : {};
  G.unlocks = {
    rod: Array.isArray(raw.unlocks?.rod) ? raw.unlocks.rod.filter((id) => findGear('rod', id)) : d.unlocks.rod,
    line: Array.isArray(raw.unlocks?.line) ? raw.unlocks.line.filter((id) => findGear('line', id)) : d.unlocks.line,
    bait: Array.isArray(raw.unlocks?.bait) ? raw.unlocks.bait.filter((id) => findGear('bait', id)) : d.unlocks.bait,
    spot: Array.isArray(raw.unlocks?.spot) ? raw.unlocks.spot.filter((id) => findGear('spot', id)) : d.unlocks.spot,
    lantern: !!raw.unlocks?.lantern,
  };
  G.equipped = { ...d.equipped, ...(raw.equipped || {}) };
  for (const cat of ['rod', 'line', 'bait', 'spot']) {
    if (!G.unlocks[cat].includes(G.equipped[cat])) G.equipped[cat] = G.unlocks[cat][0];
  }
  G.coins = Math.max(0, Math.round(Number(G.coins) || 0));
  G.hour = ((Number(G.hour) || 6.6) % 24 + 24) % 24;
  G.day = Math.max(1, Math.round(Number(G.day) || 1));
  G.luck = clamp(Number(G.luck) || 0, 0, 0.18);
  return G;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return normalize(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return defaultState();
  }
}

let saveTimer = 0;
export function saveState(G, force = false) {
  const now = performance.now();
  if (!force && now - saveTimer < 1500) return;
  saveTimer = now;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(G));
  } catch (e) { /* modo privado, segue o jogo */ }
}

export function grantCatch(G, result) {
  const id = result.id;
  const prev = G.caught[id];
  const isNew = !prev;
  const isRecord = isNew || result.len > (prev.bestLen || 0);
  const entry = prev || { count: 0, bestLen: 0, bestWeight: 0, first: Date.now(), bestPrice: 0 };
  entry.count += 1;
  if (result.len > (entry.bestLen || 0)) { entry.bestLen = result.len; entry.bestWeight = result.weight; entry.bestPrice = result.price; }
  entry.last = Date.now();
  entry.rarity = result.rarity;
  G.caught[id] = entry;
  G.stats.catches += 1;
  return { isNew, isRecord };
}

export function caughtCount(G) {
  return Object.keys(G.caught).filter((id) => G.caught[id]?.count > 0).length;
}

export function sellCatch(G, result) {
  G.coins += result.price;
  G.stats.sold += result.price;
  G.stats.bestPrice = Math.max(G.stats.bestPrice, result.price);
  return result.price;
}

export function releaseCatch(G) {
  G.luck = clamp(G.luck + 0.025, 0, 0.18);
  G.stats.releases += 1;
  return 0.025;
}

export function spend(G, amount) {
  if (G.coins < amount) return false;
  G.coins -= amount;
  return true;
}

export function isUnlocked(G, cat, id) {
  if (cat === 'extra') return !!G.unlocks[id];
  return Array.isArray(G.unlocks[cat]) && G.unlocks[cat].includes(id);
}

export function buy(G, cat, id) {
  if (cat === 'extra') {
    const item = ALL_GEAR.extra.find((g) => g.id === id);
    if (!item || G.unlocks[id]) return false;
    if (!spend(G, item.price)) return false;
    G.unlocks[id] = true;
    return true;
  }
  const item = findGear(cat, id);
  if (!item || isUnlocked(G, cat, id)) return false;
  if (!spend(G, item.price)) return false;
  G.unlocks[cat].push(id);
  return true;
}

export function equip(G, cat, id) {
  if (!isUnlocked(G, cat, id)) return false;
  G.equipped[cat] = id;
  return true;
}

export function journalStats(G) {
  let best = null;
  for (const id in G.caught) {
    const e = G.caught[id];
    if (!e?.bestLen) continue;
    if (!best || e.bestLen > best.len) best = { id, len: e.bestLen, w: e.bestWeight };
  }
  const total = Object.values(G.caught).reduce((a, e) => a + (e.count || 0), 0);
  const seen = caughtCount(G);
  const rare = Object.entries(G.caught).filter(([id, e]) => (RARITY[e.rarity]?.mult || 1) >= 2.4 && e.count).length;
  return { total, seen, totalSpecies: FISH_COUNT, best, rare };
}
