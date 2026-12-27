// The gang. Big wobbly heads, rubber-hose arms and legs (worked out each frame from where the hands and feet are).
// The head is its own group with the face on the front, so a player's selfie can replace it later.
import { BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3, type Scene } from 'three';
import { ball, box, cyl, merge, paint, pill, ring } from './geo';
import { std } from './stage';
import { MOOD, curtainGeo, hairGeo, hairMat, makeHead, type Head } from './head';
import { rim } from './rim';
import type { Face } from '../face';

const UP = new Vector3(0, 1, 0), a1 = new Vector3(), a2 = new Vector3(), a3 = new Vector3(), a4 = new Vector3(), q = new Quaternion(), m = new Matrix4(), s1 = new Vector3(), col = new Color();
export const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** All limbs, hands and shoes of everybody: three draw calls. */
export class Limbs {
  private tubes: InstancedMesh; private balls: InstancedMesh; private shoes: InstancedMesh; private nt = 0; private nb = 0; private ns = 0;
  constructor(scene: Scene) {
    const mat = () => rim(new MeshStandardMaterial({ roughness: 0.6 }));
    const T = cyl(1, 1, 1, 12), B = new SphereGeometry(1, 14, 10);
    const S = merge([paint(ball(1, 18, 12), '#ffffff', { at: [0, 0.055, 0.05], scale: [0.095, 0.075, 0.155] }), paint(cyl(0.1, 0.1, 0.035, 24), '#ffffff', { at: [0, 0.0175, 0.05], scale: [1, 1, 1.62] })]); S.deleteAttribute('color');
    this.tubes = new InstancedMesh(T, mat(), 90); this.balls = new InstancedMesh(B, mat(), 150); this.shoes = new InstancedMesh(S, mat(), 24);
    for (const x of [this.tubes, this.balls, this.shoes]) { x.castShadow = true; x.frustumCulled = false; x.setColorAt(0, col.set('#fff')); scene.add(x); }
  }
  begin() { this.nt = this.nb = this.ns = 0; }
  tube(a: Vector3, b: Vector3, r: number, c: string) {
    a1.subVectors(b, a); const l = a1.length() || 1e-4; q.setFromUnitVectors(UP, a1.divideScalar(l));
    this.tubes.setMatrixAt(this.nt, m.compose(a2.addVectors(a, b).multiplyScalar(0.5), q, s1.set(r, l, r))); this.tubes.setColorAt(this.nt++, col.set(c));
  }
  dot(p: Vector3, r: number, c: string) { this.balls.setMatrixAt(this.nb, m.compose(p, q.identity(), s1.set(r, r, r))); this.balls.setColorAt(this.nb++, col.set(c)); }
  shoe(p: Vector3, rot: Quaternion, c: string) { this.shoes.setMatrixAt(this.ns, m.compose(p, rot, s1.set(1, 1, 1))); this.shoes.setColorAt(this.ns++, col.set(c)); }
  /** Two-bone limb from a to b that bends towards `pole` and stretches when it has to. */
  limb(a: Vector3, b: Vector3, len: number, pole: Vector3, r: number, c1: string, c2: string) {
    a3.subVectors(b, a); const d = a3.length() || 1e-4; a3.divideScalar(d);
    const h = Math.max(d / 2 + 0.002, len / 2), out = Math.sqrt(Math.max(0, h * h - (d * d) / 4));
    a4.copy(pole).addScaledVector(a3, -pole.dot(a3)); if (a4.lengthSq() > 1e-6) a4.normalize();
    const e = new Vector3().addVectors(a, b).multiplyScalar(0.5).addScaledVector(a4, out);
    this.tube(a, e, r, c1); this.tube(e, b, r * 0.94, c2); this.dot(e, r, c1); this.dot(a, r * 1.02, c1);
  }
  end() {
    for (const [x, n] of [[this.tubes, this.nt], [this.balls, this.nb], [this.shoes, this.ns]] as const) { x.count = n; x.instanceMatrix.needsUpdate = true; x.instanceColor!.needsUpdate = true; }
  }
}

