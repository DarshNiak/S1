// Bat meets ball. Three things decide a shot: timing, whether the direction suits the ball, and how big the swipe was.
import { v3, type V3 } from './ball';
import type { Read } from './delivery';
import type { Rng } from './rng';

/** What a batter decides (the multiplayer message). */
export interface ShotInput {
  kind: 'swing' | 'block';
  /** where to: 0 = straight back past the bowler, + = right, - = left, ±π = behind (radians) */
  angle: number;
  /** 0..1; from LOFT up it goes in the air */
  power: number;
  /** when the finger started moving, seconds after release */
  at: number;
}
export const LOFT = 0.55;
/** From the start of the swipe to bat on ball. */
export const LEAD = 0.17;

export interface Timing { window: number; perfect: number; /** how far a swipe may be off the best way and still be right, radians */ zone: number }
export interface Contact { v: V3; w: V3; q: number; perfect: boolean; edge: boolean; lofted: boolean; angle: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The way this ball wants to go: wide ones to the right, straight ones back past the bowler, leg-side ones to the left. */
export const bestWay = (r: Read) => clamp(r.x / 0.5, -1, 1) * 1.05;

/** How well a direction suits this ball, 0.4..1. Anything within `zone` of the best way is as good as it gets. */
export function suits(angle: number, r: Read, zone: number): number {
  if (Math.abs(angle) > 2.3) return 0.85;                // cheeky scoop behind: just use the pace
  return clamp(1 - Math.max(0, Math.abs(angle - bestWay(r)) - zone) * 0.6, 0.4, 1);
}
/** Below this the player is told it was the wrong way. */
export const WRONG = 0.8;

/** `err`: seconds, - early, + late; must be within the window. */
export function strike(s: ShotInput, err: number, tm: Timing, r: Read, rng: Rng): Contact {
  const e = clamp(err / tm.window, -1, 1), off = Math.abs(e);
  if (s.kind === 'block') {
    const a = e * 0.7 + rng.range(-0.2, 0.2), sp = 3 + rng.next() * 2 + off * 3;
    return { v: v3(Math.sin(a) * sp, -0.5, -Math.cos(a) * sp), w: v3(), q: 1 - off, perfect: false, edge: false, lofted: false, angle: a };
  }
  const fit = suits(s.angle, r, tm.zone), sweet = Math.abs(err) <= tm.perfect, perfect = sweet && fit >= WRONG;
  if (off > 0.82 - 0.45 * (1 - fit)) { // across the line there is less bat to hit it with
    // thin edge: it barely changes course and flies behind, late ones off the outside edge, early ones off the inside
    const side = e > 0 ? 1 : -1, sp = r.speed * rng.range(0.65, 0.9);
    const a = Math.PI - side * rng.range(0.12, 0.75);
    return { v: v3(Math.sin(a) * sp, rng.range(-1, 5.5), -Math.cos(a) * sp), w: v3(), q: 0.1, perfect: false, edge: true, lofted: false, angle: a };
  }
  const q = (sweet ? 1 : 1 - 0.8 * Math.pow(off, 1.3)) * fit;
  const lofted = s.power >= LOFT;
  // early drags it left, late slices it right
  const angle = s.angle + (sweet ? 0 : e * 0.45) + rng.gauss() * 0.12 * (1 - q);
  let sp = (10 + 18 * s.power) * (0.28 + 0.72 * q) + r.speed * 0.1;
  if (perfect) sp *= 1.1;
  // well hit: a flat, long arc. Badly hit: straight up in the air, somebody's catch
  const up = lofted ? 0.5 + 0.12 * (r.y < 0.4 ? 0 : 1) + (1 - q) * 0.75 * rng.range(0.5, 1) : 0.05 + (1 - q) * rng.range(-0.05, 0.4);
  const h = Math.cos(up) * sp;
  return { v: v3(Math.sin(angle) * h, Math.sin(up) * sp, -Math.cos(angle) * h), w: v3(), q, perfect, edge: false, lofted, angle };
}
