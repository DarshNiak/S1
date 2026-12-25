import { muted, setMuted, sfx } from './audio';
import { OVERS, WICKETS, type Level, type Match, type Mode } from './sim/match';

const I = { x: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg>', on: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 010 7M19 6a9 9 0 010 12"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5"/></svg>' };
export interface Bill { windows: number; lost: number; drops: number; best: number }

export class Ui {
  private $: Record<string, HTMLElement> = {}; private says: { el: HTMLElement; at: () => { x: number; y: number } | null; until: number }[] = []; private shoutT = 0; private timingT = 0;
  level: Level = (localStorage.getItem('rs.level') as Level) || 'normal'; ball: 'fast' | 'spin' = 'fast';
  constructor(private root: HTMLElement, private cb: { play(m: Mode): void; quit(): void; resume(): void; face(): void }) {
    if (!['chill', 'normal', 'pro'].includes(this.level)) this.level = 'normal';
    root.innerHTML = `
      <div class="top hide" id="hud"><div class="board"><div class="l"><div class="score" id="score"></div><div><div class="overs" id="overs"></div><div class="need" id="need"></div></div></div><div class="dots" id="dots"></div></div>
        <div class="side"><button class="round" id="quit" aria-label="Back to menu">${I.x}</button><button class="round mute" aria-label="Sound on or off"></button></div></div>
      <div id="shout" aria-live="polite"></div><div id="gun" class="hide"></div>
      <div id="timing" class="hide"><span></span><div><em></em></div></div>
      <div id="hand" class="hand hide">👆</div><div id="tip" class="hide"></div>
      <div id="pad" class="hide"><p>Drag on the pitch to aim, flick the ball up</p><div id="toss"></div><div class="seg" id="type"><button data-v="fast">Fast</button><button data-v="spin">Spin</button></div></div>
      <div class="sheet" id="menu"><div class="logo"><b>ROOFTOP</b><b>SIXER</b></div><div class="card">
        <button class="big" data-play="match">Play match</button>
        <div class="two"><button class="big" data-play="bat">Batting practice</button><button class="big" data-play="bowl">Bowling practice</button></div>
        <button class="big faceb" data-go="face">Add your face</button>
        <div class="seg" id="level"><button data-v="chill">Chill</button><button data-v="normal">Normal</button><button data-v="pro">Pro</button></div></div></div>
      <div class="sheet hide" id="card"></div><div class="sheet hide" id="face"></div>`;
    for (const e of root.querySelectorAll<HTMLElement>('[id]')) this.$[e.id] = e;
    root.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return; sfx.tick();
      if (b.dataset.play) this.cb.play(b.dataset.play as Mode);
      if (b.id === 'quit' || b.dataset.go === 'menu') this.cb.quit();
      if (b.dataset.go === 'face') this.cb.face();
      if (b.dataset.go === 'resume') this.cb.resume();
      if (b.classList.contains('mute')) { setMuted(!muted); this.paint(); }
      const s = b.parentElement!.id; if (s === 'level') { this.level = b.dataset.v as Level; localStorage.setItem('rs.level', this.level); this.paint(); } if (s === 'type') { this.ball = b.dataset.v as 'fast'; this.paint(); }
    });
    this.paint();
  }
  private paint() {
    this.root.querySelector('.mute')!.innerHTML = muted ? I.off : I.on;
    for (const [id, v] of [['level', this.level], ['type', this.ball]]) for (const b of this.$[id].querySelectorAll('button')) { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', String(b.dataset.v === v)); }
  }
  show(id: string, on: boolean) { this.$[id].classList.toggle('hide', !on); }
  screen(s: 'menu' | 'game' | 'card') { this.show('menu', s === 'menu'); this.show('hud', s === 'game'); this.show('card', s === 'card'); if (s !== 'game') { this.show('pad', false); this.tip(''); this.show('gun', false); this.show('hand', false); this.show('timing', false); this.$.shout.innerHTML = ''; for (const o of this.says) o.el.remove(); this.says = []; } }
  score(m: Match) {
    const i = m.innings, s = `${m.runs[i]}<small>/${m.wkts[i]}</small>`, el = this.$.score;
    if (el.innerHTML !== s) { el.innerHTML = s; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    const b = m.balls[i]; this.$.overs.textContent = m.mode === 'match' ? `Over ${Math.floor(b / 6)}.${b % 6} of ${OVERS}` : `${b} ball${b === 1 ? '' : 's'}`;
    this.$.need.textContent = m.mode !== 'match' ? (m.userBats ? 'Practice: no pressure' : 'Practice: get them out') : m.target ? `${m.userBats ? 'You' : 'They'} need ${Math.max(0, m.target - m.runs[1])} off ${OVERS * 6 - b}` : `${WICKETS - m.wkts[i]} wickets left`;
    const n = m.log.filter(x => x !== 'wd').length; this.$.dots.innerHTML = m.log.slice(-7).map(x => `<i class="${x === '4' ? 'x4' : x === '6' ? 'x6' : x === 'W' ? 'w' : ''}">${x}</i>`).join('') + '<i class="e"></i>'.repeat(Math.max(0, Math.min(7 - Math.min(7, m.log.length), 6 - n)));
  }
  shout(big: string, small = '', color = '#ff4d6d', little = false, ms = 1700) { this.show('gun', false); const e = this.$.shout; e.className = little ? 's' : ''; e.style.setProperty('--c', color); e.innerHTML = `<b>${big}</b>${small ? `<span>${small}</span>` : ''}`; this.shoutT = performance.now() + ms; }
  say(text: string, at: () => { x: number; y: number } | null, loud = false, ms = 1900) { const el = document.createElement('div'); el.className = 'say' + (loud ? ' loud' : ''); el.textContent = text; this.root.prepend(el); this.says.push({ el, at, until: performance.now() + ms }); }
  tip(t: string) { this.$.tip.textContent = t; this.show('tip', !!t); }
  gun(kmh: number, name: string) { const g = this.$.gun; g.innerHTML = `${kmh}<small>${name}</small>`; g.classList.remove('hide'); g.style.animation = 'none'; void g.offsetWidth; g.style.animation = ''; }
  timing(err: number, w: number, perfect: number, reach: boolean) {
    const t = this.$.timing, a = Math.abs(err); t.children[0].textContent = !reach ? 'Out of reach' : a <= perfect ? 'Perfect!' : a > w ? (err < 0 ? 'Way too early' : 'Way too late') : a > w * 0.45 ? (err < 0 ? 'Early' : 'Late') : err < 0 ? 'A touch early' : 'A touch late';
    (t.querySelector('em') as HTMLElement).style.left = `${50 + Math.max(-49, Math.min(49, (err / w) * 42))}%`; this.show('timing', true); this.timingT = performance.now() + 1200;
  }
  card(m: Match, bill: Bill) {
    const c = this.$.card, [a, b] = m.runs;
    if (m.phase === 'break') c.innerHTML = `<div class="card"><h2>You made ${a}</h2><p>They need ${a + 1} to win. Now you bowl!</p><p>Mix fast and spin. Bowl the same ball twice and they will read it.</p><button class="big" data-go="resume">Bowl</button></div>`;
    else {
      const w = bill.windows * 850, l = bill.lost * 40, d = bill.drops * 10, left = WICKETS - m.wkts[1];
      c.innerHTML = `<div class="card"><h2>${m.result === 'win' ? 'You won!' : m.result === 'tie' ? 'It\'s a tie!' : 'They won'}</h2><p>${m.result === 'win' ? `By ${a - b} runs. Loser buys the samosas.` : m.result === 'tie' ? 'Nobody happy. Play again.' : `With ${left} wicket${left === 1 ? '' : 's'} left. The pitch was tilted, obviously.`}</p>
        <div class="bill"><div><span>You ${a}/${m.wkts[0]}</span><span>They ${b}/${m.wkts[1]}</span></div>${bill.best ? `<div><span>Longest six</span><span>${bill.best} m</span></div>` : ''}<div><span>Windows broken × ${bill.windows}</span><span>₹${w}</span></div><div><span>Lost balls × ${bill.lost}</span><span>₹${l}</span></div><div><span>Dropped catches × ${bill.drops}</span><span>₹${d}</span></div><div><span>Aunty's bill</span><span>₹${w + l + d}</span></div></div>
        <button class="big" data-play="match">Play again</button><div class="two" style="grid-template-columns:1fr"><button class="big" data-go="menu">Menu</button></div></div>`;
    }
    this.screen('card');
  }
  frame() {
    const now = performance.now(); if (this.shoutT && now > this.shoutT) { this.shoutT = 0; this.$.shout.innerHTML = ''; } if (this.timingT && now > this.timingT) { this.timingT = 0; this.show('timing', false); }
    const W = this.root.clientWidth;
    this.says = this.says.filter(s => { const p = now < s.until ? s.at() : null; if (now >= s.until) { s.el.remove(); return false; } s.el.style.display = p && p.y > -40 ? '' : 'none'; if (p) { const h = Math.min(100, s.el.offsetWidth / 2) + 8; s.el.style.left = `${Math.max(h, Math.min(W - h, p.x))}px`; s.el.style.top = `${Math.max(this.shoutT ? this.$.shout.offsetTop + this.$.shout.offsetHeight + s.el.offsetHeight + 12 : 175, p.y)}px`; } return true; });
  }
}
