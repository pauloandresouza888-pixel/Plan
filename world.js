import * as T from "./vendor/three.module.min.js";
import { RoundedBoxGeometry } from "./vendor/rounded.js";
const gl = canvas.getContext("webgl2", {
  antialias: true,
  powerPreference: "high-performance",
});
if (!gl) {
  $("tip").textContent =
    "O modo 3D precisa de WebGL 2. Abra o jogo em uma aba do navegador com aceleração gráfica.";
  throw new Error("WebGL 2 unavailable");
}
const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true });
const valleyScene = new T.Scene(),
  camera = new T.PerspectiveCamera(52, 1, 0.05, 180),
  V = T.Vector3,
  pi = Math.PI;
const land = new T.Group();
valleyScene.add(land);
let seed = 789;
const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296,
  pick = (a) => a[Math.floor(rand() * a.length)];
const boxGeo = new T.BoxGeometry(),
  ballGeo = new T.SphereGeometry(0.5, 18, 12),
  roundGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.29),
  rockGeo = new T.DodecahedronGeometry(0.5, 0),
  cylGeo = new T.CylinderGeometry(0.5, 0.5, 1, 14),
  coneGeo = new T.ConeGeometry(0.5, 1, 9),
  leafGeo = new T.IcosahedronGeometry(0.5, 0);
const matCache = new Map(),
  pos = new T.Object3D(),
  batches = new Map();
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
function mesh(parent, geo, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  if (!parent) {
    pos.position.set(x, y, z);
    pos.scale.set(w, h, d);
    pos.rotation.set(rx, ry, rz);
    pos.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, []);
    batches.get(geo).push([pos.matrix.clone(), new T.Color(color)]);
    return;
  }
  if (!matCache.has(color))
    matCache.set(color, new T.MeshStandardMaterial({ color, roughness: 0.9 }));
  let m = new T.Mesh(geo, matCache.get(color));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
const box = (p, ...a) => mesh(p, boxGeo, ...a),
  ball = (p, ...a) => mesh(p, ballGeo, ...a),
  soft = (p, ...a) => mesh(p, roundGeo, ...a),
  cyl = (p, ...a) => mesh(p, cylGeo, ...a),
  stone = (...a) => mesh(null, rockGeo, ...a);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const hemi = new T.HemisphereLight(0xfff7ed, 0xfbb686, 1.7),
  sun = new T.DirectionalLight(0xffedbc, 2.3);
