/* models3d.js — modelos low-poly do Remanso (barcos, gente, árvores, peixes) */
import { mesh } from './g3d.js';
import { TAU } from './util.js';


/* garante que as faces apontem para fora (malhas fechadas) */
export function orientMesh(m) {
  const vs = m.verts;
  let cx = 0, cy = 0, cz = 0;
  for (const v of vs) { cx += v[0]; cy += v[1]; cz += v[2]; }
  cx /= vs.length; cy /= vs.length; cz /= vs.length;
  const faces = [];
  for (const f of m.faces) {
    const A = vs[f[0]], B = vs[f[1]], C = vs[f[2]];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    let fx = 0, fy = 0, fz = 0;
    for (const i of f) { fx += vs[i][0]; fy += vs[i][1]; fz += vs[i][2]; }
    fx /= f.length; fy /= f.length; fz /= f.length;
    const out = n[0] * (fx - cx) + n[1] * (fy - cy) + n[2] * (fz - cz);
    faces.push(out < 0 ? f.slice().reverse() : f);
  }
  return { ...m, faces };
}

/* ---------- primitivas ---------- */
function ring(n, r, y, z = 0, ph = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * TAU;
    out.push([Math.cos(a) * r, y, z + Math.sin(a) * r]);
  }
  return out;
}

export function cylinder(n, r0, r1, h, y0 = 0) {
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    v.push([Math.cos(a) * r0, y0, Math.sin(a) * r0]);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    v.push([Math.cos(a) * r1, y0 + h, Math.sin(a) * r1]);
  }
  const faces = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, j, n + j, n + i]);
  }
  if (r1 > 0.001) {
    const cap = [];
    for (let i = 0; i < n; i++) cap.push(n + n - 1 - i);
    faces.push(cap);
  }
  return orientMesh({ verts: v, faces });
}

export function cone(n, r, h, y0 = 0, ph = 0) {
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = ph + (i / n) * TAU;
    v.push([Math.cos(a) * r, y0, Math.sin(a) * r]);
  }
  v.push([0, y0 + h, 0]);
  const faces = [];
  for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n]);
  const base = [];
  for (let i = n - 1; i >= 0; i--) base.push(i);
  faces.push(base);
  return orientMesh({ verts: v, faces });
}

export function box(w, h, d, y0 = 0) {
  const x = w / 2, z = d / 2, y = y0, Y = y0 + h;
  const v = [
    [-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z],
    [-x, Y, -z], [x, Y, -z], [x, Y, z], [-x, Y, z],
  ];
  const faces = [
    [0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0],
  ];
  return orientMesh({ verts: v, faces });
}

/* ---------- barco ---------- */
/* casco: rim (borda), chine (quina), keel (fundo) por seção */
export function boatMesh(o = {}) {
  const secs = o.secs || [
    { z: -1.62, w: 0.48, rim: 0.32, keel: -0.02 },
    { z: -1.15, w: 0.62, rim: 0.3, keel: -0.24 },
    { z: -0.35, w: 0.68, rim: 0.3, keel: -0.3 },
    { z: 0.5, w: 0.64, rim: 0.33, keel: -0.28 },
    { z: 1.15, w: 0.48, rim: 0.4, keel: -0.18 },
    { z: 1.5, w: 0.28, rim: 0.48, keel: -0.04 },
    { z: 1.66, w: 0.04, rim: 0.54, keel: 0.06 },
  ];
  const v = [];
  const faces = [];
  const tint = [];
  for (const s2 of secs) {
    const ch = s2.w * 0.94;
    v.push([-s2.w, s2.rim, s2.z]);       // 0 rim E
    v.push([s2.w, s2.rim, s2.z]);        // 1 rim D
    v.push([-ch, s2.keel + 0.16, s2.z]); // 2 quina E
    v.push([ch, s2.keel + 0.16, s2.z]);  // 3 quina D
    v.push([-s2.w * 0.34, s2.keel, s2.z]); // 4 fundo E
    v.push([s2.w * 0.34, s2.keel, s2.z]);  // 5 fundo D
  }
  for (let i = 0; i < secs.length - 1; i++) {
    const a = i * 6, b = (i + 1) * 6;
    faces.push([a, a + 2, b + 2, b]); tint.push(i % 2 ? '#c08a56' : '#b8834f');        // casco E
    faces.push([a + 3, a + 5, b + 5, b + 3]); tint.push('#9a6a3d'); // fundo
    faces.push([a + 1, b + 1, b + 3, a + 3]); tint.push(i % 2 ? '#b07c49' : '#c08a56'); // casco D
    faces.push([a + 4, b + 4, b + 5, a + 5]); tint.push('#7a5230'); // fundo (centro)
  }
  // popa
  const L = (secs.length - 1) * 6;
  faces.push([0, 4, 5, 1]); tint.push('#8c5c33');
  faces.push([L, L + 1, L + 5, L + 4]); tint.push('#7d5330');
  return { mesh: orientMesh({ verts: v, faces, faceTint: tint }), secs };
}

