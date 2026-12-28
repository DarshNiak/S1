// The Terrace Cup against the computer: three league matches, a points table, and a final for the best two. Kept on this phone.
import type { Level } from './sim/match';

/** `skill` multiplies how badly their batters time the ball: below 1 is a better team. */
export const TEAMS4 = [
  { name: 'You', skill: 1, note: '' }, { name: 'Chai Chargers', skill: 1.25, note: 'More tea than talent' },
  { name: 'Society Uncles', skill: 1, note: 'Bad knees, good eyes' }, { name: 'Pigeon XI', skill: 0.82, note: 'They live on this roof' },
] as const;
export interface Row { p: number; w: number; l: number; t: number; pts: number; diff: number }
export interface Cup { v: 1; level: Level; /** league matches played: 0..3 */ round: number; rows: Row[]; /** who is in the final, once the league is done */ final: [number, number] | null; /** the winner, 0 = you */ champ: number | null; /** the other match of the last round */ news: string }

export const newCup = (level: Level): Cup => ({ v: 1, level, round: 0, rows: TEAMS4.map(() => ({ p: 0, w: 0, l: 0, t: 0, pts: 0, diff: 0 })), final: null, champ: null, news: '' });
/** Best first: points, then run difference. */
export const table = (c: Cup) => c.rows.map((_, i) => i).sort((a, b) => c.rows[b].pts - c.rows[a].pts || c.rows[b].diff - c.rows[a].diff || a - b);
/** Who you play next; 0 when there is nobody left to play. */
export const rival = (c: Cup) => (c.champ !== null ? 0 : c.final ? c.final.find(i => i) ?? 0 : c.round + 1);

function enter(c: Cup, a: number, b: number, ra: number, rb: number) {
  for (const [i, x, y] of [[a, ra, rb], [b, rb, ra]]) { const r = c.rows[i]; r.p++; r.diff += x - y; if (x > y) { r.w++; r.pts += 2; } else if (x === y) { r.t++; r.pts++; } else r.l++; }
}
/** Two computer teams settle it between themselves. */
function away(c: Cup, a: number, b: number, rnd: () => number): [number, number] {
  const s = (i: number) => Math.round((13 + rnd() * 20) / TEAMS4[i].skill), x = s(a), y = s(b); c.news = `${TEAMS4[a].name} ${x}, ${TEAMS4[b].name} ${y}`; return [x, y];
}
/** My match is over. */
export function played(c: Cup, mine: number, theirs: number, rnd: () => number = Math.random) {
  const o = rival(c); if (!o) return; c.news = '';
  if (c.final) { if (mine !== theirs) c.champ = mine > theirs ? 0 : o; return; } // a tied final is played again
  enter(c, 0, o, mine, theirs); const [a, b] = [1, 2, 3].filter(i => i !== o), [x, y] = away(c, a, b, rnd); enter(c, a, b, x, y);
  if (++c.round < 3) return;
  const [p, q] = table(c); c.final = [p, q];
  if (p && q) { let r = away(c, p, q, rnd); if (r[0] === r[1]) r = [r[0] + 1, r[1]]; c.champ = r[0] > r[1] ? p : q; c.news = `Final: ${TEAMS4[p].name} ${r[0]}, ${TEAMS4[q].name} ${r[1]}`; }
}

export function loadCup(): Cup | null {
  try { const c = JSON.parse(localStorage.getItem('rs.cup') || 'null') as Cup | null; return c?.v === 1 && c.rows.length === 4 && c.round >= 0 && c.round <= 3 && ['chill', 'normal', 'pro'].includes(c.level) ? c : null; } catch { return null; }
}
export const saveCup = (c: Cup) => { try { localStorage.setItem('rs.cup', JSON.stringify(c)); } catch (e) { console.warn(e); } };
export const cupsWon = () => +(localStorage.getItem('rs.cups') || 0) || 0;
