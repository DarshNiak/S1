import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import './style.css';
import { sfx } from './audio';
import { cupsWon, loadCup, newCup, played, rival, saveCup, TEAMS4, type Cup } from './cup';
import { FaceSheet, faceHash, loadFace, packFace, unpackFace } from './face';
import { Input } from './input';
import { J, pick } from './jokes';
import { Lobby, thumb } from './lobby';
import { Room } from './net/room';
import { openTransport } from './net/transport';
import { DT } from './sim/ball';
import { WRONG } from './sim/shot';
import { Match, type Ev, type Level, type Mode } from './sim/match';
import { REACT, Ui, type Bill } from './ui';
import { View } from './render/view';

const $ = (id: string) => document.getElementById(id)!;
const game = $('game'), view = new View($('gl') as HTMLCanvasElement), seen = (k: string) => { const n = +(localStorage.getItem('rs.' + k) || 0); localStorage.setItem('rs.' + k, String(n + 1)); return n; };
view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let m: Match | null = null, acc = 0, last = performance.now(), bill: Bill, lessons = 0;

/** the cup being played against the computer, and the other team's name; fresh: its last match has just ended */
let cup: Cup | null = null, foe = '', fresh = false;
function solo(mode: Mode, level: Level, skill = 1) {
  foe = cup ? TEAMS4[rival(cup)].name : ''; party(null); m = new Match(mode, level, (Math.random() * 2 ** 31) | 0, null, skill); (globalThis as any).__match = m; bill = { windows: 0, lost: 0, drops: 0, best: 0 }; acc = 0;
    view.showCue = level !== 'pro' || mode === 'bat'; view.showBounce = level !== 'pro'; view.stage.mend(); view.begin(m); view.aim.x = 0.1; view.aim.z = -5; lessons = 0; ui.screen('game'); ui.score(m); ready();
}

const ui = new Ui($('ui'), {
  play(mode: Mode) { cup = null; solo(mode, ui.level); },
  cup(a) {
    if (a !== 'play') { party(null); m = null; view.gang = null; cup = (a === 'open' && loadCup()) || newCup(ui.level); if (a === 'open' && cup.champ !== null && !fresh) cup = newCup(ui.level); if (a === 'new' || !loadCup()) saveCup(cup); if (cup.champ === 0) { party([]); sfx.win(); } fresh = false; ui.cup(cup, cupsWon()); return; }
    if (cup && rival(cup)) solo('match', cup.level, TEAMS4[rival(cup)].skill);
  },
  next() { room?.startGame(ui.level); },
  quit() { m = null; cup = null; party(null); if (room) lobby.drop(); ui.screen('menu'); },
  face() { ui.show('menu', false); faces.show(); },
  friends() { ui.show('menu', false); lobby.show(); },
  lobby() { room?.toLobby(); },
  run() { if (m?.seats && room) room.call(); else if (m?.userBats) m.call(); },
  react(n) { if (room && performance.now() - reacted > 600) { reacted = performance.now(); room.react(n); } },
  resume() { if (!m) return; m.resume(); ui.screen('game'); ui.score(m); ready(); },
});

const faces = new FaceSheet($('face'), { set(w, f) { view.faces[w] = f; if (w === 'you') mine(); }, preview(f) { view.trying = f; }, close() { if (room) lobby.show(); else ui.show('menu', true); } });
for (const w of ['you', 'partner'] as const) void loadFace(w).then(f => { if (!f || view.faces[w]) return; /* a photo taken meanwhile is newer */ view.faces[w] = f; if (w === 'you') mine(); });

