// The match: whose turn, what the ball is doing, fielders, runs and wickets.
// It takes two kinds of input (BowlInput, ShotInput), steps at a fixed rate and reports events for sound and picture.
// No drawing and no real clock in here, so in multiplayer every phone can run the same match from the same inputs.
import { cloneBall, DT, newBall, stepBall, v3, type Ball, type V3 } from './ball';
import { AIM, makeDelivery, paceToSpeed, readDelivery, speedGun, type BowlInput, type Read } from './delivery';
import { Rng } from './rng';
import { bestWay, LEAD, strike, suits, type Contact, type ShotInput, type Timing } from './shot';
import { BUILDINGS, CONTACT_Z, edge, PITCH, RELEASE, STUMP } from './world';

export type Mode = 'match' | 'bat' | 'bowl';
export type Level = 'chill' | 'normal' | 'pro';
export type Phase = 'ready' | 'runup' | 'flight' | 'live' | 'dead' | 'break' | 'over';

export const RUNUP = 1.35, OVERS = 2, WICKETS = 3, RUN_TIME = 2.5;
/** a run somebody called for: heads down, faster than the easy ones; no calls before CALL_FROM seconds after the hit */
export const SPRINT = 1.75, CALL_FROM = 0.45;
/** throws at the stumps: a lob, because nobody expected them to run; how much it varies; how often it misses */
const LOB = 0.6, JITTER = 0.25, WILD = 0.12;
export const LEVELS: Record<Level, { bat: Timing; speed: [number, number]; aiSd: number; catch: number; /** tap-to-catch: how far off a tap may be, seconds */ grab: number }> = {
  chill: { bat: { window: 0.2, perfect: 0.05, zone: 0.7 }, speed: [12, 15], aiSd: 0.085, catch: 0.6, grab: 0.21 },
  normal: { bat: { window: 0.15, perfect: 0.034, zone: 0.5 }, speed: [14, 19], aiSd: 0.066, catch: 0.78, grab: 0.155 },
  pro: { bat: { window: 0.11, perfect: 0.023, zone: 0.4 }, speed: [17, 23], aiSd: 0.05, catch: 0.88, grab: 0.11 },
};
const AI_BAT: Timing = { window: 0.15, perfect: 0.03, zone: 0.5 };

export interface Fielder { x: number; z: number; hx: number; hz: number; speed: number; reach: number;
  act: 'wait' | 'chase' | 'pick' | 'throw' | 'fall' | 'catch'; actT: number; tx: number; tz: number }
export type Ev =
  | { k: 'runup' } | { k: 'release'; gun: number; d: BowlInput }
  | { k: 'bounce'; p: V3; speed: number } | { k: 'wall'; p: V3; speed: number } | { k: 'building'; p: V3; n: V3; i: number; speed: number }
  | { k: 'swing'; block: boolean } | { k: 'timing'; err: number; window: number; perfect: number; reach: boolean; /** how well the direction suited the ball, 0.4..1 */ fit: number }
  | { k: 'hit'; c: Contact; p: V3; block: boolean } | { k: 'miss' }
  | { k: 'skyer'; f: number; who: string } | { k: 'grab'; err: number; window: number; perfect: number }
  | { k: 'four' } | { k: 'six'; dist: number } | { k: 'wide' } | { k: 'pickup'; f: number } | { k: 'drop'; f: number }
  | { k: 'call' } | { k: 'throw' } | { k: 'wild' } | { k: 'home' }
  | { k: 'out'; how: 'bowled' | 'caught' | 'runout'; f: number } | { k: 'runs'; n: number } | { k: 'next' }
  | { k: 'break' } | { k: 'end' };

const FIELDS: [number, number][][] = [
  [[13, -13], [-13, -11], [-7, -33], [16, 3]],
  [[15, -9], [-15, -14], [8, -34], [-12, 7]],
  [[11, -20], [-17, -5], [-6, -32], [13, 6]],
  [[17, -16], [-11, -21], [3, -36], [-15, 3]],
];
/** index 0 is the keeper, 1 the bowler, 2.. the others */
export const KEEPER = 0, BOWLER = 1;

/** Who sits where in a match between friends: two teams of player ids, and who this phone belongs to. An empty team is played by the computer. */
export interface Seats { teams: [string[], string[]]; me: string }
/** Everybody gets a go: batter and bowler change after this many balls. */
export const TURN = 2;
const BREAK = 7;
/** What each player did, by id: runs, wickets, catches. */
export type Tally = Record<string, [number, number, number]>;
/** The state between two balls: enough to put a phone that fell behind back in step. */
export interface Save { n: number; phase: Phase; innings: number; runs: number[]; wkts: number[]; balls: number[]; log: string[]; rng: number; last: BowlInput[]; field: number[][]; tally: Tally }