export interface Look {
  skin: string; top: string; sleeve?: string; legs: string; shoe: string; glove?: string; hair: string;
  style: 'pot' | 'bun' | 'bald' | 'cap' | 'short' | 'pony'; belly?: number; tash?: boolean; beard?: boolean; specs?: boolean; tie?: boolean; pads?: boolean; apron?: boolean; cap?: string;
}
export const CAST: Record<string, Look> = {
  bunty: { skin: '#d9976a', top: '#3a86ff', legs: '#fff4e0', shoe: '#ff4d6d', hair: '#2b1d1a', style: 'pot', pads: true, glove: '#ffffff' },
  pinky: { skin: '#e8b184', top: '#ff4d8d', legs: '#fff4e0', shoe: '#3a86ff', hair: '#3a2420', style: 'pot', pads: true, glove: '#ffffff' },
  aunty: { skin: '#cf8f63', top: '#8338ec', legs: '#ffb703', shoe: '#ff7b54', hair: '#2b1d1a', style: 'bun', glove: '#ff4d4d', belly: 0.6, apron: true, specs: true },
  uncle: { skin: '#b97a50', top: '#fdfdfb', sleeve: '#b97a50', legs: '#4a6fa5', shoe: '#8d5a3b', hair: '#1f1715', style: 'bald', belly: 1, tash: true },
  dadaji: { skin: '#dda678', top: '#fff0d6', legs: '#ffffff', shoe: '#9c6644', hair: '#f3f0ea', style: 'bald', beard: true, specs: true },
  chintu: { skin: '#c98a5e', top: '#ffd23f', legs: '#2f6690', shoe: '#ffffff', hair: '#2b1d1a', style: 'cap', cap: '#ef476f' },
  boss: { skin: '#e0a679', top: '#e6f1ff', legs: '#3d405b', shoe: '#22223b', hair: '#3a2a24', style: 'short', tie: true, belly: 0.4 },
  didi: { skin: '#d79b6e', top: '#06d6a0', legs: '#5a4fcf', shoe: '#ffd23f', hair: '#4a2c22', style: 'pony' },
};

