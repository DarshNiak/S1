// "Play with friends": make or join a room, see who is here (with their faces), pick teams, start.
import type { Face } from './face';
import { MAX, TEAM, type Room } from './net/room';
import { cleanCode, newCode } from './net/transport';
import { LanTransport } from './net/lan';
import type { Transport } from './net/transport';
import { openCamera, qrPicture, scan } from './qr';
import { TEAMS } from './ui';

interface Hooks { open(code: string, create: boolean, net?: Transport): Promise<Room>; leave(): void; close(): void; face(): void; start(): void; faceOf(id: string): Face | null; name(n: string): void }
const esc = (s: string) => s.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
/** A round-able cut-out of a face from its photo. */
export function thumb(f: Face, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas'), s = f.canvas.width, xs = f.uv.filter((_, k) => k % 2 === 0), ys = f.uv.filter((_, k) => k % 2 === 1); c.width = c.height = size;
  const x = Math.min(...xs) * s, y = Math.min(...ys) * s, w = Math.max(...xs) * s - x, h = Math.max(...ys) * s - y, q = Math.max(w, h); c.getContext('2d')!.drawImage(f.canvas, x + (w - q) / 2, y + (h - q) / 2, q, q, 0, 0, size, size); return c;
}
export class Lobby {
  code = ''; room: Room | null = null; private note = ''; private busy = false; private opened = 0; private last = '';
  /** the room link as a QR code, for friends standing next to you: [link, picture] */
  /** how many matches the host wants */
  of = 1;
  private qr: [string, string] = ['', '']; private big = false;
  private get link() { return location.href.split('#')[0] + '#' + this.code; }
  private async makeQr() {
    const link = this.link; if (this.qr[0] === link) return; this.qr = [link, ''];
    try { const p = await qrPicture(link); if (this.qr[0] !== link) return; this.qr[1] = p; this.paint(); } catch (e) { console.warn(e); this.qr[0] = ''; }
  }
  // ---------------------------------------------------------------- same Wi-Fi, no internet
  private lan: LanTransport | null = null; private step: '' | 'choose' | 'find' | 'show' | 'add' | 'read' = ''; private pic = ''; private stopScan: (() => void) | null = null;
  private wait: string | null = null; private had = 0;
  private go(step: Lobby['step'], note = '') { this.stopScan?.(); this.stopScan = null; this.step = step; this.note = note; this.paint(); }
  /** Asking for the camera first has a second use: only then do browsers tell a friend's phone our real Wi-Fi address. */
  private async lanHost() {
    let cam: MediaStream | null = null; this.note = 'Opening the camera…'; this.paint();
    try { cam = await openCamera(); } catch { return this.go('choose', 'The camera is needed to scan your friends\' phones. Allow it in your browser settings.'); }
    const net = this.lan = new LanTransport(); net.onTrouble = () => { this.note = 'That did not connect. Are both phones on the same Wi-Fi? Try again.'; this.paint(); };
    this.step = ''; await this.enter('LAN', true, net); if (this.lan !== net) return cam.getTracks().forEach(t => t.stop());
    await this.lanAdd(cam);
  }
  private async lanAdd(cam?: MediaStream) {
    const net = this.lan; if (!net) return; this.pic = ''; this.go('add');
    try { cam ??= await openCamera().catch(() => undefined); const p = await qrPicture(location.href.split('#')[0] + '#' + await net.offer(), 'L'); if (this.lan === net && this.step === 'add') { this.pic = p; this.paint(); } }
    catch (e) { console.warn(e); this.go('', 'Could not find this phone\'s Wi-Fi. Join a Wi-Fi or turn on a hotspot, then try again.'); } finally { cam?.getTracks().forEach(t => t.stop()); }
  }
  /** Scanned by a friend, in the game or with the phone's own camera (then it arrives in the address). */
  async lanJoin(text: string) {
    history.replaceState(null, '', location.pathname + location.search); if (!this.name) { this.wait = text; return this.go('choose'); } this.wait = null;
    this.go('show'); this.pic = ''; const net = new LanTransport(); this.lan = net;
    try { const a = await net.accept(text); await this.enter('LAN', false, net); net.onTrouble = () => { this.note = 'That did not connect. Are both phones on the same Wi-Fi? Go back and scan again.'; this.paint(); }; this.pic = await qrPicture(a, 'L'); this.paint(); }
    catch (e) { console.warn(e); this.drop(); this.go('choose', 'That code did not work. Ask your friend for a new one.'); }
  }
  /** The camera half of either phone. */
  read(text: string): boolean {
    const t = text.includes('#') ? text.slice(text.indexOf('#') + 1) : text;
    if (this.step === 'find' && /^[A-Z0-9]{5}$/.test(t)) { this.go(''); void this.enter(t, false); return true; } // an ordinary room code: fine too
    if (this.step === 'find' && t.startsWith('L~')) { void this.lanJoin(t); return true; }
    if (this.step === 'read' && t.startsWith('M~') && this.lan && !this.lan.expects(t)) { this.el.querySelector('p')!.textContent = 'That is an old code. Your friend must scan your newest code first.'; return false; }
    if (this.step === 'read' && t.startsWith('M~') && this.lan) { this.had = this.room?.players.filter(p => p.on).length ?? 0; this.lan.finish(t).then(() => this.go('', 'Connecting…')).catch(e => { console.warn(e); void this.lanAdd().then(() => { this.note = 'That code did not work. Let your friend scan this new one.'; this.paint(); }); }); this.stopScan = null; return true; }
    return false;
  }
  private async camera() {
    const v = this.el.querySelector('video'); if (!v) return; const step = this.step;
    try { const stop = await scan(v, t => this.read(t)); if (this.step !== step || !v.isConnected) stop(); else this.stopScan = stop; } catch (e) { console.warn(e); this.go(step === 'read' ? 'add' : 'choose', 'The camera is blocked. Allow it in your browser settings.'); }
  }
  constructor(private el: HTMLElement, private h: Hooks) {
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (!b || (b as HTMLButtonElement).disabled) return;
      const n = b.dataset.n;
      if (n === 'create') void this.enter(newCode(), true);
      if (n === 'join') this.join();
      if (n === 'lan') this.go('choose'); if (n === 'lanhost') void this.lanHost(); if (n === 'find') this.go('find'); if (n === 'add') void this.lanAdd(); if (n === 'read') this.go('read');
      if (n === 'lango' && this.wait) { if (this.name) void this.lanJoin(this.wait); else { this.note = 'Type your name first.'; this.paint(); } }
      if (n === 'up') { this.wait = null; this.go(this.room ? (this.step === 'read' ? 'add' : '') : this.step === 'find' ? 'choose' : ''); }
      if (n === 'back') { if (this.room || this.busy) { this.drop(); this.paint(); } else { this.hide(); this.h.close(); } }
      if (n === 'share') void this.share();
      if (n === 'qr') { this.big = !this.big; this.paint(); }
      if (n === 'team' && this.room) { const me = this.room.player(this.room.me.id); if (me) this.room.team(me.team ? 0 : 1); }
      if (n === 'start') this.h.start(); if (n === 'of') { this.of = +b.dataset.v!; this.paint(); } if (n === 'endcup') this.room?.endCup();
      if (n === 'face') this.h.face();
    });
    el.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.name === 'code') i.value = cleanCode(i.value); if (i.name === 'you') this.h.name(i.value); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLInputElement).name === 'code') this.join(); });
  }
  get name() { return (localStorage.getItem('rs.name') || '').slice(0, 12); }
  private join() { const c = cleanCode((this.el.querySelector('[name=code]') as HTMLInputElement).value); if (c.length < 5) { this.note = 'The room code has 5 letters.'; this.paint(true); return; } void this.enter(c, false); }
  show(code = '') { this.el.classList.remove('hide'); this.last = ''; this.paint(); const i = this.el.querySelector<HTMLInputElement>('[name=code]'); if (i && code) i.value = code; }
  hide() { this.stopScan?.(); this.stopScan = null; if (this.step === 'read' || this.step === 'add') this.step = ''; this.el.classList.add('hide'); }
  get visible() { return !this.el.classList.contains('hide'); }
  async enter(code: string, create: boolean, net?: Transport) {
    this.code = code; this.note = ''; this.busy = true; this.opened = performance.now(); this.paint();
    try { const r = await this.h.open(code, create, net); if (this.code !== code) return; this.room = r; if (!net) history.replaceState(null, '', '#' + code); if (create && !net) sessionStorage.setItem('rs.host', code); }
    catch (e) { console.warn(e); this.note = 'Could not connect. Check your internet and try again.'; this.code = ''; }
    this.busy = false; this.paint();
  }
  drop() { this.stopScan?.(); this.stopScan = null; this.step = ''; this.pic = ''; if (!this.room) this.lan?.leave(); this.lan = null; this.room = null; this.code = ''; this.busy = false; this.note = ''; this.last = ''; this.big = false; sessionStorage.removeItem('rs.host'); history.replaceState(null, '', location.pathname + location.search); this.h.leave(); }
  private async share() {
    const url = this.link;
    try { if (navigator.share) { await navigator.share({ title: 'Rooftop Sixer', text: `Come and play terrace cricket! Room ${this.code}`, url }); return; } } catch { return; /* closed the share sheet */ }
    try { await navigator.clipboard.writeText(url); this.note = 'Link copied. Send it to your friends.'; } catch { this.note = `Tell your friends the code: ${this.code}`; } this.paint();
  }
  /** Called now and then, and whenever the room changes. */
  paint(keep = false) {
    if (!this.visible) return; const r = this.room, el = this.el; el.classList.add('net');
    let html: string, live = false; const lan = this.code === 'LAN', up = (t = 'Back') => `<div class="two" style="grid-template-columns:1fr"><button class="big" data-n="up">${t}</button></div>`, you = `<input name="you" maxlength="12" placeholder="Your name" aria-label="Your name" autocomplete="off" value="${esc(this.name)}">`, note = (t: string) => `<p aria-live="polite">${this.note || t}</p>`;
    const frame = this.pic ? `<div class="qr wide"><img src="${this.pic}" alt="QR code for your friend"></div>` : '<div class="qr wide wait">One moment…</div>';
    if (r && this.note === 'Connecting…' && r.players.filter(p => p.on).length > this.had) this.note = '';
    if (r && this.step === 'show' && r.inRoom) { this.step = ''; this.pic = ''; this.note = ''; } // the friend is in
    if (this.step === 'choose') html = `<div class="card"><h2>Same Wi-Fi</h2>${this.wait ? `${you}<button class="big" data-n="lango">Join the room</button>${note('Your friend\'s room is ready.')}` : `<p>For phones on one Wi-Fi or one phone's hotspot. Works without internet.</p>${you}<button class="big" data-n="lanhost">Make a room here</button><button class="big friends" data-n="find">Scan a friend's code</button>${note('')}`}${up()}</div>`;
    else if (this.step === 'find' || this.step === 'read') { live = true; html = `<div class="card"><h2>${this.step === 'find' ? 'Scan the host\'s phone' : 'Scan your friend\'s phone'}</h2><div class="frame"><video playsinline muted></video></div>${note(this.step === 'find' ? 'Point at the QR code on their screen.' : 'Point at the QR code that is now on their screen.')}${up()}</div>`; }
    else if (this.step === 'add') html = `<div class="card"><h2>Add a friend</h2>${frame}<p aria-live="polite">${this.note || '<b>1.</b> Your friend scans this. Their phone then shows a code too.'}</p><button class="big friends" data-n="read" ${this.pic ? '' : 'disabled'}><span>2.</span> Scan their phone</button>${up('Back to the room')}</div>`;
    else if (this.step === 'show') html = `<div class="card"><h2>Show this to the host</h2>${frame}${note('They tap "Scan their phone" and point the camera here. Keep this open.')}<div class="two" style="grid-template-columns:1fr"><button class="big" data-n="back">Cancel</button></div></div>`;
    else if (!this.code) {
      const was = keep ? (el.querySelector('[name=code]') as HTMLInputElement | null)?.value ?? '' : '';
      html = `<div class="card"><h2>Play with friends</h2>${you}<button class="big" data-n="create">Make a room</button><div class="join"><input name="code" maxlength="5" placeholder="Room code" aria-label="Room code" autocomplete="off" autocapitalize="characters" value="${esc(was)}"><button class="big friends" data-n="join">Join</button></div><button class="big wifi" data-n="lan">Same Wi-Fi, no internet</button><p aria-live="polite">${this.note || 'Up to 6 players, each on their own phone.'}</p><div class="two" style="grid-template-columns:1fr"><button class="big" data-n="back">Back</button></div></div>`;
    } else if (!r || !r.inRoom) {
      const long = performance.now() - this.opened > 12000;
      html = `<div class="card"><h2>Joining ${this.code}…</h2><p aria-live="polite">${r?.full ? 'This room is full: 6 players at most.' : long ? 'Nobody has answered yet. Check the code, and ask the person who made the room to keep the game open on their screen. Some office or college networks block phone-to-phone games; mobile data often works.' : 'Looking for your friends.'}</p><div class="two" style="grid-template-columns:1fr"><button class="big" data-n="back">Cancel</button></div></div>`;
    } else {
      if (r.isHost && !lan) void this.makeQr(); const pic = r.isHost && !lan && this.qr[0] === this.link ? this.qr[1] : '';
      const on = r.players.filter(p => p.on).length, me = r.player(r.me.id)!;
      const row = (t: number) => r.players.filter(p => p.team === t).map(p => `<div class="pl${p.on ? '' : ' off'}${p.id === me.id ? ' me' : ''}"><i data-p="${esc(p.id)}">${p.face && !r.hasFace(p) ? '⏳' : '🙂'}</i><span>${esc(p.name)}${p.id === r.host ? ' 👑' : ''}<small data-ms="${esc(p.id)}"></small></span></div>`).join('');
      const invite = lan ? `<h2>Same Wi-Fi room</h2>${r.isHost && r.players.length < MAX && this.lan ? '<button class="big friends" data-n="add">Add a friend</button>' : ''}` : `<div class="invite${pic ? ' has' : ''}${pic && this.big ? ' zoom' : ''}">${pic ? `<button class="qr" data-n="qr" aria-label="${this.big ? 'Make the QR code smaller' : 'Make the QR code bigger'}"><img src="${pic}" alt="QR code that opens this room"></button>` : ''}<div><p>${pic ? 'Scan, or type the code' : 'Room code'}</p><div class="code">${this.code}</div><button class="big friends" data-n="share">Invite friends</button></div></div>`;
      html = `<div class="card">${invite}<div class="teams">${[0, 1].map(t => `<div><b>${TEAMS[t]}</b>${row(t)}</div>`).join('')}</div>
        <div class="two"><button class="big" data-n="team" ${r.cup || r.players.filter(p => p.team !== me.team).length >= TEAM ? 'disabled' : ''}>Switch team</button><button class="big" data-n="face">${me.face ? 'Change face' : 'Add your face'}</button></div>
        ${r.isHost && on > 1 && !r.cup ? `<div class="seg">${[[1, 'One match'], [3, 'Best of 3'], [5, 'Best of 5']].map(([v, t]) => `<button data-n="of" data-v="${v}" class="${v === this.of ? 'on' : ''}" aria-pressed="${v === this.of}">${t}</button>`).join('')}</div>` : ''}${r.cup ? `<p><b>Cup: ${TEAMS[0]} ${r.cup.wins[0]}, ${TEAMS[1]} ${r.cup.wins[1]}</b>${r.isHost ? ' <button class="plain" data-n="endcup">Stop the cup</button>' : ''}</p>` : ''}${r.isHost ? `<button class="big" data-n="start" ${on < 2 ? 'disabled' : ''}>${on < 2 ? 'Waiting for friends' : r.cup ? 'Next match' : this.of > 1 ? 'Start the cup' : 'Start match'}</button>` : ''}<p aria-live="polite">${this.note || (r.isHost ? `${r.players.length} of ${MAX} players.${on > 1 ? '' : ' Your face shows on everyone\'s phone.'}` : 'The host starts the match. Your face shows on everyone\'s phone.')}</p><button class="plain" data-n="back">Leave room</button></div>`;
    }
    const key = html + (r && !this.step ? r.players.map(p => p.face + r.hasFace(p) + !!this.h.faceOf(p.id)).join() : '');
    if (key !== this.last) { this.last = key; this.stopScan?.(); this.stopScan = null; el.innerHTML = html; if (live) void this.camera(); this.dress(); }
    if (r) for (const e of el.querySelectorAll<HTMLElement>('[data-ms]')) { const p = r.pings.get(e.dataset.ms!), t = p === undefined || !r.player(e.dataset.ms!)?.on ? '' : `${Math.max(1, Math.round(p))} ms`; if (e.textContent !== t) e.textContent = t; }
  }
  private dress() {
    const el = this.el;
    for (const i of el.querySelectorAll<HTMLElement>('[data-p]')) { // their real face, cut round
      const f = this.h.faceOf(i.dataset.p!); if (f) i.replaceWith(thumb(f, 108));
    }
  }
}