/** A high ball somebody has to catch by tapping. `e`: how far off the tap was (null: no tap, 'ai': the computer catches for them), undefined while we wait for it. */
export interface Grab { f: number; who: string; /** the right moment to tap, on the clock of `hitT` */ t: number; from: number; window: number; e?: number | null | 'ai'; caught?: boolean }
/** the hands go up a little before the ball lands in them */
const REACH_UP = 0.22, SKY = 0.95;

interface Plan { f: number; t: number; p: V3; air: boolean }

export class Match {
  phase: Phase = 'ready';
  pt = 0;                   // time in this phase
  innings = 0;
  runs = [0, 0]; wkts = [0, 0]; balls = [0, 0];
  tally: Tally = {};
  log: string[] = [];       // this over, e.g. ['1', '4', 'W']
  ball: Ball = newBall(v3(RELEASE.x, 1, RELEASE.z), v3());
  fielders: Fielder[] = [];
  delivery: BowlInput | null = null;
  read: Read | null = null;
  /** seconds since the ball left the hand */
  ft = 0;
  swing: { t0: number; tHit: number; input: ShotInput; hit: boolean; done: boolean; p: V3 } | null = null;
  contact: Contact | null = null;
  hitT = 0;
  batterX = -0.55;
  /** runs run this ball so far (whole) and how far into the next one (0..1) */
  ran = 0; running = 0;
  striker = 0;
  holder = -1; holdT = 0;
  thrown: { from: V3; to: V3; t: number; dur: number; /** at the stumps, not to the keeper */ stumps?: boolean; wild?: boolean } | null = null;
  bowled = false;
  result = '';
  events: Ev[] = [];
  /** counts balls bowled (wides too) and steps since this one began: together they name a moment that is the same on every phone */
  ballNo = 0; tick = 0;
  /** is a person batting this ball? (between friends: told by the batter's phone) */
  private human = true;
  /** between friends: who bats, who bowls and who waits, fixed when the ball begins */
  batter = ''; bowler = ''; waiting: string[] = []; others: string[] = [];
  grab: Grab | null = null;
  /** a risky extra run: called for, and under way */
  called = false; sprint = false; private asked = false;
  /** run out: the batters stay where the stumps caught them */
  stranded = false;
  private facer = 0;
  private rng: Rng;
  private plan: Plan | null = null;
  private aiShot: ShotInput | null = null;
  private deadFor = 2;
  private commit = 0;       // runs the batters have set off for
  private last: BowlInput[] = [];

  constructor(readonly mode: Mode, readonly level: Level, seed: number, readonly seats: Seats | null = null, /** the computer team's timing errors, times this */ readonly skill = 1) {
    this.rng = new Rng(seed);
    this.setField(); this.seat();
  }
  /** which team this phone's player is in; -1 = just watching */
  get side() { const s = this.seats; return !s ? 0 : s.teams[0].includes(s.me) ? 0 : s.teams[1].includes(s.me) ? 1 : -1; }
  /** is it this phone's player who bats or bowls this ball? */
  get mine() { return !this.seats || this.seats.me === (this.userBats ? this.batter : this.bowler); }
  private get humanBat() { return this.seats ? this.human : this.userBats; }
  private seat() {
    if (!this.seats) return; const i = this.innings, bat = this.seats.teams[i], bowl = this.seats.teams[1 - i], t = Math.floor(this.balls[i] / TURN);
    const n = bat.length, k = bowl.length, a = n ? t % n : 0, b = k ? (t + (n === k ? Math.floor(t / n) : 0)) % k : 0; // equal teams: a new opponent every round
    this.batter = bat[a] ?? ''; this.waiting = bat.map((_, j) => bat[(a + j) % n]).slice(1); this.bowler = bowl[b] ?? ''; this.others = bowl.filter((_, j) => j !== b);
  }
  /** What this phone's player sees as their own side batting. */
  get userBats() { if (this.seats) return this.side < 0 || this.side === this.innings; return this.mode === 'bat' || (this.mode === 'match' && this.innings === 0); }
  get target() { return this.innings === 1 ? this.runs[0] + 1 : 0; }
  get lv() { return LEVELS[this.level]; }
  private emit(e: Ev) { this.events.push(e); }