/** `own`: only the hair, hat or pot and the ears, for a player's own head. */
function headGeo(l: Look, own: Head | null = null, ears = true): BufferGeometry {
  const R = 0.33, bare = !!own, p: BufferGeometry[] = own ? [] : [paint(ball(R, 32, 24), l.skin, { scale: [1, 0.97, 0.95] })];
  const cap = (c: string, th: number, k = 1.05, tilt = -0.35, y = 0.01) => p.push(paint(new SphereGeometry(R * k, 30, 14, 0, Math.PI * 2, 0, th), c, { at: [0, y, 0], rot: [tilt, 0, 0], scale: [1, 1, 0.97] }));
  if (ears) for (const s of [-1, 1]) {
    const e = own?.ear ?? { x: 0.32, y: -0.01, z: 0 };
    p.push(paint(ball(0.07, 14, 12), l.skin, { at: [s * e.x, e.y, e.z], scale: own ? [0.5, 1.25, 0.85] : [0.6, 1, 0.8], rot: [0, own ? s * -0.35 : 0, 0] }));
    if (own) { // the folds of a real ear
      const dark = '#' + new Color(l.skin).multiplyScalar(0.72).getHexString();
      p.push(paint(ring(0.058, 0.009), l.skin, { at: [s * (e.x + 0.02), e.y + 0.008, e.z + 0.012], rot: [0, s * (Math.PI / 2 - 0.35), 0], scale: [0.9, 1.22, 0.9] }), paint(ball(0.036, 12, 10), dark, { at: [s * (e.x + 0.013), e.y - 0.004, e.z + 0.014], scale: [0.5, 1.2, 0.8] }), paint(ball(0.03, 10, 8), l.skin, { at: [s * (e.x + 0.004), e.y - 0.082, e.z + 0.006], scale: [0.6, 0.9, 0.9] }));
    }
    if (bare) continue;
    p.push(paint(ball(0.088, 18, 14), '#ffffff', { at: [s * 0.122, 0.055, 0.248], scale: [1, 1.12, 0.62] }));
    p.push(paint(pill(0.017, 0.085), l.style === 'bald' && l.beard ? '#f3f0ea' : l.hair, { at: [s * 0.13, 0.19, 0.266], rot: [0, 0, Math.PI / 2 + s * 0.22] }));
    p.push(paint(ball(0.05, 10, 8), '#ff8f80', { at: [s * 0.2, -0.07, 0.218], scale: [1, 0.7, 0.4] }));
  }
  if (!bare) p.push(paint(ball(0.05, 14, 10), l.skin, { at: [0, -0.035, 0.325], scale: [1, 0.9, 1] }));
  if (!bare) p.push(paint(ring(0.075, 0.015, Math.PI), '#7a2f2a', { at: [0, -0.11, 0.283], rot: [0.25, 0, Math.PI] }));
  if (l.tash && !bare) for (const s of [-1, 1]) p.push(paint(ball(0.07, 14, 10), l.hair, { at: [s * 0.062, -0.088, 0.318], scale: [1.3, 0.52, 0.55], rot: [0, s * 0.3, s * 0.3] }));
  if (l.beard && !bare) p.push(paint(ball(0.21, 18, 12), l.hair, { at: [0, -0.21, 0.13], scale: [1.05, 0.85, 0.85] }), ...[-1, 1].map(s => paint(ball(0.06, 10, 8), l.hair, { at: [s * 0.055, -0.092, 0.31], scale: [1.2, 0.5, 0.6] })));
  if (l.specs && !bare) for (const s of [-1, 1]) p.push(paint(ring(0.105, 0.014), '#3a2a24', { at: [s * 0.124, 0.05, 0.31] }), paint(box(0.012, 0.014, 0.28, 0.005, 1), '#3a2a24', { at: [s * 0.265, 0.06, 0.17], rot: [0, s * 0.35, 0] }));
  if (!p.length) p.push(paint(ball(0.05, 6, 4), l.skin)); // ears under long hair: nothing to show, but a mesh needs something (hidden inside the head)
  if (own && l.style !== 'pot') return merge(p);
  if (l.style === 'bald' && !own) p.push(paint(new SphereGeometry(R * 1.03, 24, 6, Math.PI * 1.02, Math.PI * 0.96, 1.6, 0.42), l.hair, { scale: [1.01, 0.97, 0.97] }));
  if (l.style === 'short') { cap(l.hair, 1.42); p.push(paint(ball(0.17, 14, 10), l.hair, { at: [0.08, 0.27, 0.14], scale: [1.2, 0.55, 0.8] })); }
  if (l.style === 'bun') { cap(l.hair, 1.5, 1.05, -0.5); p.push(paint(ball(0.155, 16, 12), l.hair, { at: [0, 0.27, -0.24] }), paint(ring(0.1, 0.03), '#ff8fab', { at: [0, 0.2, -0.2], rot: [-0.8, 0, 0] })); }
  if (l.style === 'pony') { cap(l.hair, 1.5, 1.05, -0.45); for (let i = 0; i < 4; i++) p.push(paint(ball(0.11 - i * 0.016, 12, 10), l.hair, { at: [0, 0.12 - i * 0.12, -0.35 - 0.05 * Math.sin(i)] })); }
  if (l.style === 'cap') { cap(l.hair, 1.6, 1.03, -0.5); cap(l.cap!, 1.35, 1.09, -0.12, 0.02); p.push(paint(cyl(0.2, 0.22, 0.03, 24), l.cap!, { at: [0, 0.125, 0.33], scale: [1, 1, 0.75], rot: [0.12, 0, 0] }), paint(ball(0.03, 8, 6), '#fff', { at: [0, 0.385, 0.03] })); }
  if (l.style === 'pot') { // a cooking pot, handles and all: the terrace's official helmet
    if (!own) cap(l.hair, 1.62, 1.03, -0.5);
    const M = '#cfd8e3', D = '#aab6c5';
    p.push(paint(cyl(0.3, 0.365, 0.27, 30), M, { at: [0, 0.25, -0.02], rot: [-0.13, 0, 0] }), paint(ring(0.365, 0.024), D, { at: [0, 0.12, 0], rot: [Math.PI / 2 - 0.13, 0, 0] }), paint(ring(0.297, 0.02), M, { at: [0, 0.38, -0.036], rot: [Math.PI / 2 - 0.13, 0, 0] }));
    for (const s of [-1, 1]) p.push(paint(ring(0.07, 0.02, Math.PI), '#3a3a44', { at: [s * 0.35, 0.24, -0.02], rot: [0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2] }));
  }
  return merge(p);
}
function bodyGeo(l: Look): BufferGeometry {
  const b = l.belly ?? 0, p: BufferGeometry[] = [
    paint(pill(0.205, 0.2), l.top, { at: [0, 0.28, 0], scale: [1.08, 1, 0.86] }),
    paint(ball(0.215, 20, 14), l.legs, { at: [0, 0.07, 0], scale: [1.03, 0.72, 0.88] }),
    paint(cyl(0.07, 0.08, 0.12), l.skin, { at: [0, 0.53, 0] }),
  ];
  if (b) p.push(paint(ball(0.2, 20, 16), l.top, { at: [0, 0.2, 0.07 + b * 0.04], scale: [1.08 + b * 0.12, 0.95, 0.9 + b * 0.25] }));
  if (l.sleeve) p.push(paint(ball(0.13, 14, 10), l.skin, { at: [0, 0.47, 0.06], scale: [1, 0.5, 0.95] }));
  if (l.tie) p.push(paint(box(0.075, 0.27, 0.02, 0.01, 1), '#ef476f', { at: [0, 0.3, 0.225], rot: [-0.1, 0, 0] }), paint(ball(0.035, 8, 6), '#ef476f', { at: [0, 0.45, 0.185] }));
  if (l.apron) p.push(paint(ball(0.21, 18, 14), '#fff1f5', { at: [0, 0.17, 0.12], scale: [0.86, 1.1, 0.88] }), paint(ring(0.035, 0.012), '#ff4d6d', { at: [0, 0.25, 0.31] }));
  return merge(p);
}
const pupilGeo = () => merge([-1, 1].flatMap(s => [paint(ball(0.047, 14, 10), '#231714', { at: [s * 0.118, 0.055, 0.296], scale: [1, 1.15, 0.45] }), paint(ball(0.014, 8, 6), '#ffffff', { at: [s * 0.118 + 0.016, 0.075, 0.316] })]));

