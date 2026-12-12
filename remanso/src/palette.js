/* palette.js — o lago muda de humor com as horas */
import { clamp, smoothstep, mixHex, lerp } from './util.js';

const BASE = {
  skyTop: '#5ec4ea', skyMid: '#a6e3f3', skyLow: '#e9f8f0',
  sunColor: '#fffbe6', sunGlow: '#ffe9a0',
  cloudTop: '#ffffff', cloudBottom: '#c6dfe9', cloudEdge: '#eefaff',
  mtFar: '#a9cbc6', mtMid: '#7fb3ac', mtNear: '#5f9a8b', hillFar: '#4f8f6e',
  treeDark: '#2a5d46', treeMid: '#3a7554', treeLight: '#589a63',
  waterReflect: '#cfeee8', waterLine: '#f2fffb', waterTop: '#46bccd',
  waterMid: '#2b8fa8', waterDeep: '#0d4763', waterShallow: '#8fe7d8',
  fog: '#1f728c', sand: '#e6d2a2', rock: '#7d9a9e', plantA: '#3fa57f', plantB: '#2b8168',
  grade: '#ffffff', gradeA: 0.02,
  starA: 0, mistA: 0.06, fireflyA: 0, birdA: 1, sunA: 1, moonA: 0, lanternA: 0,
  warm: 0,
};

const K = {
  night: {
    ...BASE,
    skyTop: '#040a18', skyMid: '#0b1830', skyLow: '#1c3054',
    sunColor: '#e6efff', sunGlow: '#5b78bb',
    cloudTop: '#22344f', cloudBottom: '#14233c', cloudEdge: '#2f4568',
    mtFar: '#1f3050', mtMid: '#182742', mtNear: '#131f36', hillFar: '#101b2e',
    treeDark: '#0a1420', treeMid: '#0f1c2c', treeLight: '#17293c',
    waterReflect: '#26405f', waterLine: '#7f9dcc', waterTop: '#17395a',
    waterMid: '#102b45', waterDeep: '#05131f', waterShallow: '#2a5578',
    fog: '#0c2940', sand: '#3f4a4e', rock: '#26363f', plantA: '#194a4a', plantB: '#123a3c',
    grade: '#1f3157', gradeA: 0.14,
    starA: 0.95, mistA: 0.08, fireflyA: 1, birdA: 0, sunA: 0, moonA: 1, lanternA: 1,
  },
  predawn: {
    ...BASE,
    skyTop: '#0f1c3c', skyMid: '#2b3357', skyLow: '#6c5878',
    sunColor: '#ffd9b0', sunGlow: '#b98298',
    cloudTop: '#4c4a68', cloudBottom: '#33314d', cloudEdge: '#6b6382',
    mtFar: '#3d3f60', mtMid: '#303252', mtNear: '#282c46', hillFar: '#232b3f',
    treeDark: '#161e2b', treeMid: '#1b2532', treeLight: '#263340',
    waterReflect: '#6a617c', waterLine: '#a58ba0', waterTop: '#334d68',
    waterMid: '#243c53', waterDeep: '#0e2236', waterShallow: '#3f6178',
    fog: '#223a50', sand: '#5c5a58', rock: '#3a4654', plantA: '#1f4848', plantB: '#183a3c',
    grade: '#5d4d78', gradeA: 0.13,
    starA: 0.5, mistA: 0.5, fireflyA: 0.3, birdA: 0.15, sunA: 0.18, moonA: 0.7, lanternA: 0.9,
  },
  dawn: {
    ...BASE,
    skyTop: '#3f4f86', skyMid: '#a082a8', skyLow: '#ffb48a',
    sunColor: '#ffe0b0', sunGlow: '#ff9f74',
    cloudTop: '#ffd6c4', cloudBottom: '#b98298', cloudEdge: '#ffe8da',
    mtFar: '#6f6390', mtMid: '#564f78', mtNear: '#434764', hillFar: '#37455c',
    treeDark: '#243040', treeMid: '#2d3d4a', treeLight: '#3f5a5c',
    waterReflect: '#f5b795', waterLine: '#ffe0c0', waterTop: '#5d8098',
    waterMid: '#3f6280', waterDeep: '#17374e', waterShallow: '#8fb0bd',
    fog: '#3d637c', sand: '#c6ad8c', rock: '#6c7f86', plantA: '#2f7a6c', plantB: '#25655a',
    grade: '#ff9a66', gradeA: 0.09,
    starA: 0.12, mistA: 0.7, fireflyA: 0, birdA: 0.7, sunA: 1, moonA: 0.2, lanternA: 0.35,
  },
  morning: {
    ...BASE,
    skyTop: '#6ec2e8', skyMid: '#b4e3f0', skyLow: '#eaf8ec',
    sunColor: '#fff6d4', sunGlow: '#ffe49a',
    cloudTop: '#ffffff', cloudBottom: '#cbe2eb', cloudEdge: '#f4fbff',
    mtFar: '#a4c7c2', mtMid: '#82b2ab', mtNear: '#649d8e', hillFar: '#4d8a6a',
    treeDark: '#2c6048', treeMid: '#3c7956', treeLight: '#5aa067',
    waterReflect: '#d8f1ea', waterLine: '#f4fffb', waterTop: '#51bccb',
    waterMid: '#338ea6', waterDeep: '#114a66', waterShallow: '#9be9dd',
    fog: '#22768f', sand: '#e3d0a2', rock: '#7b989c', plantA: '#3fa87f', plantB: '#2b8168',
    grade: '#fff3cf', gradeA: 0.04,
    starA: 0, mistA: 0.2, birdA: 1, sunA: 1, moonA: 0, lanternA: 0,
  },
  noon: BASE,
  golden: {
    ...BASE,
    skyTop: '#ef9a70', skyMid: '#ffc383', skyLow: '#ffe1a6',
    sunColor: '#fff0c0', sunGlow: '#ffb45e',
    cloudTop: '#ffe4c2', cloudBottom: '#d09178', cloudEdge: '#fff1da',
    mtFar: '#b98a9a', mtMid: '#8f6f84', mtNear: '#6f5c72', hillFar: '#5f5a4a',
    treeDark: '#4a4434', treeMid: '#5c5340', treeLight: '#786a46',
    waterReflect: '#ffc492', waterLine: '#ffe8c0', waterTop: '#d18a63',
    waterMid: '#7d5f77', waterDeep: '#2b2a48', waterShallow: '#f0b184',
    fog: '#5a4560', sand: '#d9b98b', rock: '#8a7a72', plantA: '#7d8a4c', plantB: '#66723e',
    grade: '#ff9c55', gradeA: 0.09,
    mistA: 0.18, birdA: 0.8, sunA: 1, moonA: 0, lanternA: 0.3, warm: 0.8,
  },
  sunset: {
    ...BASE,
    skyTop: '#4b4a86', skyMid: '#a4628a', skyLow: '#ff9a5e',
    sunColor: '#ffcf96', sunGlow: '#ff7a4a',
    cloudTop: '#ffbf9a', cloudBottom: '#8f5f78', cloudEdge: '#ffdcbc',
    mtFar: '#5e5077', mtMid: '#4a3f60', mtNear: '#3a334e', hillFar: '#332f45',
    treeDark: '#22202f', treeMid: '#2c2939', treeLight: '#3e394a',
    waterReflect: '#ff9d6c', waterLine: '#ffcfa0', waterTop: '#7a5268',
    waterMid: '#503c56', waterDeep: '#1f2444', waterShallow: '#c47a70',
    fog: '#3a3350', sand: '#a8917e', rock: '#5f5560', plantA: '#35504c', plantB: '#2b4242',
    grade: '#ff6f45', gradeA: 0.1,
    mistA: 0.3, birdA: 0.35, sunA: 0.9, moonA: 0.25, lanternA: 0.7, warm: 1,
  },
  dusk: {
    ...BASE,
    skyTop: '#232f57', skyMid: '#5c4f7c', skyLow: '#c97d64',
    sunColor: '#ffb890', sunGlow: '#d96b52',
    cloudTop: '#7a5a74', cloudBottom: '#4e3d56', cloudEdge: '#96708c',
    mtFar: '#3e3a5e', mtMid: '#322e4d', mtNear: '#292641', hillFar: '#232338',
    treeDark: '#171a29', treeMid: '#1e2132', treeLight: '#2b2c3e',
    waterReflect: '#97626d', waterLine: '#d79277', waterTop: '#4c3f5e',
    waterMid: '#34304c', waterDeep: '#151a30', waterShallow: '#6c5468',
    fog: '#262c48', sand: '#7a7472', rock: '#474252', plantA: '#274442', plantB: '#1f3838',
    grade: '#5f4370', gradeA: 0.14,
    starA: 0.35, mistA: 0.3, fireflyA: 0.6, birdA: 0.08, sunA: 0.3, moonA: 0.8, lanternA: 1,
  },
};

