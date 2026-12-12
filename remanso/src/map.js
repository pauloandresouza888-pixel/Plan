/* map.js — o mapa do lago (desenhado no canvas do menu) */
import { TAU } from './util.js';

/* ---------- mapa do lago ---------- */
export function drawMap(ctx, W, H, opt = {}) {
  const R = 420;
  const cx = W / 2, cy = H / 2 + 2;
  const sc = Math.min(W / (R * 2.16), H / (R * 2.16));
  ctx.clearRect(0, 0, W, H);

  // fora do lago
  ctx.fillStyle = '#12293a';
  ctx.fillRect(0, 0, W, H);

  // água
  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * sc);
  g.addColorStop(0, '#2f7f92');
  g.addColorStop(0.6, '#256d84');
  g.addColorStop(1, '#1a4d66');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R * sc, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,235,240,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const toX = (x) => cx + x * sc;
  const toY = (z) => cy - z * sc;

  // ilhas
  for (const isl of opt.scenery?.islands || []) {
    const r = Math.max(2.5, isl.r * sc);
    ctx.fillStyle = 'rgba(120,180,170,0.18)';
    ctx.beginPath();
    ctx.arc(toX(isl.x), toY(isl.z), r * 1.9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = isl.hut ? '#7fae7d' : '#6f9d78';
    ctx.beginPath();
    ctx.arc(toX(isl.x), toY(isl.z), r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#4e7f5e';
    ctx.beginPath();
    ctx.arc(toX(isl.x), toY(isl.z), r * 0.62, 0, TAU);
    ctx.fill();
  }

  // píer
  if (opt.scenery?.pier) {
    ctx.strokeStyle = '#c49a6c';
    ctx.lineWidth = Math.max(2, 3.2);
    ctx.beginPath();
    ctx.moveTo(toX(opt.scenery.pier.x), toY(opt.scenery.pier.z + 6));
    ctx.lineTo(toX(opt.scenery.pier.x), toY(opt.scenery.pier.z - 22));
    ctx.stroke();
  }

  // cardumes
  ctx.fillStyle = 'rgba(160,240,235,0.45)';
  for (const s of opt.schools || []) {
    ctx.beginPath();
    ctx.arc(toX(s.x), toY(s.z), Math.max(2, s.r * sc), 0, TAU);
    ctx.fill();
  }

  // barco
  const bx = toX(opt.boat?.x || 0), by = toY(opt.boat?.z || 0);
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(-(opt.boat?.head || 0));
  ctx.fillStyle = 'rgba(255,240,200,0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffe6ac';
  ctx.strokeStyle = 'rgba(40,26,12,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -8.5);
  ctx.lineTo(5.4, 6);
  ctx.lineTo(0, 3.2);
  ctx.lineTo(-5.4, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // rosa dos ventos e escala
  ctx.strokeStyle = 'rgba(220,245,250,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(W - 26, 34);
  ctx.lineTo(W - 26, 18);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W - 26, 18);
  ctx.lineTo(W - 30, 25);
  ctx.lineTo(W - 22, 25);
  ctx.closePath();
  ctx.fillStyle = 'rgba(220,245,250,0.75)';
  ctx.fill();
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('N', W - 30, 44);

  const bar = 100 * sc;
  ctx.strokeStyle = 'rgba(220,245,250,0.45)';
  ctx.beginPath();
  ctx.moveTo(18, H - 20);
  ctx.lineTo(18 + bar, H - 20);
  ctx.stroke();
  ctx.fillStyle = 'rgba(220,245,250,0.6)';
  ctx.fillText('100 m', 18, H - 26);

  // ribeirinha
  ctx.fillStyle = 'rgba(255,248,236,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(opt.spot || 'o lago', bx + 12, by - 10);
  const cap = opt.captionEl;
  if (cap) cap.textContent = `Você está em ${opt.spot || 'o lago'} · ${opt.day || 1}º dia`;
}

