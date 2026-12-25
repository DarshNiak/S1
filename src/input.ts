// One-finger controls. Batting: swipe where you want to hit (long = in the air), tap to block.
// Bowling: drag on the pitch to aim, flick the ball up to bowl; bend the flick to swing or spin it.
export interface Swipe { angle: number; power: number; start: number; tap: boolean }
export interface Flick { pace: number; curl: number; drift: number }
interface Handlers {
  mode(): 'bat' | 'bowl' | 'catch' | null; grab(): void;
  swipe(s: Swipe): void; flick(f: Flick): void; aim(x: number, y: number): void; weak(): void;
}
/** How long a swipe may take before the bat goes anyway (ms). It has to end before the bat arrives. */
const MAX = 145;

export class Input {
  private id = -1; private pts: { x: number; y: number; t: number }[] = []; private kind: 'bat' | 'aim' | 'flick' | null = null; private moved = 0; private done = false; private timer = 0;
  private g: CanvasRenderingContext2D; private ink: { x: number; y: number; t: number }[] = [];
  constructor(private el: HTMLElement, private canvas: HTMLCanvasElement, private h: Handlers) {
    this.g = canvas.getContext('2d')!;
    el.addEventListener('pointerdown', e => this.down(e)); el.addEventListener('pointermove', e => this.move(e)); el.addEventListener('pointerup', e => this.up(e)); el.addEventListener('pointercancel', e => { if (e.pointerId === this.id) { this.id = -1; clearTimeout(this.timer); } });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  private at(e: PointerEvent) { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; }
  private down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button') || this.id !== -1) return;
    const m = this.h.mode(); if (!m) return; if (m === 'catch') return this.h.grab(); // at once, on touch
    this.id = e.pointerId; try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const p = this.at(e); this.pts = [p]; this.ink = [p]; this.moved = 0; this.done = false;
    this.kind = m === 'bat' ? 'bat' : p.y > this.el.clientHeight * 0.7 ? 'flick' : 'aim';
    if (this.kind === 'aim') this.h.aim(p.x, p.y);
  }
  private move(e: PointerEvent) {
    if (e.pointerId !== this.id) return;
    const p = this.at(e); this.pts.push(p); this.ink.push(p);
    if (this.kind === 'aim') return this.h.aim(p.x, p.y);
    if (this.kind !== 'bat' || this.done) return;
    const a = this.pts[0], d = Math.hypot(p.x - a.x, p.y - a.y);
    if (!this.moved) {
      // a resting thumb doesn't count: the clock starts when it really moves
      if (d > 10) { this.moved = p.t; this.timer = window.setTimeout(() => this.finish(), MAX); } else if (p.t - a.t > 90) this.pts = [p];
    } else if (d > this.el.clientWidth * 0.5) this.finish();
  }
  private finish() {
    clearTimeout(this.timer); if (this.done || !this.moved) return; this.done = true;
    const a = this.pts[0], b = this.pts[this.pts.length - 1], dx = b.x - a.x, dy = b.y - a.y;
    this.h.swipe({ angle: Math.atan2(dx, -dy), power: Math.min(1, Math.hypot(dx, dy) / (this.el.clientWidth * 0.42)), start: this.moved, tap: false });
  }
  private up(e: PointerEvent) {
    if (e.pointerId !== this.id) return; this.id = -1; const p = this.at(e);
    if (this.kind === 'bat') { if (this.moved) this.finish(); else if (!this.done) this.h.swipe({ angle: 0, power: 0, start: p.t, tap: true }); }
    if (this.kind === 'flick') {
      // the last fifth of a second is the flick, whatever came before
      const q = this.pts.filter(o => p.t - o.t < 280), a = q[0] ?? this.pts[0], up = (a.y - p.y) / this.el.clientHeight, dt = Math.max(0.04, (p.t - a.t) / 1000);
      if (up < 0.07) return this.h.weak();
      // bend: how far the path bows away from the straight line
      let bow = 0; const lx = p.x - a.x, ly = p.y - a.y, l = Math.hypot(lx, ly); for (const o of q) { const c = ((o.x - a.x) * ly - (o.y - a.y) * lx) / l; if (Math.abs(c) > Math.abs(bow)) bow = c; }
      const bend = bow / l, lean = lx / l;
      // bow to the left then come back right = curls right
      this.h.flick({ pace: Math.max(0, Math.min(1, (up / dt - 0.6) / 2.2)), curl: Math.max(-1, Math.min(1, Math.abs(bend) > 0.045 ? bend * 5 : lean * 1.3)), drift: lean });
    }
  }
  /** Draw the finger's glowing trail. */
  draw(w: number, h: number) {
    const c = this.canvas, g = this.g; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (!this.ink.length) return;
    const now = performance.now(); this.ink = this.ink.filter(p => now - p.t < 260); g.clearRect(0, 0, w, h); if (this.kind === 'aim') return;
    g.lineCap = 'round'; g.shadowColor = '#ffd23f'; g.shadowBlur = 16; g.strokeStyle = '#fffbe0';
    for (let i = 1; i < this.ink.length; i++) { const a = this.ink[i - 1], b = this.ink[i]; g.globalAlpha = 1 - (now - b.t) / 260; g.lineWidth = 3 + 11 * (i / this.ink.length); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
    g.globalAlpha = 1;
  }
}