// ---------------------------------------------------------------- friends
let room: Room | null = null, reacted = 0, turn = '', wake: { release(): Promise<void> } | null = null;
/** who I am, for as long as this tab lives: a reload finds its place again */
const me = (() => { let i = sessionStorage.getItem('rs.pid'); if (!i) { i = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('rs.pid', i); } return i; })();
const nameOf = (id: string) => room?.player(id)?.name ?? 'The computer';
/** My name or my face changed: tell the room. */
function mine() { if (!room) return; const f = view.faces.you; if (f) view.friends.set(me, f); else view.friends.delete(me); room.setMe(lobby.name || 'Player', faceHash(f)); lobby.paint(); }
const lobby: Lobby = new Lobby($('net'), {
  async open(code, create, lan) {
    const net = lan ?? openTransport(code), f = view.faces.you; view.friends.clear(); if (f) view.friends.set(me, f);
    room = new Room(net, { id: me, name: lobby.name || 'Player', face: faceHash(f) }, {
      room() { for (const id of [...view.friends.keys()]) if (id !== me && !room?.player(id)?.face) view.friends.delete(id); if (!view.party) view.gang = room?.players.map(p => p.id) ?? null; lobby.paint(); if (m?.seats && m.phase === 'over') netEnd(m); },
      game(g) {
        party(null); if (!g) { m = null; view.trying = null; ui.screen('menu'); ui.show('menu', false); lobby.show(); return; }
        m = room!.match; (globalThis as any).__match = m; bill = { windows: 0, lost: 0, drops: 0, best: 0 }; turn = ''; if (view.trying) { faces.hide(); } lobby.hide();
        view.showCue = g.level !== 'pro'; view.showBounce = g.level !== 'pro'; view.stage.mend(); view.begin(m!); ui.show('menu', false); ui.screen('game'); ui.score(m!); ready();
        void (navigator as any).wakeLock?.request('screen').then((w: typeof wake) => { wake = w; }).catch(() => {});
      },
      react(id, n) { if (m && REACT[n]) ui.say(REACT[n], () => (id === me && !view.above(id) ? { x: game.clientWidth - 90, y: game.clientHeight * 0.6 } : view.above(id)), false, 1700, 'emo'); },
      myFace: () => (view.faces.you ? packFace(view.faces.you) : null),
      face(id, hash, p) { void unpackFace(p).then(f => { if (f && room?.player(id)?.face === hash) { view.friends.set(id, f); lobby.paint(); } }); },
    }, create);
    (globalThis as any).__room = room; (globalThis as any).__lobby = lobby; const r = room; view.gang = r.players.map(p => p.id); await (net as { ready?: Promise<void> }).ready?.catch(e => { r.leave(); if (room === r) room = null; throw e; }); return r;
  },
  leave() { party(null); room?.leave(); room = null; view.gang = null; view.friends.clear(); void wake?.release().catch(() => {}); wake = null; },
  close() { ui.show('menu', true); },
  face() { lobby.hide(); faces.show(true); },
  start() { room?.startGame(ui.level, lobby.of); },
  faceOf: id => view.friends.get(id) ?? null,
  name(n) { localStorage.setItem('rs.name', n.replace(/[<>&"']/g, '').slice(0, 12)); },
});
{ // opened from an invitation, or reloaded in a room
  const code = /^#([A-Z0-9]{5})$/i.exec(location.hash)?.[1]?.toUpperCase();
  if (code) { ui.show('menu', false); lobby.show(code); const host = sessionStorage.getItem('rs.host') === code; if (host || lobby.name) void lobby.enter(code, false).then(() => { if (host) setTimeout(() => { if (room && !room.host && lobby.code === code) room.create(); }, 6000); }); }
}
if (location.hash.startsWith('#L~')) { ui.show('menu', false); lobby.show(); void lobby.lanJoin(location.hash.slice(1)); } // a friend on the same Wi-Fi scanned the host's code
addEventListener('hashchange', () => { if (location.hash.startsWith('#L~')) return location.reload(); const c = location.hash.slice(1).toUpperCase(); if (/^[A-Z0-9]{5}$/.test(c) && c !== lobby.code) location.reload(); });


/** Hints for the ball that is about to be bowled. */
function ready() {
  if (!m) return;
  if (m.seats) { // between friends: say whose go it is
    const g = m, t = `${g.innings} ${g.batter} ${g.bowler}`, bat = g.batter === me, mineNow = g.mine && g.side >= 0; ui.show('react', !mineNow); view.showCue = g.level !== 'pro';
    if (t !== turn) { turn = t; const who = (id: string) => { const f = view.friends.get(id); return { name: nameOf(id), face: f ? thumb(f, 200) : null }; }; ui.versus(who(g.bowler), who(g.batter), mineNow ? (bat ? 'YOU BAT!' : 'YOU BOWL!') : 'NEXT UP'); sfx.pop(); if (mineNow) sfx.buzz(40); }
    ui.show('pad', mineNow && !bat && g.phase === 'ready'); ui.show('gun', false); ui.show('hand', false);
    if (mineNow && !bat) { view.aim.x = 0.1; view.aim.z = -5; }
    if (!mineNow) { ui.tip(`${nameOf(g.bowler)} bowls to ${nameOf(g.batter)}`); return; }
    if (!bat) { ui.tip(''); return; }
  }
  const bowl = !m.userBats; ui.show('pad', bowl && m.phase === 'ready'); ui.show('gun', false);
  if (bowl) { ui.tip(''); ui.show('hand', false); return; }
  const n = seen('bat'), tips = ['Swipe when the ring closes', 'Long swipe = in the air', 'Short swipe = along the ground', 'Swipe the way the arrow points', 'Tap to block a tricky one'];
  ui.tip(n < 10 || lessons < 1 ? (view.showCue ? tips[n % 5] : 'No ring on Pro. Watch the ball!') : ''); ui.show('hand', n < 2); lessons++;
}

const head = (w: 'bowler' | 'keeper' | 'striker' | number) => () => (m ? view.project(view.headOf(w, m)) : null);
view.onSmash = p => { bill.windows++; sfx.glass(); const q = p.clone(); q.y += 1.2; ui.say(pick(J.aunty), () => (view.closeUp ? null : view.project(q)), true, 2600); };

/** The trophy comes out: these players (or just you) dance under it. */
function party(ids: string[] | null) { view.party = !!ids; if (room) view.gang = ids ?? room.players.map(p => p.id); }
/** The end of a match between friends, painted again when the host has counted it. */
function netEnd(g: Match) {
  const c = room?.cup ?? null, counted = !!c && c.last === room?.game?.id; ui.netCard(g, bill, !!room?.isHost, c, counted);
  if (c && counted && c.over && !view.party) { const w = c.wins[0] > c.wins[1] ? 0 : 1; party(c.rows.filter(p => p.team === w).map(p => p.id)); sfx.win(); sfx.cheer(1); }
}
function on(e: Ev) {
  const g = m!; view.on(e, g);
  switch (e.k) {
    case 'next': if (g.seats) ui.screen('game'); ui.score(g); ready(); if (g.seats) break; if (Math.random() < 0.3) { const b = Math.random() < 0.6; ui.say(pick(b ? J.bowler : g.userBats ? J.batter : J.keeper), head(b ? 'bowler' : g.userBats ? 'striker' : 'keeper')); } break;
    case 'runup': ui.show('pad', false); sfx.steps(); break;
    case 'release': sfx.release(); ui.show('hand', false); ui.gun(e.gun, e.d.type === 'spin' ? 'spin' : e.d.pace < 0.12 ? 'slow ball!' : 'km/h'); break;
    case 'bounce': sfx.bounce(e.speed); break;
    case 'swing': if (g.userBats) ui.tip(''); break;
    case 'timing': if (g.userBats && g.mine) ui.timing(e.err, e.window, e.perfect, e.reach, e.fit < WRONG); break;
    case 'miss': sfx.whoosh(); if (g.userBats || Math.random() < 0.5) setTimeout(() => { if (m === g && !g.bowled && g.phase !== 'over' && g.phase !== 'break') ui.shout('MISS', pick(J.miss), '#7a5cff', true, 1200); }, 260); break;
    case 'hit': if (e.c.edge) { sfx.edge(); ui.shout('EDGE!', '', '#ff8a3d', true, 900); } else sfx.bat(e.block ? 0.15 : e.c.q, e.c.perfect); if (e.c.perfect && !e.block) ui.shout(pick(J.perfect), '', '#ffa200', true, 800); break;
    case 'wall': sfx.wall(); break;
    case 'building': if (e.speed > 2) sfx.thud(); break;
    case 'pickup': sfx.thud(); break;
    case 'skyer': sfx.pop(); if (g.catching) { ui.shout('YOUR CATCH!', '', '#06b98a', true, 1000); ui.tip('Tap when the ring closes'); sfx.buzz(60); } else if (g.seats) ui.tip(`${nameOf(e.who)} is under it!`); break;
    case 'grab': ui.tip(''); if (g.grab?.who === (g.seats ? me : 'you')) ui.timing(e.err, e.window, e.perfect, true); break;
    case 'call': sfx.steps(); ui.tip(g.seats && room?.caller !== me ? `${nameOf(room!.caller)}: RUN!` : ''); break;
    case 'throw': sfx.whoosh(); ui.tip(''); break;
    case 'wild': setTimeout(() => { if (m === g) ui.shout('WILD THROW!', '', '#7a5cff', true, 900); }, 350); break;
    case 'home': if (g.thrown || g.holder >= 0) { sfx.cheer(0.5); ui.shout(pick(J.home), '', '#06b98a', true, 900); } break;
    case 'drop': ui.tip(''); bill.drops++; sfx.boing(); ui.say(pick(J.drop), head(e.f), false, 1800); break;
    case 'four': sfx.cheer(0.6); ui.shout('FOUR!', pick(J.four), '#3a86ff', false, 2000); ui.score(g); break;
    case 'six': bill.lost++; bill.best = Math.max(bill.best, e.dist); sfx.cheer(1); sfx.dhol(); ui.shout('SIX!', `${e.dist} m. ${pick(J.six)}`, '#06b98a', false, 2900); ui.score(g); break;
    case 'wide': ui.shout('WIDE', 'One free run', '#7a5cff', true, 1400); ui.score(g); break;
    case 'out': ui.tip(''); ui.show('gun', false); if (e.how !== 'caught') sfx.stumps(); else sfx.thud(); setTimeout(() => (g.userBats ? sfx.aww() : sfx.cheer(1)), 200); if (!g.userBats) sfx.dhol(); ui.shout(e.how === 'bowled' ? 'BOWLED!' : e.how === 'runout' ? 'RUN OUT!' : 'CAUGHT!', e.how === 'caught' && g.grab?.caught ? (g.seats ? `${nameOf(g.grab.who)}: ` : '') + pick(J.grab) : pick(J[e.how]), g.userBats ? '#ff4d6d' : '#06b98a', false, 2400); (document.querySelector('#shout b') as HTMLElement).style.fontSize = 'min(17cqw,84px)'; ui.score(g); break;
    case 'runs': ui.score(g); if (e.n) { ui.shout(`+${e.n}`, '', '#3a86ff', true, 1000); sfx.pop(); } break;
    case 'break': sfx.cheer(0.7); if (g.seats) ui.netCard(g, bill, false); else ui.card(g, bill, foe); break;
    case 'end': if (cup) { played(cup, g.runs[0], g.runs[1]); saveCup(cup); fresh = true; if (cup.champ === 0) localStorage.setItem('rs.cups', String(cupsWon() + 1)); }
      if (g.result === 'win') { sfx.win(); view.stage.cheer(1.2); } else sfx.lose(); if (g.seats) netEnd(g); else ui.card(g, bill, foe); break;
  }
}

const input = new Input(game, $('ink') as HTMLCanvasElement, {
  mode: () => m?.catching ? 'catch' : (!m || !m.mine || (m.seats && m.side < 0) ? null : m.userBats ? (m.phase === 'flight' ? 'bat' : null) : m.phase === 'ready' ? 'bowl' : null),
  swipe(s) { if (m && m.phase === 'flight') (m.seats && room ? room : m).shot({ kind: s.tap ? 'block' : 'swing', angle: s.angle, power: s.power, at: m.ft - (performance.now() - s.start) / 1000 }); },
  flick(f) {
    if (!m) return;
    // (the bowler's camera looks the other way: their right is the batter's left)
    // a wild flick goes a bit where it wants: full pace costs accuracy
    const wild = 0.05 + 0.22 * f.pace ** 2, r = () => (Math.random() - 0.5) * 2;
    const d = { type: ui.ball, x: view.aim.x + r() * wild, z: view.aim.z + r() * wild * 3.2, pace: f.pace, curl: -f.curl };
    sfx.buzz(12); if (m.seats && room) { if (room.bowl(d)) ui.show('pad', false); } else m.bowl(d);
  },
  grab() { if (!m) return; sfx.buzz(20); if (m.seats && room) room.tapCatch(); else m.tapCatch(); },
  weak() { ui.shout('Flick it up!', '', '#7a5cff', true, 900); },
  aim(x, y) { view.pick(x, y - 34); /* a little above the finger, so it isn't hidden */ },
});

function resize() { view.resize(game.clientWidth, game.clientHeight); }
new ResizeObserver(resize).observe(game); resize();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; tick(dt); view.tune(dt);
}
let lobbyT = 0;
function tick(dt: number) {
  const sd = view.warp(dt);
  if (room) { room.tick(dt); if (m) room.drive(sd, on); else if ((lobbyT += dt) > 1) { lobbyT = 0; lobby.paint(true); } }
  if (m && !m.seats) { acc += sd; while (acc >= DT) { m.step(); acc -= DT; if (m.events.length) for (const e of m.events.splice(0)) on(e); if (!m) break; } }
  ui.offer(m && (m.seats ? room?.caller === me : m.userBats) ? m.offer : '');
  view.update(dt, view.party ? null : m, sd); input.draw(game.clientWidth, game.clientHeight); ui.frame();
  if (m?.seats && m.phase !== 'break' && m.phase !== 'over') ui.tags((m.grab && !view.closeUp && (m.phase === 'live' || m.grab.caught) ? [m.grab.who] : m.phase === 'live' || m.phase === 'dead' ? [] : [m.batter, m.bowler, ...m.waiting, ...m.others]).filter(id => id && id !== me).map(id => ({ name: nameOf(id), at: view.above(id) }))); else if (room && !m && lobby.visible) ui.tags(room.players.map(p => ({ name: p.name, at: view.above(p.id) }))); else ui.tags([]);
}
if (new URLSearchParams(location.search).has('test')) (globalThis as any).__tick = tick; else requestAnimationFrame(frame); // ?test: the test script turns the clock

// open without internet once it has been opened before
if (import.meta.env.PROD && 'serviceWorker' in navigator && (!new URLSearchParams(location.search).has('test') || location.search.includes('sw'))) void navigator.serviceWorker.register('./sw.js').catch(e => console.warn(e));