  private setField() {
    const spots: [number, number][] = [[0.35, 6.2], [RELEASE.x, -PITCH - 5.5], ...this.rng.pick(FIELDS)];
    this.fielders = spots.map(([x, z], i) => {
      const j = i > 1 ? this.rng.range(-1.5, 1.5) : 0;
      return { x: x + j, z: z + j, hx: x + j, hz: z + j, speed: i === KEEPER ? 4.5 : this.rng.range(5, 6.2), reach: i === KEEPER ? 1.25 : 0.85, act: 'wait', actT: 0, tx: x, tz: z };
    });
  }

  // ---------------------------------------------------------------- inputs
  bowl(d: BowlInput, human = true): boolean {
    if (this.phase !== 'ready') return false;
    const c = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
    this.delivery = { type: d.type === 'spin' ? 'spin' : 'fast', x: c(d.x, -AIM.x - 0.4, AIM.x + 0.4), z: c(d.z, AIM.far, AIM.near), pace: c(d.pace, 0, 1), curl: c(d.curl, -1, 1) };
    this.human = human; this.go('runup'); this.emit({ k: 'runup' });
    return true;
  }
  shot(s: ShotInput): boolean {
    if (this.phase !== 'flight' || this.swing || !this.read) return false;
    const r = this.read, tm = this.humanBat ? this.lv.bat : AI_BAT;
    const window = s.kind === 'block' ? tm.window * 1.4 : tm.window;
    const err = s.at + LEAD - r.t, reach = Math.abs(r.x + 0.05) < 1.35 && r.y < 2.1;
    const tHit = Math.max(r.t, this.ft + 0.035);
    const hit = reach && Math.abs(err) <= window && tHit < r.tStumps - 0.01;
    this.swing = { t0: this.ft, tHit: hit ? tHit : Math.max(this.ft + 0.05, s.at + LEAD), input: s, hit, done: false,
      p: v3(Math.max(-0.9, Math.min(1.1, r.x)), Math.max(0.2, Math.min(1.7, r.y)), CONTACT_Z) };
    this.emit({ k: 'swing', block: s.kind === 'block' });
    this.emit({ k: 'timing', err, window, perfect: tm.perfect, reach, fit: s.kind === 'block' ? 1 : suits(s.angle, r, tm.zone) });
    return true;
  }

  /** Is this phone's player the one who has to tap now? */
  get catching() { const g = this.grab; return !!g && g.e === undefined && this.phase === 'live' && (!this.seats || g.who === this.seats.me); }
  /** The ball is in the hands and we don't know yet whether they closed: time stands still. */
  get held() { const g = this.grab, p = this.plan; return !!g && g.e === undefined && this.phase === 'live' && !!p && this.hitT + DT >= p.t; }
  /** My tap. Taps right after the hit are fingers still busy with something else. */
  tapCatch(): boolean { const g = this.grab; if (!g || !this.catching || this.hitT - g.from < 0.3) return false; this.setGrab(this.hitT - g.t); return true; }
  setGrab(e: number | null | 'ai') {
    const g = this.grab; if (!g || g.e !== undefined) return; g.e = e === 'ai' || (typeof e === 'number' && Number.isFinite(e)) ? e : null;
    if (typeof g.e === 'number') this.emit({ k: 'grab', err: g.e, window: g.window, perfect: g.window * 0.3 });
  }

  /** When could a throw reach the stumps? (on the clock of `hitT`; -1: no idea) */
  private get back() {
    const p = this.plan, far = (x: number, z: number) => 0.35 + 0.25 + LOB + Math.hypot(x, z) / 24; if (this.thrown) return -1;
    if (this.holder >= 0) { const f = this.fielders[this.holder]; return f.act === 'pick' && this.holdT <= 0.35 ? this.hitT - this.holdT + far(f.x, f.z) : -1; }
    return p && !p.air ? p.t + far(p.p.x, p.p.z) : -1;
  }
  /** Time to spare if one more run is called now; NaN when it can't be (or when they take it anyway). */
  get spare() {
    if (this.phase !== 'live' || !this.contact || this.called || this.sprint || this.hitT < CALL_FROM || this.ran + (this.running > 0 ? 1 : 0) >= 3) return NaN;
    const b = this.back, from = this.hitT + (this.running > 0 ? (1 - this.running) * RUN_TIME : 0); if (b < 0 || this.canRun(this.ran + 1, from)) return NaN;
    return b - from - SPRINT;
  }
  /** Is a run on offer? 'good' is likely, 'risky' is a gamble. */
  get offer(): '' | 'good' | 'risky' { const s = this.spare; return s >= 0.1 ? 'good' : s >= -0.2 ? 'risky' : ''; }
  call(): boolean { if (!this.offer) return false; this.called = true; this.emit({ k: 'call' }); return true; }

