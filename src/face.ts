// Selfies: take or choose a photo, line it up in the oval, and it becomes a player's face.
// The picture is made small and kept in this browser only; nothing is uploaded.
export type Who = 'you' | 'partner';
export interface Face { skin: string; canvas: HTMLCanvasElement }
export const SIZE = 256;
/** The oval, as a share of the square picture: half width and half height. */
export const OVAL = { x: 0.4, y: 0.46 };
const key = (w: Who) => 'rs.face.' + w;

function canvas(n = SIZE) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }

/** Even out the light, find the skin colour, and melt the edge of the photo into it. */
export function makeFace(photo: CanvasImageSource): Face {
  const src = canvas(), g = src.getContext('2d', { willReadFrequently: true })!; g.drawImage(photo, 0, 0, SIZE, SIZE);
  const im = g.getImageData(0, 0, SIZE, SIZE), d = im.data, ch: number[][] = [[], [], []];
  // both cheeks: the middle value ignores the odd hair, spot or shine
  for (const cx of [0.32, 0.68]) for (let y = 0.5; y < 0.68; y += 0.012) for (let x = cx - 0.06; x < cx + 0.06; x += 0.012) { const i = (Math.floor(y * SIZE) * SIZE + Math.floor(x * SIZE)) * 4; for (let k = 0; k < 3; k++) ch[k].push(d[i + k]); }
  const mid = ch.map(a => a.sort((p, q) => p - q)[a.length >> 1]), lum = 0.3 * mid[0] + 0.59 * mid[1] + 0.11 * mid[2];
  // only rescue photos that are too dark or too bright; never change what colour someone is
  const gain = lum < 75 ? Math.min(1.7, 75 / Math.max(20, lum)) : lum > 215 ? 215 / lum : 1;
  if (gain !== 1) { for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, d[i + k] * gain); g.putImageData(im, 0, 0); }
  const skin = '#' + mid.map(v => Math.min(255, Math.round(v * gain)).toString(16).padStart(2, '0')).join('');
  g.globalCompositeOperation = 'destination-in'; g.translate(SIZE / 2, SIZE / 2); g.scale(OVAL.x * SIZE, OVAL.y * SIZE);
  const r = g.createRadialGradient(0, 0, 0.76, 0, 0, 1); r.addColorStop(0, '#000'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(-2, -2, 4, 4);
  const out = canvas(), o = out.getContext('2d')!; o.fillStyle = skin; o.fillRect(0, 0, SIZE, SIZE); o.drawImage(src, 0, 0);
  return { skin, canvas: out };
}
export async function loadFace(w: Who): Promise<Face | null> {
  const s = localStorage.getItem(key(w)); if (!s) return null;
  try { const i = new Image(); i.src = s; await i.decode(); return makeFace(i); } catch { return null; }
}

