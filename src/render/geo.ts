// Building blocks: soft rounded shapes with the colour baked into the vertices, merged so a whole house is one draw call.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, SphereGeometry, TorusGeometry, CapsuleGeometry, Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type Place = { at?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] | number };
const C = new Color();
export function paint(g: BufferGeometry, color: string | number, p: Place = {}): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k);
  const s = p.scale ?? 1;
  o.applyMatrix4(new Matrix4().compose(new Vector3(...(p.at ?? [0, 0, 0])), new Quaternion().setFromEuler(new Euler(...(p.rot ?? [0, 0, 0]))), typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s)));
  C.set(color);
  const n = o.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; }
  o.setAttribute('color', new BufferAttribute(a, 3));
  o.morphAttributes = {};
  return o;
}
export const merge = (l: BufferGeometry[]) => mergeGeometries(l, false)!;
export const box = (w: number, h: number, d: number, r = 0.05, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
/** Sharp little box: for the hundreds of far-away window frames. */
export const slab = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
export const ball = (r: number, a = 20, b = 14) => new SphereGeometry(r, a, b);
export const cyl = (a: number, b: number, h: number, s = 18) => new CylinderGeometry(a, b, h, s);
export const pill = (r: number, h: number) => new CapsuleGeometry(r, h, 5, 14);
export const ring = (r: number, t: number, arc = Math.PI * 2) => new TorusGeometry(r, t, 8, 28, arc);
