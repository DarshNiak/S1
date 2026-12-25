import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import type { Face } from '../src/face';
import { curtainGeo, hairGeo, makeHead } from '../src/render/head';
import drawn from './drawn-face.json'; // points found on a drawn face, nobody real

/** Volume of a closed surface: negative when it is inside out (you would look straight through the face). */
function volume(g: BufferGeometry) {
  const p = g.attributes.position, x = g.index!; let v = 0;
  for (let i = 0; i < x.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => { const n = x.getX(i + k); return [p.getX(n), p.getY(n), p.getZ(n)]; }); v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  return v / 6;
}
describe('a head made from a selfie', () => {
  for (const yaw of [-25, -14, -6, 0, 6, 14, 25]) for (const pitch of [-15, 0, 15]) it(`is the right way out when the photo was turned ${yaw}° and tilted ${pitch}°`, () => {
    const f = { ...structuredClone(drawn), canvas: { width: 1, height: 1 } } as unknown as Face, t = (yaw * Math.PI) / 180, u = (pitch * Math.PI) / 180;
    for (let i = 0; i < f.pts.length; i += 3) { const [x, y, z] = f.pts.slice(i, i + 3), a = x * Math.cos(t) + z * Math.sin(t), b = z * Math.cos(t) - x * Math.sin(t); f.pts[i] = a; f.pts[i + 1] = y * Math.cos(u) - b * Math.sin(u); f.pts[i + 2] = y * Math.sin(u) + b * Math.cos(u); }
    const h = makeHead(f); expect(volume(h.mesh.geometry)).toBeGreaterThan(0.05);
    expect(volume(hairGeo(h, 0.05, false))).toBeGreaterThan(0.05); expect(volume(curtainGeo(h))).toBeGreaterThan(0);
    for (const v of h.mesh.geometry.attributes.normal.array) expect(Number.isFinite(v)).toBe(true);
  });
});
