// A room of up to six phones, no server. One phone is the host: it keeps the list of players and starts matches.
// If it goes away the next player's phone takes over by itself.
//
// Every phone runs the whole match. For each ball one phone leads: the batter's, so a swipe is never late. It says
// "I have reached step t of ball b, and these inputs happened"; the others follow a moment behind and never run ahead of it.
// At every new ball the host sends the score and the dice, so a phone that slipped or came back is put right.
import { DT } from '../sim/ball';
import type { BowlInput } from '../sim/delivery';
import { CALL_FROM, Match, type Ev, type Level, type Save } from '../sim/match';
import type { ShotInput } from '../sim/shot';
import type { PeerId, Transport } from './transport';

export const MAX = 6, TEAM = 3;
export interface Player { id: string; name: string; /** fingerprint of their face, '' = none */ face: string; team: 0 | 1; on: boolean }
export interface Game { id: number; seed: number; level: Level; teams: [string[], string[]] }
/** Several matches between the same two teams. */
export interface Series { of: number; done: number; wins: [number, number]; /** the last match counted */ last: number; over: boolean; rows: { id: string; name: string; team: 0 | 1; r: number; w: number; c: number }[] }
export const points = (p: { r: number; w: number; c: number }) => p.r + 10 * p.w + 5 * p.c;
/** A face as it travels: see pack() in face.ts. */
export type Packed = Record<string, unknown>;
type Op = { t: number; bowl?: BowlInput; ai?: boolean; human?: boolean; shot?: ShotInput };
interface Clock { g: number; b: number; t: number; free: boolean; ops: Op[] }

export interface Me { id: string; name: string; face: string }
export interface Hooks {
  /** the list of players, or who is the host, changed */
  room(): void;
  /** a match begins (or we joined one that is running); null: back to the lobby */
  game(g: Game | null): void;
  react(id: string, n: number): void;
  /** my own face, ready to send */
  myFace(): Packed | null;
  /** a friend's face arrived; `hash` is what the list calls it */
  face(id: string, hash: string, f: Packed): void;
}
/** how far the others stay behind the leading phone: enough to hide a slow link, next to nothing on the same Wi-Fi */
const SILENT = 5, SLOW = 25;

export class Room {
  players: Player[] = []; host = ''; term = 0; game: Game | null = null; cup: Series | null = null; match: Match | null = null;
  /** seconds since this phone opened the room */
  time = 0;
  /** names left out of the hash check in tests */
  private peer = new Map<string, PeerId>(); private who = new Map<PeerId, string>(); private seen = new Map<string, number>(); private links = new Map<string, string[]>();
  private clocks = new Map<string, Clock>(); private ops: Op[] = []; private done = 0; private bowls = new Map<number, BowlInput>(); private pend: { b: number; d: BowlInput } | null = null; private start: Save | null = null; private snap: Save | null = null;
  /** while the ball is in play the runner's phone leads: how far it is, and when it called for a run */
  private runs = new Map<string, { t: number; free: boolean; calls: number[] }>(); private calls: number[] = []; private called = 0; private tRun = 0; private runBall = -1; private gate = 0; private loose = -1;
  private grabs = new Map<string, number | null | 'ai'>(); private saidGrab = -1;
  private faces = new Map<string, { hash: string; f: Packed }>(); private wants = new Map<string, number>();
  private acc = 0; private ball = -1; private stall = 0; private tBeat = 0; private tClock = 0; private tNeed = -9; private tHello = -9; private tBowl = 0; private sentFree = false; private closed = false;