sun.position.set(12, 23, -9);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {
  left: -14,
  right: 14,
  bottom: -13,
  top: 13,
  near: 0.2,
  far: 55,
});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.026;
sun.shadow.bias = -0.00035;
valleyScene.add(hemi, sun);
valleyScene.fog = new T.FogExp2(0xffeaba, 0.021);
const sky = new T.Mesh(
  new T.SphereGeometry(138, 36, 24),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      high: { value: new T.Color("#469dde") },
      low: { value: new T.Color("#fff7ca") },
      light: { value: 1 },
    },
    vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 v;uniform vec3 low,high;uniform float light;void main(){vec3 n=normalize(v);float k=distance(n,normalize(vec3(.40,.22,-1.)));vec3 col=mix(low,high,smoothstep(.0,.62,n.y));col+=vec3(1.,.63,.21)*light*(.15/(k+.05)+1.3*(1.-smoothstep(.047,.049,k)));gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>
}`,
  }),
);
valleyScene.add(sky);
// The river and all the banks are built in world space. Batch foliage by shape.
const darkWood = "#683c27",
  wood = "#ad6734",
  gold = "#edab54",
  greens = ["#568637", "#73a937", "#8eb53e", "#477834", "#386a46"];
function tree(x, y, z, h, pine = false) {
  if (z > 0 && Math.abs(x) < 8.2 && z < 10) x = x < 0 ? -8.2 : 8.2;
  let r = h / 5;
  cyl(null, darkWood, x, y + h * 0.32, z, 0.38 * r, 0.66 * h, 0.38 * r);
  if (pine) {
    for (let k = 0; k < 3; k++)
      mesh(
        null,
        coneGeo,
        ["#1c5b55", "#30725c", "#428767"][k],
        x,
        y + h * (0.43 + k * 0.19),
        z,
        (2.65 - k * 0.49) * r,
        h * 0.48,
        (2.65 - k * 0.49) * r,
      );
    return;
  }
  for (let i = 0; i < 11; i++) {
    let a = i * 2.4,
      d = i < 8 ? r * (0.9 + rand() * 0.8) : 0.3 * r;
    let xx = x + Math.cos(a) * d,
      zz = z + sin(a) * d;
    mesh(
      null,
      leafGeo,
      pick(i < 8 ? greens : greens.slice(1, 3)),
      xx,
      y + h * (i < 8 ? 0.65 + rand() * 0.15 : 0.96),
      zz,
      2.7 * r,
      (1.6 + rand() * 0.7) * r,
      2.8 * r,
      rand(),
      a,
    );
    if (i < 4)
      cyl(
        null,
        darkWood,
        x + Math.cos(a) * r * 0.5,
        y + h * 0.52,
        z + sin(a) * r * 0.5,
        0.19 * r,
        h * 0.37,
        0.19 * r,
        0.72 * sin(a),
        0,
        -0.72 * Math.cos(a),
      );
  }
}
for (let i = 0; i < 45; i++) {
  let a = rand() * 6.28;
  let h = 12 + rand() * 25;
  mesh(
    null,
    coneGeo,
    pick(["#537986", "#546e80", "#69928c"]),
    62 * sin(a),
    -4,
    62 * Math.cos(a),
    32,
    h * 2,
    36,
    0,
    a,
  );
  if (h > 25)
    mesh(
      null,
      coneGeo,
      "#e7fbff",
      62 * sin(a),
      h * 0.78 - 4,
      62 * Math.cos(a),
      14,
      h * 0.44,
      16,
      0,
      a,
    );
}
for (let i = 0; i < 30; i++) {
  let a = rand() * 6.28;
  for (let j = 0; j < 4; j++)
    mesh(
      null,
      leafGeo,
      "#ffffff",
      50 * sin(a) + j * 2,
      10 + (i % 4) * 3 + rand(),
      50 * Math.cos(a),
      6,
      2 + rand() * 3,
      5,
    );
}
for (let i = 0; i < 54; i++) {
  const x = i < 34 ? i * 2 - 34 : i < 44 ? -24 : 24,
    z = i < 34 ? -29 + sin(x * 0.28) * 3 : -29 + (i % 10) * 3;
  stone("#84a948", x, -1, z, 12, 5, 11);
  for (let j = 0; j < 4; j++)
    tree(x + rand() * 6, 1, z - rand() * 6, 2 + rand() * 7, rand() > 0.23);
  for (let j = 0; j < 6; j++)
    stone(
      pick(["#767a66", "#899077", "#9c967a"]),
      x + rand() * 6 - 3,
      0.02,
      z + 4 + rand(),
      1 + rand() * 2,
      rand() * 1.5,
      2,
      0,
      rand(),
    );
}
// Near meadow and two wooded points projecting into the water.
box(null, "#92b743", 0, -0.6, 14, 54, 1.85, 26);
box(null, "#896645", 0, -0.65, 13.94, 54, 1.65, 26);
for (let side of [-1, 1]) {
  stone("#81ab3e", side * 19, -1, -6, 19, 4, 19);
  for (let i = 0; i < 28; i++) {
    let x = side * (13 + rand() * 11),
      z = -12 + rand() * 12;
    tree(x, 0.6, z, 2 + rand() * 5, i % 3 === 0);
    stone("#99b848", x, 0.1, z, 5, 1.4, 5);
  }
  for (let i = 0; i < 55; i++) {
    let a = i * 0.06;
    stone(
      "#878563",
      side * (19 - 9 * Math.sin(a)),
      0.08,
      -6 + 9 * Math.cos(a),
      1 + rand(),
      rand() * 1.1,
      1 + rand(),
    );
  }
}
for (let i = 0; i < 65; i++)
  tree(rand() * 45 - 22, 0.2, 7 + rand() * 10, 4 + rand() * 6, rand() < 0.7);
for (let x = -19; x < 19; x += 0.7) {
  if (Math.abs(x) < 1.5) continue;
  stone(
    pick(["#877a5e", "#757863", "#a7a183"]),
    x,
    0.16,
    0.83,
    0.8 + rand(),
    0.5 + rand() * 0.46,
    1 + rand(),
    0,
    rand(),
  );
  if (rand() < 0.25) tree(x, 0.3, 2 + rand() * 3, 3 + rand() * 4);
}
for (let side of [-1, 1]) {
  tree(side * 4.4, 0.25, 0.9, 6.8);
  for (let i = 0; i < 23; i++) {
    let x = side * (2.4 + rand() * 2),
      z = -1.4 + rand() * 2;
    stone("#758367", x, 0.04, z, 1.2, rand() * 0.55, 1.5);
    for (let j = 0; j < 8; j++)
      mesh(
        null,
        coneGeo,
        pick(greens),
        x + rand() * 0.5,
        rand() * 0.4,
        z,
        0.11,
        0.48 + rand() * 0.9,
        0.13,
        rand() * 0.4,
        0,
        rand() - 0.5,
      );
  }
}
for (let i = 0; i < 1600; i++) {
  let x = rand() * 28 - 14,
    z = rand() * 5 + 1;
  if (Math.abs(x) < 1.55) continue;
  mesh(
    null,
    coneGeo,
    pick(greens),
    x,
    0.45,
    z,
    0.1,
    rand() * 0.36 + 0.13,
    0.12,
    0,
    0,
    rand() - 0.5,
  );
  if (i % 7 === 0)
    stone(
      pick(["#ffb631", "#fff5d9", "#ee8050"]),
      x,
      0.65,
      z,
      0.13,
      0.11,
      0.13,
    );
}
for (let i = 0; i < 16; i++)
  box(
    null,
    pick(["#c3844c", "#bf7741", "#b97441", "#d59152"]),
    0,
    0.34,
    -2.22 + i * 0.32,
    3,
    0.17,
    0.305,
    0,
    rand() * 0.008,
  );
for (let x of [-1.38, 1.38])
  for (let z of [-2.12, -0.1, 2]) {
    cyl(null, darkWood, x, 0.21, z, 0.23, 1.15, 0.23);
    cyl(null, "#e7b279", x, 0.8, z, 0.22, 0.035, 0.22);
    for (let i = 0; i < 3; i++)
      cyl(null, "#d5b37e", x, 0.58 + i * 0.055, z, 0.25, 0.044, 0.25);
  }
// Lakeside cottage, windows, red tile roof and chimney.
function house(x, z, s) {
  function block(color, a, b, h, w, d, depth, rz = 0) {
    box(
      null,
      color,
      x + a * s,
      b * s,
      z + h * s,
      w * s,
      d * s,
      depth * s,
      0,
      0,
      rz,
    );
  }
  block("#db904a", 0, 1.6, 0, 4, 2.8, 3);
  for (let i = 0; i < 2; i++) {
    let side = i * 2 - 1;
    block("#9c3c28", side * 1.15, 3.32, 0, 2.98, 0.25, 4, -side * 0.65);
    block("#613323", side * 1.14, 3.14, 0, 2.98, 0.15, 4, -side * 0.65);
    block("#ffdc78", side * 1.3, 1.65, 1.54, 0.75, 0.94, 0.1);
    block("#774025", side * 1.3, 1.65, 1.61, 0.06, 1, 0.1);
    block("#774025", side * 1.3, 1.65, 1.61, 0.85, 0.06, 0.1);
  }
  block("#693a22", 0, 1.32, 1.55, 1, 2, 0.12);
  block("#89513a", 1.45, 3.94, 0, 0.46, 1.54, 0.55);
  for (let i = 0; i < 7; i++)
    block("#c57a43", 0, 3 + i * 0.15, 0, 3 - i * 0.44, 0.16, 3);
}
house(12, -11, 1.32);
house(-9, -23, 1.15);
for (let i = 0; i < 115; i++) {
  let x = (rand() > 0.5 ? -1 : 1) * (2.8 + rand() * 8),
    z = rand() * -8;
  cyl(
    null,
    pick(["#639d45", "#70a94a", "#99c456"]),
    x,
    0.023,
    z,
    0.23 + rand() * 0.38,
    0.025,
    0.35,
  );
  if (i % 7 === 0) stone("#ffabc0", x, 0.103, z, 0.18, 0.16, 0.18);
}
for (const [geo, list] of batches) {
  let m = new T.InstancedMesh(
    geo,
    new T.MeshLambertMaterial({ flatShading: true }),
    list.length,
  );
  list.forEach(([matrix, color], i) => {
    m.setMatrixAt(i, matrix);
    m.setColorAt(i, color);
  });
  m.castShadow = true;
  m.receiveShadow = true;
  land.add(m);
}
batches.clear();
// Capivara: pelvis, paws, head, ears and bamboo are separately animated joints.
const hero = group(land),
  body = group(hero, 0, 0.25, 0),
  head = group(body, 0, 0.71, -0.13),
  fur = "#b7682f",
  fur2 = "#d18441",
  coffee = "#4f251d";
ball(body, fur, 0, 0.26, 0.06, 0.98, 1.2, 0.94);
ball(body, fur2, 0, 0.32, -0.25, 0.82, 0.91, 0.56);
soft(head, fur2, 0, 0.09, -0.08, 0.97, 0.84, 1.02);
soft(head, "#c07942", 0, -0.01, -0.55, 0.81, 0.54, 0.62);
soft(head, "#66311d", 0, 0.045, -0.81, 0.54, 0.27, 0.14);
const arms = [],
  legs = [],
  ears = [],
  eyes = [];
for (let s of [-1, 1]) {
  const eye = ball(head, "#281715", s * 0.414, 0.2, -0.48, 0.133, 0.16, 0.13);
  eyes.push(eye);
  ball(head, "#fffacb", s * 0.447, 0.236, -0.523, 0.046, 0.046, 0.046);
  ball(head, "#281815", s * 0.153, 0.077, -0.876, 0.08, 0.054, 0.035);
  let ear = group(head, s * 0.415, 0.745, 0);
  ball(ear, coffee, 0, 0, 0, 0.24, 0.32, 0.21);
  ball(ear, "#de8c60", 0, 0, -0.04, 0.16, 0.2, 0.18);
  ears.push(ear);
  let leg = group(hero, s * 0.264, 0.24, 0);
  ball(leg, fur, 0, 0, -0.1, 0.41, 0.48, 0.54);
  soft(leg, coffee, 0, -0.14, -0.28, 0.26, 0.18, 0.37);
  legs.push(leg);
  let arm = group(body, s * 0.38, 0.53, -0.1);
  ball(arm, fur, 0, -0.22, 0, 0.29, 0.59, 0.3);
  soft(arm, coffee, 0, -0.46, 0, 0.23, 0.19, 0.24);
  arms.push(arm);
}
const hat = group(head, 0, 0.43, 0);
hat.rotation.z = -0.09;
cyl(hat, "#eeb04d", 0, 0.02, 0, 1.51, 0.074, 1.51);
ball(hat, "#ffcc62", 0, 0.115, 0, 1.024, 0.63, 1.024);
cyl(hat, "#ae3823", 0, 0.157, 0, 1.036, 0.145, 1.036);
for (let k = 0; k < 4; k++)
  cyl(
    hat,
    "#f4b351",
    0,
    0.27 + k * 0.037,
    0,
    0.897 - 0.084 * k,
    0.012,
    0.897 - 0.084 * k,
  );
for (let s of [-1, 1]) {
  soft(
    hat,
    "#c34121",
    s * 0.11,
    0.157,
    0.526,
    0.244,
    0.169,
    0.084,
    0,
    0,
    s * 0.32,
  );
  box(
    hat,
    "#a7351e",
    s * 0.069,
    0.008,
    0.705,
    0.1,
    0.32,
    0.04,
    -0.84,
    0,
    0.34 * s,
  );
}
soft(body, coffee, 0, 0.33, 0.484, 0.102, 1.08, 0.145, 0, 0, -0.82);
soft(body, "#703a22", -0.3, 0.14, 0.5, 0.56, 0.45, 0.23);
soft(body, "#a25b27", -0.3, 0.22, 0.55, 0.57, 0.24, 0.2);
box(body, gold, -0.3, 0.136, 0.66, 0.08, 0.1, 0.04);
const raft = group(land),
  oars = [];
soft(raft, "#265641", 0, 0.15, 0, 2.14, 0.49, 3.3);
soft(raft, "#864b27", 0, 0.407, 0, 1.96, 0.052, 3.18);
for (let s of [-1, 1]) {
  soft(raft, "#398263", s * 0.98, 0.447, 0, 0.21, 0.39, 3);
  soft(raft, wood, s * 0.98, 0.65, 0, 0.22, 0.07, 3);
  soft(raft, "#387554", 0, 0.4, s * 1.45, 1.92, 0.4, 0.32);
  soft(raft, wood, 0, 0.6, s * 1.45, 1.92, 0.08, 0.32);
  let o = group(raft, s * 0.41, 0.97, -0.23);
  cyl(o, wood, 0, -1, 0, 0.069, 2.2, 0.069);
  soft(o, gold, 0, -2.28, 0, 0.26, 0.71, 0.07);
  oars.push(o);
}
function lantern(parent, x, y, z) {
  const g = group(parent, x, y, z);
  cyl(g, coffee, 0, 0.07, 0, 0.29, 0.11, 0.29);
  cyl(g, coffee, 0, 0.44, 0, 0.29, 0.08, 0.29);
  const lamp = cyl(g, "#ffdb78", 0, 0.26, 0, 0.21, 0.32, 0.21);
  lamp.material.emissive.setHex(0xffa219);
  for (let s of [-1, 1]) box(g, coffee, s * 0.114, 0.26, 0, 0.024, 0.36, 0.024);
  const light = new T.PointLight(0xff8a25, 3, 4);
  light.position.set(0, 0.4, 0);
  g.add(light);
  return light;
}
const light = lantern(land, -1.38, 0.83, -2.12),
  boatLight = lantern(raft, 0.67, 0.63, -1.36);
const pole = group(land),
  segments = [];
for (let i = 0; i < 12; i++) {
  const g = group(i ? segments[i - 1] : pole, 0, i ? 0.235 : 0, 0);
  segments.push(g);
  const r = 0.047 - i * 0.0024;
  cyl(g, "#d38937", 0, 0.12, 0, r, 0.243, r);
  if (i % 2 === 0) cyl(g, coffee, 0, 0.233, 0, r + 0.009, 0.032, r + 0.009);
}
const lineGeo = new T.BufferGeometry(),
  lineData = new T.BufferAttribute(new Float32Array(33 * 3), 3);
lineGeo.setAttribute("position", lineData);
const wire = new T.Line(
  lineGeo,
  new T.LineBasicMaterial({
    color: 0x42352b,
    transparent: true,
    opacity: 0.74,
  }),
);
wire.frustumCulled = false;
land.add(wire);
const float = group(land);
ball(float, "#fff8d6", 0, 0.046, 0, 0.23, 0.22, 0.23);
ball(float, "#fc3620", 0, 0.109, 0, 0.235, 0.157, 0.235);
cyl(float, "#fd381a", 0, 0.21, 0, 0.045, 0.26, 0.045);
const ripples = [];
for (let i = 0; i < 5; i++) {
  const r = new T.Mesh(
    new T.RingGeometry(0.975, 1, 44),
    new T.MeshBasicMaterial({ color: 0xfffbd7, transparent: true }),
  );
  r.rotation.x = -pi / 2;
  valleyScene.add(r);
  ripples.push(r);
}
// Animated planar water reflection; render the mirrored valley at half resolution.
const reflection = new T.WebGLRenderTarget(384, 216),
  water = new T.Mesh(
    new T.PlaneGeometry(140, 140),
    new T.ShaderMaterial({
      uniforms: {
        reflection: { value: reflection.texture },
        t: { value: 0 },
        color: { value: new T.Color("#229a9f") },
      },
      vertexShader: `varying vec4 clip; varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;clip=projectionMatrix*viewMatrix*vec4(wp,1.);gl_Position=clip;}`,
      fragmentShader: `uniform sampler2D reflection;uniform float t;uniform vec3 color;varying vec4 clip;varying vec3 wp;