export type Anim = 'idle' | 'ready' | 'run' | 'bowl' | 'pick' | 'throw' | 'catch' | 'fall' | 'dance' | 'sad' | 'bat';
const shared = rim(std({ roughness: 0.55 }));

export class Actor {
  readonly root = new Group(); private body: Mesh; private head = new Group(); private skull: Mesh; private pupils: Mesh; private own: Head | null = null; private hair: Mesh[] = []; private hat = true; private lift2 = 0; private blinkAt = 0.8 + Math.random() * 2; private blinkT = 0; private wink = false; private cheer = true; private face: Face | null = null; l: Look;
  pos = new Vector3(); yaw = 0; anim: Anim = 'idle'; t = 0;
  /** what the eyes and head follow */
  look = new Vector3(0, 1, -8);
  /** Aiming at a far spot on the ground: head and eyes turn more than they really would, or nobody could tell. */
  stare = false;
  /** world hand positions while holding a bat */
  gripR: Vector3 | null = null; gripL: Vector3 | null = null;
  /** extra lean for the batter, and how far round a swing has turned them */
  lean = 0; spin = 0; bowlT = 0; squash = 0;
  private ph = Math.random() * 9; private stride = 0; private last = new Vector3(); private lx = 0; private lz = 0;
  private hip = 0.5; private pitch = 0; private roll = 0; private hR = new Vector3(0.34, 0.6, 0); private hL = new Vector3(-0.34, 0.6, 0); private fR = new Vector3(0.13, 0, 0); private fL = new Vector3(-0.13, 0, 0);
  private bx = 0; private bz = 0; private bvx = 0; private bvz = 0; private vel = new Vector3(); private lift = 0;
  constructor(scene: Object3D, private readonly base: Look) {
    const l = (this.l = base);
    this.body = new Mesh(bodyGeo(l), shared); const h = new Mesh(headGeo(l), shared); this.skull = h; this.pupils = new Mesh(pupilGeo(), shared);
    this.body.castShadow = h.castShadow = true; this.head.add(h, this.pupils); this.root.add(this.body, this.head); scene.add(this.root);
  }
  place(x: number, z: number, yaw: number) { this.pos.set(x, 0, z); this.last.copy(this.pos); this.yaw = yaw; this.vel.set(0, 0, 0); }
  /** Wear somebody's own head (null: back to the cartoon one). Without `hat` you see their hair instead of the pot. */
  setFace(f: Face | null, hat = true): boolean {
    if (f === this.face && hat === this.hat) return false; this.face = f; this.hat = hat; const b = this.base;
    if (this.own) { const m = this.own.mesh.material as MeshStandardMaterial; m.map?.dispose(); m.dispose(); this.own.mesh.geometry.dispose(); this.head.remove(this.own.mesh, ...this.hair); for (const h of this.hair) { h.geometry.dispose(); (h.material as MeshStandardMaterial).dispose(); } this.hair = []; this.own = null; }
    if (f) { this.own = makeHead(f); this.head.add(this.own.mesh); }
    if (f && f.hair !== 'none') {
      const mat = hairMat(f.hairColor), long = f.hair === 'long', g = [hairGeo(this.own!, b.style === 'pot' && hat ? 0.022 : 0.05, long)]; if (long) g.push(curtainGeo(this.own!));
      this.hair = g.map(x => { const h = new Mesh(x, mat); h.castShadow = true; this.head.add(h); return h; });
    }
    this.l = f ? { ...b, skin: f.skin, hair: f.hairColor, style: b.style === 'pot' && hat ? 'pot' : 'bald', sleeve: b.sleeve === b.skin ? f.skin : b.sleeve } : b;
    this.lift2 = this.own ? Math.max(0, -0.3 - this.own.chin) * 0.85 : 0; // room for the chin above the shoulders
    this.skull.geometry.dispose(); this.skull.geometry = headGeo(this.l, this.own, f?.hair !== 'long'); this.body.geometry.dispose(); this.body.geometry = bodyGeo(this.l); this.pupils.visible = !f; return true;
  }
  /** Blink, wink, laugh, sulk, raise an eyebrow. */
  private act(dt: number, time: number) {
    const joy = this.anim === 'dance' || (this.anim === 'catch' && this.t > 0.5), fall = this.anim === 'fall', sad = this.anim === 'sad' || fall;
    // a blink: quickly shut, a moment closed, slowly open; now and then two in a row, and a wink when things go well
    if (!joy) this.cheer = true; else if (this.cheer && this.t < 0.6) { this.blinkT = Math.max(0.3, this.blinkT); this.blinkAt = this.blinkT + 0.7 - this.t; } // every celebration gets its wink
    this.blinkT += dt; if (this.blinkT > this.blinkAt) { this.blinkT = 0; this.wink = joy && (this.cheer || Math.random() < 0.4); if (joy) this.cheer = false; this.blinkAt = this.wink ? 1.6 : Math.random() < 0.2 ? 0.34 : 1.6 + Math.random() * 2.4; }
    const b = this.blinkT, long = this.wink ? 0.4 : 0.06, shut = b < 0.08 ? b / 0.08 : b < 0.08 + long ? 1 : Math.max(0, 1 - (b - 0.08 - long) / 0.15), ease = shut * shut * (3 - 2 * shut);
    this.pupils.scale.y = 1 - 0.88 * ease; this.pupils.position.y += 0.055 * 0.88 * ease;
    const w = this.own?.mesh.morphTargetInfluences; if (!w) return;
    const T = time + this.ph, idle = Math.max(0, Math.sin(T * 0.7)) ** 6, to = (i: number, v: number, k: number) => { w[i] = damp(w[i], v, k, dt); };
    to(MOOD.smile, joy ? 1 : sad ? 0 : 0.12 + 0.35 * Math.max(0, Math.sin(T * 0.5)), 8); to(MOOD.sulk, this.anim === 'sad' ? 1 : 0, 7);
    to(MOOD.brows, joy ? 0.7 : sad ? 1 : this.anim === 'bat' || this.anim === 'ready' ? 0.15 : idle, 10);
    to(MOOD.open, joy ? 0.6 + 0.35 * Math.sin(T * 13) : fall ? 1 : this.anim === 'sad' && this.t < 0.9 ? 0.8 : 0, 18);
    w[MOOD.shutA] = ease; w[MOOD.shutB] = this.wink ? 0 : ease;
  }
  play(a: Anim) { if (a !== this.anim) { this.anim = a; this.t = 0; } }