const KEYS = [
  [0.0, K.night],
  [4.4, K.predawn],
  [5.9, K.dawn],
  [7.8, K.morning],
  [12.0, K.noon],
  [16.2, K.golden],
  [18.2, K.sunset],
  [19.7, K.dusk],
  [21.4, K.night],
  [24.0, K.night],
];

export function paletteAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && h > KEYS[i + 1][0]) i++;
  const [h0, a] = KEYS[i];
  const [h1, b] = KEYS[i + 1];
  const raw = clamp((h - h0) / (h1 - h0 || 1), 0, 1);
  const t = smoothstep(raw);
  const out = {};
  for (const key in a) {
    const va = a[key], vb = b[key];
    if (typeof va === 'number') out[key] = lerp(va, vb, t);
    else out[key] = mixHex(va, vb, t);
  }
  const geoSun = Math.sin(((h - 6) / 24) * Math.PI * 2);
  out.sunAlt = geoSun;
  out.dayness = smoothstep((geoSun + 0.1) / 0.42);
  out.nightness = 1 - out.dayness;
  return out;
}

export function periodName(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 4.8) return 'Madrugada';
  if (h < 7) return 'Amanhecer';
  if (h < 11.5) return 'Manhã';
  if (h < 14.5) return 'Meio-dia';
  if (h < 16.8) return 'Tarde';
  if (h < 18.6) return 'Entardecer';
  if (h < 20.4) return 'Anoitecer';
  return 'Noite';
}

export function periodIcon(hour) {
  const h = ((hour % 24) + 24) % 24;
  return h >= 6.2 && h < 18.2 ? 'sun' : 'moon';
}