/* parte de dentro: fundo, laterais internas, borda */
export function boatInsideMesh(secs) {
  const v = [];
  const faces = [];
  const tint = [];
  const P = (p) => v.push(p) - 1;
  for (let i = 0; i < secs.length - 1; i++) {
    const a = secs[i], b = secs[i + 1];
    const ya = a.rim - 0.05, yb = b.rim - 0.05;
    const fa = a.keel + 0.19, fb = b.keel + 0.19;
    // borda fina (só a faixa de cima do casco)
    const r0 = P([-a.w, a.rim, a.z]), r1 = P([a.w, a.rim, a.z]);
    const r2 = P([b.w, b.rim, b.z]); const r3 = P([-b.w, b.rim, b.z]);
    // lateral interna
    const i0 = P([-a.w * 0.9, ya, a.z]), i1 = P([a.w * 0.9, ya, a.z]);
    const i2 = P([b.w * 0.9, yb, b.z]), i3 = P([-b.w * 0.9, yb, b.z]);
    faces.push([r3, i3, i2, r2]); tint.push('#d7b184');
    faces.push([r1, i1, i0, r0]); tint.push('#d7b184');
    // fundo interno
    const f0 = P([-a.w * 0.3, fa, a.z]), f1 = P([a.w * 0.3, fa, a.z]);
    const f2 = P([b.w * 0.3, fb, b.z]), f3 = P([-b.w * 0.3, fb, b.z]);
    faces.push([i3, i2, f2, f3]); tint.push('#9a6c42');
    faces.push([i0, f0, f1, i1]); tint.push('#9a6c42');
    faces.push([f3, f2, f1, f0]); tint.push('#7c5533');
  }
  // faces viradas para dentro (o interior do barco é visto por dentro)
  return { verts: v, faces: faces.map((f) => f.slice().reverse()), faceTint: tint };
}

