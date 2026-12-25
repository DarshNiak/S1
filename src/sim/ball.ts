// Ball physics: gravity, air drag, swing, spin (Magnus in the air, friction at the bounce), walls and houses.
// Fixed step, no randomness and no drawing: the same start always gives the same path.
import { BUILDINGS, edge, WALL_H } from './world';

export interface V3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });

export const DT = 1 / 240;
export const R = 0.06;
const G = 9.81, DRAG = 0.0095, MAGNUS = 0.0009;
const REST = 0.68, MU = 0.36, ROLL = 1.5;

export interface Ball {
  p: V3; v: V3;
  /** spin, rad/s */
  w: V3;
  /** sideways push of the seam at 20 m/s (m/s²); builds up late in the flight, gone after the bounce */
  swing: number;
  t: number;
  bounces: number;
  rolling: boolean;
}
export type Touch =
  | { k: 'bounce'; speed: number }
  | { k: 'wall'; speed: number }
  | { k: 'over' }
  | { k: 'building'; i: number; n: V3; speed: number };

export const newBall = (p: V3, v: V3, w = v3(), swing = 0): Ball => ({ p: { ...p }, v: { ...v }, w: { ...w }, swing, t: 0, bounces: 0, rolling: false });
export const cloneBall = (b: Ball): Ball => ({ ...b, p: { ...b.p }, v: { ...b.v }, w: { ...b.w } });

/** One step. `floor` false: ignore the ground (used when aiming a delivery). */
export function stepBall(b: Ball, floor = true): Touch | null {
  const { p, v, w } = b;
  const sp = Math.hypot(v.x, v.y, v.z);
  let ax = -DRAG * sp * v.x, ay = -G - DRAG * sp * v.y, az = -DRAG * sp * v.z;
  if (!b.rolling) {
    ax += MAGNUS * (w.y * v.z - w.z * v.y);
    ay += MAGNUS * (w.z * v.x - w.x * v.z);
    az += MAGNUS * (w.x * v.y - w.y * v.x);
    if (b.swing && !b.bounces) ax += b.swing * (sp / 20) ** 2 * Math.min(1.6, b.t / 0.35);
  } else {
    ay = 0;
    const h = Math.hypot(v.x, v.z);
    if (h < ROLL * DT) { v.x = v.z = 0; ax = az = 0; } else { ax -= (ROLL * v.x) / h; az -= (ROLL * v.z) / h; }
  }
  v.x += ax * DT; v.y += ay * DT; v.z += az * DT;
  const inside = edge(p.x, p.z).d <= 0;
  p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT;
  b.t += DT;
  let touch: Touch | null = null;

  const e = edge(p.x, p.z);
  if (inside) {
    if (p.y < WALL_H && e.d > -R) {
      const vn = v.x * e.nx + v.z * e.nz;
      if (vn > 0) {
        v.x -= 1.5 * vn * e.nx; v.z -= 1.5 * vn * e.nz;
        p.x -= (e.d + R) * e.nx; p.z -= (e.d + R) * e.nz;
        touch = { k: 'wall', speed: vn };
      }
    } else if (e.d > 0) touch = { k: 'over' };
    if (floor && p.y < R && e.d <= 0) {
      p.y = R;
      const hit = -v.y;
      if (b.rolling || hit < 0.45) { b.rolling = true; v.y = 0; }
      else {
        // friction at the contact point: this is what makes spin bite
        const ux = v.x + w.z * R, uz = v.z - w.x * R, u = Math.hypot(ux, uz);
        const j = Math.min(MU * (1 + REST) * hit, 0.4 * u);
        if (u > 1e-4) {
          const dx = (-j * ux) / u, dz = (-j * uz) / u;
          v.x += dx; v.z += dz;
          w.z += (dx * 1.5) / R; w.x -= (dz * 1.5) / R; // hollow ball, I = 2/3 m r²
        }
        v.y = hit * REST;
        b.bounces++;
        touch ??= { k: 'bounce', speed: hit };
      }
    }
  } else {
    for (let i = 0; i < BUILDINGS.length; i++) {
      const h = BUILDINGS[i], dx = p.x - h.x, dz = p.z - h.z;
      const ox = h.w / 2 + R - Math.abs(dx), oz = h.d / 2 + R - Math.abs(dz), oy = h.top + R - p.y;
      if (ox <= 0 || oz <= 0 || oy <= 0) continue;
      const n = v3();
      if (oy < ox && oy < oz) { n.y = 1; p.y += oy; }
      else if (ox < oz) { n.x = Math.sign(dx); p.x += n.x * ox; }
      else { n.z = Math.sign(dz); p.z += n.z * oz; }
      const vn = v.x * n.x + v.y * n.y + v.z * n.z;
      if (vn >= 0) continue;
      const k = 1.45 * vn;
      v.x = (v.x - k * n.x) * 0.8; v.y = v.y - k * n.y; v.z = (v.z - k * n.z) * 0.8;
      if (-vn > 0.6) touch = { k: 'building', i, n, speed: -vn };
    }
  }
  return touch;
}
