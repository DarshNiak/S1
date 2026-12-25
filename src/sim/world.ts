// The playing area, in metres. The batter's stumps are at the origin, the bowler runs in from -z.
// x is to the right as the batter's camera sees it (the off side for our right-handers).
import { Rng } from './rng';

export const PITCH = 17;            // stumps to stumps
export const RELEASE = { x: 0.32, y: 2.1, z: -PITCH + 1.4 };
export const CONTACT_Z = -1.6;      // where the bat ideally meets the ball
export const STUMP = { half: 0.17, h: 0.8 };
export const WALL_H = 1.05;
export const ROOF = { cz: -12, hx: 24, hz: 28, r: 10 };

/** Distance to the roof's edge (negative inside) and the outward direction there. */
export function edge(x: number, z: number): { d: number; nx: number; nz: number } {
  const px = x, pz = z - ROOF.cz, sx = px < 0 ? -1 : 1, sz = pz < 0 ? -1 : 1;
  const qx = Math.abs(px) - ROOF.hx + ROOF.r, qz = Math.abs(pz) - ROOF.hz + ROOF.r;
  if (qx > 0 && qz > 0) {
    const l = Math.hypot(qx, qz) || 1;
    return { d: l - ROOF.r, nx: (sx * qx) / l, nz: (sz * qz) / l };
  }
  return qx > qz ? { d: qx - ROOF.r, nx: sx, nz: 0 } : { d: qz - ROOF.r, nx: 0, nz: sz };
}

export interface Building { x: number; z: number; w: number; d: number; top: number; hue: number; crowd: boolean }
/** The neighbours: a ring of houses around our terrace. Part of the sim, because the ball bounces off them. */
export const BUILDINGS: Building[] = (() => {
  const r = new Rng(77), out: Building[] = [];
  let hue = 0;
  const add = (x: number, z: number, w: number, d: number, low: boolean) =>
    out.push({ x, z, w, d, top: low ? r.range(-1.5, 1.5) : r.range(7, 15), hue: hue++, crowd: low });
  // straight ahead (behind the bowler)
  for (let i = -2; i <= 2; i++) add(i * 14.5, -59 - r.range(0, 3), 12.5, 14, i === 1 || i === -2);
  // behind the batter
  for (let i = -1; i <= 1; i++) add(i * 15.5, 32 + r.range(0, 3), 13, 13, i === 0);
  // both sides
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) add(s * (39 + r.range(0, 2)), 10 - i * 15, 13, 12.5, (i + (s > 0 ? 1 : 0)) % 3 === 1);
  return out;
})();
