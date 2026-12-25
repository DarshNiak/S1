// The satisfying bits: puffs, confetti, glass, the ball's ribbon, shock rings and flying stumps.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, RingGeometry, ShaderMaterial, SphereGeometry, Vector3, type Camera, type Scene,
} from 'three';
import { slab } from './geo';
import { edge } from '../sim/world';
import type { Stage } from './stage';

const o = new Object3D(), c = new Color(), t1 = new Vector3(), t2 = new Vector3(), t3 = new Vector3();
interface Bit { on: boolean; p: Vector3; v: Vector3; r: Vector3; w: Vector3; s: Vector3; life: number; age: number; g: number; drag: number; grow: number }
class Pool {
  bits: Bit[]; next = 0;
  constructor(readonly mesh: InstancedMesh, n: number) {
    this.bits = [...Array(n)].map(() => ({ on: false, p: new Vector3(), v: new Vector3(), r: new Vector3(), w: new Vector3(), s: new Vector3(1, 1, 1), life: 1, age: 0, g: 0, drag: 0, grow: 0 }));
    o.scale.setScalar(0); o.updateMatrix(); for (let i = 0; i < n; i++) { mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set('#fff')); }
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  add(color: string, f: (b: Bit) => void) {
    const i = this.next, b = this.bits[i]; this.next = (i + 1) % this.bits.length;
    b.on = true; b.age = 0; b.grow = 0; b.drag = 0; b.g = 9.8; b.life = 1; b.w.set(0, 0, 0); b.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); f(b);
    this.mesh.setColorAt(i, c.set(color)); this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number) {
    this.bits.forEach((b, i) => {
      if (!b.on) return;
      b.age += dt; if (b.age > b.life) b.on = false;
      b.v.y -= b.g * dt; b.v.multiplyScalar(Math.max(0, 1 - b.drag * dt)); b.p.addScaledVector(b.v, dt); b.r.addScaledVector(b.w, dt);
      if (b.g && b.p.y < 0.03 && b.v.y < 0 && edge(b.p.x, b.p.z).d < 0) { b.p.y = 0.03; b.v.set(b.v.x * 0.5, -b.v.y * 0.35, b.v.z * 0.5); b.w.multiplyScalar(0.5); }
      const k = b.age / b.life, fade = b.on ? Math.min(1, (1 - k) * 3) * (b.grow ? Math.min(1, 0.35 + k * 5) : 1) : 0;
      o.position.copy(b.p); o.rotation.set(b.r.x, b.r.y, b.r.z); o.scale.copy(b.s).multiplyScalar(fade * (1 + b.grow * k)); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const PARTY = ['#ff4d6d', '#ffd23f', '#06d6a0', '#3a86ff', '#ff8fab', '#ffffff', '#fb8500'];
const TRAIL = 34;

export class Fx {
  private chips: Pool; private puffs: Pool; private rings: { m: Mesh; age: number; life: number; size: number }[] = [];
  private trailGeo = new BufferGeometry(); private trail: Vector3[] = []; private trailMat: ShaderMaterial;
  private loose: { m: Mesh; v: Vector3; w: Vector3 }[] = [];
  constructor(scene: Scene, private stage: Stage) {
    const g = new Group(); scene.add(g);
    const chip = new InstancedMesh(slab(1, 1, 1), new MeshStandardMaterial({ roughness: 0.3, metalness: 0.05 }), 420);
    const puff = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshStandardMaterial({ roughness: 1 }), 140);
    chip.castShadow = true; this.chips = new Pool(chip, 420); this.puffs = new Pool(puff, 140); g.add(chip, puff);
    for (let i = 0; i < 6; i++) {
      const m = new Mesh(new RingGeometry(0.93, 1, 64), new MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })); m.visible = false; g.add(m);
      this.rings.push({ m, age: 9, life: 1, size: 1 });
    }
    this.trailGeo.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(DynamicDrawUsage));
    const a = new Float32Array(TRAIL * 2), idx: number[] = [];
    for (let i = 0; i < TRAIL; i++) { a[i * 2] = a[i * 2 + 1] = 1 - i / (TRAIL - 1); if (i < TRAIL - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    this.trailGeo.setAttribute('a', new BufferAttribute(a, 1)); this.trailGeo.setIndex(idx);
    this.trailMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uC: { value: new Color('#ffffff') }, uHot: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying float vA; uniform vec3 uC; uniform float uHot, uT; void main(){ vec3 r = 0.55 + 0.5*cos(6.283*(vA*0.9 - uT*1.4 + vec3(0.0,0.33,0.67))); gl_FragColor = vec4(mix(uC, r*1.5, uHot), vA*vA*0.75); }' });
    const tm = new Mesh(this.trailGeo, this.trailMat); tm.frustumCulled = false; g.add(tm);
  }
  color(col: string, hot = false) { (this.trailMat.uniforms.uC.value as Color).set(col); this.trailMat.uniforms.uHot.value = hot ? 1 : 0; }
  clearTrail() { this.trail.length = 0; }
  puff(p: { x: number; y: number; z: number }, n: number, size: number, col = '#ffe9cf', speed = 1.4) {
    for (let i = 0; i < n; i++) this.puffs.add(col, b => {
      const a = (i / n) * 6.28 + rnd(-0.2, 0.2); b.p.set(p.x, Math.max(0.06, p.y), p.z); b.v.set(Math.cos(a) * speed, rnd(0.2, 0.9) * speed * 0.6, Math.sin(a) * speed); b.g = 0; b.drag = 3.5; b.life = rnd(0.35, 0.6); b.s.setScalar(size * rnd(0.6, 1.1)); b.grow = 0.9;
    });
  }
  confetti(p: { x: number; y: number; z: number }, n: number, speed: number) {
    for (let i = 0; i < n; i++) this.chips.add(PARTY[i % PARTY.length], b => {
      const a = rnd(0, 6.28), u = rnd(0.3, 1); b.p.set(p.x, p.y, p.z); b.v.set(Math.cos(a) * speed * u, rnd(0.5, 1.4) * speed, Math.sin(a) * speed * u); b.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)); b.g = 6; b.drag = 1.3; b.life = rnd(1.5, 2.8); b.s.set(0.15, 0.02, 0.1);
    });
  }
  glass(p: Vector3, n: { x: number; z: number }) {
    for (let i = 0; i < 95; i++) this.chips.add(['#bfeaff', '#ffffff', '#7fd0f5', '#e4f7ff'][i % 4], b => {
      b.p.set(p.x + rnd(-0.7, 0.7) * Math.abs(n.z) + n.x * 0.2, p.y + rnd(-0.9, 0.9), p.z + rnd(-0.7, 0.7) * Math.abs(n.x) + n.z * 0.2);
      b.v.set(n.x * rnd(2, 9) + rnd(-2.5, 2.5), rnd(-1, 5), n.z * rnd(2, 9) + rnd(-2.5, 2.5)); b.w.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)); b.life = rnd(1.4, 2.6); const s = rnd(0.12, 0.42); b.s.set(s, s * rnd(0.5, 1.2), 0.03);
    });
    this.puff(p, 10, 0.4, '#ffffff', 3);
  }
  shock(p: { x: number; y: number; z: number }, size: number, flat: boolean, col = '#ffffff', life = 0.5) {
    const k = this.rings.reduce((a, b) => (b.age / b.life > a.age / a.life ? b : a)); k.age = 0; k.life = life; k.size = size;
    k.m.position.set(p.x, p.y, p.z); k.m.userData.flat = flat; if (flat) k.m.rotation.set(-Math.PI / 2, 0, 0); (k.m.material as MeshBasicMaterial).color.set(col); k.m.visible = true;
  }
  /** Send one end's stumps cartwheeling. */
  timber(end: number, v: { x: number; z: number }) {
    for (const { mesh } of this.stage.stumps[end].pieces) this.loose.push({ m: mesh, v: new Vector3(v.x * 0.15 + rnd(-1.8, 1.8), rnd(2.4, 6), v.z * 0.28 + rnd(-0.5, 2)), w: new Vector3(rnd(4, 13), rnd(-4, 4), rnd(-6, 6)) });
  }
  tidy() { this.loose = []; for (const s of this.stage.stumps) for (const p of s.pieces) { p.mesh.position.copy(p.home); p.mesh.quaternion.copy(p.rot); } }
  update(dt: number, t: number, cam: Camera, bp: Vector3, live: boolean) {
    this.chips.update(dt); this.puffs.update(dt); this.trailMat.uniforms.uT.value = t;
    for (const k of this.rings) {
      k.age += dt; const u = k.age / k.life; if (u >= 1) { k.m.visible = false; continue; }
      k.m.scale.setScalar(k.size * (1 - (1 - u) ** 3) + 0.01); (k.m.material as MeshBasicMaterial).opacity = (1 - u) ** 1.5; if (!k.m.userData.flat) k.m.quaternion.copy(cam.quaternion);
    }
    for (const l of this.loose) {
      l.v.y -= 9.8 * dt; l.m.position.addScaledVector(l.v, dt); l.m.rotation.x += l.w.x * dt; l.m.rotation.y += l.w.y * dt; l.m.rotation.z += l.w.z * dt;
      if (l.m.position.y < 0.05) { l.m.position.y = 0.05; l.v.set(l.v.x * 0.6, Math.abs(l.v.y) * 0.4, l.v.z * 0.6); l.w.multiplyScalar(0.55); if (l.v.y < 0.4) { l.w.set(0, 0, 0); l.v.y = 0; } }
    }
    if (live && dt > 0) { this.trail.unshift(bp.clone()); if (this.trail.length > TRAIL) this.trail.pop(); } else if (dt > 0) this.trail.pop();
    const a = this.trailGeo.attributes.position as BufferAttribute;
    for (let i = 0; i < TRAIL; i++) {
      const p = this.trail[Math.min(i, this.trail.length - 1)] ?? bp, q = this.trail[Math.min(i + 1, this.trail.length - 1)] ?? p;
      t1.subVectors(p, q); if (t1.lengthSq() < 1e-8) t1.set(0, 1, 0);
      t2.subVectors(cam.position, p); t3.crossVectors(t1, t2).normalize().multiplyScalar(0.085 * (1 - i / TRAIL));
      if (this.trail.length < 2) t3.set(0, 0, 0);
      a.setXYZ(i * 2, p.x + t3.x, p.y + t3.y, p.z + t3.z); a.setXYZ(i * 2 + 1, p.x - t3.x, p.y - t3.y, p.z - t3.z);
    }
    a.needsUpdate = true;
  }
}
