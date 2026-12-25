import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import './style.css';
import { sfx } from './audio';
import { FaceSheet, loadFace } from './face';
import { Input } from './input';
import { J, pick } from './jokes';
import { DT } from './sim/ball';
import { Match, type Ev, type Mode } from './sim/match';
import { Ui, type Bill } from './ui';
import { View } from './render/view';

const $ = (id: string) => document.getElementById(id)!;
const game = $('game'), view = new View($('gl') as HTMLCanvasElement), seen = (k: string) => { const n = +(localStorage.getItem('rs.' + k) || 0); localStorage.setItem('rs.' + k, String(n + 1)); return n; };
view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let m: Match | null = null, acc = 0, last = performance.now(), bill: Bill, lessons = 0;

const ui = new Ui($('ui'), {
  play(mode: Mode) {
    m = new Match(mode, ui.level, (Math.random() * 2 ** 31) | 0); (globalThis as any).__match = m; bill = { windows: 0, lost: 0, drops: 0, best: 0 }; acc = 0;
    view.showCue = ui.level !== 'pro' || mode === 'bat'; view.showBounce = ui.level !== 'pro'; view.stage.mend(); view.begin(m); view.aim.x = 0.1; view.aim.z = -5; lessons = 0; ui.screen('game'); ui.score(m); ready();
  },
  quit() { m = null; ui.screen('menu'); },
  face() { ui.show('menu', false); faces.show(); },
  resume() { if (!m) return; m.resume(); ui.screen('game'); ui.score(m); ready(); },
});

const faces = new FaceSheet($('face'), { set(w, f) { view.faces[w] = f; }, preview(f) { view.trying = f; }, close() { ui.show('menu', true); } });
for (const w of ['you', 'partner'] as const) void loadFace(w).then(f => { if (f) view.faces[w] = f; });

/** Hints for the ball that is about to be bowled. */
function ready() {
  if (!m) return;
  const bowl = !m.userBats; ui.show('pad', bowl && m.phase === 'ready'); ui.show('gun', false);
  if (bowl) { ui.tip(''); ui.show('hand', false); return; }
  const n = seen('bat'), tips = ['Swipe when the ring closes', 'Long swipe = in the air', 'Short swipe = along the ground', 'Swipe left or right to pick your side', 'Tap to block a tricky one'];
  ui.tip(n < 10 || lessons < 1 ? (view.showCue ? tips[n % 5] : 'No ring on Pro. Watch the ball!') : ''); ui.show('hand', n < 2); lessons++;
}

const head = (w: 'bowler' | 'keeper' | 'striker' | number) => () => (m ? view.project(view.headOf(w, m)) : null);
view.onSmash = p => { bill.windows++; sfx.glass(); const q = p.clone(); q.y += 1.2; ui.say(pick(J.aunty), () => (view.closeUp ? null : view.project(q)), true, 2600); };