  constructor(private net: Transport, public me: Me, private h: Hooks, create: boolean) {
    net.onPeer(id => { net.send(this.wrap({ k: 'hello', p: this.me, asHost: this.isHost }), id); if (this.isHost) net.send(this.wrap(this.roomMsg()), id); }, id => { const w = this.who.get(id); this.who.delete(id); if (w && this.peer.get(w) === id) { this.peer.delete(w); this.seen.set(w, -99); } });
    net.onMessage((m, from) => { try { this.got(m, from); } catch (e) { console.warn('bad message', e); } });
    if (create) this.create();
  }
  create() { this.host = this.me.id; this.term = 1; this.players = [{ ...this.me, team: 0, on: true }]; this.h.room(); }
  get isHost() { return this.host === this.me.id; }
  get inRoom() { return this.players.some(p => p.id === this.me.id); }
  player(id: string) { return this.players.find(p => p.id === id); }
  private on(id: string) { return id === this.me.id || !!this.player(id)?.on; }
  /** Whose phone leads this ball. */
  private get leader() { const b = this.match?.batter; return b && this.on(b) ? b : this.host; }

  // ---------------------------------------------------------------- messages
  private wrap(m: Record<string, unknown>) { return { ...m, o: this.me.id }; }
  private all(m: Record<string, unknown>) { this.net.send(this.wrap(m)); }
  /** Straight there if we can, else through the host. */
  private to(id: string, m: Record<string, unknown>) { const p = this.peer.get(id) ?? this.peer.get(this.host); if (p) this.net.send({ ...this.wrap(m), to: id }, p); }
  private roomMsg() { return { k: 'room', term: this.term, players: this.players, game: this.game, cup: this.cup }; }
  private tell() { if (this.isHost) this.all(this.roomMsg()); this.h.room(); }

