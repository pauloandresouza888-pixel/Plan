/* util.js — pequenas ferramentas que todo mundo usa */
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => (b - a === 0 ? 0 : (v - a) / (b - a));
export const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const chance = (p) => Math.random() < p;
export const sign = (v) => (v < 0 ? -1 : 1);
export const dist = (x, y, x2, y2) => Math.hypot(x2 - x, y2 - y);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* --- cores --- */
const HEX = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i;

export function hexToRgb(hex) {
  const m = HEX.exec(hex.trim());
  if (!m) return [255, 255, 255];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
export function rgbToHex(r, g, b) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}
export function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}
export function rgba(hex, a) {
  const c = hexToRgb(hex);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}
export function shade(hex, amt) {
  return mixHex(hex, amt > 0 ? '#ffffff' : '#0a1218', Math.abs(amt));
}
export function lighten(hex, amt) { return shade(hex, amt); }

/* --- canvas --- */
export function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
export function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.1, r), 0, TAU);
}
export function vgrad(ctx, x, y0, y1, stops) {
  const g = ctx.createLinearGradient(x, y0, x, y1);
  for (const s of stops) g.addColorStop(clamp(s[0], 0, 1), s[1]);
  return g;
}
export function hgrad(ctx, x0, x1, y, stops) {
  const g = ctx.createLinearGradient(x0, y, x1, y);
  for (const s of stops) g.addColorStop(clamp(s[0], 0, 1), s[1]);
  return g;
}
export function rgrad(ctx, x, y, r, stops, xr = x, yr = y) {
  const g = ctx.createRadialGradient(x, y, 0, xr, yr, Math.max(0.01, r));
  for (const s of stops) g.addColorStop(clamp(s[0], 0, 1), s[1]);
  return g;
}
export function poly(ctx, pts) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
export function featherPath(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = (pts[i][0] + pts[i + 1][0]) / 2;
    const yc = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last[0], last[1]);
}
export function quadPoint(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/* --- formato --- */
export function fmtCoins(n) { return Math.round(n).toLocaleString('pt-BR'); }
export function fmtSize(cm) { return (cm < 100 ? cm.toFixed(1).replace('.', ',') : Math.round(cm)) + ' cm'; }
export function fmtWeight(kg) {
  if (kg < 1) return Math.max(1, Math.round(kg * 1000)) + ' g';
  return kg.toFixed(kg < 10 ? 2 : 1).replace('.', ',') + ' kg';
}
export function fmtClock(h) {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
export function hourInWindow(h, win) {
  const [a, b] = win;
  if (a <= b) return h >= a && h <= b;
  return h >= a || h <= b;
}
export const RARITY = [
  { name: 'Comum',   color: '#7ea58a', glow: 'rgba(126,165,138,.35)', mult: 1 },
  { name: 'Raro',    color: '#4f9ed4', glow: 'rgba(79,158,212,.4)',  mult: 1.6 },
  { name: 'Épico',   color: '#a678d8', glow: 'rgba(166,120,216,.45)', mult: 2.4 },
  { name: 'Lendário',color: '#e9a52f', glow: 'rgba(242,181,68,.55)', mult: 3.6 },
  { name: 'Mítico',  color: '#ee6a92', glow: 'rgba(238,106,146,.55)', mult: 5 },
];
