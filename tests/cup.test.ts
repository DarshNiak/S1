import { expect, it } from 'vitest';
import { newCup, played, rival, table } from '../src/cup';
import { Rng } from '../src/sim/rng';

it('three league matches, then a final for the best two', () => {
  const seen = { champ: 0, out: 0, lost: 0 };
  for (let s = 0; s < 200; s++) {
    const r = new Rng(s + 1), c = newCup('normal'), met: number[] = []; let n = 0;
    while (rival(c)) { expect(++n).toBeLessThan(12); if (!c.final) met.push(rival(c)); played(c, Math.floor(r.next() * 30), Math.floor(r.next() * 30), () => r.next()); }
    expect(met).toEqual([1, 2, 3]); for (const x of c.rows) { expect(x.p).toBe(3); expect(x.w + x.l + x.t).toBe(3); expect(x.pts).toBe(2 * x.w + x.t); }
    expect(c.rows.reduce((a, x) => a + x.pts, 0)).toBe(12); expect(c.rows.reduce((a, x) => a + x.diff, 0)).toBe(0); expect(c.final).toEqual(table(c).slice(0, 2)); expect(c.final).toContain(c.champ);
    if (c.champ === 0) seen.champ++; else if (c.final!.includes(0)) seen.lost++; else seen.out++;
  }
  for (const k of Object.values(seen)) expect(k).toBeGreaterThan(10);
});
it('a tied final is played again', () => { const c = newCup('chill'); for (let i = 0; i < 3; i++) played(c, 40, 2); played(c, 9, 9); expect(c.champ).toBe(null); expect(rival(c)).toBeGreaterThan(0); played(c, 10, 9); expect(c.champ).toBe(0); expect(rival(c)).toBe(0); });