  // ---------------------------------------------------------------- the clock
  step() {
    if (this.catching && this.hitT > this.grab!.t + this.grab!.window) this.setGrab(null);
    if (this.held) return;
    this.pt += DT; this.tick++;
    for (const f of this.fielders) f.actT += DT;
    switch (this.phase) {
      case 'ready':
        if (!this.seats && this.userBats && this.pt > 1.1) this.bowl(this.aiBowl());
        break;
      case 'runup': {
        const f = this.fielders[BOWLER], k = Math.min(1, this.pt / RUNUP);
        f.z = f.hz + (RELEASE.z - 0.5 - f.hz) * (0.25 * k + 0.75 * k * k);
        if (this.pt >= RUNUP) this.release();
        break;
      }
      case 'flight': this.flight(); break;
      case 'live': this.live(); break;
      case 'dead':
        if (!this.thrown && this.holder < 0) this.free();
        this.moveFielders(); this.throwing();
        if (this.running > 0 && !this.stranded) this.runOn();
        if (this.pt > this.deadFor) this.nextBall();
        break;
      case 'break': if (this.seats && this.pt > BREAK) this.resume(); break;
    }
  }
  private go(p: Phase) { this.phase = p; this.pt = 0; }

  private release() {
    const d = this.delivery!, lv = this.lv;
    let speed = paceToSpeed(d);
    if (this.humanBat) speed = d.type === 'fast' ? lv.speed[0] + (lv.speed[1] - lv.speed[0]) * d.pace : lv.speed[0] * (0.82 + 0.12 * d.pace);
    this.ball = makeDelivery(d, speed);
    this.read = readDelivery(this.ball);
    this.ft = 0; this.swing = null; this.contact = null; this.bowled = false;
    this.aiShot = this.humanBat ? null : this.aiBat();
    this.last.push(d); if (this.last.length > 3) this.last.shift();
    this.go('flight'); this.emit({ k: 'release', gun: speedGun(speed), d });
  }

  private flight() {
    const b = this.ball, r = this.read!, z0 = b.p.z;
    this.ft += DT;
    if (this.aiShot && this.ft >= this.aiShot.at + 0.1) { const s = this.aiShot; this.aiShot = null; this.shot(s); }
    // the batter shuffles across to the ball on their own: the player only has to think about the shot
    if (this.ft > r.t * 0.35) {
      const want = Math.max(-1.35, Math.min(0.5, r.x - 0.62));
      this.batterX += Math.max(-3.2 * DT, Math.min(3.2 * DT, want - this.batterX));
    }
    const sw = this.swing;
    if (sw && !sw.done && this.ft >= sw.tHit) {
      sw.done = true;
      if (sw.hit) return this.strikeBall(sw.input);
      this.emit({ k: 'miss' });
    }
    this.touch(stepBall(b));
    if (z0 < 0 && b.p.z >= 0) {
      if (Math.abs(b.p.x) < STUMP.half + 0.06 && b.p.y < STUMP.h + 0.04) {
        this.bowled = true;
        b.v.z *= 0.45; b.v.x += this.rng.range(-1.5, 1.5); b.v.y = Math.abs(b.v.y) * 0.5 + 1; b.swing = 0;
        return this.out('bowled', BOWLER);
      }
      if (Math.abs(b.p.x) > 1.0 && !this.contact) {
        this.score(1, 'wd', false); this.emit({ k: 'wide' });
        return this.dead(1.6);
      }
      this.hitT = 0; this.go('live'); this.makePlan();
    }
  }

  private strikeBall(s: ShotInput) {
    const b = this.ball, r = this.read!, tm = this.humanBat ? this.lv.bat : AI_BAT;
    const window = s.kind === 'block' ? tm.window * 1.4 : tm.window;
    const c = strike(s, s.at + LEAD - r.t, { ...tm, window }, r, this.rng);
    this.contact = c;
    b.p.y = Math.max(b.p.y, 0.12);
    this.ball = newBall(b.p, c.v, c.w);
    this.emit({ k: 'hit', c, p: { ...b.p }, block: s.kind === 'block' });
    this.hitT = 0; this.ran = 0; this.running = 0; this.commit = 0; this.called = this.sprint = this.asked = false; this.facer = this.striker;
    this.go('live'); this.makePlan();
  }

  // ---------------------------------------------------------------- ball in play
  private touch(t: ReturnType<typeof stepBall>) {
    if (!t) return;
    const p = { ...this.ball.p };
    if (t.k === 'bounce') this.emit({ k: 'bounce', p, speed: t.speed });
    else if (t.k === 'wall') this.emit({ k: 'wall', p, speed: t.speed });
    else if (t.k === 'building') this.emit({ k: 'building', p, n: t.n, i: t.i, speed: t.speed });
  }
  private free() { this.touch(stepBall(this.ball)); }

