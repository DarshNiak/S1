import { muted, setMuted, sfx } from './audio';
import { rival, table, TEAMS4, type Cup } from './cup';
import { points, type Series } from './net/room';
import { OVERS, WICKETS, type Level, type Match, type Mode } from './sim/match';

const I = { x: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>', on: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 010 7M19 6a9 9 0 010 12"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5"/></svg>' };
/** what you can shout at your friends */
export const REACT = ['😂', '🔥', '👏', '😭', '🥜'];
export const TEAMS = ['Team Samosa', 'Team Jalebi'];
export interface Bill { windows: number; lost: number; drops: number; best: number }

export class Ui {
  private $: Record<string, HTMLElement> = {}; private says: { el: HTMLElement; at: () => { x: number; y: number } | null; until: number }[] = []; private shoutT = 0; private timingT = 0;
  level: Level = (localStorage.getItem('rs.level') as Level) || 'normal'; ball: 'fast' | 'spin' = 'fast';
  constructor(private root: HTMLElement, private cb: { play(m: Mode): void; quit(): void; resume(): void; face(): void; friends(): void; lobby(): void; run(): void; cup(a: 'open' | 'play' | 'new'): void; next(): void; react(n: number): void }) {
    if (!['chill', 'normal', 'pro'].includes(this.level)) this.level = 'normal';
    root.innerHTML = `
      <div class="top hide" id="hud"><div class="board"><div class="l"><div class="score" id="score"></div><div><div class="overs" id="overs"></div><div class="need" id="need"></div></div></div><div class="dots" id="dots"></div></div>
        <div class="side"><button class="round" id="quit" aria-label="Back to menu">${I.x}</button><button class="round mute" aria-label="Sound on or off"></button></div></div>
      <div id="shout" aria-live="polite"></div><div id="gun" class="hide"></div>
      <div id="timing" class="hide"><span></span><div><em></em></div></div>
      <div id="hand" class="hand hide">👆</div><div id="tip" class="hide"></div><button id="run" class="hide"><b>RUN!</b><span></span></button>
      <div id="pad" class="hide"><p>Drag on the pitch to aim, flick the ball up</p><div id="toss"></div><div class="seg" id="type"><button data-v="fast">Fast</button><button data-v="spin">Spin</button></div></div>
      <div class="sheet" id="menu"><div class="logo"><b>ROOFTOP</b><b>SIXER</b></div><div class="card">
        <div class="two first"><button class="big" data-play="match">Play match</button><button class="big" data-cup="open">Tournament</button></div>
        <div class="two"><button class="big" data-play="bat">Batting practice</button><button class="big" data-play="bowl">Bowling practice</button></div>
        <button class="big friends" data-go="friends">Play with friends</button>
        <button class="big faceb" data-go="face">Add your face</button>
        <div class="seg" id="level"><button data-v="chill">Chill</button><button data-v="normal">Normal</button><button data-v="pro">Pro</button></div></div></div>
      <div class="sheet hide" id="card"></div><div class="sheet hide" id="cup"></div><div class="sheet hide" id="face"></div><div class="sheet hide" id="net"></div><div id="react" class="hide">${REACT.map((r, i) => `<button data-r="${i}" aria-label="Send ${r}">${r}</button>`).join('')}</div>`;
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.$[e.id] = e;
    root.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; sfx.tick();
      if (b.dataset.cup) return this.cb.cup(b.dataset.cup as 'open'); if (b.dataset.go === 'next') return this.cb.next();
      if (b.dataset.play) this.cb.play(b.dataset.play as Mode);
      if (b.id === 'run') return; // reacts on touch, below
      if (b.id === 'quit' || b.dataset.go === 'menu') this.cb.quit();
      if (b.dataset.go === 'face') this.cb.face();
      if (b.dataset.go === 'friends') this.cb.friends(); if (b.dataset.go === 'lobby') this.cb.lobby(); if (b.dataset.r) this.cb.react(+b.dataset.r);
      if (b.dataset.go === 'resume') this.cb.resume();
      if (b.classList.contains('mute')) { setMuted(!muted); this.paint(); }
      const s = b.parentElement!.id; if (s === 'level') { this.level = b.dataset.v as Level; localStorage.setItem('rs.level', this.level); this.paint(); } if (s === 'type') { this.ball = b.dataset.v as 'fast'; this.paint(); }
    });
    this.$.run.addEventListener('pointerdown', () => this.cb.run()); this.$.run.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') this.cb.run(); });
    this.paint();
  }
  private offered = '';
  /** One more run? */
  offer(o: '' | 'good' | 'risky') { if (o === this.offered) return; const was = this.offered; this.offered = o; this.show('run', !!o); if (!o) return; this.$.run.className = o; this.$.run.lastElementChild!.textContent = o === 'good' ? 'Quick, one more' : 'Risky!'; if (!was) { this.show('tip', false); sfx.pop(); sfx.buzz(30); } }
  private paint() {
    this.root.querySelector('.mute')!.innerHTML = muted ? I.off : I.on;
    for (const [id, v] of [['level', this.level], ['type', this.ball]]) for (const b of this.$[id].querySelectorAll('button')) { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', String(b.dataset.v === v)); }
  }
  show(id: string, on: boolean) { this.$[id].classList.toggle('hide', !on); }
  screen(s: 'menu' | 'game' | 'card') { this.show('menu', s === 'menu'); this.show('hud', s === 'game'); this.show('card', s === 'card'); this.show('cup', false); if (s !== 'menu') this.show('net', false); if (s !== 'game') { this.show('react', false); this.tags([]); } if (s !== 'game') { this.offer(''); this.show('pad', false); this.tip(''); this.show('gun', false); this.show('hand', false); this.show('timing', false); this.$.shout.innerHTML = ''; for (const o of this.says) o.el.remove(); this.says = []; } }
  score(m: Match) {
    const i = m.innings, s = `${m.runs[i]}<small>/${m.wkts[i]}</small>`, el = this.$.score;
    if (el.innerHTML !== s) { el.innerHTML = s; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    const b = m.balls[i]; this.$.overs.textContent = m.mode === 'match' ? `Over ${Math.floor(b / 6)}.${b % 6} of ${OVERS}` : `${b} ball${b === 1 ? '' : 's'}`;
    this.$.need.textContent = m.mode !== 'match' ? (m.userBats ? 'Practice: no pressure' : 'Practice: get them out') : m.target ? `${m.seats ? TEAMS[1] : m.userBats ? 'You' : 'They'} need${m.seats ? 's' : ''} ${Math.max(0, m.target - m.runs[1])} off ${OVERS * 6 - b}` : `${WICKETS - m.wkts[i]} wickets left`;
    const n = m.log.filter(x => x !== 'wd').length; this.$.dots.innerHTML = m.log.slice(-7).map(x => `<i class="${x === '4' ? 'x4' : x === '6' ? 'x6' : x === 'W' ? 'w' : ''}">${x}</i>`).join('') + '<i class="e"></i>'.repeat(Math.max(0, Math.min(7 - Math.min(7, m.log.length), 6 - n)));
  }
  /** Who bowls to whom, face to face. */
  versus(a: { name: string; face: HTMLElement | null }, b: { name: string; face: HTMLElement | null }, title: string) {
    this.shout(title, '', '#ff8a3d', true, 2300); const box = document.createElement('div'); box.className = 'vs';
    [a, b].forEach((p, i) => { const d = document.createElement('div'), n = document.createElement('em'); n.textContent = p.name; const f = p.face ?? Object.assign(document.createElement('i'), { textContent: '🙂' }); d.append(f, n); box.append(d); if (!i) box.append(Object.assign(document.createElement('u'), { textContent: 'vs' })); }); this.$.shout.append(box);
  }
  /** Names over heads. */
  tags(list: { name: string; at: { x: number; y: number } | null }[]) {
    list.forEach((t, i) => { for (const o of list.slice(0, i)) if (t.at && o.at && Math.abs(t.at.x - o.at.x) < 64 && Math.abs(t.at.y - o.at.y) < 22) t.at = { x: t.at.x, y: o.at.y - 23 }; });
    while (this.names.length < list.length) { const e = document.createElement('div'); e.className = 'tag'; this.root.prepend(e); this.names.push(e); }
    if (this.$.shout.querySelector('.vs')) list = [];
    this.names.forEach((e, i) => { const t = list[i], on = !!t?.at && t.at.y > 120 && t.at.x > 8 && t.at.x < this.root.clientWidth - 8; e.style.display = on ? '' : 'none'; if (on) { if (e.textContent !== t.name) e.textContent = t.name; e.style.left = `${t.at!.x}px`; e.style.top = `${t.at!.y}px`; } });
  }
  private names: HTMLElement[] = [];
  /** The break and the end of a match between friends. */
  netCard(m: Match, bill: Bill, host: boolean, cup: Series | null = null, counted = false) {
    if (cup && m.phase === 'over') {
      const [a, b] = m.runs, [x, y] = cup.wins, w = x > y ? 0 : 1, star = cup.rows[0], T = (i: number) => TEAMS[i];
      this.$.card.innerHTML = `<div class="card cup"><h2>${counted && cup.over ? `🏆 ${T(w)} won the cup!` : a === b ? 'It\'s a tie!' : `${T(a > b ? 0 : 1)} won!`}</h2>${counted && cup.over ? '' : `<p>${T(0)} ${a}, ${T(1)} ${b}</p>`}${counted ? `<div class="wins"><b>${x}</b><span>${cup.over ? `${cup.done} matches` : cup.done >= cup.of ? 'All level. One more decides it!' : `Match ${cup.done} of ${cup.of}`}</span><b>${y}</b></div>
        <table><tr><th></th><th>Runs</th><th>Wkts</th><th>Catch</th><th>Pts</th></tr>${cup.rows.slice(0, 6).map((p, i) => `<tr class="t${p.team}"><td>${cup.over && !i ? '⭐ ' : ''}${p.name}</td><td>${p.r}</td><td>${p.w}</td><td>${p.c}</td><td>${points(p)}</td></tr>`).join('')}</table>${cup.over && star ? `<p>Star of the cup: <b>${star.name}</b></p>` : ''}` : '<p>Counting…</p>'}
        ${!counted ? '' : host ? (cup.over ? '<button class="big" data-go="lobby">Back to the team</button>' : '<button class="big" data-go="next">Next match</button>') : `<p>${cup.over ? 'The host can start another one.' : 'The host starts the next match.'}</p>`}<button class="plain" data-go="menu">Leave</button></div>`;
      return this.screen('card');
    }
    const c = this.$.card, [a, b] = m.runs, me = m.side; if (m.phase === 'break') c.innerHTML = `<div class="card"><h2>${TEAMS[0]} made ${a}</h2><p>${TEAMS[1]} needs ${a + 1} to win.</p><p>${me < 0 ? '' : me === 1 ? 'Your team bats now. ' : 'Your team bowls now. '}Starting in a moment…</p></div>`;
    else c.innerHTML = `<div class="card"><h2>${a === b ? 'It\'s a tie!' : me < 0 ? `${TEAMS[a > b ? 0 : 1]} won!` : m.result === 'win' ? 'Your team won!' : 'Your team lost'}</h2><p>${a === b ? 'Nobody happy. Play again.' : 'Losers buy the samosas.'}</p>
      <div class="bill"><div><span>${TEAMS[0]}</span><span>${a}/${m.wkts[0]}</span></div><div><span>${TEAMS[1]}</span><span>${b}/${m.wkts[1]}</span></div>${bill.best ? `<div><span>Longest six</span><span>${bill.best} m</span></div>` : ''}<div><span>Aunty's bill</span><span>₹${bill.windows * 850 + bill.lost * 40 + bill.drops * 10}</span></div></div>
      ${host ? '<button class="big" data-go="lobby">Back to the team</button>' : '<p>The host can start another match.</p>'}<div class="two" style="grid-template-columns:1fr"><button class="big" data-go="menu">Leave</button></div></div>`;
    this.screen('card');
  }
  /** The Terrace Cup: the table, and what comes next. */
  cup(c: Cup, won: number) {
    const o = rival(c), T = TEAMS4, order = table(c), me = order.indexOf(0) + 1, champ = c.champ === 0, L = { chill: 'Chill', normal: 'Normal', pro: 'Pro' }[c.level];
    this.$.cup.innerHTML = `<div class="card cup"><h2>${champ ? '🏆 You won the cup!' : c.champ !== null ? `${T[c.champ].name} won the cup` : c.final ? 'The final!' : 'Terrace Cup'}</h2>
      ${champ ? `<p>Champions of the whole terrace.${won > 1 ? ` That's ${won} cups now!` : ''} Loser buys the samosas.</p>` : c.champ !== null ? `<p>${c.final!.includes(0) ? 'So close. You lost the final.' : `You came ${me === 3 ? 'third' : 'last'}, and only two reach the final.`}</p>` : ''}
      <table><tr><th></th><th>Played</th><th>Won</th><th>+/−</th><th>Pts</th></tr>${order.map((i, k) => { const r = c.rows[i]; return `<tr class="${i ? '' : 'me'}${k === 1 ? ' cut' : ''}"><td>${T[i].name}</td><td>${r.p}</td><td>${r.w}</td><td>${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${Math.abs(r.diff)}</td><td>${r.pts}</td></tr>`; }).join('')}</table>
      ${c.news && !champ ? `<p class="news">${c.news}</p>` : ''}
      ${o ? `<p><b>${c.final ? 'Final' : `Match ${c.round + 1} of 3`}: you v ${T[o].name}</b><br>${T[o].note}. ${L}.</p><button class="big" data-cup="play">${c.final ? 'Play the final' : 'Play'}</button>` : '<button class="big" data-cup="new">Play a new cup</button>'}
      <div class="two" style="grid-template-columns:${o && c.round ? '1fr 1fr' : '1fr'}"><button class="big" data-go="menu">Menu</button>${o && c.round ? '<button class="big" data-cup="new">Start again</button>' : ''}</div></div>`;
    this.screen('card'); this.show('card', false); this.show('cup', true);
  }
  shout(big: string, small = '', color = '#ff4d6d', little = false, ms = 1700) { this.show('gun', false); const e = this.$.shout; e.className = little ? 's' : ''; e.style.setProperty('--c', color); e.innerHTML = `<b>${big}</b>${small ? `<span>${small}</span>` : ''}`; this.shoutT = performance.now() + ms; }
  say(text: string, at: () => { x: number; y: number } | null, loud = false, ms = 1900, cls = '') { const el = document.createElement('div'); el.className = 'say ' + cls + (loud ? ' loud' : ''); el.textContent = text; this.root.prepend(el); this.says.push({ el, at, until: performance.now() + ms }); }
  tip(t: string) { this.$.tip.textContent = t; this.show('tip', !!t); }
  gun(kmh: number, name: string) { const g = this.$.gun; g.innerHTML = `${kmh}<small>${name}</small>`; g.classList.remove('hide'); g.style.animation = 'none'; void g.offsetWidth; g.style.animation = ''; }
  timing(err: number, w: number, perfect: number, reach: boolean, wrong = false) {
    const t = this.$.timing, a = Math.abs(err); t.children[0].textContent = !reach ? 'Out of reach' : a <= perfect ? 'Perfect!' : a > w ? (err < 0 ? 'Way too early' : 'Way too late') : a > w * 0.45 ? (err < 0 ? 'Early' : 'Late') : err < 0 ? 'A touch early' : 'A touch late'; if (wrong && reach && a <= w) t.children[0].textContent = a <= w * 0.45 ? 'Good timing, wrong way!' : 'Wrong way!';
    (t.querySelector('em') as HTMLElement).style.left = `${50 + Math.max(-49, Math.min(49, (err / w) * 42))}%`; this.show('timing', true); this.timingT = performance.now() + 1200;
  }
  card(m: Match, bill: Bill, foe = '') {
    const c = this.$.card, [a, b] = m.runs;
    if (m.phase === 'break') c.innerHTML = `<div class="card"><h2>You made ${a}</h2><p>${foe || 'They'} need ${a + 1} to win. Now you bowl!</p><p>Mix fast and spin. Bowl the same ball twice and they will read it.</p><button class="big" data-go="resume">Bowl</button></div>`;
    else {
      const w = bill.windows * 850, l = bill.lost * 40, d = bill.drops * 10, left = WICKETS - m.wkts[1];
      c.innerHTML = `<div class="card"><h2>${m.result === 'win' ? 'You won!' : m.result === 'tie' ? 'It\'s a tie!' : foe ? `${foe} won` : 'They won'}</h2><p>${m.result === 'win' ? `By ${a - b} runs. Loser buys the samosas.` : m.result === 'tie' ? 'Nobody happy. Play again.' : `With ${left} wicket${left === 1 ? '' : 's'} left. The pitch was tilted, obviously.`}</p>
        <div class="bill"><div><span>You ${a}/${m.wkts[0]}</span><span>They ${b}/${m.wkts[1]}</span></div>${bill.best ? `<div><span>Longest six</span><span>${bill.best} m</span></div>` : ''}<div><span>Windows broken × ${bill.windows}</span><span>₹${w}</span></div><div><span>Lost balls × ${bill.lost}</span><span>₹${l}</span></div><div><span>Dropped catches × ${bill.drops}</span><span>₹${d}</span></div><div><span>Aunty's bill</span><span>₹${w + l + d}</span></div></div>
        ${foe ? '<button class="big" data-cup="open">Points table</button>' : '<button class="big" data-play="match">Play again</button>'}<div class="two" style="grid-template-columns:1fr"><button class="big" data-go="menu">Menu</button></div></div>`;
    }
    this.screen('card');
  }
  frame() {
    const now = performance.now(); if (this.shoutT && now > this.shoutT) { this.shoutT = 0; this.$.shout.innerHTML = ''; } if (this.timingT && now > this.timingT) { this.timingT = 0; this.show('timing', false); }
    const W = this.root.clientWidth;
    this.says = this.says.filter(s => { const p = now < s.until ? s.at() : null; if (now >= s.until) { s.el.remove(); return false; } s.el.style.display = p && p.y > -40 ? '' : 'none'; if (p) { const h = Math.min(100, s.el.offsetWidth / 2) + 8; s.el.style.left = `${Math.max(h, Math.min(W - h, p.x))}px`; s.el.style.top = `${Math.max(this.shoutT ? this.$.shout.offsetTop + this.$.shout.offsetHeight + s.el.offsetHeight + 12 : 175, p.y)}px`; } return true; });
  }
}
