// "Play with friends": make or join a room, see who is here (with their faces), pick teams, start.
import type { Face } from './face';
import { MAX, TEAM, type Room } from './net/room';
import { cleanCode, newCode } from './net/transport';
import { TEAMS } from './ui';

interface Hooks { open(code: string, create: boolean): Promise<Room>; leave(): void; close(): void; face(): void; start(): void; faceOf(id: string): Face | null; name(n: string): void }
const esc = (s: string) => s.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
/** A round-able cut-out of a face from its photo. */
export function thumb(f: Face, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas'), s = f.canvas.width, xs = f.uv.filter((_, k) => k % 2 === 0), ys = f.uv.filter((_, k) => k % 2 === 1); c.width = c.height = size;
  const x = Math.min(...xs) * s, y = Math.min(...ys) * s, w = Math.max(...xs) * s - x, h = Math.max(...ys) * s - y, q = Math.max(w, h); c.getContext('2d')!.drawImage(f.canvas, x + (w - q) / 2, y + (h - q) / 2, q, q, 0, 0, size, size); return c;
}
export class Lobby {
  code = ''; room: Room | null = null; private note = ''; private busy = false; private opened = 0; private last = '';
  /** the room link as a QR code, for friends standing next to you: [link, picture] */
  private qr: [string, string] = ['', '']; private big = false;
  private get link() { return location.href.split('#')[0] + '#' + this.code; }
  private async makeQr() {
    const link = this.link; if (this.qr[0] === link) return; this.qr = [link, ''];
    try { const { default: make } = await import('qrcode-generator'), q = make(0, 'M'); q.addData(link); q.make(); if (this.qr[0] !== link) return; this.qr[1] = q.createDataURL(8, 32); this.paint(); } catch (e) { console.warn(e); this.qr[0] = ''; }
  }
  constructor(private el: HTMLElement, private h: Hooks) {
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (!b || (b as HTMLButtonElement).disabled) return;
      const n = b.dataset.n;
      if (n === 'create') void this.enter(newCode(), true);
      if (n === 'join') this.join();
      if (n === 'back') { if (this.room || this.busy) { this.drop(); this.paint(); } else { this.hide(); this.h.close(); } }
      if (n === 'share') void this.share();
      if (n === 'qr') { this.big = !this.big; this.paint(); }
      if (n === 'team' && this.room) { const me = this.room.player(this.room.me.id); if (me) this.room.team(me.team ? 0 : 1); }
      if (n === 'start') this.h.start();
      if (n === 'face') this.h.face();
    });
    el.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.name === 'code') i.value = cleanCode(i.value); if (i.name === 'you') this.h.name(i.value); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLInputElement).name === 'code') this.join(); });
  }
  get name() { return (localStorage.getItem('rs.name') || '').slice(0, 12); }
  private join() { const c = cleanCode((this.el.querySelector('[name=code]') as HTMLInputElement).value); if (c.length < 5) { this.note = 'The room code has 5 letters.'; this.paint(true); return; } void this.enter(c, false); }
  show(code = '') { this.el.classList.remove('hide'); this.last = ''; this.paint(); const i = this.el.querySelector<HTMLInputElement>('[name=code]'); if (i && code) i.value = code; }
  hide() { this.el.classList.add('hide'); }
  get visible() { return !this.el.classList.contains('hide'); }
  async enter(code: string, create: boolean) {
    this.code = code; this.note = ''; this.busy = true; this.opened = performance.now(); this.paint();
    try { const r = await this.h.open(code, create); if (this.code !== code) return; this.room = r; history.replaceState(null, '', '#' + code); if (create) sessionStorage.setItem('rs.host', code); }
    catch (e) { console.warn(e); this.note = 'Could not connect. Check your internet and try again.'; this.code = ''; }
    this.busy = false; this.paint();
  }
  drop() { this.room = null; this.code = ''; this.busy = false; this.note = ''; this.last = ''; this.big = false; sessionStorage.removeItem('rs.host'); history.replaceState(null, '', location.pathname + location.search); this.h.leave(); }
  private async share() {
    const url = this.link;
    try { if (navigator.share) { await navigator.share({ title: 'Rooftop Sixer', text: `Come and play terrace cricket! Room ${this.code}`, url }); return; } } catch { return; /* closed the share sheet */ }
    try { await navigator.clipboard.writeText(url); this.note = 'Link copied. Send it to your friends.'; } catch { this.note = `Tell your friends the code: ${this.code}`; } this.paint();
  }
  /** Called now and then, and whenever the room changes. */
  paint(keep = false) {
    if (!this.visible) return; const r = this.room, el = this.el; el.classList.add('net');
    let html: string;
    if (!this.code) {
      const was = keep ? (el.querySelector('[name=code]') as HTMLInputElement | null)?.value ?? '' : '';
      html = `<div class="card"><h2>Play with friends</h2><input name="you" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="off" value="${esc(this.name)}"><button class="big" data-n="create">Make a room</button><div class="join"><input name="code" maxlength="5" placeholder="Room code" aria-label="Room code" autocomplete="off" autocapitalize="characters" value="${esc(was)}"><button class="big friends" data-n="join">Join</button></div><p aria-live="polite">${this.note || 'Up to 6 players, each on their own phone.'}</p><div class="two" style="grid-template-columns:1fr"><button class="big" data-n="back">Back</button></div></div>`;
    } else if (!r || !r.inRoom) {
      const long = performance.now() - this.opened > 12000;
      html = `<div class="card"><h2>Joining ${this.code}…</h2><p aria-live="polite">${r?.full ? 'This room is full: 6 players at most.' : long ? 'Nobody has answered yet. Check the code, and ask the person who made the room to keep the game open on their screen. Some office or college networks block phone-to-phone games; mobile data often works.' : 'Looking for your friends.'}</p><div class="two" style="grid-template-columns:1fr"><button class="big" data-n="back">Cancel</button></div></div>`;
    } else {
      if (r.isHost) void this.makeQr(); const pic = r.isHost && this.qr[0] === this.link ? this.qr[1] : '';
      const on = r.players.filter(p => p.on).length, me = r.player(r.me.id)!;
      const row = (t: number) => r.players.filter(p => p.team === t).map(p => `<div class="pl${p.on ? '' : ' off'}${p.id === me.id ? ' me' : ''}"><i data-p="${esc(p.id)}">${p.face && !r.hasFace(p) ? '⏳' : '🙂'}</i><span>${esc(p.name)}${p.id === r.host ? ' 👑' : ''}</span></div>`).join('');
      html = `<div class="card"><div class="invite${pic ? ' has' : ''}${pic && this.big ? ' zoom' : ''}">${pic ? `<button class="qr" data-n="qr" aria-label="${this.big ? 'Make the QR code smaller' : 'Make the QR code bigger'}"><img src="${pic}" alt="QR code that opens this room"></button>` : ''}<div><p>${pic ? 'Scan, or type the code' : 'Room code'}</p><div class="code">${this.code}</div><button class="big friends" data-n="share">Invite friends</button></div></div><div class="teams">${[0, 1].map(t => `<div><b>${TEAMS[t]}</b>${row(t)}</div>`).join('')}</div>
        <div class="two"><button class="big" data-n="team" ${r.players.filter(p => p.team !== me.team).length >= TEAM ? 'disabled' : ''}>Switch team</button><button class="big" data-n="face">${me.face ? 'Change face' : 'Add your face'}</button></div>
        ${r.isHost ? `<button class="big" data-n="start" ${on < 2 ? 'disabled' : ''}>${on < 2 ? 'Waiting for friends' : 'Start match'}</button>` : ''}<p aria-live="polite">${this.note || (r.isHost ? `${r.players.length} of ${MAX} players. Your face shows on everyone's phone.` : 'The host starts the match. Your face shows on everyone\'s phone.')}</p><button class="plain" data-n="back">Leave room</button></div>`;
    }
    const key = html + (r ? r.players.map(p => p.face + r.hasFace(p) + !!this.h.faceOf(p.id)).join() : ''); if (key === this.last) return; this.last = key; el.innerHTML = html;
    for (const i of el.querySelectorAll<HTMLElement>('[data-p]')) { // their real face, cut round
      const f = this.h.faceOf(i.dataset.p!); if (f) i.replaceWith(thumb(f, 108));
    }
  }
}