/* ---------- pescador sentado ---------- */
export function anglerMesh(o = {}) {
  const skin = o.skin || '#d99d72';
  const shirt = o.shirt || '#f2ead9';
  const vest = o.vest || '#3f6b62';
  const hat = o.hat || '#e8c877';
  const pants = o.pants || '#4a5d72';
  const v = [];
  const faces = [];
  const tint = [];
  const P = (p) => v.push(p) - 1;
  const F = (f, c) => { faces.push(f); tint.push(c || null); };

  // pernas (sentado, para frente)
  const l0 = P([-0.19, 0.02, -0.12]), l1 = P([-0.07, 0.02, -0.12]);
  const l2 = P([-0.07, 0.1, 0.36]), l3 = P([-0.19, 0.1, 0.36]);
  F([l0, l1, l2, l3], pants);
  const r0 = P([0.07, 0.02, -0.12]), r1 = P([0.19, 0.02, -0.12]);
  const r2 = P([0.19, 0.1, 0.36]), r3 = P([0.07, 0.1, 0.36]);
  F([r0, r1, r2, r3], pants);

  // tronco
  const b0 = P([-0.21, 0.08, -0.16]), b1 = P([0.21, 0.08, -0.16]);
  const b2 = P([0.21, 0.08, 0.12]), b3 = P([-0.21, 0.08, 0.12]);
  const t0 = P([-0.24, 0.52, -0.18]), t1 = P([0.24, 0.52, -0.18]);
  const t2 = P([0.24, 0.52, 0.14]), t3 = P([-0.24, 0.52, 0.14]);
  F([b0, b1, t1, t0], vest);
  F([b1, b2, t2, t1], vest);
  F([b2, b3, t3, t2], shirt);
  F([b3, b0, t0, t3], shirt);
  F([t0, t1, t2, t3], shirt);

  // cabeça
  const hb = P([0, 0.52, -0.02]);
  const h0 = P([-0.13, 0.6, -0.14]), h1 = P([0.13, 0.6, -0.14]);
  const h2 = P([0.13, 0.6, 0.14]), h3 = P([-0.13, 0.6, 0.14]);
  const ht = P([0, 0.84, 0]);
  F([h0, h1, ht], skin); F([h1, h2, ht], skin); F([h2, h3, ht], skin); F([h3, h0, ht], skin);
  F([hb, h1, h0], skin); F([hb, h2, h1], skin); F([hb, h3, h2], skin); F([hb, h0, h3], skin);

  // chapéu
  const c0 = P([-0.11, 0.79, -0.1]), c1 = P([0.11, 0.79, -0.1]);
  const c2 = P([0.11, 0.79, 0.1]), c3 = P([-0.11, 0.79, 0.1]);
  const ct = P([0, 0.93, 0]);
  F([c0, c1, ct], hat); F([c1, c2, ct], hat); F([c2, c3, ct], hat); F([c3, c0, ct], hat);
  const BN = 9;
  const brim = [];
  for (let i = 0; i < BN; i++) {
    const a2 = (i / BN) * TAU;
    brim.push(P([Math.cos(a2) * 0.32, 0.785, Math.sin(a2) * 0.32]));
  }
  for (let i = 0; i < BN; i++) {
    const j = (i + 1) % BN;
    F([c3, c2, brim[j], brim[i]], null);
  }

  // braços: um segurando a vara à frente
  const sL = P([-0.24, 0.46, -0.06]);
  const eL = P([-0.3, 0.26, 0.2]);
  const hL = P([-0.16, 0.2, 0.36]);
  F([sL, eL, hL], shirt);
  const sR = P([0.24, 0.46, -0.06]);
  const eR = P([0.32, 0.28, 0.18]);
  const hR = P([0.2, 0.24, 0.34]);
  F([sR, eR, hR], shirt);

  return { ...orientMesh({ verts: v, faces, faceTint: tint }), hand: [0.18, 0.26, 0.36] };
}

/* ---------- árvores, pedras, juncos ---------- */
export function pineMesh(seed = 0) {
  const v = [];
  const faces = [];
  const tint = [];
  const trunk = cylinder(5, 0.085, 0.06, 1.1, 0);
  const off = v.length;
  trunk.verts.forEach((p) => v.push(p));
  trunk.faces.forEach((f) => { faces.push(f.map((i) => i + off)); tint.push('#4a3527'); });
  let y = 0.7;
  let r = 0.78 + seed * 0.1;
  for (let layer = 0; layer < 3; layer++) {
    const h = 1.3 - layer * 0.24;
    const c = cone(7, r, h, y, layer * 0.4 + seed);
    const o2 = v.length;
    c.verts.forEach((p) => v.push(p));
    c.faces.forEach((f) => { faces.push(f.map((i) => i + o2)); tint.push(layer === 0 ? '#2c5545' : layer === 1 ? '#326049' : '#3a6d4e'); });
    y += h * 0.52;
    r *= 0.72;
  }
  return orientMesh({ verts: v, faces, faceTint: tint });
}