/** The "add your face" sheet. */
export class FaceSheet {
  private who: Who = 'you'; private stream: MediaStream | null = null; private img: HTMLImageElement | HTMLCanvasElement | null = null; private x = 0; private y = 0; private zoom = 1; private open = false; private ask = 0;
  private video: HTMLVideoElement; private cv: HTMLCanvasElement; private slider: HTMLInputElement; private file: HTMLInputElement;
  constructor(private el: HTMLElement, private done: (w: Who, f: Face | null) => void, private close: () => void) {
    el.innerHTML = `<div class="card face"><h2>Add your face</h2>
      <div class="seg" id="who"><button data-w="you">You</button><button data-w="partner">Batting partner</button></div>
      <div class="frame"><video playsinline muted></video><canvas width="512" height="512"></canvas><svg viewBox="0 0 100 100" aria-hidden="true"><path fill-rule="evenodd" fill="#3b1f3fa6" d="M0 0H100V100H0Z M10 50a40 46 0 1 0 80 0a40 46 0 1 0 -80 0Z"/><ellipse cx="50" cy="50" rx="40" ry="46" fill="none" stroke="#ffd23f" stroke-width="1.6" stroke-dasharray="4 2.500"/></svg></div>
      <p class="note" aria-live="polite"></p>
      <label class="zoom">Size <input type="range" min="1" max="4" step="0.01" value="1"></label>
      <input type="file" accept="image/*" hidden>
      <button class="big" data-f="main"></button>
      <div class="two"><button class="big" data-f="pick">Choose a photo</button><button class="big" data-f="close">Back</button></div>
      <button class="plain" data-f="remove">Remove this face</button></div>`;
    this.video = el.querySelector('video')!; this.cv = el.querySelector('canvas')!; this.slider = el.querySelector('[type=range]')!; this.file = el.querySelector('[type=file]')!;
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      if (b.dataset.w) { this.who = b.dataset.w as Who; void this.start(); }
      const f = b.dataset.f;
      if (f === 'main') { if (this.img) this.save(); else if (this.stream) this.snap(); else void this.start(true); }
      if (f === 'pick') this.file.click();
      if (f === 'close') { if (this.img && this.stream === null && !this.fromFile) void this.start(); else this.hide(); }
      if (f === 'remove') { localStorage.removeItem(key(this.who)); this.done(this.who, null); this.hide(); }
    });
    this.file.addEventListener('change', async () => {
      const f = this.file.files?.[0]; this.file.value = ''; if (!f) return;
      const i = new Image(), u = URL.createObjectURL(f); i.src = u;
      try { await i.decode(); } catch { this.note('That file could not be opened. Try another photo.'); return; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
      this.fromFile = true; this.edit(i);
    });
    this.slider.addEventListener('input', () => { this.zoom = +this.slider.value; this.draw(); });
    // drag the photo; pinch works too
    const p = new Map<number, [number, number]>(), cv = this.cv; let gap = 0;
    cv.addEventListener('pointerdown', e => { p.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); gap = 0; });
    cv.addEventListener('pointermove', e => {
      const a = p.get(e.pointerId); if (!a || !this.img) return;
      if (p.size === 1) { const k = 512 / cv.clientWidth; this.x += (e.clientX - a[0]) * k; this.y += (e.clientY - a[1]) * k; }
      p.set(e.pointerId, [e.clientX, e.clientY]);
      if (p.size === 2) { const [m, n] = [...p.values()], d = Math.hypot(m[0] - n[0], m[1] - n[1]); if (gap) { this.zoom = Math.max(1, Math.min(4, (this.zoom * d) / gap)); this.slider.value = String(this.zoom); } gap = d; }
      this.draw();
    });
    for (const t of ['pointerup', 'pointercancel'] as const) cv.addEventListener(t, e => { p.delete(e.pointerId); gap = 0; });
    document.addEventListener('visibilitychange', () => { if (!this.open) return; if (document.hidden) this.stop(); else if (!this.img) void this.start(); });
  }
  private fromFile = false;
  private note(t: string) { this.el.querySelector('.note')!.textContent = t; }
  private paint() {
    const live = !!this.stream && !this.img;
    this.video.style.display = live ? '' : 'none'; this.cv.style.display = this.img ? '' : 'none';
    (this.el.querySelector('.zoom') as HTMLElement).style.visibility = this.img ? '' : 'hidden';
    this.el.querySelector('[data-f=main]')!.textContent = this.img ? 'Use this face' : live ? 'Take photo' : 'Open camera';
    this.el.querySelector('[data-f=close]')!.textContent = this.img && !this.fromFile ? 'Retake' : 'Back';
    (this.el.querySelector('[data-f=remove]') as HTMLElement).classList.toggle('hide', !localStorage.getItem(key(this.who)));
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-w]')) { b.classList.toggle('on', b.dataset.w === this.who); b.setAttribute('aria-pressed', String(b.dataset.w === this.who)); }
  }
  show() { this.open = true; this.who = 'you'; this.el.classList.remove('hide'); void this.start(); }
  hide() { this.open = false; this.stop(); this.img = null; this.el.classList.add('hide'); this.close(); }
  private stop() { this.ask++; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }
  /** Your own face uses the front camera, a friend's the back one. */
  private async start(retry = false) {
    this.stop(); this.img = null; this.fromFile = false; this.note('Opening the camera…'); this.paint(); const me = this.ask;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.who === 'you' ? 'user' : 'environment', width: { ideal: 960 }, height: { ideal: 960 } } });
      if (me !== this.ask) { s.getTracks().forEach(t => t.stop()); return; }
      this.stream = s; this.video.srcObject = s; this.video.classList.toggle('flip', s.getVideoTracks()[0].getSettings().facingMode !== 'environment'); await this.video.play();
      this.note('Fill the oval from eyebrows to chin. Good light helps.');
    } catch { if (me !== this.ask) return; this.note(retry ? 'The camera is blocked. Allow it in your browser settings, or choose a photo.' : 'No camera here. You can choose a photo instead.'); }
    this.paint();
  }
  private snap() {
    const v = this.video, n = Math.min(v.videoWidth, v.videoHeight); if (!n) return;
    const c = canvas(512), g = c.getContext('2d')!; if (v.classList.contains('flip')) { g.translate(512, 0); g.scale(-1, 1); }
    g.drawImage(v, (v.videoWidth - n) / 2, (v.videoHeight - n) / 2, n, n, 0, 0, 512, 512); this.stop(); this.edit(c);
  }
  private edit(i: HTMLImageElement | HTMLCanvasElement) { this.stop(); this.img = i; this.x = this.y = 0; this.zoom = 1; this.slider.value = '1'; this.note('Drag to move. Eyebrows near the top, chin at the bottom.'); this.paint(); this.draw(); }
  private draw() {
    const i = this.img; if (!i) return; const w = i instanceof HTMLImageElement ? i.naturalWidth : i.width, h = i instanceof HTMLImageElement ? i.naturalHeight : i.height;
    const s = (512 / Math.min(w, h)) * this.zoom, W = w * s, H = h * s, mx = (W - 512) / 2, my = (H - 512) / 2; // always cover the square
    this.x = Math.max(-mx, Math.min(mx, this.x)); this.y = Math.max(-my, Math.min(my, this.y));
    this.cv.getContext('2d')!.drawImage(i, 256 - W / 2 + this.x, 256 - H / 2 + this.y, W, H);
  }
  private save() {
    const c = canvas(); c.getContext('2d')!.drawImage(this.cv, 0, 0, SIZE, SIZE);
    try { localStorage.setItem(key(this.who), c.toDataURL('image/jpeg', 0.86)); } catch { /* storage full or private window: it still works until the page closes */ }
    this.done(this.who, makeFace(c)); this.hide();
  }
}
