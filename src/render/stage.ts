// Everything that stands still: the sky, the terrace of springy tiles, the pitch mat, and the neighbours' houses.
import {
  BackSide, CanvasTexture, Color, DirectionalLight, DoubleSide, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, PMREMGenerator, PlaneGeometry, Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  Vector3, Vector4, type Material, type WebGLRenderer, BufferGeometry,
} from 'three';
import { BUILDINGS, edge, PITCH, ROOF, WALL_H } from '../sim/world';
import { Rng } from '../sim/rng';
import { ball, box, cyl, merge, paint, ring, slab } from './geo';

export const SUN = new Vector3(-0.55, 0.62, 0.42).normalize();
const PAL = ['#ff9e80', '#ffd166', '#8fd3c1', '#f7a1b5', '#a7b8f0', '#ffe0b5', '#ff8a7a', '#b8dd9a', '#c9a7e8', '#7fc7e3'];
const m4 = new Matrix4(), q0 = new Quaternion(), dummy = new Object3D(), col = new Color();
export const std = (o: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, ...o });

// ---------------------------------------------------------------- the ripple
/** Up to four rings running outwards through the floor: x, z, age (s), strength. */
const waves = { value: [0, 1, 2, 3].map(() => new Vector4(0, 0, 99, 0)) };
let waveI = 0;
export function ripple(x: number, z: number, power: number) { waves.value[waveI].set(x, z, 0, power); waveI = (waveI + 1) % 4; }
const RIPPLE = /* glsl */`
uniform vec4 uWaves[4];
float rippleAt(vec2 p) {
  float y = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 w = uWaves[i];
    float front = w.z * 15.0, d = distance(p, w.xy), k = d - front;
    y += w.w * sin(k * 1.55) * exp(-k * k * 0.16) * exp(-w.z * 1.5) * smoothstep(-0.05, 0.12, w.z);
  }
  return y;
}`;
function rippling<T extends Material>(m: T, instanced: boolean): T {
  m.onBeforeCompile = s => {
    s.uniforms.uWaves = waves;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RIPPLE}\nvarying float vRip;`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 rp = ${instanced ? 'instanceMatrix[3].xz' : '(modelMatrix * vec4(position, 1.0)).xz'};
      vRip = rippleAt(rp); ${instanced ? 'transformed.y += vRip;' : 'transformed += vRip * vec3(modelMatrix[0].y, modelMatrix[1].y, modelMatrix[2].y);'}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRip;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb += clamp(vRip, 0.0, 0.4) * vec3(1.2, 0.95, 0.45);');
  };
  return m;
}

// ---------------------------------------------------------------- canvas pictures
function picture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

export interface Stage {
  group: Group; sun: DirectionalLight;
  stumps: { pieces: { mesh: Mesh; home: Vector3; rot: Quaternion }[] }[];
  update(dt: number, t: number): void;
  /** Try to break a window near a point on house i. Returns where it was. */
  smash(i: number, p: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }): Vector3 | null;
  mend(): void;
  cheer(amount: number): void;
  scare(): void; settle(): void;
}

export function makeStage(scene: Scene, renderer: WebGLRenderer): Stage {
  const g = new Group(); scene.add(g);
  const r = new Rng(5);

  // ---- sky: warm evening, the hour when everybody comes up to the terrace
  const skyMat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: SUN } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`varying vec3 vD; uniform vec3 uSun;
      void main(){ vec3 d = normalize(vD); float h = clamp(d.y, -0.2, 1.0);
        vec3 c = mix(vec3(1.0,0.50,0.22), vec3(1.0,0.46,0.36), smoothstep(-0.05,0.14,h));
        c = mix(c, vec3(0.62,0.36,0.78), smoothstep(0.08,0.36,h));
        c = mix(c, vec3(0.13,0.24,0.78), smoothstep(0.28,0.8,h));
        float s = max(dot(d, uSun), 0.0);
        c += vec3(1.0,0.62,0.3) * (pow(s, 6.0) * 0.28 + pow(s, 60.0) * 0.6);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new Mesh(new SphereGeometry(300, 32, 20), skyMat); sky.frustumCulled = false; g.add(sky);
  scene.fog = new Fog('#ff9f72', 80, 300);
  const pm = new PMREMGenerator(renderer), envScene = new Scene();
  envScene.add(new Mesh(new SphereGeometry(50, 32, 20), skyMat));
  scene.environment = pm.fromScene(envScene, 0.03).texture; scene.environmentIntensity = 0.62;
  g.add(new HemisphereLight('#d6e0ff', '#ffb58a', 0.75));
  const sun = new DirectionalLight('#ffd9a0', 3.3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -17; sc.right = sc.top = 17; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.2;
  g.add(sun, sun.target);

  // ---- the floor: rounded tiles, each its own piece so they can ripple
  // the pitch mat lies exactly over two columns of tiles, which sit a little lower
  const T = 1.55, MAT0 = ROOF.cz - 5.5 * T, MAT1 = ROOF.cz + 9.5 * T, tiles: [number, number][] = [];
  for (let x = -17; x <= 16; x++) for (let z = -19; z <= 19; z++) {
    const px = (x + 0.5) * T, pz = z * T + ROOF.cz;
    if (edge(px, pz).d < 0.7) tiles.push([px, pz]);
  }
  const tileMat = rippling(new MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }), true);
  const floor = new InstancedMesh(box(T - 0.05, 0.5, T - 0.05, 0.07, 1), tileMat, tiles.length);
  tiles.forEach(([x, z], i) => {
    floor.setMatrixAt(i, m4.makeTranslation(x, Math.abs(x) < T && z > MAT0 && z < MAT1 ? -0.6 : -0.25, z));
    const c = (Math.floor(x / T) + Math.round((z - ROOF.cz) / T)) & 1;
    col.set(c ? '#43b8a5' : '#7fd9c3').offsetHSL(r.range(-0.012, 0.012), 0, r.range(-0.018, 0.018));
    floor.setColorAt(i, col);
  });
  floor.receiveShadow = true; floor.frustumCulled = false; g.add(floor);
  // the grout underneath
  const base = new Mesh(paint(box(ROOF.hx * 2 + 1.4, 30, ROOF.hz * 2 + 1.4, ROOF.r, 6), '#e08a66', { at: [0, -15.5, ROOF.cz] }), std()); g.add(base);

  // ---- the pitch: a long mat with chalk lines
  const mat = picture(256, 1536, c => {
    const W = 256, H = 1536, my = (m: number) => ((m - MAT0) / (MAT1 - MAT0)) * H;
    c.fillStyle = '#e9b872'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { c.fillStyle = i & 1 ? '#efc583' : '#e6b069'; c.fillRect(0, (i * H) / 26, W, H / 26); }
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r.chance(0.5) ? '255,240,200' : '150,95,40'},.10)`; c.fillRect(r.next() * W, r.next() * H, 1.5, 9); }
    c.strokeStyle = '#fff4d8'; c.lineWidth = 10; c.strokeRect(6, 6, W - 12, H - 12);
    c.lineWidth = 6; c.strokeStyle = '#fffaf0'; c.globalAlpha = 0.95;
    for (const m of [0, -1.25, -PITCH, -PITCH + 1.25]) { c.beginPath(); c.moveTo(16, my(m)); c.lineTo(W - 16, my(m)); c.stroke(); }
  });
  const pg = new PlaneGeometry(2 * T, MAT1 - MAT0, 6, 60); pg.rotateX(-Math.PI / 2);
  const pitch = new Mesh(pg, rippling(new MeshStandardMaterial({ map: mat, roughness: 0.85 }), false));
  pitch.position.set(0, 0.012, (MAT0 + MAT1) / 2); pitch.receiveShadow = true; pitch.renderOrder = 1; g.add(pitch);

  // ---- parapet, following the rounded edge
  const parts: BufferGeometry[] = [], N = 132, rim: Vector3[] = [];
  for (let i = 0; i < N; i++) {
    // walk outwards from the middle until the edge
    const a = (i / N) * Math.PI * 2; let lo = 0, hi = 60;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (edge(Math.sin(a) * m, ROOF.cz + Math.cos(a) * m).d < 0.25) lo = m; else hi = m; }
    rim.push(new Vector3(Math.sin(a) * lo, 0, ROOF.cz + Math.cos(a) * lo));
  }
  for (let i = 0; i < N; i++) {
    const a = rim[i], b = rim[(i + 1) % N], l = a.distanceTo(b), y = Math.atan2(b.x - a.x, b.z - a.z), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    parts.push(paint(box(0.42, WALL_H, l + 0.1, 0.04, 1), i % 6 < 3 ? '#fff1dc' : '#ff8d6b', { at: [x, WALL_H / 2 - 0.05, z], rot: [0, y, 0] }));
    parts.push(paint(box(0.62, 0.15, l + 0.16, 0.07, 2), '#fffaf0', { at: [x, WALL_H - 0.02, z], rot: [0, y, 0] }));
  }
  const wall = new Mesh(merge(parts), std()); wall.receiveShadow = true; g.add(wall);

  // ---- terrace clutter, all outside the playing area's busy part
  const junk: BufferGeometry[] = [];
  const pot = (x: number, z: number, s: number, c: string) => {
    junk.push(paint(cyl(0.34 * s, 0.24 * s, 0.5 * s), '#d9643f', { at: [x, 0.25 * s, z] }), paint(ring(0.34 * s, 0.05 * s), '#e87a52', { at: [x, 0.5 * s, z], rot: [Math.PI / 2, 0, 0] }));
    for (let i = 0; i < 7; i++) { const a = i * 2.4; junk.push(paint(ball(0.24 * s, 10, 8), i % 3 ? c : '#6fcf7f', { at: [x + Math.sin(a) * 0.2 * s, (0.72 + (i % 3) * 0.16) * s, z + Math.cos(a) * 0.2 * s] })); }
  };
  for (const [i, k] of [8, 19, 30, 52, 61, 71, 80, 102, 113, 124].entries()) { const p = rim[k], e = edge(p.x, p.z); pot(p.x - e.nx * 0.75, p.z - e.nz * 0.75, r.range(0.8, 1.2), ['#3fae62', '#ff6f91', '#ffc93c'][i % 3]); }
  const clutter = new Mesh(merge(junk), std()); clutter.castShadow = clutter.receiveShadow = true; g.add(clutter);

  // ---- the neighbours
  const houses: BufferGeometry[] = [], wins: { p: Vector3; n: Vector3; i: number; broken: boolean }[] = [], frames: BufferGeometry[] = [];
  const crowdAt: Vector3[] = [];
  const tank = (x: number, y: number, z: number, c: string) => houses.push(
    paint(cyl(1.1, 1.1, 1.7, 24), c, { at: [x, y + 1.5, z] }), paint(ball(1.1, 20, 10), c, { at: [x, y + 2.3, z], scale: [1, 0.38, 1] }), paint(cyl(0.35, 0.35, 0.2), c, { at: [x, y + 2.75, z] }),
    ...[0.9, 1.4, 1.9].map(h => paint(ring(1.1, 0.05), c, { at: [x, y + h, z], rot: [Math.PI / 2, 0, 0] })),
    ...[[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]].map(([a, b]) => paint(box(0.18, 0.7, 0.18), '#c98f6b', { at: [x + a, y + 0.35, z + b] })));
  BUILDINGS.forEach((b, i) => {
    const c = PAL[b.hue % PAL.length], H = b.top + 30, trim = '#fff3e0';
    houses.push(paint(box(b.w, H, b.d, 0.35, 2), c, { at: [b.x, b.top - H / 2, b.z] }));
    houses.push(paint(box(b.w + 0.5, 0.45, b.d + 0.5, 0.2, 2), trim, { at: [b.x, b.top - 0.1, b.z] }));
    // the side that looks at us
    const nx = Math.abs(b.x) > 34 ? -Math.sign(b.x) : 0, nz = nx ? 0 : b.z < 0 ? 1 : -1, n = new Vector3(nx, 0, nz), side = new Vector3(nz, 0, -nx);
    const half = (nx ? b.d : b.w) / 2, depth = (nx ? b.w : b.d) / 2, yaw = Math.atan2(nx, nz);
    for (let y = b.top - 2.1; y > -7; y -= 3.1) {
      houses.push(paint(slab(half * 2 + 0.25, 0.16, 0.3), trim, { at: [b.x + nx * depth, y - 1.45, b.z + nz * depth], rot: [0, yaw, 0] }));
      for (let k = -1; k <= 1; k++) {
        const p = new Vector3(b.x, y, b.z).addScaledVector(n, depth + 0.03).addScaledVector(side, (k * half) / 1.55);
        wins.push({ p, n, i, broken: false });
        const F = (w: number, h: number, u: number, v: number, d = 0.16) => frames.push(paint(slab(w, h, d), trim, { at: [p.x + side.x * u, p.y + v, p.z + side.z * u], rot: [0, yaw, 0] }));
        F(0.14, 2.0, -0.85, 0); F(0.14, 2.0, 0.85, 0); F(1.85, 0.14, 0, 0.98); F(2.1, 0.18, 0, -1.02, 0.5); F(0.08, 1.9, 0, 0);
        if (r.chance(0.3)) frames.push(paint(box(2.2, 0.12, 0.9, 0.05, 1), PAL[(b.hue + 3 + k) % PAL.length], { at: [p.x + n.x * 0.4, p.y + 1.2, p.z + n.z * 0.4], rot: [0.35 * Math.abs(nz) * nz, yaw, 0] }));
        else if (r.chance(0.35)) for (let q = 0; q < 4; q++) frames.push(paint(ball(0.22, 8, 6), ['#ff6f91', '#4fbf6b', '#ffc93c'][q % 3], { at: [p.x + side.x * (q - 1.5) * 0.42 + n.x * 0.2, p.y - 0.82, p.z + side.z * (q - 1.5) * 0.42 + n.z * 0.2] }));
      }
    }
    if (b.crowd) for (let k = 0; k < 14; k++) crowdAt.push(new Vector3(b.x, b.top + 0.12, b.z).addScaledVector(n, depth - 0.7 - (k % 2) * 1.0).addScaledVector(side, ((k + 0.5) / 14 - 0.5) * (half * 1.8)));
    else { tank(b.x + r.range(-3, 3), b.top, b.z + r.range(-2, 2), r.chance(0.5) ? '#39424e' : '#4aa3df'); if (r.chance(0.6)) houses.push(paint(box(3, 2.6, 3, 0.2), trim, { at: [b.x - 3.4, b.top + 1.2, b.z - 1] })); }
  });
  // the rest of the town
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + r.range(-0.03, 0.03), R = r.range(85, 175), top = r.range(-6, 13), w = r.range(9, 17);
    col.set(PAL[i % PAL.length]).lerp(new Color('#f7b79c'), 0.35);
    houses.push(paint(slab(w, 40, w), '#' + col.getHexString(), { at: [Math.sin(a) * R, top - 20, ROOF.cz + Math.cos(a) * R], rot: [0, r.next(), 0] }));
  }
  g.add(new Mesh(merge(houses), std({ roughness: 0.8 })), new Mesh(merge(frames), std()));
  const street = new Mesh(paint(cyl(280, 280, 1, 40), '#d98d74', { at: [0, -30, 0] }), std()); g.add(street);

  const glass = new InstancedMesh(slab(1.62, 1.86, 0.08), new MeshPhysicalMaterial({ roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6 }), wins.length);
  const setWin = (i: number) => {
    const w = wins[i]; q0.setFromUnitVectors(new Vector3(0, 0, 1), w.n);
    if (w.n.z < -0.9) q0.set(0, 1, 0, 0);
    glass.setMatrixAt(i, m4.compose(w.p, q0, w.broken ? new Vector3(0.001, 0.001, 0.001) : new Vector3(1, 1, 1)));
  };
  wins.forEach((_, i) => { setWin(i); glass.setColorAt(i, col.set(r.chance(0.3) ? '#ffdf94' : r.chance(0.5) ? '#5aa7cf' : '#3f86b5')); });
  glass.frustumCulled = false; g.add(glass);
  const holes = new InstancedMesh(new PlaneGeometry(1.7, 1.9), new MeshStandardMaterial({ color: '#33262e', roughness: 1, side: DoubleSide }), wins.length);
  wins.forEach((w, i) => { q0.setFromUnitVectors(new Vector3(0, 0, 1), w.n); if (w.n.z < -0.9) q0.set(0, 1, 0, 0); holes.setMatrixAt(i, m4.compose(w.p.clone().addScaledVector(w.n, -0.01), q0, new Vector3(1, 1, 1))); });
  holes.frustumCulled = false; g.add(holes);

  // ---- the crowd next door: little pegs that hop
  const cBody = new InstancedMesh(paint(cyl(0.2, 0.34, 1.0, 10), '#ffffff', { at: [0, 0.5, 0] }), std(), crowdAt.length);
  const cHead = new InstancedMesh(merge([paint(ball(0.3, 12, 9), '#ffffff', { at: [0, 1.22, 0] })]), std(), crowdAt.length);
  const cHair = new InstancedMesh(paint(new SphereGeometry(0.325, 16, 8, 0, Math.PI * 2, 0, 1.45), '#ffffff', { at: [0, 1.25, 0], rot: [-0.35, 0, 0] }), std(), crowdAt.length);
  crowdAt.forEach((_, i) => { cBody.setColorAt(i, col.set(PAL[(i * 7) % PAL.length])); cHead.setColorAt(i, col.set(['#c98a5e', '#e3ab7d', '#a86c45', '#f0c196'][i % 4])); cHair.setColorAt(i, col.set(['#2b1d1a', '#3a2a24', '#d8d3cc', '#54362b'][(i * 3) % 4])); });
  for (const c of [cBody, cHead, cHair]) { c.frustumCulled = false; g.add(c); }

  // ---- clouds, kites, washing, pigeons
  const cl: BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) {
    const a = r.range(0, 6.28), R = r.range(130, 190), y = r.range(38, 78), s = r.range(5, 10);
    for (let k = 0; k < 6; k++) cl.push(paint(ball(s * r.range(0.5, 1), 14, 10), '#fff2ea', { at: [Math.sin(a) * R + (k - 2.5) * s * 0.85 * Math.cos(a), y + r.range(-0.1, 0.35) * s, Math.cos(a) * R - (k - 2.5) * s * 0.85 * Math.sin(a)], scale: [1, 0.68, 1] }));
  }
  const clouds = new Mesh(merge(cl), std({ roughness: 1, emissive: '#ffb9a0', emissiveIntensity: 0.32, fog: false })); g.add(clouds);
  const kites = [['#ff4d6d', '#ffd23f'], ['#3a86ff', '#ffffff'], ['#8338ec', '#ffbe0b'], ['#06d6a0', '#ef476f']].map(([a, b], i) => {
    const k = new Group(), s = 1.5;
    const geo = merge([paint(box(s, s, 0.04, 0.02, 1), a, { rot: [0, 0, Math.PI / 4] }), paint(box(s * 0.52, s * 0.52, 0.06, 0.02, 1), b, { rot: [0, 0, Math.PI / 4] }), ...[1, 2, 3, 4].map(j => paint(box(0.3, 0.18, 0.04, 0.02, 1), j & 1 ? b : a, { at: [Math.sin(j) * 0.15, -s * 0.72 - j * 0.42, 0] }))]);
    k.add(new Mesh(geo, std({ side: DoubleSide }))); k.position.set([-13, 9, 19, -4][i], [21, 27, 17, 34][i], [-52, -60, -48, -70][i]); g.add(k); return { k, home: k.position.clone(), ph: i * 2 };
  });
  const lines: { m: Mesh; base: Float32Array }[] = [];
  for (const [x, z, ry] of [[-20.6, -27, 0.5], [20.4, -29, -0.5], [20.8, 3, 0.7]] as const) {
    const cloth: BufferGeometry[] = [], L = new Group();
    ['#ff7b9c', '#ffe8c7', '#5bc0eb', '#ffd23f', '#9bdeac'].forEach((c, k) => {
      const p = new PlaneGeometry(k % 2 ? 0.75 : 1.05, k % 2 ? 0.95 : 1.4, 6, 8); cloth.push(paint(p, c, { at: [(k - 2) * 1.2, 2.32 - (k % 2 ? 0.48 : 0.7), 0] }));
    });
    const m = new Mesh(merge(cloth), std({ side: DoubleSide })); m.castShadow = true;
    const poles = new Mesh(merge([paint(cyl(0.05, 0.05, 2.5), '#8d6e63', { at: [-3.2, 1.2, 0] }), paint(cyl(0.05, 0.05, 2.5), '#8d6e63', { at: [3.2, 1.2, 0] }), paint(cyl(0.012, 0.012, 6.4, 6), '#ffffff', { at: [0, 2.34, 0], rot: [0, 0, Math.PI / 2] })]), std()); poles.castShadow = true;
    L.add(m, poles); L.position.set(x, 0, z); L.rotation.y = ry + Math.PI / 2 * Math.sign(-x) * 0; g.add(L);
    lines.push({ m, base: (m.geometry.attributes.position.array as Float32Array).slice() });
  }
  const PIG = 14, pigeonGeo = merge([paint(ball(0.17, 12, 9), '#8f9bb3', { at: [0, 0.18, 0], scale: [0.85, 0.85, 1.35] }), paint(ball(0.1, 10, 8), '#5f6f8f', { at: [0, 0.36, 0.17] }), paint(cyl(0, 0.035, 0.1, 8), '#ffb347', { at: [0, 0.35, 0.29], rot: [Math.PI / 2, 0, 0] }), paint(box(0.12, 0.03, 0.22, 0.01, 1), '#6d7a94', { at: [0, 0.2, -0.28] })]);
  const wingGeo = paint(box(0.34, 0.03, 0.2, 0.012, 1), '#a7b3c9', { at: [0.17, 0, 0] });
  const pigeons = new InstancedMesh(pigeonGeo, std(), PIG), wings = new InstancedMesh(wingGeo, std(), PIG * 2);
  const birds = [...Array(PIG)].map((_, i) => { const p = rim[(56 + i * 2 + (i % 3)) % N]; return { home: new Vector3(p.x, WALL_H + 0.05, p.z), p: new Vector3(p.x, WALL_H + 0.05, p.z), v: new Vector3(), fly: 0, ph: r.next() * 9, yaw: r.next() * 6 }; });
  pigeons.frustumCulled = wings.frustumCulled = false; g.add(pigeons, wings);

  // ---- stumps (both ends): three sticks and two bails, each its own mesh so they can fly
  const stumpG = merge([paint(cyl(0.032, 0.036, 0.8, 14), '#ffd23f', { at: [0, 0, 0] }), paint(cyl(0.0345, 0.0345, 0.13, 14), '#ff4d6d', { at: [0, 0.22, 0] }), paint(ball(0.033, 12, 8), '#ffd23f', { at: [0, 0.4, 0] })]);
  const bailG = paint(cyl(0.02, 0.02, 0.16, 10), '#ffffff', { rot: [0, 0, Math.PI / 2] });
  const stumps = [0, -PITCH].map(z => ({ pieces: [-0.13, 0, 0.13, -0.065, 0.065].map((x, i) => {
    const mesh = new Mesh(i < 3 ? stumpG : bailG, std({ roughness: 0.35 })); mesh.castShadow = true;
    const home = new Vector3(x, i < 3 ? 0.4 : 0.835, z); mesh.position.copy(home); g.add(mesh);
    return { mesh, home, rot: new Quaternion() };
  }) }));

  let hype = 0;
  const update = (dt: number, t: number) => {
    for (const w of waves.value) w.z += dt;
    hype = Math.max(0, hype - dt * 0.3);
    crowdAt.forEach((p, i) => {
      const ph = i * 1.7, hop = Math.abs(Math.sin(t * (3 + hype * 5) + ph)) * (0.04 + hype * 0.75), sq = 1 + Math.sin(t * (6 + hype * 10) + ph) * 0.05 * (1 + hype);
      dummy.position.set(p.x, p.y + hop, p.z); dummy.rotation.set(0, Math.atan2(-p.x, -8 - p.z), Math.sin(t * 4 + ph) * 0.12 * hype); dummy.scale.set(1 / sq, sq, 1 / sq); dummy.updateMatrix();
      cBody.setMatrixAt(i, dummy.matrix); cHead.setMatrixAt(i, dummy.matrix); cHair.setMatrixAt(i, dummy.matrix);
    });
    cBody.instanceMatrix.needsUpdate = cHead.instanceMatrix.needsUpdate = cHair.instanceMatrix.needsUpdate = true;
    clouds.rotation.y = t * 0.004;
    for (const { k, home, ph } of kites) { k.position.set(home.x + Math.sin(t * 0.5 + ph) * 3, home.y + Math.sin(t * 0.8 + ph) * 1.4, home.z); k.rotation.set(0.2, Math.sin(t * 0.7 + ph) * 0.4, Math.sin(t * 0.9 + ph) * 0.35); }
    for (const { m, base } of lines) {
      const a = m.geometry.attributes.position, arr = a.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) { const d = 2.32 - base[i + 1]; arr[i + 2] = base[i + 2] + Math.sin(t * 2.6 + base[i] * 1.6 + d * 2) * d * 0.16 + d * 0.1; }
      a.needsUpdate = true;
    }
    birds.forEach((b, i) => {
      if (b.fly > 0) { b.fly += dt; b.p.addScaledVector(b.v, dt); b.v.y += dt * 1.5; b.yaw = Math.atan2(b.v.x, b.v.z); }
      const flap = b.fly > 0 ? Math.sin(t * 32 + b.ph) * 0.9 : -1.35, bob = b.fly > 0 ? 0 : Math.max(0, Math.sin(t * 2.2 + b.ph) - 0.8) * 0.5;
      dummy.scale.setScalar(b.fly > 5 ? 0.001 : 1.15); dummy.position.copy(b.p); dummy.rotation.set(bob, b.yaw, 0); dummy.updateMatrix(); pigeons.setMatrixAt(i, dummy.matrix);
      for (const s of [0, 1]) { m4.makeRotationY(s ? Math.PI : 0); const w = new Matrix4().makeRotationZ(flap).setPosition(0.08, 0.26, 0); wings.setMatrixAt(i * 2 + s, m4.multiply(w).premultiply(dummy.matrix)); }
    });
    pigeons.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true;
  };
  return {
    group: g, sun, stumps, update,
    smash(i, p, n) {
      let best = -1, bd = 2.6;
      wins.forEach((w, k) => { if (w.i !== i || w.broken || w.n.x * n.x + w.n.z * n.z < 0.5) return; const d = Math.hypot(w.p.x - p.x, w.p.y - p.y, w.p.z - p.z); if (d < bd) { bd = d; best = k; } });
      if (best < 0) return null;
      wins[best].broken = true; setWin(best); glass.instanceMatrix.needsUpdate = true;
      return wins[best].p.clone();
    },
    mend() { wins.forEach((w, i) => { if (w.broken) { w.broken = false; setWin(i); } }); glass.instanceMatrix.needsUpdate = true; },
    cheer(a) { hype = Math.min(1.2, Math.max(hype, a)); },
    scare() { for (const b of birds) if (!b.fly) { b.fly = 0.001; b.v.set((Math.random() - 0.5) * 7, 3 + Math.random() * 3, -3 - Math.random() * 5); } },
    settle() { for (const b of birds) if (b.fly > 3) { b.fly = 0; b.p.copy(b.home); b.v.set(0, 0, 0); } },
  };
}