export function rockMesh(seed = 0.3) {
  const n = 7;
  const base = [];
  const v = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + seed;
    const rr = 0.55 + Math.sin(i * 2.7 + seed * 5) * 0.16;
    base.push(v.push([Math.cos(a) * rr, -0.28, Math.sin(a) * rr]) - 1);
  }
  const mid = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + seed;
    const rr = 0.62 + Math.sin(i * 1.9 + seed) * 0.12;
    mid.push(v.push([Math.cos(a) * rr, 0.16, Math.sin(a) * rr]) - 1);
  }
  const top = v.push([0.05, 0.52 + seed * 0.2, -0.04]) - 1;
  const faces = [];
  const tint = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([base[i], base[j], mid[j], mid[i]]); tint.push(i % 2 ? '#6d7377' : '#5f666b');
    faces.push([mid[i], mid[j], top]); tint.push('#7b8285');
  }
  return orientMesh({ verts: v, faces, faceTint: tint });
}

export function reedMesh(seed = 0) {
  const v = [];
  const faces = [];
  const tint = [];
  const N = 5;
  for (let i = 0; i < N; i++) {
    const a = seed + i * 1.7;
    const x = Math.cos(a) * 0.22, z = Math.sin(a) * 0.22;
    const h = 0.9 + ((i * 37) % 10) / 10 * 0.9;
    const bend = 0.16 * Math.sin(i + seed);
    const w = 0.028;
    const i0 = v.push([x - w, 0, z]) - 1;
    const i1 = v.push([x + w, 0, z]) - 1;
    const i2 = v.push([x + w * 0.6 + bend, h, z]) - 1;
    const i3 = v.push([x - w * 0.6 + bend, h, z]) - 1;
    faces.push([i0, i1, i2, i3]); tint.push(i % 2 ? '#6e8f57' : '#7a9b5e');
  }
  return { verts: v, faces, faceTint: tint };
}

export function lilyMesh() {
  const v = [[-0.3, 0, -0.22], [0.3, 0, -0.22], [0.3, 0, 0.22], [-0.3, 0, 0.22], [0.02, 0.06, 0]];
  const faces = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
  return { verts: v, faces, faceTint: ['#3f7a52', '#468454', '#3b7350', '#4c8a58'] };
}

/* ---------- peixe low-poly (com curvatura de natação) ---------- */
export function fishMesh(o = {}) {
  const RINGS = o.rings || 6;
  const SIDES = 6;
  const len = 1;
  const v = [];
  const faces = [];
  const tint = [];
  const back = o.back || '#4d7a6a';
  const belly = o.belly || '#e9dcc0';
  const fin = o.fin || '#d9c48e';

  for (let i = 0; i < RINGS; i++) {
    const t = i / (RINGS - 1);
    const z = (t - 0.5) * len;
    // perfil: gordo no meio, fino na cauda
    const prof = Math.sin(Math.PI * (0.12 + t * 0.82)) * 0.5 + 0.06;
    const r = prof * 0.34;
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * TAU;
      // achatado lateralmente (peixe é mais alto que largo)
      v.push([Math.cos(a) * r * 0.55, Math.sin(a) * r, z]);
    }
  }
  for (let i = 0; i < RINGS - 1; i++) {
    for (let s = 0; s < SIDES; s++) {
      const j = (s + 1) % SIDES;
      const a = i * SIDES + s, b = i * SIDES + j, c = (i + 1) * SIDES + j, d2 = (i + 1) * SIDES + s;
      faces.push([a, b, c, d2]);
      const up = Math.sin((s / SIDES) * TAU + Math.PI / 2);
      tint.push(up > 0.25 ? back : up < -0.3 ? belly : null);
    }
  }
  // cauda
  const tz = -0.5;
  const c0 = v.push([0, 0.02, tz]) - 1;
  const c1 = v.push([0, 0.26, tz - 0.3]) - 1;
  const c2 = v.push([0, -0.24, tz - 0.28]) - 1;
  faces.push([c0, c1, c2]); tint.push(fin);
  // dorsal
  const d0 = v.push([0, 0.16, 0.12]) - 1;
  const d1 = v.push([0, 0.34, -0.02]) - 1;
  const d2 = v.push([0, 0.14, -0.16]) - 1;
  faces.push([d0, d1, d2]); tint.push(fin);
  return { ...orientMesh({ verts: v, faces, faceTint: tint }), rings: RINGS, sides: SIDES };
}

