import { describe, expect, it } from 'vitest';
import { LEAD } from '../src/sim/shot';
import { Rng } from '../src/sim/rng';
import type { Transport } from '../src/net/transport';
import { Room, type Packed } from '../src/net/room';

/** Phones joined by links with their own delay; a pair can be cut, a phone can sleep. */
class Wire {
  now = 0; q: { at: number; to: string; run: () => void }[] = []; cut = new Set<string>(); fns = new Map<string, { msg: any; join: any; leave: any }>(); last = new Map<string, number>(); rng = new Rng(5);
  constructor(readonly lag: number) {}
  open(id: string): Transport {
    const h = { msg: (_: any, __: string) => {}, join: (_: string) => {}, leave: (_: string) => {} }, self = this;
    const linked = (a: string, b: string) => !self.cut.has(a + b) && !self.cut.has(b + a);
    const t: Transport = { selfId: id, onMessage: f => { h.msg = f; }, onPeer: (j, l) => { h.join = j; h.leave = l; }, leave: () => { self.fns.delete(id); for (const o of self.fns.values()) o.leave(id); },
      send: (m, to) => { const d = JSON.stringify(m); for (const k of self.fns.keys()) if (k !== id && (!to || to === k) && linked(id, k)) { const link = id + k, at = Math.max(self.last.get(link) ?? 0, self.now + self.lag * (0.5 + self.rng.next())); self.last.set(link, at); self.q.push({ at, to: k, run: () => self.fns.get(k)?.msg(JSON.parse(d), id) }); } } };
    for (const [k, o] of this.fns) if (linked(id, k)) this.q.push({ at: this.now + this.lag, to: id, run: () => { o.join(id); h.join(k); } });
    this.fns.set(id, h); return t;
  }
  run(dt: number, asleep = new Set<string>()) { this.now += dt; const due = this.q.filter(m => m.at <= this.now && !asleep.has(m.to)); this.q = this.q.filter(m => !due.includes(m)); for (const m of due.sort((a, b) => a.at - b.at)) m.run(); }
}
interface Phone { r: Room; faces: Record<string, string>; log: string[]; rng: Rng; waitTill: number; grabErr: number; plan: { b: number; at: number; a: number; p: number } | null }
function world(n: number, lag: number, seed = 1, cut: string[] = []) {
  const w = new Wire(lag); cut.forEach(c => w.cut.add(c)); const ph: Phone[] = [];
  const add = (i: number) => { const id = 'p' + i, p: Phone = { r: null!, faces: {}, log: [], rng: new Rng(seed * 100 + i), waitTill: 0, grabErr: 0, plan: null }; p.r = new Room(w.open(id), { id, name: 'N' + i, face: 'h' + i }, { room() {}, game() {}, react() {}, myFace: () => ({ pic: 'face of ' + id }) as Packed, face: (o, _h, f) => { p.faces[o] = String(f.pic); } }, i === 0); ph.push(p); return p; };
  for (let i = 0; i < n; i++) add(i);
  const asleep = new Set<string>();
  const step = (dt = 1 / 30) => {
    w.run(dt, asleep);
    for (const p of ph) { const r = p.r; if (asleep.has(r.me.id)) continue; r.tick(dt); const m = r.match;
      if (m && m.phase === 'ready' && m.mine && !m.userBats && m.pt > 0.5) r.bowl({ type: p.rng.chance(0.4) ? 'spin' : 'fast', x: p.rng.range(-0.4, 0.5), z: p.rng.range(-7, -2), pace: p.rng.next(), curl: p.rng.range(-1, 1) });
      if (m && m.phase === 'flight' && m.mine && m.userBats && m.read && !m.swing) { if (p.plan?.b !== m.ballNo) p.plan = { b: m.ballNo, at: m.read.t - LEAD + p.rng.gauss() * 0.05, a: p.rng.range(-1.2, 1.2), p: p.rng.next() }; if (m.ft >= p.plan.at) r.shot({ kind: 'swing', angle: p.plan.a, power: p.plan.p, at: m.ft }); }
      if (m?.offer && r.caller === r.me.id && p.rng.chance(0.15)) r.call();
      if (m?.catching && m.hitT >= m.grab!.t + p.grabErr) r.tapCatch(); if (m && !m.catching) p.grabErr = p.rng.gauss() * 0.12;
      r.drive(dt, e => { if (e.k === 'out' || e.k === 'runs' || e.k === 'six' || e.k === 'four' || e.k === 'wide' || e.k === 'drop' || e.k === 'skyer' || e.k === 'call' || e.k === 'home') p.log.push(e.k + (e.k === 'runs' ? e.n : e.k === 'skyer' ? e.who : e.k === 'out' ? e.how : '')); });
    }
  };
  const until = (f: () => boolean, max: number) => { for (let t = 0; t < max; t += 1 / 30) { if (f()) return true; step(); } return f(); };
  return { w, ph, step, until, asleep, add };
}
const score = (p: Phone) => { const m = p.r.match!; return JSON.stringify([m.phase, m.runs, m.wkts, m.balls]); };

