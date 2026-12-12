/* g3d.js — mini pipeline 3D desenhado em canvas 2D
   câmera em perspectiva, modelos de faces planas (low-poly), ordenação por profundidade
   e névoa por distância. O jogo é 2D, mas o mundo é 3D. */
import { clamp, mixHex, shade } from './util.js';

export function makeCam(o) {
  const fov = o.fov || 54;
  const cam = {
    x: o.x || 0, y: o.y || 3, z: o.z || 0,
    yaw: o.yaw || 0, pitch: o.pitch || 0,
    W: o.W || 800, H: o.H || 400,
    f: (o.H || 400) * 0.5 / Math.tan((fov * Math.PI) / 360),
    shiftX: o.shiftX || 0, shiftY: o.shiftY || 0,
    fogDist: o.fogDist || 180,
    fogColor: o.fogColor || '#9fb9c4',
    light: o.light || [-0.42, 0.84, 0.34],
    near: 0.22,
  };
  updateBasis(cam);
  return cam;
}

export function updateBasis(cam) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  cam.rx = cy; cam.ry = 0; cam.rz = -sy;             // direita
  cam.fx = sy * cp; cam.fy = -sp; cam.fz = cy * cp;   // frente
  cam.ux = sy * sp; cam.uy = cp; cam.uz = cy * sp;    // cima
}

/* mundo -> câmera */
export function toView(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  return {
    x: dx * cam.rx + dz * cam.rz,
    y: dx * cam.ux + dy * cam.uy + dz * cam.uz,
    z: dx * cam.fx + dy * cam.fy + dz * cam.fz,
  };
}

export function project(cam, x, y, z) {
  const v = toView(cam, x, y, z);
  if (v.z <= cam.near) return null;
  return {
    x: cam.W * 0.5 + (v.x / v.z) * cam.f + cam.shiftX,
    y: cam.H * 0.5 - (v.y / v.z) * cam.f + cam.shiftY,
    z: v.z,
    s: cam.f / v.z,
  };
}

/* pixel -> ponto no plano da água (y = 0) */
export function screenToWater(cam, sx, sy) {
  const xv = (sx - cam.W * 0.5 - cam.shiftX) / cam.f;
  const yv = -(sy - cam.H * 0.5 - cam.shiftY) / cam.f;
  const dx = cam.rx * xv + cam.ux * yv + cam.fx;
  const dy = cam.ry * xv + cam.uy * yv + cam.fy;
  const dz = cam.rz * xv + cam.uz * yv + cam.fz;
  if (Math.abs(dy) < 1e-4) return null;
  const t = -cam.y / dy;
  if (t <= 0) return null;
  return { x: cam.x + dx * t, y: 0, z: cam.z + dz * t, dist: t };
}

/* ---------- meshes ---------- */
export function mesh(verts, faces, faceTint) {
  return { verts, faces, faceTint: faceTint || null };
}

/* transforma um vértice local com posição/rotação/escala */
function xform(xf, v) {
  const s = xf.s == null ? 1 : xf.s;
  let x = v[0] * s * (xf.sx == null ? 1 : xf.sx);
  let y = v[1] * s * (xf.sy == null ? 1 : xf.sy);
  let z = v[2] * s * (xf.sz == null ? 1 : xf.sz);
  const ry = xf.ry || 0, rx = xf.rx || 0, rz = xf.rz || 0;
  if (rz) {
    const c = Math.cos(rz), n = Math.sin(rz);
    const nx = x * c - y * n, ny = x * n + y * c;
    x = nx; y = ny;
  }
  if (ry) {
    const c = Math.cos(ry), n = Math.sin(ry);
    const nx = x * c + z * n, nz = -x * n + z * c;
    x = nx; z = nz;
  }
  if (rx) {
    const c = Math.cos(rx), n = Math.sin(rx);
    const ny = y * c - z * n, nz = y * n + z * c;
    y = ny; z = nz;
  }
  return [x + (xf.x || 0), y + (xf.y || 0), z + (xf.z || 0)];
}

export function frame(cam) {
  cam.fogColor = cam.fogColor || '#9fb9c4';
  return { cam, list: [], fog: cam.fogColor, fogDist: cam.fogDist };
}

const lightTmp = [0, 0, 0];

export function fogMix(fr, color, d) {
  const t = 1 - Math.exp(-Math.max(0, d) / fr.fogDist);
  return t < 0.012 ? color : mixHex(color, fr.fog, clamp(t, 0, 0.94));
}

