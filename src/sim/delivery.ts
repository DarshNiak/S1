// From "bounce it here, this fast, with this much curl" to a ball in the air.
import { DT, newBall, cloneBall, stepBall, R, type Ball, v3 } from './ball';
import { CONTACT_Z, RELEASE } from './world';

/** What a bowler decides. Plain numbers: this is the message a phone will send in multiplayer. */
export interface BowlInput {
  type: 'fast' | 'spin';
  /** where it should bounce */
  x: number; z: number;
  /** 0..1 */
  pace: number;
  /** -1..1: swing in the air (fast) or turn off the pitch (spin); + is to the batter's right */
  curl: number;
}
export const AIM = { x: 1.25, near: -1.3, far: -11 };
export const paceToSpeed = (d: BowlInput) => (d.type === 'fast' ? 14 + 9 * d.pace : 10.5 + 4 * d.pace);
/** The number shown on the speed gun (the terrace speed gun is generous). */
export const speedGun = (ms: number) => Math.round(ms * 3.6 * 1.65);

/** Work out the release velocity by firing trial balls and correcting the miss. */
export function makeDelivery(d: BowlInput, speed = paceToSpeed(d)): Ball {
  const dist = d.z - RELEASE.z;
  let vx = ((d.x - RELEASE.x) * speed) / dist, vy = 0;
  const spin = d.type === 'spin' ? v3(70, 0, -190 * d.curl) : v3(0, 0, 0);
  const swing = d.type === 'fast' ? d.curl * 9 : 0;
  const make = () => newBall(RELEASE, v3(vx, vy, speed), spin, swing);
  for (let i = 0; i < 8; i++) {
    const b = make();
    while (b.p.z < d.z && b.t < 4) stepBall(b, false);
    vx -= (b.p.x - d.x) / b.t;
    vy -= (b.p.y - R) / b.t;
  }
  return make();
}

export interface Read {
  /** when (after release) and where the ball reaches the bat */
  t: number; x: number; y: number; speed: number;
  /** when it reaches the stumps */
  tStumps: number; bounceX: number; bounceZ: number;
}
/** Look ahead along the delivery. */
export function readDelivery(ball: Ball): Read {
  const b = cloneBall(ball), out: Read = { t: 0, x: 0, y: 0, speed: 0, tStumps: 0, bounceX: 0, bounceZ: 0 };
  while (b.t < 4 && b.p.z < 0) {
    const n = b.bounces;
    stepBall(b);
    if (b.bounces === 1 && n === 0) { out.bounceX = b.p.x; out.bounceZ = b.p.z; }
    if (!out.t && b.p.z >= CONTACT_Z) { out.t = b.t; out.x = b.p.x; out.y = b.p.y; out.speed = Math.hypot(b.v.x, b.v.y, b.v.z); }
  }
  out.tStumps = b.t;
  if (!out.t) out.t = b.t + DT;
  return out;
}