  update(dt: number, time: number, limbs: Limbs) {
    this.t += dt; const { l, t } = this, T = time + this.ph;
    if (dt > 0) { const nx = (this.pos.x - this.last.x) / dt, nz = (this.pos.z - this.last.z) / dt; const px = this.vel.x, pz = this.vel.z; this.vel.x = damp(px, nx, 14, dt); this.vel.z = damp(pz, nz, 14, dt); this.last.copy(this.pos); this.lx = (this.vel.x - px) / dt; this.lz = (this.vel.z - pz) / dt; }
    const sp = Math.hypot(this.vel.x, this.vel.z); this.stride += Math.min(sp, 7) * dt * 2.6;
    const br = Math.sin(T * 2.4) * 0.012;
    let hip = 0.5 + br, pitch = 0.04, roll = 0, k = 16, lift = 0, tip = 0;
    const R = a1.set(0.33, 0.6 + br, 0.06), L = a2.set(-0.33, 0.6 + br, 0.06), F = a3.set(0.13, 0, 0), G = a4.set(-0.13, 0, 0);
    const st = this.stride, sn = Math.sin(st), cs = Math.cos(st);
    switch (this.anim) {
      case 'ready': hip = 0.4 + br * 2; pitch = 0.45; R.set(0.2, 0.42, 0.33); L.set(-0.2, 0.42, 0.33); F.set(0.23, 0, 0); G.set(-0.23, 0, 0); break;
      case 'run': case 'bowl':
        if (sp > 0.4 || this.anim === 'bowl') {
          const w = Math.min(1, sp / 4); hip = 0.49 + Math.abs(cs) * 0.06 * w; pitch = 0.1 + 0.2 * w; k = 40; roll = sn * 0.06 * w;
          F.set(0.1, Math.max(0, cs) * 0.24 * w, sn * 0.36 * w); G.set(-0.1, Math.max(0, -cs) * 0.24 * w, -sn * 0.36 * w); R.set(0.3, 0.72 + sn * -0.12 * w, -sn * 0.34 * w + 0.1); L.set(-0.3, 0.72 + sn * 0.12 * w, sn * 0.34 * w + 0.1);
        }
        if (this.anim === 'bowl' && this.bowlT > -0.42) { // the big windmill: hand low behind, over the top, and through
          const u = Math.min(1, (this.bowlT + 0.42) / 0.75), an = -2.5 + 5.6 * (u < 0.56 ? (u / 0.56) ** 1.35 * 0.56 : u); k = 60;
          R.set(0.27, 0.95 + Math.cos(an) * 0.68, Math.sin(an) * 0.68); L.set(-0.34, 1.0 + 0.5 * (1 - u * 1.6), 0.42 - u * 0.5);
          pitch = -0.2 + u * 0.95; hip = 0.5 + Math.sin(Math.min(1, u * 1.7) * Math.PI) * 0.14; lift = Math.sin(Math.min(1, u * 1.8) * Math.PI) * 0.2;
          F.set(0.1, 0.05, -0.34 + u * 0.5); G.set(-0.1, 0, 0.36 - u * 0.4);
        } break;
      case 'pick': hip = 0.32; pitch = 1.05; R.set(0.1, 0.12, 0.45); L.set(-0.1, 0.12, 0.45); F.set(0.2, 0, 0.05); G.set(-0.2, 0, -0.12); k = 22; break;
      case 'throw': { const u = Math.min(1, t / 0.3), an = -1.2 + 2.9 * u; R.set(0.3, 0.95 + Math.cos(an) * 0.6, Math.sin(an) * 0.6); L.set(-0.3, 0.95, 0.4 * (1 - u)); pitch = -0.15 + 0.5 * u; F.set(0.12, 0, -0.25 + u * 0.4); G.set(-0.12, 0, 0.25); k = 40; break; }
      case 'fall': { const u = Math.min(1, t / 0.22), up = Math.max(0, (t - 0.75) / 0.25); tip = 1.5 * u * (1 - up); hip = 0.5 - 0.1 * u; R.set(0.24, 1.3, 0.05); L.set(-0.24, 1.3, 0.05); F.set(0.14, 0.1, 0.1 - 0.3 * Math.abs(Math.sin(t * 14))); G.set(-0.14, 0.1, 0.1 - 0.3 * Math.abs(Math.cos(t * 14))); k = 30; break; }
      case 'catch': if (t < 0.7) { R.set(0.1, 1.72, 0.18); L.set(-0.1, 1.72, 0.18); lift = Math.sin(Math.min(1, t / 0.45) * Math.PI) * 0.28; k = 34; break; } // then dance
      // falls through
      case 'dance': { const b = T * 9.5; lift = Math.abs(Math.sin(b)) * 0.26; roll = Math.sin(b) * 0.24; hip = 0.5; R.set(0.36, 1.32 + Math.sin(b) * 0.24, 0.12); L.set(-0.36, 1.32 - Math.sin(b) * 0.24, 0.12); F.set(0.16 + Math.sin(b) * 0.08, 0, 0); G.set(-0.16 + Math.sin(b) * 0.08, 0, 0); k = 26; break; }
      case 'sad': hip = 0.45; pitch = 0.32; R.set(0.2, 1.42, 0.06); L.set(-0.2, 1.42, 0.06); roll = Math.sin(T * 3) * 0.07; k = 9; break;
      case 'bat': hip = 0.44 + br; pitch = 0.24 + this.lean; F.set(0.27, 0, 0.02); G.set(-0.27, 0, 0.02); break;
    }
    this.hip = damp(this.hip, hip, k, dt); this.pitch = damp(this.pitch, pitch, k * 0.8, dt); this.roll = damp(this.roll, roll, k, dt); this.lift = damp(this.lift, lift, 30, dt);
    for (const [c, w] of [[this.hR, R], [this.hL, L], [this.fR, F], [this.fL, G]] as const) { c.x = damp(c.x, w.x, k, dt); c.y = damp(c.y, w.y, k, dt); c.z = damp(c.z, w.z, k, dt); }
    this.squash = damp(this.squash, 0, 9, dt);

    const yaw = this.yaw + this.spin;
    this.root.position.set(this.pos.x, this.lift, this.pos.z); this.root.rotation.set(tip, yaw, 0, 'YXZ');
    if (tip) this.root.position.y += 0.2 * Math.min(1, tip);
    const sq = 1 - this.squash * 0.25; this.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.body.position.set(0, this.hip - 0.02, 0); this.body.rotation.set(this.pitch, 0, this.roll);

    // the head sits on a spring: it lags behind every start, stop and bump
    const c = Math.cos(yaw), s = Math.sin(yaw), fx = this.lx * c - this.lz * s, fz = this.lx * s + this.lz * c, h = Math.min(dt, 0.03);
    this.bvx += (-this.bx * 190 - this.bvx * 7 - Math.max(-60, Math.min(60, fz)) * 0.35) * h; this.bvz += (-this.bz * 190 - this.bvz * 7 + Math.max(-60, Math.min(60, fx)) * 0.35) * h;
    this.bx = Math.max(-0.6, Math.min(0.6, this.bx + this.bvx * h)); this.bz = Math.max(-0.6, Math.min(0.6, this.bz + this.bvz * h));
    const neck = 0.72;
    this.head.position.set(-Math.sin(this.roll) * neck, this.hip + Math.cos(this.pitch) * neck + 0.02 + this.lift2, Math.sin(this.pitch) * neck * 0.9);
    const dx = this.look.x - this.pos.x, dz = this.look.z - this.pos.z, dy = this.look.y - 1.25, far = this.stare ? 1 : 0, want = tip ? 0 : wrap(Math.atan2(dx, dz) - yaw) * (1 + 3.5 * far), ty = Math.max(-1.45, Math.min(1.45, want)), tx = Math.max(-0.5, Math.min(0.5, -Math.atan2(dy, Math.hypot(dx, dz) + 0.5) * (1 + 1.2 * far)));
    this.head.rotation.set(damp(this.head.rotation.x - this.bx, tx, 12, dt) + this.bx, damp(this.head.rotation.y, ty, 12, dt), this.roll * 0.6 + this.bz, 'YXZ');
    this.pupils.position.set(Math.max(-0.035, Math.min(0.035, far * want * 0.09 + (want - ty) * 0.1 + (ty - this.head.rotation.y) * 0.12)), Math.max(-0.03, Math.min(0.03, -tx * (0.05 + 0.07 * far))), 0);
    this.root.updateMatrixWorld(true);

    this.act(dt, time);
    // limbs
    const W = this.root.matrixWorld, fwd = new Vector3(s, 0, c), back = new Vector3(-s, -0.35, -c), skin = l.skin, sl = l.sleeve ?? l.top, glove = l.glove ?? skin;
    for (const sd of [1, -1]) {
      const sh = new Vector3(sd * 0.235, 0.455, 0).applyMatrix4(this.body.matrixWorld), grip = sd > 0 ? this.gripR : this.gripL;
      const hand = grip && this.anim === 'bat' ? grip.clone() : (sd > 0 ? this.hR : this.hL).clone().applyMatrix4(W);
      limbs.limb(sh, hand, 0.6, back.clone().addScaledVector(new Vector3(c, 0, -s), sd * 0.6), 0.055, sl, skin); limbs.dot(hand, l.glove ? 0.098 : 0.078, glove);
      const hp = new Vector3(sd * 0.105, this.hip - 0.02, 0).applyMatrix4(W), f = (sd > 0 ? this.fR : this.fL).clone(); if (!tip && this.anim !== 'dance' && this.anim !== 'catch') f.y = Math.max(0, f.y - this.lift * 0.6);
      f.applyMatrix4(W); const an = f.clone(); an.y += 0.09;
      limbs.limb(hp, an, 0.47, fwd, l.pads ? 0.066 : 0.07, l.legs, l.legs);
      if (l.pads) { const kn = hp.clone().lerp(an, 0.55).addScaledVector(fwd, 0.06); limbs.tube(kn, an.clone().addScaledVector(fwd, 0.045), 0.1, '#ffffff'); limbs.dot(kn, 0.092, '#ff8fab'); }
      limbs.shoe(f, this.root.getWorldQuaternion(new Quaternion()), l.shoe);
    }
  }
}

