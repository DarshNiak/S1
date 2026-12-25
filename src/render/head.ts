// A person's own head: the real shape of their face in front, a round skull behind, joined without a seam.
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { RIM, type Face } from '../face';
import TRI from '../facemesh.json';
import { rim } from './rim';

const N = 468, RINGS = 9, M = RIM.length, sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How many steps each point is from the outline: the photo melts into plain skin over the first few. */
const DEPTH = (() => {
  const d = new Array<number>(N).fill(99), near: Set<number>[] = d.map(() => new Set()); for (let i = 0; i < TRI.length; i += 3) for (let k = 0; k < 3; k++) { near[TRI[i + k]].add(TRI[i + ((k + 1) % 3)]); near[TRI[i + k]].add(TRI[i + ((k + 2) % 3)]); }
  let q = RIM.slice(); for (const i of q) d[i] = 0; while (q.length) { const n: number[] = []; for (const i of q) for (const j of near[i]) if (d[j] > d[i] + 1) { d[j] = d[i] + 1; n.push(j); } q = n; } return d;
})();
const LIDS: [number[], number[]][] = [[[246, 161, 160, 159, 158, 157, 173], [7, 163, 144, 145, 153, 154, 155]], [[466, 388, 387, 386, 385, 384, 398], [249, 390, 373, 374, 380, 381, 382]]];

export interface Head { mesh: Mesh; surf: Surf; /** where the ears go */ ear: { x: number; y: number; z: number }; chin: number }

type Surf = (j: number, s: number) => [number, number, number];
/** The head behind the face: from outline point j (s = 0) over the skull to the middle of the back (s = 1). */
function skull(V: number[][]): Surf {
  return (j, s) => {
    const v = V[RIM[((Math.round(j) % M) + M) % M]], l = Math.hypot(...v), a = v.map(c => c / l), th = Math.acos(Math.max(-1, Math.min(1, -a[2]))), k = Math.sin(th) || 1;
    const p = Math.sin((1 - s) * th) / k, q = Math.sin(s * th) / k, d = [a[0] * p, a[1] * p, a[2] * p - q], low = sm(0.1, 0.9, -a[1]), up = sm(0, 0.7, a[1]);
    const r = (l + (0.325 - l) * sm(0, 0.55, s)) * (1 - 0.3 * low * Math.sin(Math.PI * Math.min(1, s * 1.1))) * (1 + 0.035 * up * Math.sin(Math.PI * s));
    return [d[0] * r, d[1] * r, d[2] * r];
  };
}

/** Turn a surface so it faces away from the middle, judged at point i. */
function outwards(g: BufferGeometry, i: number): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, x = g.index!; if (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) + n.getY(i) * p.getY(i) >= 0) return g;
  for (let q = 0; q < x.count; q += 3) { const a = x.getX(q); x.setX(q, x.getX(q + 1)); x.setX(q + 1, a); } g.computeVertexNormals(); return g;
}

/** Hair, sculpted like on a vinyl toy: the skull pushed outwards wherever hair grows, tucked just under the skin elsewhere. */
export function hairGeo(h: Head, thick: number, long: boolean): BufferGeometry {
  const A = 108, B = 41, W = A + 1, pos: number[] = [], idx: number[] = [], uv: number[] = [], edge: number[] = [];
  const at = (u: number, s: number) => { const j = (u / A) * M, i = Math.floor(j), f = j - i, a = h.surf(i, s), b = h.surf(i + 1, s); return a.map((v, k) => v + (b[k] - v) * f); };
  for (let b = 0; b <= B; b++) for (let u = 0; u <= A; u++) {
    const s = Math.max(0, b - 1) / (B - 1), [x, y, z] = at(u, s), l = Math.hypot(x, y, z), side = Math.abs(x);
    // hairline: over the forehead, down in front of the ear a little, round behind it, and across the neck
    const line = y > 0.13 ? 0.6 : y > 0.02 ? h.ear.z + 0.035 + (y - 0.02) * 0.9 : h.ear.z - 0.075;
    const grow = sm(-0.012, 0.05, line - z) * sm(long ? -0.4 : -0.2, long ? -0.3 : -0.13, y) * (y > 0.13 ? sm(-0.01, 0.05, s) * 0.45 + 0.55 : 1);
    const top = sm(0.08, 0.3, y), part = x + 0.1, quiff = top * sm(-0.05, 0.22, z) * (0.6 + 0.4 * sm(-0.12, 0.2, part));
    const locks = 0.5 + 0.5 * Math.sin(Math.atan2(x + 0.1, z + 0.32) * 13 + y * 9), split = 1 - 0.55 * top * Math.exp(-(part * part) / 0.0009);
    const t = grow * thick * (0.75 + 0.5 * top + quiff * 0.75) * split + grow * locks * thick * 0.24 - (1 - grow) * 0.02, k = (l + t) / l;
    uv.push((u / A) * 5, s * 0.9); edge.push(b === 0 ? grow * 0.6 : grow);
    if (b === 0) { pos.push(x * 0.93, y * 0.93, z * 0.93); continue; } // tuck the edge into the head: no gap at the temples
    // the front edge hangs over the forehead
    const over = grow * sm(0.25, 0, s) * top * thick; pos.push(x * k * (1 + side * 0.02), y * k - over * 0.25, z * k + over * 0.35);
  }
  for (let b = 0; b < B; b++) for (let u = 0; u < A; u++) { const a = b * W + u, c = a + 1, d = a + W, e = c + W; idx.push(a, d, c, c, d, e); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 1));
  return outwards(g, 14 * W);
}