function on(e: Ev) {
  const g = m!; view.on(e, g);
  switch (e.k) {
    case 'next': ui.score(g); ready(); if (Math.random() < 0.3) { const b = Math.random() < 0.6; ui.say(pick(b ? J.bowler : g.userBats ? J.batter : J.keeper), head(b ? 'bowler' : g.userBats ? 'striker' : 'keeper')); } break;
    case 'runup': ui.show('pad', false); sfx.steps(); break;
    case 'release': sfx.release(); ui.show('hand', false); ui.gun(e.gun, e.d.type === 'spin' ? 'spin' : e.d.pace < 0.12 ? 'slow ball!' : 'km/h'); break;
    case 'bounce': sfx.bounce(e.speed); break;
    case 'swing': if (g.userBats) ui.tip(''); break;
    case 'timing': if (g.userBats) ui.timing(e.err, e.window, e.perfect, e.reach); break;
    case 'miss': sfx.whoosh(); if (g.userBats || Math.random() < 0.5) setTimeout(() => { if (m === g && !g.bowled && g.phase !== 'over' && g.phase !== 'break') ui.shout('MISS', pick(J.miss), '#7a5cff', true, 1200); }, 260); break;
    case 'hit': if (e.c.edge) { sfx.edge(); ui.shout('EDGE!', '', '#ff8a3d', true, 900); } else sfx.bat(e.block ? 0.15 : e.c.q, e.c.perfect); if (e.c.perfect && !e.block) ui.shout(pick(J.perfect), '', '#ffa200', true, 800); break;
    case 'wall': sfx.wall(); break;
    case 'building': if (e.speed > 2) sfx.thud(); break;
    case 'pickup': sfx.thud(); break;
    case 'drop': bill.drops++; sfx.boing(); ui.say(pick(J.drop), head(e.f), false, 1800); break;
    case 'four': sfx.cheer(0.6); ui.shout('FOUR!', pick(J.four), '#3a86ff', false, 2000); ui.score(g); break;
    case 'six': bill.lost++; bill.best = Math.max(bill.best, e.dist); sfx.cheer(1); sfx.dhol(); ui.shout('SIX!', `${e.dist} m. ${pick(J.six)}`, '#06b98a', false, 2900); ui.score(g); break;
    case 'wide': ui.shout('WIDE', 'One free run', '#7a5cff', true, 1400); ui.score(g); break;
    case 'out': ui.show('gun', false); if (e.how === 'bowled') sfx.stumps(); else sfx.thud(); setTimeout(() => (g.userBats ? sfx.aww() : sfx.cheer(1)), 200); if (!g.userBats) sfx.dhol(); ui.shout(e.how === 'bowled' ? 'BOWLED!' : 'CAUGHT!', pick(J[e.how]), g.userBats ? '#ff4d6d' : '#06b98a', false, 2400); (document.querySelector('#shout b') as HTMLElement).style.fontSize = 'min(17cqw,84px)'; ui.score(g); break;
    case 'runs': ui.score(g); if (e.n) { ui.shout(`+${e.n}`, '', '#3a86ff', true, 1000); sfx.pop(); } break;
    case 'break': sfx.cheer(0.7); ui.card(g, bill); break;
    case 'end': if (g.result === 'win') { sfx.win(); view.stage.cheer(1.2); } else sfx.lose(); ui.card(g, bill); break;
  }
}

const input = new Input(game, $('ink') as HTMLCanvasElement, {
  mode: () => (!m ? null : m.userBats ? (m.phase === 'flight' ? 'bat' : null) : m.phase === 'ready' ? 'bowl' : null),
  swipe(s) { if (m && m.phase === 'flight') m.shot({ kind: s.tap ? 'block' : 'swing', angle: s.angle, power: s.power, at: m.ft - (performance.now() - s.start) / 1000 }); },
  flick(f) {
    if (!m) return;
    // (the bowler's camera looks the other way: their right is the batter's left)
    // a wild flick goes a bit where it wants: full pace costs accuracy
    const wild = 0.05 + 0.22 * f.pace ** 2, r = () => (Math.random() - 0.5) * 2;
    sfx.buzz(12); m.bowl({ type: ui.ball, x: view.aim.x + r() * wild, z: view.aim.z + r() * wild * 3.2, pace: f.pace, curl: -f.curl });
  },
  weak() { ui.shout('Flick it up!', '', '#7a5cff', true, 900); },
  aim(x, y) { view.pick(x, y - 34); /* a little above the finger, so it isn't hidden */ },
});

function resize() { view.resize(game.clientWidth, game.clientHeight); }
new ResizeObserver(resize).observe(game); resize();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; tick(dt); view.tune(dt);
}
function tick(dt: number) {
  const sd = view.warp(dt);
  if (m) { acc += sd; while (acc >= DT) { m.step(); acc -= DT; if (m.events.length) for (const e of m.events.splice(0)) on(e); if (!m) break; } }
  view.update(dt, m, sd); input.draw(game.clientWidth, game.clientHeight); ui.frame();
}
if (new URLSearchParams(location.search).has('test')) (globalThis as any).__tick = tick; else requestAnimationFrame(frame); // ?test: the test script turns the clock