/* ---------- gaivota ---------- */
export function gullMesh() {
  const v = [[0, 0, 0.12], [0, 0, -0.12], [-0.55, 0.05, -0.02], [0.55, 0.05, -0.02], [-0.42, 0.03, -0.2], [0.42, 0.03, -0.2]];
  return { verts: v, faces: [[0, 1, 2], [0, 1, 3], [2, 4, 1], [3, 1, 5]] , faceTint: ['#f6f2e8', '#f6f2e8', '#e4dfd3', '#e4dfd3'] };
}

/* ---------- cabana do píer ---------- */
export function hutMesh() {
  const v = [];
  const faces = [];
  const tint = [];
  const P = (p) => v.push(p) - 1;
  const F = (f, c) => { faces.push(f); tint.push(c); };
  const b = [P([-1.1, 0, -0.9]), P([1.1, 0, -0.9]), P([1.1, 0, 0.9]), P([-1.1, 0, 0.9])];
  const t = [P([-1.1, 1.5, -0.9]), P([1.1, 1.5, -0.9]), P([1.1, 1.5, 0.9]), P([-1.1, 1.5, 0.9])];
  F([b[0], b[1], t[1], t[0]], '#8b6b4b');
  F([b[1], b[2], t[2], t[1]], '#96754f');
  F([b[2], b[3], t[3], t[2]], '#8b6b4b');
  F([b[3], b[0], t[0], t[3]], '#96754f');
  // telhado de duas águas
  const r0 = P([-1.35, 2.15, -1.15]), r1 = P([1.35, 2.15, -1.15]);
  F([t[0], t[1], r1, r0], '#5d4a3c');
  const r2 = P([-1.35, 2.15, 1.15]), r3 = P([1.35, 2.15, 1.15]);
  F([t[2], t[3], r2, r3], '#54443a');
  F([t[1], t[2], r3, r1], '#6a5346');
  F([t[3], t[0], r0, r2], '#6a5346');
  return orientMesh({ verts: v, faces, faceTint: tint });
}

/* ---------- ilha ---------- */
export function islandMesh(seed = 0, r = 20, h = 6) {
  const v = [];
  const faces = [];
  const tint = [];
  const N = 11;
  const rings = [
    { y: -2.6, rr: r * 1.12, j: 0.1 },
    { y: 0.0, rr: r * 1.02, j: 0.06 },
    { y: h * 0.28, rr: r * 0.92, j: 0.05 },
    { y: h * 0.68, rr: r * 0.68, j: 0.06 },
    { y: h, rr: r * 0.55, j: 0.05 },
  ];
  rings.forEach((ring, ri) => {
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU + seed;
      const jit = 1 + Math.sin(i * 2.7 + seed * 3 + ri * 1.9) * ring.j;
      v.push([Math.cos(a) * ring.rr * jit, ring.y, Math.sin(a) * ring.rr * jit]);
    }
  });
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const a = ri * N + i, b = ri * N + j, c = (ri + 1) * N + j, d = (ri + 1) * N + i;
      faces.push([a, b, c, d]);
      const band = rings[ri].y;
      tint.push(band < 0.1 ? '#6f7b74' : band < h * 0.5 ? '#777f6f' : '#5f8260');
    }
  }
  // topo de grama (leque)
  const topStart = (rings.length - 1) * N;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    faces.push([topStart + i, topStart + j, v.push([0, h + 0.12, 0]) - 1]);
    tint.push('#4f7f5c');
  }
  return orientMesh({ verts: v, faces, faceTint: tint });
}