/** Long hair below the skull: one thick wavy curtain from ear to ear, round the back. */
export function curtainGeo(h: Head): BufferGeometry {
  const A = 72, B = 22, pos: number[] = [], idx: number[] = [], uv: number[] = [];
  for (let b = 0; b <= B; b++) for (let i = 0; i <= A; i++) {
    // b runs down the outside, round the hem and up the inside; i from one ear to the other
    const a = Math.PI * (0.9 + (i / A) * 1.2), out = b <= B / 2, k = out ? b / (B / 2) : (B - b) / (B / 2), end = Math.min(1, Math.min(i, A - i) / 5), t = 0.05 * Math.sin((Math.min(1, end) * Math.PI) / 2) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.8) / 0.2) ** 2));
    const wave = Math.sin(a * 15 + k * 2) * 0.011 * end, R = 0.15 + 0.135 * Math.sqrt(Math.min(1, k / 0.34) * (2 - Math.min(1, k / 0.34))) + k * 0.06 - 0.05 * k ** 4 + (out ? t + wave : -t * 0.5) * sm(0, 0.3, k), y = 0.25 - k * (0.63 + 0.03 * Math.sin(a * 5));
    uv.push((i / A) * 4, k * 0.9); pos.push(Math.cos(a) * R, y, Math.sin(a) * R * 0.93 + h.ear.z * 0.6 - 0.02);
  }
  const W = A + 1; for (let b = 0; b < B; b++) for (let i = 0; i < A; i++) { const p = b * W + i; idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aEdge', new BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1)); return outwards(g, 5 * W + 20);
}