  private live() {
    this.hitT += DT;
    if (this.holder < 0) {
      const t = stepBall(this.ball);
      this.touch(t);
      if (t?.k === 'wall' || t?.k === 'over') {
        this.plan = null;
        this.running = 0; this.ran = 0; if (this.contact) this.striker = this.facer; // back to your ends
        for (const f of this.fielders) if (f.act === 'chase') f.act = 'wait';
        if (t.k === 'over' && this.ball.bounces === 0 && this.contact) {
          this.score(6, '6'); this.emit({ k: 'six', dist: Math.round(this.landing()) });
          return this.dead(3.4);
        }
        this.score(4, '4', true); this.emit({ k: 'four' });
        return this.dead(2.4);
      }
    }
    this.moveFielders(); this.throwing(); if (this.phase !== 'live') return; // run out
    const p = this.plan;
    if (p && this.holder < 0 && this.hitT >= p.t) this.field(p);
    // running between the wickets: go again only when there is time, so nobody is ever run out
    if (this.contact) {
      if (!this.humanBat && !this.asked && this.running === 0 && this.offer) { this.asked = true; if (this.rng.chance(this.offer === 'good' ? 0.4 : 0.2)) this.call(); }
      if (this.called && this.running === 0) { this.called = false; this.sprint = true; this.running = 1e-6; }
      if (this.running === 0 && this.canRun(this.ran + 1)) { this.commit = this.ran + 1; this.running = 1e-6; }
      this.runOn();
    }
    if ((this.holder >= 0 && !this.thrown && this.holdT > 0.45) || this.hitT > 14) {
      if (this.running === 0 || this.hitT > 14) this.settle();
    }
  }
  private runOn() {
    if (this.running <= 0) return;
    this.running += DT / (this.sprint ? SPRINT : RUN_TIME);
    if (this.running >= 1) { this.running = 0; this.ran++; this.striker ^= 1; if (this.sprint) { this.sprint = false; this.emit({ k: 'home' }); } }
  }
  private canRun(n: number, at = this.hitT) {
    if (this.holder >= 0 || n > 3) return false;
    const p = this.plan, back = p ? p.t + 0.75 + Math.hypot(p.p.x, p.p.z + PITCH / 2) / 24 : 9;
    return at + RUN_TIME <= back + 0.15 && this.hitT > 0.25;
  }
  private settle() {
    if (this.contact) { this.score(this.ran, this.ran ? String(this.ran) : '•'); this.emit({ k: 'runs', n: this.ran }); }
    else { this.score(0, '•'); this.emit({ k: 'runs', n: 0 }); }
    this.dead(1.3);
  }