/* desenha um mesh; opções: cor base, brilho, alpha, duas faces, névoa */
export function drawMesh(fr, m, xf, opt = {}) {
  const cam = fr.cam;
  const s = xf.s == null ? 1 : xf.s;
  const n = m.verts.length;
  const wv = new Array(n);
  const sv = new Array(n);
  const base = opt.color || '#cccccc';
  const emis = opt.emissive || 0;
  const alpha = opt.alpha == null ? 1 : opt.alpha;
  const cull = opt.cull !== false;
  const L = cam.light;

  const warp = opt.warp;
  for (let i = 0; i < n; i++) {
    wv[i] = xform(xf, m.verts[i]);
    if (warp) wv[i] = warp(wv[i], i);
    sv[i] = toView(cam, wv[i][0], wv[i][1], wv[i][2]);
  }

  for (let fi = 0; fi < m.faces.length; fi++) {
    const f = m.faces[fi];
    const a = sv[f[0]], b = sv[f[1]], c = sv[f[2]];
    if (!a || !b || !c) continue;
    let behind = false;
    for (let i = 0; i < f.length; i++) { const v = sv[f[i]]; if (!v || v.z <= cam.near) { behind = true; break; } }
    if (behind) continue;

    // normal em espaço de mundo
    const A = wv[f[0]], B = wv[f[1]], C = wv[f[2]];
    const e1x = B[0] - A[0], e1y = B[1] - A[1], e1z = B[2] - A[2];
    const e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    // face de costas?
    const cx = (A[0] + B[0] + C[0]) / 3 - cam.x;
    const cy = (A[1] + B[1] + C[1]) / 3 - cam.y;
    const cz = (A[2] + B[2] + C[2]) / 3 - cam.z;
    const facing = nx * cx + ny * cy + nz * cz;
    if (cull && facing > 0) continue;
    if (facing > 0) { nx = -nx; ny = -ny; nz = -nz; }

    const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    let base2 = base;
    if (m.faceTint) {
      const t = m.faceTint[fi];
      if (t) base2 = opt.tintSolid ? t : mixHex(base, t, 0.55);
    }
    let col = shade(base2, -0.3 + 0.6 * diff + emis);
    if (opt.tint) col = mixHex(col, opt.tint, opt.tintAmt == null ? 0.4 : opt.tintAmt);

    let d = 0;
    const pts = [];
    for (let i = 0; i < f.length; i++) {
      const v = sv[f[i]];
      d += v.z;
      pts.push(cam.W * 0.5 + (v.x / v.z) * cam.f + cam.shiftX, cam.H * 0.5 - (v.y / v.z) * cam.f + cam.shiftY);
    }
    d /= f.length;
    col = fogMix(fr, col, d);
    fr.list.push({ d, pts, col, alpha });
  }
}

/* quad em coordenadas de mundo (usado pela água) */
export function addQuad(fr, p0, p1, p2, p3, col, alpha = 1) {
  const cam = fr.cam;
  const pts = [];
  let d = 0;
  const arr = [p0, p1, p2, p3];
  for (let i = 0; i < 4; i++) {
    const v = toView(cam, arr[i][0], arr[i][1], arr[i][2]);
    if (v.z <= cam.near) return;
    d += v.z;
    pts.push(cam.W * 0.5 + (v.x / v.z) * cam.f + cam.shiftX, cam.H * 0.5 - (v.y / v.z) * cam.f + cam.shiftY);
  }
  fr.list.push({ d: d / 4, pts, col, alpha });
}

export function flush(ctx, fr) {
  const list = fr.list;
  list.sort((a, b) => b.d - a.d);
  let lastAlpha = 1;
  ctx.save();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.alpha !== lastAlpha) { ctx.globalAlpha = p.alpha; lastAlpha = p.alpha; }
    const pts = p.pts;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let j = 2; j < pts.length; j += 2) ctx.lineTo(pts[j], pts[j + 1]);
    ctx.closePath();
    ctx.fillStyle = p.col;
    ctx.fill();
    // fecha costuras entre quads vizinhos
    if (p.alpha > 0.99) { ctx.strokeStyle = p.col; ctx.lineWidth = 1; ctx.stroke(); }
  }
  ctx.restore();
}

/* contorno de silhueta para dar peso ao low-poly (opcional) */
export function outlineMesh() {}