let strands: CanvasTexture | null = null;
/** Hundreds of fine strands, light and dark, running from the front edge backwards. Drawn once. */
function strandMap(): CanvasTexture {
  if (strands) return strands;
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 512, y = Math.random() * 640 - 128, l = 90 + Math.random() * 300, b = (Math.random() - 0.5) * 26, v = Math.random();
    g.strokeStyle = v > 0.5 ? `rgba(255,255,255,${0.05 + v * 0.22})` : `rgba(20,20,20,${0.1 + v * 0.5})`; g.lineWidth = 0.7 + Math.random() * 1.6;
    for (const o of [-512, 0, 512]) { g.beginPath(); g.moveTo(x + o, y); g.quadraticCurveTo(x + o + b, y + l / 2, x + o + b * 0.4, y + l); g.stroke(); }
  }
  strands = new CanvasTexture(c); strands.wrapS = strands.wrapT = RepeatWrapping; strands.anisotropy = 8; return strands;
}
export function hairMat(color: string): MeshStandardMaterial {
  const t = strandMap();
  return rim(new MeshStandardMaterial({ color: new Color(color).multiplyScalar(1.35), map: t, bumpMap: t, bumpScale: 1.6, roughness: 0.52 }), s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vEdge = aEdge;');
    // the hairline thins out strand by strand
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEdge;').replace('#include <map_fragment>', `#include <map_fragment>
      { float st = texture2D(map, vMapUv * vec2(2.0, 0.12)).g; if (vEdge < 0.06 + st * 0.42) discard; }`);
  }, 0.2);
}

/** The first soft fold above each eye, column by column with LIDS, and the smooth skin above that. */
const CREASE = [[247, 30, 29, 27, 28, 56, 190], [467, 260, 259, 257, 258, 286, 414]], ABOVE = [[113, 225, 224, 223, 222, 221, 189], [342, 445, 444, 443, 442, 441, 413]], CORNERS = [[33, 133], [263, 362]];
/** The inside edges of the lips, corner to corner. */
const UPPER = [191, 80, 81, 82, 13, 312, 311, 310, 415], LOWER = [95, 88, 178, 87, 14, 317, 402, 318, 324];
/** What the face is doing; each 0 to 1, in the order of the morph targets. */
export const MOOD = { smile: 0, sulk: 1, shutA: 2, shutB: 3, brows: 4, open: 5 } as const;

export function makeHead(f: Face): Head {
  const p = f.pts, P = Array.from({ length: N }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
  // size it to the gang's heads: a big face, a little shorter than life, middle on the middle
  const half = (P[454][0] - P[234][0]) / 2, mx = (P[454][0] + P[234][0]) / 2, S = 0.292 / half, brow = (P[105][1] + P[334][1]) / 2;
  const tall = (brow - P[152][1]) * S, SY = S * Math.max(0.9, Math.min(1, 0.56 / tall)), tip = P[4][2];
  const V = P.map(([x, y, z]) => [(x - mx) * S, (y - brow) * SY + 0.12, 0.345 + (z - tip) * S * 0.92]);
  // only a touch bigger eyes: they have to read from across the terrace
  const eyes = LIDS.map(([u, l]) => { const a = [...u, ...l]; return [0, 1, 2].map(k => a.reduce((s, i) => s + V[i][k], 0) / a.length); });
  for (const v of V) {
    for (const e of eyes) { const dx = v[0] - e[0], dy = v[1] - e[1], w = Math.exp(-(dx * dx + dy * dy * 1.6) / 0.0085) * 0.1; v[0] += dx * w; v[1] += dy * w * 1.25; }
    const nx = v[0] - V[4][0], ny = v[1] - V[4][1]; v[2] += 0.006 * Math.exp(-(nx * nx + ny * ny) / 0.0035);
  }
  // the forehead curves back under the hair or the pot
  for (const v of V) { const l = Math.hypot(...v), max = 0.328, k = sm(0.1, 0.24, v[1]); if (l > max) { const s = 1 + (max / l - 1) * k; v[0] *= s; v[1] *= s; v[2] *= s; } }

  const pos: number[] = V.flat(), uv: number[] = [], mix: number[] = [], tone: number[] = [], wet: number[] = [];
  // colours are kept as the screen shows them; the shader works in linear light
  const sk = new Color(f.skin), col = (j: number) => { const e = f.edge, c = new Color(); return e ? c.setRGB(e[j * 3] / 255, e[j * 3 + 1] / 255, e[j * 3 + 2] / 255, SRGBColorSpace) : c.copy(sk); };
  const WET = new Set([...LIDS.flat(2), 33, 133, 362, 263, 13, 14, 312, 82, 317, 87, 311, 81, 402, 178, 0, 17, 37, 267, 84, 314]);
  for (let i = 0; i < N; i++) { uv.push(f.uv[i * 2], 1 - f.uv[i * 2 + 1]); mix.push([0, 0.45, 0.9][DEPTH[i]] ?? 1); wet.push(WET.has(i) ? 1 : 0);
    let j = 0, d = 9; if (DEPTH[i] < 3) RIM.forEach((k, q) => { const e = Math.hypot(V[k][0] - V[i][0], V[k][1] - V[i][1], V[k][2] - V[i][2]); if (e < d) { d = e; j = q; } }); const c = col(j); tone.push(c.r, c.g, c.b); }
  // from the outline round to the back of the head
  const idx = [...TRI], surf = skull(V);
  for (let r = 1; r <= RINGS; r++) for (let j = 0; j < M; j++) { pos.push(...surf(j, r / (RINGS + 1))); uv.push(0, 0); mix.push(0); wet.push(0); const c = col(j).lerp(sk, sm(0, 0.5, r / RINGS)); tone.push(c.r, c.g, c.b); }
  const pole = pos.length / 3; pos.push(0, 0, -0.325); uv.push(0, 0); mix.push(0); wet.push(0); tone.push(sk.r, sk.g, sk.b);
  // the eyeballs and the inside of the mouth get their own corners, so lids and lips can be coloured apart from what they cover
  const twin = new Map<number, number>(), lid: number[] = [], inside: number[] = [];
  for (const set of [new Set([...LIDS[0].flat(), ...CORNERS[0]]), new Set([...LIDS[1].flat(), ...CORNERS[1]]), new Set([...UPPER, ...LOWER, 78, 308])]) for (let i = 0; i < TRI.length; i += 3) {
    const c = [TRI[i], TRI[i + 1], TRI[i + 2]]; if (!c.every(k => set.has(k))) continue;
    c.forEach((k, q) => { let t = twin.get(k); if (t === undefined) { t = pos.length / 3; twin.set(k, t); pos.push(...V[k]); uv.push(uv[k * 2], uv[k * 2 + 1]); mix.push(1); wet.push(1); tone.push(sk.r, sk.g, sk.b); } idx[i + q] = t; });
  }
  for (let i = 0; i < pos.length / 3; i++) { lid.push(uv[i * 2], uv[i * 2 + 1], 0, 0); inside.push(0); }
  LIDS.forEach(([u], e) => { // a closed lid takes its colour from the skin above the eye
    const from = (k: number) => [0, 1].map(q => uv[CREASE[e][k] * 2 + q] * 0.45 + uv[ABOVE[e][k] * 2 + q] * 0.55), put = (i: number, k: number, w: number) => { const [a, b] = from(k); lid.splice(i * 4, 4, a, b, e ? 0 : w, e ? w : 0); };
    u.forEach((i, k) => { put(i, k, 1); put(CREASE[e][k], k, 0); }); put(CORNERS[e][0], 0, 1); put(CORNERS[e][1], 6, 1);
  });
  for (const i of LOWER) inside[twin.get(i)!] = 1; for (const i of [78, 308]) inside[twin.get(i)!] = 0.5;
  const at = (r: number, j: number) => (r === 0 ? RIM[j % M] : N + (r - 1) * M + (j % M));
  // which way round the outline runs, so the back faces outwards like the front
  let same = false; for (let i = 0; i < TRI.length; i += 3) for (let k = 0; k < 3; k++) if (TRI[i + k] === RIM[0] && TRI[i + ((k + 1) % 3)] === RIM[1]) same = true;
  const tri = (a: number, b: number, c: number) => (same ? idx.push(b, a, c) : idx.push(a, b, c));
  for (let r = 0; r < RINGS; r++) for (let j = 0; j < M; j++) { tri(at(r, j), at(r, j + 1), at(r + 1, j)); tri(at(r, j + 1), at(r + 1, j + 1), at(r + 1, j)); }
  for (let j = 0; j < M; j++) tri(at(RINGS, j), at(RINGS, j + 1), pole);
  // make sure "out" is out: judge by the whole face, since single triangles near the temples flip when the head was turned a little
  let front = 0; for (let i = 0; i < TRI.length; i += 3) { const [a, b, c] = [TRI[i], TRI[i + 1], TRI[i + 2]].map(k => V[k]); front += (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  if (front < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];

  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aMix', new BufferAttribute(new Float32Array(mix), 1)); g.setAttribute('aTone', new BufferAttribute(new Float32Array(tone), 3)); g.setAttribute('aWet', new BufferAttribute(new Float32Array(wet), 1)); g.setAttribute('aLid', new BufferAttribute(new Float32Array(lid), 4)); g.setAttribute('aIn', new BufferAttribute(new Float32Array(inside), 1)); g.setIndex(idx); g.computeVertexNormals();
  // expressions, in the order of Mood
  const shape = (fn: (i: number, v: number[]) => number[]) => {
    const a = new Float32Array(pos.length); V.forEach((v, i) => a.set(fn(i, v), i * 3));
    // the jaw takes the underside of the chin along; the doubled eyes and mouth follow their originals
    for (let r = 1; r <= RINGS; r++) for (let j = 0; j < M; j++) for (let k = 0; k < 3; k++) a[at(r, j) * 3 + k] = a[RIM[j] * 3 + k] * (1 - r / (RINGS + 1)) ** 2;
    for (const [from, to] of twin) for (let k = 0; k < 3; k++) a[to * 3 + k] = a[from * 3 + k];
    return new BufferAttribute(a, 3);
  };
  const mouth = (up: number, out: number) => shape((_, v) => { let y = 0, x = 0, z = 0; for (const c of [61, 291]) { const e = V[c], w = Math.exp(-((v[0] - e[0]) ** 2 + (v[1] - e[1]) ** 2) / 0.0035), s = Math.sign(e[0]); y += up * w; x += out * s * w; z -= out * 0.5 * w; } return [x, y, z]; });
  // the upper lid comes all the way down, the skin above it follows a little and the lower lid rises to meet it
  const shut = (e: number) => shape(i => {
    const [u, l] = LIDS[e]; let k = u.indexOf(i); const d = (n: number) => { const a = V[u[n]], b = V[l[n]]; return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
    if (k >= 0) { const g = d(k); return [g[0] * 0.86, g[1] * 0.86, g[2] * 0.86 + 0.007]; }
    if ((k = l.indexOf(i)) >= 0) { const g = d(k); return [g[0] * -0.13, g[1] * -0.13, g[2] * -0.13 + 0.004]; }
    if ((k = CREASE[e].indexOf(i)) >= 0) { const g = d(k); return [0, g[1] * 0.3, 0.005]; }
    return [0, 0, 0];
  });
  const brows = shape((_, v) => { let y = 0; for (const [c, d] of [[105, 107], [334, 336]]) y += 0.024 * Math.exp(-((v[0] - (V[c][0] + V[d][0]) / 2) ** 2 / 0.016 + (v[1] - V[c][1]) ** 2 / 0.0016)); return [0, y, 0]; });
  const lip = V[14], wide = Math.abs(V[308][0] - V[78][0]) / 2, chin = V[152][1];
  const open = shape((i, v) => {
    const dx = (v[0] - lip[0]) / wide; if (UPPER.includes(i)) return [0, 0, 0];
    if (LOWER.includes(i)) return [0, -0.062 * Math.max(0, 1 - dx * dx) ** 0.6, -0.006];
    const c = UPPER.reduce((a, _, k) => (Math.abs(V[UPPER[k]][0] - v[0]) < Math.abs(V[UPPER[a]][0] - v[0]) ? k : a), 0), mid = (V[UPPER[c]][1] + V[LOWER[c]][1]) / 2;
    const w = sm(0, 0.014, mid - v[1]) * Math.exp(-dx * dx * 0.9) * (1 - 0.5 * sm(lip[1], chin, v[1])); return [0, -0.062 * w, -0.008 * w];
  });
  g.morphAttributes.position = [mouth(0.026, 0.014), mouth(-0.03, -0.004), shut(0), shut(1), brows, open]; g.morphTargetsRelative = true;

  const t = new CanvasTexture(f.canvas); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const live = { value: new Vector3() }; // left lid, right lid, mouth
  const mat = rim(new MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.9, roughness: 0.58 }), s => {
    s.uniforms.uLive = live;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMix, aWet, aIn; attribute vec3 aTone; attribute vec4 aLid; varying float vMix, vWet, vIn; varying vec3 vTone; varying vec4 vLid;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vMix = aMix; vWet = aWet; vTone = aTone; vLid = aLid; vIn = aIn;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMix, vWet, vIn; varying vec3 vTone; varying vec4 vLid; uniform vec3 uLive;').replace('#include <map_fragment>', `
      // a little cooler than the evening sun, so skin keeps its own colour
      vec3 photo = texture2D(map, vMapUv).rgb;
      float lidW = vLid.z + vLid.w, lidK = dot(vLid.zw, uLive.xy);
      vec3 lidC = textureLod(map, vLid.xy, 3.0).rgb * mix(0.94, 0.8, lidW); lidC = mix(lidC, vec3(0.035, 0.02, 0.015), smoothstep(0.8, 0.93, lidW)); // lashes along the edge
      photo = mix(photo, lidC, smoothstep(0.0, 0.3, lidW) * smoothstep(0.1, 0.6, lidK / max(lidW, 0.001)));
      // an open mouth: teeth at the top, dark inside, tongue at the bottom
      vec3 gob = mix(vec3(0.78, 0.72, 0.64), vec3(0.09, 0.012, 0.015), smoothstep(0.24, 0.31, vIn)); gob = mix(gob, vec3(0.5, 0.11, 0.11), smoothstep(0.62, 0.8, vIn));
      photo = mix(photo, gob, smoothstep(0.0, 0.05, vIn) * smoothstep(0.15, 0.5, uLive.z));
      diffuseColor.rgb = mix(vTone, photo, smoothstep(0.0, 1.0, vMix)) * vec3(0.95, 1.0, 1.1);`)
      .replace('#include <normal_fragment_maps>', 'vec3 plain = normal;\n#include <normal_fragment_maps>\n normal = normalize(mix(plain, normal, smoothstep(0.4, 1.0, vMix)));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.16, vWet * 0.8 * (1.0 - clamp(lidK, 0.0, 1.0)));');
  }, 0.16);
  const mesh = new Mesh(g, mat); mesh.castShadow = true;
  const mood = mesh.morphTargetInfluences!; mesh.onBeforeRender = () => { live.value.set(mood[MOOD.shutA], mood[MOOD.shutB], mood[MOOD.open]); };
  let low = 9; for (const v of V) low = Math.min(low, v[1]);
  const e = V[RIM[8]]; return { mesh, surf, ear: { x: Math.abs(e[0]) + 0.012, y: V[4][1] + 0.075, z: e[2] - 0.045 }, chin: low };
}