describe('a room of friends', () => {
  it('high balls go to the ones who are not bowling, and every phone agrees whether they were caught', () => {
    const who = new Set<string>(); let n = 0, out = 0;
    for (let k = 0; k < 6; k++) {
      const { ph, until } = world(6, 0.12, 200 + k); until(() => ph.every(p => p.r.players.length === 6), 20); ph[0].r.startGame('normal');
      expect(until(() => { for (const p of ph) { const m = p.r.match; if (m?.grab) expect([m.bowler, ...m.others]).toContain(m.grab.who); } return ph.every(p => p.r.match?.phase === 'over'); }, 900)).toBe(true);
      for (const p of ph) { expect(p.log).toEqual(ph[0].log); expect(p.r.fixes + p.r.jumps).toBe(0); }
      ph[0].log.forEach((e, i) => { if (e.startsWith('skyer')) { n++; who.add(e); if (ph[0].log[i + 1] === 'outcaught') out++; } });
    }
    expect(n).toBeGreaterThan(5); expect(who.size).toBeGreaterThan(2); expect(out).toBeGreaterThan(0); expect(out).toBeLessThan(n);
  });
  it('the waiting batter calls the risky runs, and every phone sees the same race', () => {
    let calls = 0, home = 0, out = 0;
    for (let k = 0; k < 8; k++) {
      const n = 2 + (k % 5), { ph, until } = world(n, [0.03, 0.12, 0.25][k % 3], 400 + k); until(() => ph.every(p => p.r.players.length === n), 20); ph[0].r.startGame('normal');
      expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true);
      for (const p of ph) { expect(p.log).toEqual(ph[0].log); expect(p.r.fixes + p.r.jumps).toBe(0); }
      for (const e of ph[0].log) { calls += +(e === 'call'); home += +(e === 'home'); out += +(e === 'outrunout'); }
    }
    expect(calls).toBeGreaterThan(8); expect(home).toBeGreaterThan(2); expect(out).toBeGreaterThan(0);
  });
  it('plays on when the runner\'s phone goes to sleep while the ball is in play', () => {
    const { ph, until, asleep } = world(4, 0.05, 500); until(() => ph.every(p => p.r.players.length === 4), 20); ph[0].r.startGame('normal');
    expect(until(() => { const m = ph[0].r.match!; return m.phase === 'live' && !!m.contact && !m.grab && ph[0].r.caller !== 'p0'; }, 300)).toBe(true);
    const m = ph[0].r.match!, b = m.ballNo; asleep.add(ph[0].r.caller); expect(until(() => m.ballNo > b || m.phase === 'break', 12)).toBe(true);
    asleep.clear(); expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); for (const p of ph) expect(score(p)).toBe(score(ph[0]));
  });
  it('does not wait for ever for a catcher whose phone went to sleep', () => {
    let tried = 0;
    for (let k = 0; k < 8 && tried < 2; k++) {
      const { ph, until, asleep } = world(6, 0.05, 300 + k); until(() => ph.every(p => p.r.players.length === 6), 20); ph[0].r.startGame('normal');
      if (!until(() => !!ph[0].r.match?.grab && ph[0].r.match.catching === false && ph[0].r.match.grab.e === undefined, 300)) continue; tried++;
      const m = ph[0].r.match!, b = m.ballNo; asleep.add(m.grab!.who); expect(until(() => m.ballNo > b || m.phase === 'break' || m.phase === 'over', 14)).toBe(true);
      asleep.clear(); expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); for (const p of ph) expect(score(p)).toBe(score(ph[0]));
    }
    expect(tried).toBeGreaterThan(0);
  });
  for (const [n, lag] of [[2, 0.03], [3, 0.12], [6, 0.06], [6, 0.3]] as const) it(`${n} phones, ${lag * 1000} ms apart, see the same match`, () => {
    const { ph, until } = world(n, lag, n); expect(until(() => ph.every(p => p.r.players.length === n), 20)).toBe(true);
    expect(until(() => ph.every(p => Object.keys(p.faces).length === n - 1), 20)).toBe(true); // every face on every phone
    for (const p of ph) for (const [o, f] of Object.entries(p.faces)) expect(f).toBe('face of ' + o);
    const t = [0, 1].map(k => ph[0].r.players.filter(p => p.team === k).length); expect(Math.abs(t[0] - t[1])).toBeLessThan(2);
    ph[0].r.startGame('normal'); expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true);
    for (const p of ph) { expect(score(p)).toBe(score(ph[0])); expect(p.log).toEqual(ph[0].log); expect(p.r.fixes + p.r.jumps).toBe(0); }
    const m = ph[0].r.match!; expect(m.balls[0]).toBeGreaterThan(2); expect(m.runs[0] + m.runs[1]).toBeGreaterThan(0);
  });
  it('gets faces and play across when two phones cannot reach each other', () => {
    const { ph, until } = world(4, 0.05, 9, ['p1p2']); expect(until(() => ph.every(p => p.r.players.length === 4 && Object.keys(p.faces).length === 3), 30)).toBe(true);
    ph[0].r.startGame('chill'); expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); for (const p of ph) expect(score(p)).toBe(score(ph[0]));
  });
  for (const who of [0, 1, 2]) it(`carries on when phone ${who} goes to sleep, and takes it back`, () => {
    const { ph, until, asleep, step } = world(4, 0.05, 20 + who); until(() => ph.every(p => p.r.players.length === 4), 20); ph[0].r.startGame('normal');
    until(() => (ph[3].r.match?.balls[0] ?? 0) >= 1, 200); asleep.add('p' + who); const up = ph.filter((_, i) => i !== who), from = ph[3].r.match!.ballNo;
    expect(until(() => up.every(p => p.r.match!.ballNo >= from + 4), 200)).toBe(true); expect(up.filter(p => p.r.isHost).length).toBe(1); expect(new Set(up.map(p => p.r.host)).size).toBe(1);
    asleep.clear(); expect(until(() => ph.every(p => p.r.players.every(x => x.on) && p.r.host === up[0].r.host), 30)).toBe(true);
    expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); for (let i = 0; i < 60; i++) step(); for (const p of ph) expect(score(p)).toBe(score(up[0]));
  });
  it('lets a latecomer watch and play the next one; a changed face reaches everybody', () => {
    const { ph, until, add } = world(2, 0.05, 40); until(() => ph.every(p => p.r.players.length === 2), 20); ph[0].r.startGame('normal'); until(() => ph[0].r.match!.balls[0] >= 2, 200);
    const late = add(2); expect(until(() => !!late.r.match && late.r.match.ballNo >= ph[0].r.match!.ballNo - 1 && late.r.match.ballNo > 1, 40)).toBe(true); expect(late.r.match!.side).toBe(-1);
    expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); expect(score(late)).toBe(score(ph[0]));
    late.r.setMe('Late', 'new'); expect(until(() => ph[0].r.player('p2')?.face === 'new' && ph[1].r.hasFace(ph[1].r.player('p2')!), 20)).toBe(true);
    ph[0].r.startGame('normal'); expect(until(() => late.r.match?.phase === 'ready' && late.r.match.side >= 0, 20)).toBe(true);
  });
  for (const who of [1, 2]) it(`a phone that reloads comes back even when everyone waits for it (${who})`, () => {
    const { ph, until, w } = world(3, 0.05, 60 + who); until(() => ph.every(p => p.r.players.length === 3), 20); const id = 'p' + who;
    ph[0].r.startGame('normal'); expect(until(() => { const m = ph[0].r.match!; return m.ballNo > 1 && m.phase === 'ready' && (m.batter === id || m.bowler === id); }, 600)).toBe(true);
    const old = ph[who]; old.r.leave(); old.r = new Room(w.open(id), { id, name: 'N' + who, face: 'h' + who }, { room() {}, game() {}, react() {}, myFace: () => ({ pic: 'face of ' + id }), face: (o, _h, f) => { old.faces[o + 'again'] = String(f.pic); } }, false);
    const n = ph[0].r.match!.ballNo; expect(until(() => ph.every(p => (p.r.match?.ballNo ?? 0) > n), 60)).toBe(true); expect(Object.keys(old.faces).filter(k => k.endsWith('again')).length).toBe(2);
    expect(until(() => ph.every(p => p.r.match?.phase === 'over'), 900)).toBe(true); for (const p of ph) expect(score(p)).toBe(score(ph[0]));
  });
  it('a cup of three: everybody gets the same table, also when the host leaves half way', () => {
    const { ph, until, asleep, step } = world(4, 0.05, 700); until(() => ph.every(p => p.r.players.length === 4), 20); ph[0].r.startGame('normal', 3); let runs = 0, host = ph[0];
    for (let k = 1; k < 8 && !host.r.cup?.over; k++) {
      if (k > 1) host.r.startGame('normal'); expect(until(() => ph.every(p => asleep.has(p.r.me.id) || p.r.match?.phase === 'ready'), 20)).toBe(true);
      if (k === 2) { until(() => host.r.match!.balls[0] > 2, 200); asleep.add('p0'); }
      expect(until(() => ph.every(p => asleep.has(p.r.me.id) || (p.r.match?.phase === 'over' && p.r.cup?.done === k)), 900)).toBe(true); host = ph.find(p => !asleep.has(p.r.me.id) && p.r.isHost)!;
      const c = host.r.cup!, m = host.r.match!; for (const p of ph) if (!asleep.has(p.r.me.id)) expect(p.r.cup).toEqual(c);
      const all = c.rows.reduce((n, p) => n + p.r, 0), wides = m.runs[0] + m.runs[1] - Object.values(m.tally).reduce((n, t) => n + t[0], 0); expect(all).toBeGreaterThan(runs); expect(wides).toBeGreaterThanOrEqual(0); runs = all;
    }
    const c = host.r.cup!; expect(c.over).toBe(true); expect(c.wins[0]).not.toBe(c.wins[1]); expect(c.rows.length).toBe(4);
    host.r.toLobby(); for (let i = 0; i < 60; i++) step(); for (const p of ph) if (!asleep.has(p.r.me.id)) { expect(p.r.cup).toBe(null); expect(p.r.game).toBe(null); }
  });
  it('has room for six', () => { const { ph, until } = world(7, 0.02, 3); until(() => false, 6); expect(ph[0].r.players.length).toBe(6); expect(ph.filter(p => p.r.full).length).toBe(1); });
});