  private got(m: any, from: PeerId) {
    if (!m || typeof m !== 'object' || typeof m.k !== 'string' || typeof m.o !== 'string' || m.o.length > 40 || m.o === this.me.id || this.closed) return;
    const o: string = m.o, direct = !m.via;
    if (direct) { this.who.set(from, o); this.peer.set(o, from); this.seen.set(o, this.time); }
    // two phones that can't reach each other talk through the host
    if (this.isHost && direct) {
      if (typeof m.to === 'string' && m.to !== this.me.id) { const p = this.peer.get(m.to); if (p) this.net.send({ ...m, via: 1 }, p); return; }
      if (m.k === 't' || m.k === 'bowl' || m.k === 'grab' || m.k === 'run' || m.k === 'react') for (const p of this.players) if (p.id !== o && p.on && p.id !== this.me.id && this.links.has(p.id) && !this.links.get(p.id)!.includes(o)) { const q = this.peer.get(p.id); if (q) this.net.send({ ...m, via: 1 }, q); }
    }
    switch (m.k) {
      case 'hello': if (this.isHost) this.join(m.p); break;
      case 'beat': if (direct && Number.isFinite(m.c)) this.net.send(this.wrap({ k: 'echo', c: m.c }), from); this.links.set(o, Array.isArray(m.l) ? m.l.filter((x: unknown) => typeof x === 'string').slice(0, 12) : []); break;
      case 'echo': { const p = performance.now() - m.c; if (direct && p >= 0 && p < 10000) { const q = this.pings.get(o); this.pings.set(o, q === undefined ? p : p < q ? q + (p - q) * 0.5 : q + (p - q) * 0.25); } break; }
      case 'room': this.roomFrom(o, m); break;
      case 'team': if (this.isHost && !this.game && !this.cup) this.setTeam(o, m.team === 1 ? 1 : 0); break;
      case 't': if (m.g === this.game?.id && Number.isInteger(m.b) && Number.isFinite(m.t) && Array.isArray(m.ops)) { const key = m.b + ' ' + o, old = this.clocks.get(key); if (!old || m.t >= old.t || m.ops.length > old.ops.length) this.clocks.set(key, m); } break;
      case 'bowl': if (m.g === this.game?.id && Number.isInteger(m.b) && m.d && this.match && m.b === this.match.ballNo ? this.match.bowler === o : m.g === this.game?.id) this.bowls.set(m.b, m.d); break;
      case 'grab': if (m.g === this.game?.id && Number.isInteger(m.b) && (m.e === null || m.e === 'ai' || Number.isFinite(m.e)) && this.match && m.b >= this.match.ballNo && m.b < this.match.ballNo + 9) this.grabs.set(m.b + ' ' + o, m.e); break;
      case 'run': if (m.g === this.game?.id && Number.isInteger(m.b) && Number.isFinite(m.t) && Array.isArray(m.calls) && this.match && m.b >= this.match.ballNo && m.b < this.match.ballNo + 9) { const key = m.b + ' ' + o, old = this.runs.get(key); if (!old || m.t >= old.t) this.runs.set(key, { t: m.t, free: !!m.free, calls: m.calls.slice(0, 3) }); } break;
      case 'react': if (Number.isInteger(m.n)) this.h.react(o, m.n); break;
      case 'need': if (this.isHost && this.match && this.start) this.to(o, { k: 'snap', g: this.game!.id, s: this.start }); break;
      case 'snap': if (o === this.host && m.g === this.game?.id) { this.snap = m.s; this.compare(); } break;
      case 'want': { const id = String(m.id), f = id === this.me.id ? this.h.myFace() : this.faces.get(id)?.f, hash = id === this.me.id ? this.me.face : this.faces.get(id)?.hash; if (f && hash === m.hash) this.to(o, { k: 'face', id, hash, f }); break; }
      case 'face': { const p = this.player(String(m.id)); if (p && p.face === m.hash && p.id !== this.me.id && m.f && this.faces.get(p.id)?.hash !== m.hash) { this.faces.set(p.id, { hash: m.hash, f: m.f }); this.h.face(p.id, m.hash, m.f); } break; }
    }
  }
  private static clean(p: any): Me | null {
    if (!p || typeof p.id !== 'string' || !p.id || p.id.length > 40) return null;
    return { id: p.id, name: String(p.name ?? '').replace(/[<>&"']/g, '').trim().slice(0, 12) || 'Player', face: typeof p.face === 'string' ? p.face.slice(0, 20) : '' };
  }
  private static cleanCup(c: any): Series | null {
    const n = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Math.min(1e9, v as number)) : 0); if (!c || !Array.isArray(c.wins) || !Array.isArray(c.rows)) return null;
    return { of: n(c.of), done: n(c.done), wins: [n(c.wins[0]), n(c.wins[1])], last: n(c.last), over: !!c.over, rows: c.rows.slice(0, 12).flatMap((x: any) => { const p = Room.clean(x); return p ? [{ id: p.id, name: p.name, team: x.team === 1 ? 1 as const : 0 as const, r: n(x.r), w: n(x.w), c: n(x.c) }] : []; }) };
  }
  /** The host adds up the match that just ended. */
  private count() {
    const c = this.cup, m = this.match, g = this.game; if (!c || !m || !g || m.phase !== 'over' || c.last === g.id) return; c.last = g.id; c.done++;
    if (m.runs[0] !== m.runs[1]) c.wins[m.runs[0] > m.runs[1] ? 0 : 1]++;
    for (const team of [0, 1] as const) for (const id of g.teams[team]) { const t = m.tally[id] ?? [0, 0, 0], name = this.player(id)?.name; let x = c.rows.find(o => o.id === id); if (!x) c.rows.push(x = { id, name: name ?? 'Player', team, r: 0, w: 0, c: 0 }); x.team = team; if (name) x.name = name; x.r += t[0]; x.w += t[1]; x.c += t[2]; }
    c.rows.sort((a, b) => points(b) - points(a)); const [a, b] = c.wins; c.over = a !== b && (Math.max(a, b) > c.of / 2 || c.done >= c.of); this.tell(); // level after the last one: one more decides
  }
  endCup() { if (this.isHost && this.cup) { this.cup = null; this.tell(); } }
  private join(q: any) {
    const p = Room.clean(q); if (!p) return; const old = this.player(p.id);
    if (old) { if (old.on && old.name === p.name && old.face === p.face) return; Object.assign(old, p, { on: true }); return this.tell(); }
    if (this.players.length >= MAX) { const away = this.game ? -1 : this.players.findIndex(x => !x.on); if (away < 0) return this.to(p.id, { ...this.roomMsg(), full: true }); this.players.splice(away, 1); }
    const n = (t: number) => this.players.filter(x => x.team === t).length;
    this.players.push({ ...p, team: n(1) < n(0) ? 1 : 0, on: true }); this.tell();
  }
  private setTeam(id: string, t: 0 | 1) { const p = this.player(id); if (!p || p.team === t || this.players.filter(x => x.team === t).length >= TEAM) return; p.team = t; this.tell(); }
  private roomFrom(o: string, m: any) {
    if (!Number.isFinite(m.term) || m.term < this.term || (m.term === this.term && this.host && o !== this.host && o > this.host)) return;
    if (!Array.isArray(m.players)) return;
    const was = this.game?.id;
    this.term = m.term; this.host = o;
    this.players = m.players.slice(0, MAX).flatMap((p: any) => { const c = Room.clean(p); return c ? [{ ...c, team: p.team === 1 ? 1 : 0, on: !!p.on } as Player] : []; });
    this.game = m.game && Array.isArray(m.game.teams) ? m.game : null; this.full = !!m.full; this.cup = Room.cleanCup(m.cup);
    if (this.game?.id !== was) this.begin();
    this.h.room();
  }
  full = false;
  /** round trip to each phone we can reach directly, in milliseconds */
  pings = new Map<string, number>();
  private get lag() { const p = this.pings.get(this.leader); return p === undefined ? 0.13 : Math.max(0.06, Math.min(0.16, 0.05 + p / 1000)); }

  // ---------------------------------------------------------------- what the player does
  setMe(name: string, face: string) { this.me = { ...this.me, name, face }; if (this.isHost) this.join(this.me); else this.all({ k: 'hello', p: this.me }); }
  team(t: 0 | 1) { if (this.isHost) { if (!this.game && !this.cup) this.setTeam(this.me.id, t); } else this.all({ k: 'team', team: t }); }
  /** `of` > 1 starts a cup of that many matches; while one runs, this is its next match. */
  startGame(level: Level, of = 1) {
    if (!this.isHost) return; const on = this.players.filter(p => p.on); if (on.length < 2) return;
    this.players = on; const t = (n: number) => on.filter(p => p.team === n).map(p => p.id);
    if (this.cup?.over) this.cup = null; if (!this.cup && of > 1) this.cup = { of, done: 0, wins: [0, 0], last: 0, over: false, rows: [] };
    this.game = { id: 1 + ((Math.random() * 1e9) | 0), seed: (Math.random() * 2 ** 31) | 0, level, teams: [t(0), t(1)] }; this.tell(); this.begin();
  }
  toLobby() { if (this.isHost && this.game) { this.game = null; if (this.cup?.over) this.cup = null; this.tell(); this.begin(); } }
  react(n: number) { this.all({ k: 'react', n }); this.h.react(this.me.id, n); }
  leave() { this.closed = true; this.net.leave(); }
  /** My delivery: the batter's phone sets it off. */
  bowl(d: BowlInput) { const m = this.match; if (!m || m.phase !== 'ready' || m.bowler !== this.me.id || this.pend?.b === m.ballNo) return false; this.pend = { b: m.ballNo, d }; this.bowls.set(m.ballNo, d); this.sendBowl(); return true; }
  get bowling() { return !!this.pend && this.pend.b === this.match?.ballNo; }
  private sendBowl() { this.tBowl = this.time; this.all({ k: 'bowl', g: this.game!.id, b: this.pend!.b, d: this.pend!.d }); }
  /** My shot, taken at once. */
  shot(s: ShotInput) { const m = this.match; if (!m || m.batter !== this.me.id || this.leader !== this.me.id || m.phase !== 'flight' || m.swing) return; const t = m.tick; if (m.shot(s)) { this.ops.push({ t, shot: s }); this.done = this.ops.length; this.sendClock(); } }

  /** Who shouts "run": the one waiting at the other end, or the batter when there is nobody. */
  get caller() { const m = this.match, w = m?.waiting[0]; return w && this.on(w) ? w : m?.batter && this.on(m.batter) ? m.batter : ''; }
  call() { const m = this.match; if (!m || this.caller !== this.me.id) return; const t = m.tick; if (m.call()) { this.calls.push(t); this.called = this.calls.length; this.sayRun(); } }
  private sayRun() { const m = this.match!; this.tRun = this.time; this.runBall = m.phase === 'live' ? m.ballNo : -1; this.all({ k: 'run', g: this.game!.id, b: m.ballNo, t: m.tick, free: m.phase !== 'live', calls: this.calls }); }
  /** My hands go up. */
  tapCatch() { const m = this.match; if (!m?.tapCatch()) return; this.sayGrab(); }
  private sayGrab() { const m = this.match!; if (this.saidGrab === m.ballNo) return; this.saidGrab = m.ballNo; this.all({ k: 'grab', g: this.game!.id, b: m.ballNo, e: m.grab!.e }); }
  /** A high ball: the catcher's phone says how it went. If it can't, the host lets the computer catch. */
  private catches(m: Match) {
    const g = m.grab; if (!g) return;
    if (g.who === this.me.id) { if (g.e !== undefined && g.e !== 'ai') this.sayGrab(); }
    if (g.e !== undefined) return;
    for (const o of [g.who, this.host]) { const e = this.grabs.get(m.ballNo + ' ' + o); if (e !== undefined && (o === g.who || e === 'ai')) return m.setGrab(e); }
    if (this.isHost && g.who !== this.me.id && (!this.on(g.who) || (m.held && this.stall > 2))) { m.setGrab('ai'); this.saidGrab = -1; this.sayGrab(); }
  }

  // ---------------------------------------------------------------- the match
  private begin() {
    this.clocks.clear(); this.bowls.clear(); this.grabs.clear(); this.saidGrab = -1; this.runs.clear(); this.calls = []; this.called = 0; this.runBall = this.loose = -1; this.gate = 0; this.pend = null; this.ops = []; this.done = 0; this.snap = null; this.start = null; this.ball = -1; this.acc = 0; this.stall = 0; this.tNeed = -9;
    const g = this.game; this.match = g ? new Match('match', g.level, g.seed, { teams: g.teams, me: this.me.id }) : null; this.h.game(g);
    if (g && !this.isHost) this.to(this.host, { k: 'need' }); // it may have been running for a while
  }
  private get open() { const m = this.match!; return (m.phase === 'ready' || m.phase === 'runup' || m.phase === 'flight') && !m.swing; } // can an input still change this ball?
  private sendClock() { const m = this.match!; this.tClock = this.time; this.sentFree = !this.open; this.all({ k: 't', g: this.game!.id, b: m.ballNo, t: m.tick, free: !this.open, ops: this.ops } satisfies Record<string, unknown>); }
  private newBall() {
    const m = this.match!; this.ball = m.ballNo; this.ops = []; this.done = 0; this.sentFree = false; this.start = m.save(); this.stall = 0; if (this.pend && this.pend.b < m.ballNo) this.pend = null;
    for (const k of this.clocks.keys()) if (parseInt(k) < m.ballNo) this.clocks.delete(k); for (const k of this.bowls.keys()) if (k < m.ballNo) this.bowls.delete(k); for (const k of this.grabs.keys()) if (parseInt(k) < m.ballNo) this.grabs.delete(k); for (const k of this.runs.keys()) if (parseInt(k) < m.ballNo) this.runs.delete(k); this.calls = []; this.called = 0; this.gate = 0; this.runBall = -1;
    if (this.isHost) this.all({ k: 'snap', g: this.game!.id, s: this.start }); else this.compare();
  }
  /** Are we where the host is? If not, take its word for it. */
  private compare() {
    const m = this.match, s = this.snap; if (!m || !s || !Array.isArray(s.field) || s.field.length !== m.fielders.length || this.isHost) return;
    if (s.n === m.ballNo && this.start && this.start.n === s.n) {
      if (JSON.stringify(s) !== JSON.stringify(this.start)) { const fresh = m.phase === 'ready' && m.tick < 480 && !this.ops.length; this.fixes++; m.load(s, fresh || s.phase === 'over'); this.start = s; if (fresh) { this.ops = []; this.done = 0; } }
      this.snap = null;
    } else if (s.n < m.ballNo) this.snap = null;
    else if (s.n > m.ballNo + 1 || this.stall > 2.5) { m.load(s, true); this.snap = null; this.jumps++; }
  }
  /** for the tests: how often a phone had to be put right */
  fixes = 0; jumps = 0;

  /** Run the match on by dt seconds. `each` gets every event as it happens. */
  drive(dt: number, each: (e: Ev) => void) {
    const m = this.match, g = this.game; if (!m || !g) return;
    const flush = () => { for (const e of m.events.splice(0)) { each(e); if (this.match !== m) return; } };
    if (this.ball !== m.ballNo) this.newBall();
    flush(); if (m.phase === 'over') return;
    const lead = this.leader === this.me.id, c = this.clocks.get(m.ballNo + ' ' + this.leader);
    // anything we know about this ball, whoever led it
    for (const [k, x] of this.clocks) if (parseInt(k) === m.ballNo && x.ops.length > this.ops.length && !(lead && this.done < this.ops.length)) this.ops = x.ops.slice();
    let rate = 1;
    if (!lead) {
      if (!this.open) { for (const k of this.clocks.keys()) if (parseInt(k) > m.ballNo) rate = 1.5; } // they are already at the next ball
      else { const ahead = c ? (c.t - m.tick) * DT : 0; rate = c?.free ? 1.15 : ahead <= 0 ? 0 : Math.max(0.4, Math.min(4, 1 + (ahead - this.lag) * 3)); }
    }
    const follow = () => m.phase === 'live' && !!m.contact && this.loose !== m.ballNo && !!this.caller && this.caller !== this.me.id, word = () => this.runs.get(m.ballNo + ' ' + this.caller);
    if (follow()) { const w = word(), p = this.pings.get(this.caller), lag = p === undefined ? 0.13 : Math.max(0.06, Math.min(0.16, 0.05 + p / 1000)); rate = w?.free ? Math.max(rate, 1.15) : w ? Math.max(0.5, Math.min(4, 1 + ((w.t - m.tick) * DT - lag) * 3)) : 0.6; }
    this.catches(m); // the others ease off a little, so the catcher's word is there when the ball comes down
    if (m.held) rate = 0; else if (m.grab && m.grab.e === undefined && m.grab.who !== this.me.id) rate = Math.min(rate, 0.88);
    if (rate === 0) this.stall += dt; // waiting for word from the leading phone
    this.acc += dt * rate;
    while (this.acc >= DT && !m.held) {
      while (this.done < this.ops.length && this.ops[this.done].t <= m.tick) { const o = this.ops[this.done++]; if (o.shot) m.shot(o.shot); else m.bowl(o.ai ? m.aiBowl() : o.bowl!, !!o.human); }
      if (lead) { this.serve(m); } else if (this.open && !(c && (c.free || m.tick < c.t))) { this.acc = 0; break; }
      if (follow()) {
        const w = word(); while (w && this.called < w.calls.length && w.calls[this.called] <= m.tick) { this.called++; m.call(); }
        if (m.hitT >= CALL_FROM - 0.02 && !(w && (w.free || m.tick < w.t))) { this.gate += dt; if (this.gate > 1.2) this.loose = m.ballNo; /* the runner's phone is gone: carry on */ this.acc = 0; break; }
        this.gate = 0;
      }
      this.acc -= DT; this.stall = 0; const b = m.ballNo; m.step(); flush(); if (this.match !== m) return;
      if (m.ballNo !== b) { this.newBall(); flush(); this.acc = 0; break; }
      if (m.grab) this.catches(m);
    }
    if (lead && this.ball === m.ballNo && (this.time - this.tClock > (this.open ? 0.04 : 0.5) || (!this.open && !this.sentFree))) this.sendClock();
    if (m.phase === 'live' && m.contact ? this.caller === this.me.id && this.time - this.tRun > 0.04 : this.runBall === m.ballNo) this.sayRun();
    if (this.stall > 2.5) { this.compare(); if (this.time - this.tNeed > 2.5) { this.tNeed = this.time; this.to(this.host, { k: 'need' }); } }
  }
  /** On the leading phone: set off the delivery, the friend's or the computer's. */
  private serve(m: Match) {
    if (m.phase !== 'ready' || this.done < this.ops.length) return;
    const d = this.bowls.get(m.ballNo), human = !!m.batter && this.on(m.batter), there = m.bowler && this.on(m.bowler); let op: Op | null = null;
    if (d && m.pt > 0.25) op = { t: m.tick, bowl: d, human }; else if (m.pt > (there ? SLOW : 1.4)) op = { t: m.tick, ai: true, human };
    if (!op) return;
    this.ops.push(op); this.done = this.ops.length; m.bowl(op.ai ? m.aiBowl() : d!, human); this.sendClock();
  }

  // ---------------------------------------------------------------- housekeeping, called with real time
  tick(dt: number) {
    if (this.closed) return; this.time += dt; const T = this.time;
    if (T - this.tBeat > 1) { this.tBeat = T; this.all({ k: 'beat', c: performance.now(), l: [...this.peer.keys()] }); }
    if (this.pend && T - this.tBowl > 0.6 && this.match?.phase === 'ready' && this.pend.b === this.match.ballNo) this.sendBowl();
    if (this.isHost) {
      this.count(); let ch = false; for (const p of this.players) { const on = p.id === this.me.id || T - (this.seen.get(p.id) ?? T - 1) < SILENT; if (on !== p.on) { p.on = on; ch = true; } }
      if (!this.game) { const n = this.players.length; this.players = this.players.filter(p => p.on || T - (this.seen.get(p.id) ?? 0) < 40 && (this.seen.get(p.id) ?? 0) >= 0); ch ||= n !== this.players.length; }
      if (ch) this.tell();
    } else if (this.host) {
      const mine = this.player(this.me.id); if ((!mine || !mine.on || mine.name !== this.me.name || mine.face !== this.me.face) && T - this.tHello > 1.5) { this.tHello = T; this.all({ k: 'hello', p: this.me }); }
      // the host is gone: the first player still here takes over
      const gone = (id: string) => T - (this.seen.get(id) ?? 0) > SILENT + 1;
      if (mine && gone(this.host)) { const next = this.players.find(p => p.id !== this.host && (p.id === this.me.id || !gone(p.id))); if (next?.id === this.me.id) { for (const p of this.players) if (p.id === this.host) p.on = false; this.host = this.me.id; this.term++; this.tell(); if (this.match && this.start) this.all({ k: 'snap', g: this.game!.id, s: this.start }); } }
    } else if (T - this.tHello > 2) { this.tHello = T; this.all({ k: 'hello', p: this.me }); }
    // every face on every phone: ask for the ones we don't have, their owner first, then the host
    for (const p of this.players) {
      if (p.id === this.me.id || !p.face || this.faces.get(p.id)?.hash === p.face) continue;
      const key = p.id + p.face, n = this.wants.get(key) ?? -9; if (T - n < 3.5) continue; this.wants.set(key, T);
      const asked = this.asks.get(key) ?? 0; this.asks.set(key, asked + 1); const id = asked % 2 && this.peer.has(this.host) ? this.host : p.id; this.to(id, { k: 'want', id: p.id, hash: p.face });
    }
  }
  private asks = new Map<string, number>();
  hasFace(p: Player) { return !p.face || p.id === this.me.id || this.faces.get(p.id)?.hash === p.face; }
}