  /** Which fielder gets there first? Play the ball forward and see who can meet it. */
  private makePlan(slow = -1) {
    const b = cloneBall(this.ball);
    this.plan = null;
    const fs = this.fielders;
    for (let t = 0; t < 9; t += DT) {
      const e = stepBall(b);
      if (e?.k === 'wall' || e?.k === 'over') break;
      if (b.p.y > 2.35) continue;
      for (let i = 0; i < fs.length; i++) {
        const f = fs[i], wait = i === slow ? 1.1 : i === KEEPER ? 0.05 : i === BOWLER ? 0.55 : 0.3;
        // nobody plucks a fresh thunderbolt out of the air at point blank
        if (i !== KEEPER && t < 0.35) continue;
        const d = Math.hypot(b.p.x - f.x, b.p.z - f.z) - f.reach;
        if (d <= f.speed * Math.max(0, t - wait)) {
          this.plan = { f: i, t: this.hitT + t, p: { ...b.p }, air: b.bounces === 0 };
          break;
        }
      }
      if (this.plan) break;
    }
    const p = this.plan as Plan | null; if (p) this.sky(p);
    fs.forEach((f, i) => {
      if (f.act === 'fall' && i === slow) return;
      if (p && i === p.f) { f.act = 'chase'; f.tx = p.p.x; f.tz = p.p.z; }
      else if (!p && i !== KEEPER && this.contact) {
        // nobody can stop it: the nearest one still chases, with hope in their heart
        const d = Math.hypot(b.p.x - f.x, b.p.z - f.z);
        if (fs.every((g, j) => j === KEEPER || Math.hypot(b.p.x - g.x, b.p.z - g.z) >= d - 1e-6)) { f.act = 'chase'; f.tx = b.p.x; f.tz = b.p.z; }
      }
    });
  }
  /** Who gets to catch this one: whoever isn't bowling, in turns. Quick ones and the keeper's are left to the computer. */
  private sky(p: Plan) {
    if (!p.air || !this.contact || p.f === KEEPER || p.t - this.hitT < SKY || (!this.seats && this.userBats)) return;
    const o = this.others, who = !this.seats ? 'you' : p.f === BOWLER || !o.length ? this.bowler : o[this.ballNo % o.length]; if (!who) return;
    const sp = Math.hypot(this.contact.v.x, this.contact.v.y, this.contact.v.z);
    this.grab = { f: p.f, who, t: p.t - REACH_UP, from: this.hitT, window: this.lv.grab * Math.max(0.8, 1 - Math.max(0, sp - 16) * 0.02) };
    this.emit({ k: 'skyer', f: p.f, who });
  }
  private moveFielders() {
    this.fielders.forEach((f, i) => {
      if (f.act === 'fall' && f.actT > 1) { f.act = 'wait'; if (this.plan?.f === i) f.act = 'chase'; }
      if (f.act !== 'chase') return;
      const wait = i === KEEPER ? 0.05 : i === BOWLER ? 0.55 : 0.3;
      if (this.phase === 'live' && this.hitT < wait) return;
      const dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz), stop = this.plan ? f.reach * 0.45 : 1.2;
      if (d > stop) { const s = Math.min(f.speed * 1.08 * DT, d - stop); f.x += (dx / d) * s; f.z += (dz / d) * s; }
      const e = edge(f.x, f.z); // stay on the roof, please
      if (e.d > -0.5) { f.x -= e.nx * (e.d + 0.5); f.z -= e.nz * (e.d + 0.5); }
    });
  }
  private field(p: Plan) {
    const f = this.fielders[p.f], b = this.ball;
    this.plan = null; f.actT = 0;
    const sp = Math.hypot(b.v.x, b.v.y, b.v.z);
    if (p.air && this.contact) {
      const ease = this.lv.catch - Math.max(0, sp - 16) * 0.025 + (p.t > 2 ? 0.08 : 0) - (this.contact.edge ? 0.2 : 0);
      const g = this.grab, e = g?.e, got = !g || typeof e !== 'number' && e !== null ? this.rng.chance(this.humanBat ? ease : 0.8) : e !== null && Math.abs(e) <= g.window;
      if (g) g.caught = got;
      if (got) {
        f.act = 'catch'; this.holder = p.f; this.holdT = 0;
        return this.out('caught', p.f);
      }
      f.act = 'fall'; this.emit({ k: 'drop', f: p.f });
      b.v = v3(b.v.x * 0.15 + this.rng.range(-2, 2), 3 + this.rng.next() * 2, b.v.z * 0.15 + this.rng.range(-2, 2));
      b.bounces = 1; b.rolling = false;
      return this.makePlan(p.f);
    }
    if (this.contact && p.f !== KEEPER && sp > 9 && this.rng.chance(0.09)) {
      // through the legs!
      f.act = 'fall'; this.emit({ k: 'drop', f: p.f });
      b.v.x *= 0.6; b.v.z *= 0.6;
      return this.makePlan(p.f);
    }
    f.act = 'pick'; this.holder = p.f; this.holdT = 0; b.v = v3();
    this.emit({ k: 'pickup', f: p.f });
  }
  private throwing() {
    const b = this.ball;
    if (this.thrown) {
      const th = this.thrown;
      th.t += DT;
      const k = Math.min(1, th.t / th.dur);
      b.p = v3(th.from.x + (th.to.x - th.from.x) * k, th.from.y + (th.to.y - th.from.y) * k + Math.sin(k * Math.PI) * th.dur * 1.6, th.from.z + (th.to.z - th.from.z) * k);
      if (k >= 1) {
        if (th.stumps) {
          if (!th.wild && this.sprint && this.running > 0) return this.runOut();
          const to = this.fielders[KEEPER]; this.thrown = { from: th.to, to: v3(to.x, 1.0, to.z), t: 0, dur: 0.28 }; return;
        }
        this.thrown = null; this.holdT = 1;
      }
      return;
    }
    if (this.holder < 0) return;
    const f = this.fielders[this.holder], was = this.holdT;
    this.holdT += DT;
    b.p = v3(f.x, f.act === 'catch' ? 1.7 : 1.0, f.z); b.v = v3();
    if (was <= 0.35 && this.holdT > 0.35 && f.act === 'pick') {
      const to = this.fielders[KEEPER], d = Math.hypot(to.x - f.x, to.z - f.z);
      if (this.called || this.sprint) { // a race: straight at the stumps
        const wild = this.rng.chance(WILD), off = this.rng.range(-JITTER, JITTER); f.act = 'throw'; f.actT = 0; to.act = 'wait';
        this.thrown = { from: v3(f.x, 1.7, f.z), to: v3(wild ? 0.7 : 0, wild ? 1.1 : 0.45, 0), t: 0, dur: Math.max(0.12, 0.25 + LOB + Math.hypot(f.x, f.z) / 24 + off), stumps: true, wild };
        this.holder = KEEPER; this.holdT = 0; this.emit({ k: 'throw' }); if (wild) this.emit({ k: 'wild' }); return;
      }
      if (this.holder === KEEPER) return;
      f.act = 'throw'; f.actT = 0; to.act = 'wait';
      this.thrown = { from: v3(f.x, 1.7, f.z), to: v3(to.x, 1.0, to.z), t: 0, dur: 0.25 + d / 24 };
      this.holder = KEEPER; this.holdT = 0;
    }
  }
  /** How far a six would carry on open ground. */
  private landing() {
    const b = cloneBall(this.ball);
    while (b.p.y > 0 && b.t < 9) {
      const s = Math.hypot(b.v.x, b.v.y, b.v.z);
      b.v.x -= 0.0095 * s * b.v.x * DT; b.v.z -= 0.0095 * s * b.v.z * DT; b.v.y -= (9.81 + 0.0095 * s * b.v.y) * DT;
      b.p.x += b.v.x * DT; b.p.y += b.v.y * DT; b.p.z += b.v.z * DT; b.t += DT;
    }
    return Math.hypot(b.p.x, b.p.z);
  }

  // ---------------------------------------------------------------- score
  private credit(id: string, k: 0 | 1 | 2, n: number) { if (id && n) (this.tally[id] ??= [0, 0, 0])[k] += n; }
  private score(n: number, mark: string, legal = true) {
    if (legal) this.credit(this.batter, 0, n);
    this.runs[this.innings] += n;
    if (legal) this.balls[this.innings]++;
    this.log.push(mark);
  }
  private out(how: 'bowled' | 'caught' | 'runout', f: number) {
    this.wkts[this.innings]++; this.balls[this.innings]++; if (how !== 'runout') this.credit(this.bowler, 1, 1); if (how === 'caught' && this.grab?.caught) this.credit(this.grab.who, 2, 1);
    this.running = 0; this.ran = 0; if (this.contact) this.striker = this.facer;
    this.log.push('W'); this.emit({ k: 'out', how, f });
    this.dead(2.9);
  }
  /** The runs already finished count; the one they were on doesn't. */
  private runOut() {
    const { running, striker } = this; this.runs[this.innings] += this.ran; this.credit(this.batter, 0, this.ran); this.thrown = null; this.holder = -1; this.ball.v = v3(this.rng.range(-1, 1), 2, 3); this.ball.rolling = false;
    this.out('runout', KEEPER); this.running = running; this.striker = striker; this.stranded = true; this.called = this.sprint = false;
  }
  private dead(wait: number) { this.deadFor = wait; this.go('dead'); }

  private nextBall() {
    const i = this.innings, done = this.mode === 'match' && (this.wkts[i] >= WICKETS || this.balls[i] >= OVERS * 6 || (i === 1 && this.runs[1] >= this.target));
    if (done && i === 1) {
      this.judge(); this.ballNo++; this.tick = 0;
      this.go('over'); this.emit({ k: 'end' });
      return;
    }
    const legal = this.balls[i], newOver = legal > 0 && legal % 6 === 0 && this.log.filter(m => m !== 'wd').length >= 6;
    if (newOver || done) { this.log = []; this.setField(); }
    if (done) {
      this.go('break'); this.emit({ k: 'break' });
      return;
    }
    this.reset();
  }
  private judge() { const s = this.side === 1 ? 1 : 0, a = this.runs[s], b = this.runs[1 - s]; this.result = a > b ? 'win' : a === b ? 'tie' : 'lose'; }
  /** Start the second innings (after the break screen). */
  resume() {
    if (this.phase !== 'break') return;
    this.innings = 1; this.striker = 0; this.last = [];
    this.setField(); this.reset();
  }
  private reset() {
    for (const f of this.fielders) { f.x = f.hx; f.z = f.hz; f.act = 'wait'; f.actT = 0; }
    this.ball = newBall(v3(RELEASE.x, 1, RELEASE.z), v3());
    this.swing = null; this.contact = null; this.delivery = null; this.read = null; this.plan = null; this.grab = null; this.called = this.sprint = this.stranded = false;
    this.holder = -1; this.thrown = null; this.bowled = false; this.ran = 0; this.running = 0; this.batterX = -0.55; this.ft = 0;
    this.ballNo++; this.tick = 0; if (this.seats) this.striker = 0; this.seat();
    this.go('ready'); this.emit({ k: 'next' });
  }

  // ---------------------------------------------------------------- keeping phones in step
  save(): Save {
    return { n: this.ballNo, phase: this.phase === 'over' ? 'over' : 'ready', innings: this.innings, runs: [...this.runs], wkts: [...this.wkts], balls: [...this.balls], log: [...this.log], rng: this.rng.s, last: this.last.map(d => ({ ...d })), tally: structuredClone(this.tally),
      field: this.fielders.map(f => [f.hx, f.hz, f.speed, f.reach].map(v => Math.round(v * 1e4) / 1e4)) };
  }
  /** Take over the score and the dice; with `jump`, go to the start of that ball as well. */
  load(s: Save, jump: boolean) {
    this.innings = s.innings; this.runs = [...s.runs]; this.wkts = [...s.wkts]; this.balls = [...s.balls]; this.log = [...s.log]; this.rng.s = s.rng; this.last = s.last.map(d => ({ ...d })); this.tally = structuredClone(s.tally ?? {});
    this.fielders.forEach((f, i) => { [f.hx, f.hz, f.speed, f.reach] = s.field[i]; });
    if (!jump) return;
    if (s.phase === 'over') { this.judge(); this.ballNo = s.n; this.tick = 0; this.go('over'); this.emit({ k: 'end' }); return; }
    this.ballNo = s.n - 1; this.reset();
  }

  // ---------------------------------------------------------------- computer players
  aiBowl(): BowlInput {
    const r = this.rng, hard = this.level === 'pro' ? 1 : this.level === 'normal' ? 0.6 : 0.25;
    const spin = r.chance(0.35), kind = r.next();
    // mostly good length, sometimes a toe-crusher or a short one
    const z = kind < 0.14 ? r.range(-2.6, -1.9) : kind < 0.36 ? r.range(-4.6, -3.2) : kind < 0.82 ? r.range(-6.4, -4.2) : r.range(-9.5, -8);
    const curl = r.range(-1, 1) * (0.35 + 0.65 * hard);
    // aim so that it finishes near the stumps, not where it bounces
    const x = r.gauss() * 0.24 + 0.05 - curl * (spin ? 0.4 : 0.22);
    return { type: spin ? 'spin' : 'fast', x: Math.max(-0.8, Math.min(0.9, x)), z, pace: r.chance(0.15) ? 0 : r.next(), curl };
  }
  /** The computer batter: good at reading the same ball twice, bad at surprises. */
  private aiBat(): ShotInput {
    const r = this.rng, rd = this.read!, d = this.delivery!, prev = this.last[this.last.length - 1];
    let sd = this.lv.aiSd * this.skill;
    sd *= 1 + 0.45 * Math.abs(d.curl) + (d.type === 'fast' ? 0.45 * Math.max(0, d.pace - 0.5) : 0);
    if (rd.bounceZ > -3 && rd.bounceZ < -1.65) sd *= 1.35;        // yorker
    else if (rd.bounceZ < -4.8 && rd.bounceZ > -7.2) sd *= 1.15;  // good length
    if (prev) {
      const change = Math.min(1, Math.abs(d.pace - prev.pace) * 0.8 + Math.abs(d.z - prev.z) / 8 + Math.abs(d.curl - prev.curl) * 0.35 + (d.type !== prev.type ? 0.4 : 0));
      sd *= 0.7 + 0.65 * change;
    }
    const need = this.innings === 1 ? (this.target - this.runs[1]) / Math.max(1, OVERS * 6 - this.balls[1]) : 1.2;
    const at = rd.t - LEAD + r.gauss() * sd;
    if (Math.abs(rd.x) > 1.05) return { kind: 'swing', angle: 0, power: 0, at: 99 }; // leaves the wide one
    const dead = rd.bounceZ > -3 && rd.bounceZ < -1.65 && r.chance(0.45);
    if (dead) return { kind: 'block', angle: 0, power: 0, at };
    const angle = bestWay(rd) + r.gauss() * 0.55;
    const big = r.chance(Math.min(0.75, 0.18 + 0.22 * need));
    return { kind: 'swing', angle, power: big ? r.range(0.7, 1) : r.range(0.2, 0.52), at: Math.max(0.12, at) };
  }
}
export { BUILDINGS };
