import { Match, type Ev, type Level } from '../src/sim/match';
import { Rng } from '../src/sim/rng';
import { LEAD } from '../src/sim/shot';
import type { BowlInput } from '../src/sim/delivery';

const d = (o: Partial<BowlInput>): BowlInput => ({ type: 'fast', x: 0.2, z: -5, pace: 0.5, curl: 0, ...o });

/** Play a whole match: a pretend person with a given timing error (seconds). */
export function play(level: Level, seed: number, sd: number, runs: 'never' | 'good' | 'all' = 'good', way: 'best' | 'straight' | 'any' | 'wrong' = 'best') {
  const m = new Match('match', level, seed), r = new Rng(seed + 999), count: Record<string, number> = {};
  let sent = false, steps = 0, at = 0, grabAt = -1;
  while (m.phase !== 'over' && steps++ < 240 * 900) {
    m.step();
    if (m.phase === 'flight' && m.userBats) {
      if (!sent) { sent = true; at = m.read!.t - LEAD + r.gauss() * sd; }
      if (!m.swing && m.ft >= at + 0.1) m.shot({ kind: 'swing', angle: way === 'any' ? r.range(-1.3, 1.3) : (way === 'straight' ? 0 : Math.max(-1, Math.min(1, m.read!.x / 0.5)) * (way === 'best' ? 1.05 : -1.05)) + r.gauss() * 0.3, power: r.chance(0.5) ? 0.9 : 0.4, at });
    } else sent = false;
    if (m.userBats && m.offer && (runs === 'all' || (runs === 'good' && m.offer === 'good')) && r.chance(0.008)) m.call();
    if (m.catching) { if (grabAt < 0) grabAt = m.grab!.t + r.gauss() * sd * 1.5; if (m.hitT >= grabAt) m.tapCatch(); } else grabAt = -1;
    if (m.phase === 'ready' && !m.userBats) m.bowl(d({ type: r.chance(0.5) ? 'fast' : 'spin', x: r.range(-0.3, 0.4), z: r.range(-8, -2), pace: r.next(), curl: r.range(-1, 1) }));
    if (m.phase === 'break') m.resume();
    for (const e of m.events.splice(0) as Ev[]) { const k = e.k === 'out' ? e.how : e.k; count[k] = (count[k] || 0) + 1; }
  }
  return { m, count, steps };
}

