import { describe, expect, it } from 'vitest';
import { cloneBall, DT, newBall, stepBall, v3 } from '../src/sim/ball';
import { makeDelivery, readDelivery, type BowlInput } from '../src/sim/delivery';
import { LEVELS, type Level } from '../src/sim/match';
import { play } from './play';

const d = (o: Partial<BowlInput>): BowlInput => ({ type: 'fast', x: 0.2, z: -5, pace: 0.5, curl: 0, ...o });

describe('delivery', () => {
  it('bounces where the bowler aimed, whatever the pace, swing or spin', () => {
    for (const type of ['fast', 'spin'] as const) for (const pace of [0, 1]) for (const curl of [-1, 0, 1]) for (const z of [-10, -5, -2]) {
      const r = readDelivery(makeDelivery(d({ type, pace, curl, z })));
      expect(Math.abs(r.bounceX - 0.2)).toBeLessThan(0.05);
      expect(Math.abs(r.bounceZ - z)).toBeLessThan(0.25);
    }
  });
  it('curl right goes right, curl left goes left', () => {
    const x = (type: 'fast' | 'spin', curl: number) => readDelivery(makeDelivery(d({ type, curl, x: 0 }))).x;
    for (const t of ['fast', 'spin'] as const) {
      expect(x(t, 1) - x(t, 0)).toBeGreaterThan(0.15);
      expect(x(t, -1) - x(t, 0)).toBeLessThan(-0.15);
      expect(x(t, 1) - x(t, 0)).toBeLessThan(1.6);
    }
  });
});

describe('ball', () => {
  it('comes to rest and never sinks through the roof', () => {
    const b = newBall(v3(0, 3, -10), v3(4, 2, 1));
    for (let i = 0; i < 20 / DT; i++) { stepBall(b); expect(b.p.y).toBeGreaterThan(0); }
    expect(Math.hypot(b.v.x, b.v.y, b.v.z)).toBeLessThan(0.02);
  });
  it('is repeatable', () => {
    const a = makeDelivery(d({ curl: 0.7 })), b = cloneBall(a);
    for (let i = 0; i < 900; i++) { stepBall(a); stepBall(b); }
    expect(a).toEqual(b);
  });
});

describe('match', () => {
  it('always finishes, and the same seed and inputs give the same match', () => {
    for (let s = 1; s < 25; s++) {
      const a = play('normal', s, 0.06), b = play('normal', s, 0.06);
      expect(a.m.phase).toBe('over');
      expect(a.m.runs).toEqual(b.m.runs);
      expect(a.count).toEqual(b.count);
    }
  });
  it('rewards good timing but is not a walkover', () => {
    const avg = (level: Level, sd: number) => { let t = 0; for (let s = 1; s <= 40; s++) t += play(level, s, sd).m.runs[0]; return t / 40; };
    const good = avg('normal', 0.03), poor = avg('normal', 0.11);
    expect(good).toBeGreaterThan(poor * 1.5);
    expect(avg('chill', 0.08)).toBeGreaterThan(avg('pro', 0.08));
  });
  it('cares which way you swipe', () => {
    const runs = (way: 'best' | 'any' | 'wrong') => { let n = 0; for (let i = 0; i < 30; i++) n += play('normal', i, 0.05, 'good', way).m.runs[0]; return n; };
    const best = runs('best'), any = runs('any'), wrong = runs('wrong'); expect(best).toBeGreaterThan(any * 1.25); expect(any).toBeGreaterThan(wrong * 1.15);
  });
  it('knows its levels', () => { expect(LEVELS.chill.bat.window).toBeGreaterThan(LEVELS.pro.bat.window); });
});