/** The bat: origin where the hands go, blade hanging down -y, face along +z. */
export function batMesh(): Mesh {
  const g = merge([
    paint(box(0.17, 0.66, 0.07, 0.034, 4), '#f0c078', { at: [0, -0.62, 0] }), paint(box(0.05, 0.6, 0.05, 0.024, 3), '#dda257', { at: [0, -0.61, -0.034] }),
    paint(cyl(0.026, 0.034, 0.36, 14), '#ef476f', { at: [0, -0.13, 0] }), ...[0, 1, 2, 3, 4, 5].map(i => paint(ring(0.028, 0.006), '#ffffff', { at: [0, 0.02 - i * 0.05, 0], rot: [Math.PI / 2, 0, 0] })), paint(ball(0.036, 12, 8), '#ef476f', { at: [0, 0.055, 0] }),
    paint(box(0.12, 0.13, 0.012, 0.005, 1), '#3a86ff', { at: [0, -0.52, 0.034] }), paint(box(0.12, 0.04, 0.012, 0.005, 1), '#ffd23f', { at: [0, -0.64, 0.034] }), paint(box(0.172, 0.045, 0.074, 0.02, 1), '#fff6e5', { at: [0, -0.84, 0] }),
  ]);
  const b = new Mesh(g, rim(std({ roughness: 0.4 }))); b.castShadow = true; return b;
}