void main(){vec2 uv=clip.xy/clip.w*.5+.5;float x=wp.x,z=wp.z;float a=sin(14.*z+t*1.8+sin(3.*x+t))+sin(22.*z-2.*t+sin(4.*x+z))+sin(z*32.+x*5.+t);float b=sin(6.*x+t+z*3.);vec3 r=texture2D(reflection,clamp(uv+vec2(.002*b,.004*a),.002,.998)).rgb;float d=distance(cameraPosition,wp);vec3 col=mix(color*(1.+a*.043),r,.28+smoothstep(3.,26.,d)*.48);col+=smoothstep(2.38,2.91,a)*vec3(.53,.56,.45)*(.22+.78*max(0.,b));gl_FragColor=vec4(col,1.);
#include <colorspace_fragment>
}`,
    }),
  );
water.rotation.x = -pi / 2;
valleyScene.add(water);
const shadow = new T.Mesh(
  new T.CircleGeometry(0.58, 24),
  new T.MeshBasicMaterial({
    color: "#411d17",
    transparent: true,
    opacity: 0.34,
  }),
);
shadow.rotation.x = -pi / 2;
valleyScene.add(shadow);
const motes = new Float32Array(500 * 3),
  dots = new T.BufferGeometry();
dots.setAttribute("position", new T.BufferAttribute(motes, 3));
const particles = new T.Points(
  dots,
  new T.PointsMaterial({
    size: 0.046,
    color: 0xfffabe,
    transparent: true,
    opacity: 0.83,
  }),
);
particles.frustumCulled = false;
valleyScene.add(particles);
for (let i = 0; i < 5; i++) {
  let x = 8 + i * 0.53;
  cyl(land, darkWood, x, 0.02, -12 + i * 0.76, 0.16, 1.13, 0.16);
  box(land, wood, x, 0.25, -12 + i * 0.76, 0.12, 0.14, 1, 0, 0.61);
}
const clues = pieces.map((p, i) => {
  const g = group(land, i ? 2 : -2, 0.77, -2);
  box(g, wood, 0, 0, 0, i ? 1.2 : 0.11, i ? 0.46 : 1.37, 0.12);
  if (!i) box(g, gold, 0, -0.58, 0, 0.34, 0.46, 0.11);
  mesh(g, coneGeo, "#ffad21", 0, 1.05, 0, 0.38, 0.42, 0.38, pi);
  return g;
});
let yaw = 0.44,
  pitch = 0.29,
  distance = 4.55,
  walkX = 0,
  walkZ = -1.65,
  rotating = false,
  dragStart,
  stickX = 0,
  stickY = 0,
  walking = false,
  launchFrom = new V(),
  dest = new V(),
  elapsed = 0;
const keys = new Set(),
  stick = $("stick");
window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear();
  stopStick();
});
function steer(e) {
  const r = stick.getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width - 0.5,
    y = (e.clientY - r.top) / r.height - 0.5;
  const f = Math.max(0.31, Math.hypot(x, y));
  stickX = x / f;
  stickY = y / f;
  stick.firstChild.style.transform = `translate(${stickX * 72}%,${stickY * 72}%)`;
}
function stopStick() {
  stickX = stickY = 0;
  stick.firstChild.style.transform = "";
  boat.rowing = false;
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId);
  steer(e);
};
stick.onpointermove = (e) => {
  if (stick.hasPointerCapture(e.pointerId)) steer(e);
};
stick.onlostpointercapture = stopStick;
function move(dt) {
  let x =
      stickX +
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft")),
    z =
      stickY +
      Number(keys.has("KeyS") || keys.has("ArrowDown")) -
      Number(keys.has("KeyW") || keys.has("ArrowUp"));
  let dx = x * Math.cos(yaw) + z * sin(yaw),
    dz = z * Math.cos(yaw) - x * sin(yaw);
  walking = false;
  boat.rowing = false;
  if (atSea()) {
    boat.rowing = stage === "row" && Math.hypot(x, z) > 0.05;
    const lastX = boat.x;
    boat.x = clamp(
      boat.x + dt * (boat.rowing ? dx * 103 : boat.anchor ? 0 : current()),
      66,
      628,
    );
    boat.y = clamp(boat.y + (boat.rowing ? dz * 49 * dt : 0), 207, 347);
    if (stage === "wait") dest.x += (boat.x - lastX) / 32;
    return;
  }
  if (["idle", "done"].includes(stage) && Math.hypot(x, z) > 0.05) {
    walking = true;
    walkZ = clamp(
      walkZ + dz * dt * 2.5,
      Math.abs(walkX) > 1.04 ? 1.75 : -2,
      4.2,
    );
    let edge = walkZ > 1.74 ? 5 : 1.04;
    walkX = clamp(walkX + dx * dt * 2.5, -edge, edge);
    hero.rotation.y = Math.atan2(-dx, -dz);
  }
}
function point(p) {
  return new T.Vector2(p.x / 360 - 1, 1 - p.y / 202.5);
}
function cast(p, force) {
  let r = new T.Raycaster();
  r.setFromCamera(point(p), camera);
  let dir = r.ray.direction;
  dir.y = 0;
  dir.normalize();
  let length = 3.7 + force * 8;
  dest.copy(hero.position).addScaledVector(dir, length);
  dest.z = clamp(dest.z, -19, -3);
  dest.x = clamp(dest.x, -9.3, 9.3);
  dest.y = 0.04;
  launchFrom.copy(float.position);
  hero.rotation.y = Math.atan2(
    hero.position.x - dest.x,
    hero.position.z - dest.z,
  );
  yaw = hero.rotation.y + 0.27;
}
function twitch() {
  dest.lerp(hero.position, 0.085);
  dest.y = 0.04;
}
function near(p, object, r) {
  const v = object.getWorldPosition(new V()).project(camera),
    u = point(p);
  return v.z < 1 && Math.hypot((u.x - v.x) * camera.aspect, u.y - v.y) < r;
}
function resize() {
  let w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setPixelRatio(
    Math.min(devicePixelRatio, 1.7, 1350 / Math.max(w, h)),
  );
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 66 : 51;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas);
resize();
hero.traverse((m) => {
  if (m.isMesh) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
});
const rainPositions = new Float32Array(660 * 6),
  rainGeo = new T.BufferGeometry();
rainGeo.setAttribute("position", new T.BufferAttribute(rainPositions, 3));
const showers = new T.LineSegments(
  rainGeo,
  new T.LineBasicMaterial({
    color: 0xddeefe,
    transparent: true,
    opacity: 0.42,
  }),
);
showers.frustumCulled = false;
valleyScene.add(showers);
const palettes = {
  sun: ["#55abef", "#fff4c9", "#289e9f", 1.49, 2.65],
  title: ["#7299d4", "#ffd898", "#329a96", 1.72, 2.8],
  mist: ["#809fba", "#d7e4cc", "#317f80", 1.42, 0.7],
  rain: ["#334360", "#8fabb6", "#215469", 0.89, 0.28],
  night: ["#040929", "#193050", "#0a2036", 0.23, 0.12],
};
function atmosphere(dt, opening) {
  const [high, low, waterColor, ambient, direct] =
      palettes[opening ? "title" : weather],
    k = 1 - Math.exp(-dt * 2.5),
    u = sky.material.uniforms;
  u.high.value.lerp(new T.Color(high), k);
  u.low.value.lerp(new T.Color(low), k);
  valleyScene.fog.color.copy(u.low.value);
  u.light.value += (direct * 0.44 - u.light.value) * k;
  hemi.intensity += (ambient - hemi.intensity) * k;
  sun.intensity += (direct - sun.intensity) * k;
  light.intensity = boatLight.intensity =
    direct < 0.5 ? 6 + sin(time * 5) * 0.4 : 1;
  water.material.uniforms.color.value.lerp(new T.Color(waterColor), k);
  water.material.uniforms.t.value = time;
  const rain = weather === "rain" && !opening;
  showers.visible = rain;
  if (rain) {
    for (let i = 0; i < 660; i++) {
      let y = 10 - ((time * 9 + i * 4.783) % 10),
        x = hero.position.x + sin(i * 93) * 10 + y * 0.25,
        z = hero.position.z + sin(i * 31.21) * 10;
      rainGeo.attributes.position.setXYZ(i * 2, x, y, z);
      rainGeo.attributes.position.setXYZ(i * 2 + 1, x + 0.081, y + 0.324, z);
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  let n = rain ? 0 : 86;
  dots.setDrawRange(0, n);
  particles.material.size = rain ? 0.054 : 0.028;
  particles.material.color.set(rain ? "#b7ddea" : "#ffef81");
  for (let i = 0; i < n; i++) {
    motes[3 * i] =
      hero.position.x + sin(i * 93) * 9 + sin(time * 0.7 + i) * 0.54;
    motes[3 * i + 1] = rain
      ? 10 - ((time * 9 + i * 4.783) % 10)
      : 1.74 + sin(i + time * 0.37) * 1.45;
    motes[3 * i + 2] = hero.position.z + sin(i * 312.87) * 9;
  }
  dots.attributes.position.needsUpdate = true;
}
function portraitMode() {
  return camera.aspect < 0.88;
}
function render(dt) {
  const opening = stage === "title",
    sea = atSea(),
    row = stage === "row",
    fight = stage === "fight",
    tug = fight && pulling,
    waterborne = ["wait", "bite", "fight"].includes(stage),
    charge = stage === "charge" ? Math.min(age / 1.2, 1) : 0,
    flight = stage === "cast" ? clamp(age / 0.64, 0, 1) : 0;
  const swim = sin(time * 1.87) * 0.043;
  raft.visible = sea;
  raft.position.set((boat.x - 347) / 32, swim, -5 - (347 - boat.y) / 13);
  raft.rotation.z = sin(time * 1.8) * 0.04;
  if (boat.rowing) {
    const delta = yaw - raft.rotation.y;
    raft.rotation.y +=
      Math.atan2(sin(delta), Math.cos(delta)) * Math.min(1, dt * 4);
  }
  hero.position.set(opening ? 0 : walkX, 0.43, opening ? -1.65 : walkZ);
  if (sea) hero.position.copy(raft.position).y += 0.44;
  shadow.position.copy(hero.position);
  shadow.position.y += 0.015;
  const moving = walking && !sea && !opening;
  body.position.y =
    0.25 +
    sin(time * 2.4) * 0.022 +
    (moving ? 0.055 * Math.abs(sin(time * 9)) : 0);
  body.rotation.x =
    0.06 +
    charge * 0.35 +
    (tug ? -0.22 : 0) +
    sin(time * 1.8) * 0.029 +
    (boat.rowing ? 0.19 * sin(time * 5) : 0);
  head.rotation.y = 0.13 * sin(time * 1.05) + (opening ? -0.55 : -0.42);
  head.rotation.x = 0.07 * sin(time * 1.8) + (stage === "bite" ? 0.24 : 0);
  hat.rotation.x = sin(time * 2) * 0.035;
  const angle = opening ? 0.41 + sin(time * 0.26) * 0.14 : yaw;
  if (opening) hero.rotation.y = -0.52;
  else if (!moving && !waterborne && !flight) {
    let delta =
      (sea ? raft.rotation.y : portraitMode() ? -0.25 : -0.55) -
      hero.rotation.y;
    hero.rotation.y +=
      Math.atan2(sin(delta), Math.cos(delta)) * Math.min(1, dt * 5);
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    arms[i].rotation.x = moving
      ? s * sin(time * 9) * 0.6
      : 1.07 + charge * 0.63 + (boat.rowing ? 0.43 * sin(time * 5) : 0);
    legs[i].rotation.x = moving ? -s * sin(time * 9) * 0.64 : 0.1;
    ears[i].rotation.z =
      s * (stage === "bite" ? 0.04 : 0.38 + sin(time * 3) * 0.06);
    eyes[i].scale.y = time % 4.6 < 0.12 ? 0.018 : 0.16;
    oars[i].visible = row;
    oars[i].rotation.z = s * 1.1;
    oars[i].rotation.y = boat.rowing ? s * 0.52 * sin(time * 5) : 0;
    clues[i].visible = scene === "search" && !(save.parts & pieces[i].bit);
    clues[i].position.y = 1.08 + sin(time * 2) * 0.12;
    clues[i].rotation.y = time * 0.8;
  }
  wire.visible =
    float.visible =
    pole.visible =
      !(row || moving || stage === "rest" || scene === "search");
  arms[1].localToWorld(pole.position.set(0, -0.46, 0));
  pole.rotation.order = "YXZ";
  pole.rotation.y = hero.rotation.y - 0.29;
  pole.rotation.x =
    -0.81 +
    charge * 1.68 -
    (flight ? 0.36 * sin(flight * pi) : 0) +
    (fight && hold ? 0.23 : 0) +
    sin(time * 2) * 0.031;
  segments.forEach(
    (seg, i) => (seg.rotation.x = -(tug ? 0.087 : 0.017) * (i / 12 + 0.4)),
  );
  let tip = segments[11].localToWorld(new V(0, 0.24, 0));
  float.position.copy(tip);
  float.position.y -= 0.9 + sin(time * 2) * 0.05;
  float.position.x += sin(time) * 0.1;
  if (opening) {
    float.position.set(4.3, 0.04, -6);
  } else if (flight) {
    float.position.copy(launchFrom).lerp(dest, flight);
    float.position.y += 2.7 * sin(flight * pi);
  } else if (waterborne) {
    if (stage === "wait")
      dest.x = clamp(dest.x + dt * (sea ? 0.12 : 0.06), -9, 9);
    float.position.copy(dest);
    if (fight) {
      float.position.lerp(hero.position, progress * 0.87);
      float.position.x += sin(time * 10) * (tug ? 0.45 : 0.06);
    }
    float.position.y = stage === "bite" ? -0.1 : 0.023 + swim * 0.5;
  }
  for (let i = 0; i <= 32; i++) {
    let u = i / 32;
    let pt = tip.clone().lerp(float.position, u);
    pt.y -= sin(u * pi) * (fight ? 0.05 : 0.2);
    lineData.setXYZ(i, pt.x, pt.y, pt.z);
  }
  lineData.needsUpdate = true;
  ripples.forEach((r, i) => {
    r.visible = i < 3 ? opening || waterborne : sea;
    let f = (time * (tug ? 2 : 0.62) + i * 0.35) % 1;
    r.position.copy(i < 3 ? float.position : raft.position);
    r.position.y = 0.025;
    r.scale.setScalar(i < 3 ? 0.15 + f * 0.68 : 1.2 + f * 1.38);
    r.material.opacity = 0.84 * (1 - f);
  });
  let portrait = camera.aspect < 0.88;
  const dist =
    ((opening ? 5.5 : distance) * (sea ? 1.38 : 1) * (portrait ? 1.12 : 1)) /
    (boat.zoom > 1 ? 1.23 : 1);
  let pitchNow = opening ? 0.23 : pitch;
  let focus = hero.position.clone();
  focus.y += 0.89;
  camera.position
    .copy(focus)
    .add(new V(sin(angle) * dist, dist * pitchNow, Math.cos(angle) * dist));
  let offset = portrait ? 0.42 : opening ? 1.01 : 0.68;
  focus.x += Math.cos(angle) * offset;
  focus.z -= sin(angle) * offset;
  focus.y += opening ? 0.75 : 0.32;
  if (scene === "search") {
    focus.set(0, 1, -2);
    camera.position.set(0, 3.2, portrait ? 6 : 3);
  }
  if (waterborne) focus.lerp(float.position, 0.18);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  $("alert").hidden = stage !== "bite";
  if (stage === "bite") {
    let v = head.getWorldPosition(new V());
    v.y += 1;
    v.project(camera);
    $("alert").style.left = (1 + v.x) * 50 + "%";
    $("alert").style.top = (1 - v.y) * 50 + "%";
  }
  atmosphere(dt, opening);
  if (elapsed++ % 2 === 0) {
    water.visible = false;
    land.scale.y = -1;
    renderer.setRenderTarget(reflection);
    renderer.render(valleyScene, camera);
    land.scale.y = 1;
    water.visible = true;
    renderer.setRenderTarget(null);
  }
  renderer.shadowMap.needsUpdate = elapsed % 2 === 1;
  renderer.render(valleyScene, camera);
}
window.valley = {
  twitch,
  move,
  cast,
  render,
  get rotating() {
    return rotating;
  },
  start(p) {
    rotating = false;
    dragStart = { ...p, yaw, pitch };
  },
  drag(p) {
    if (scene === "search" || !dragStart || ["fight", "bite"].includes(stage))
      return false;
    let dx = p.x - dragStart.x,
      dy = p.y - dragStart.y;
    if (!rotating && Math.hypot(dx, dy) < 10) return false;
    rotating = true;
    if (stage === "charge") set("idle");
    yaw = dragStart.yaw - dx * 0.007;
    pitch = clamp(dragStart.pitch + dy * 0.003, 0.03, 1.03);
    return true;
  },
  collect(p) {
    for (let i = 0; i < 2; i++)
      if (clues[i].visible && near(p, clues[i], 0.36)) {
        collect(pieces[i]);
        return true;
      }
    return false;
  },
  onPlayer: (p) => near(p, body, 0.36) || near(p, head, 0.28),
};
$("zoom").hidden = false;
$("play").disabled = false;
canvas.addEventListener(
  "wheel",
  (e) => {
    distance = clamp(distance + e.deltaY * 0.004, 3.2, 7.2);
    e.preventDefault();
  },
  { passive: false },
);
requestAnimationFrame(frame);
