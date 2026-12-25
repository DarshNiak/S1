// Selfies: take or choose a photo, find the face in it, and turn its real shape into a cartoon head.
// All of it happens on this phone. Only when you join a room with friends is your own head sent, straight to their phones.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
export type Who = 'you' | 'partner';
export type Hair = 'short' | 'long' | 'none';
/** `pts`: 468 points as x, y, z in units of the photo's side, x right, y up, z towards the camera, head turned straight. `uv`: where each sits in the photo. */
export interface Face { pts: number[]; uv: number[]; skin: string; hairColor: string; hair: Hair; /** skin colour just inside each outline point (r, g, b 0..255) */ edge?: number[]; canvas: HTMLCanvasElement }
const TEX = 768, N = 468;
const key = (w: Who) => 'rs.face2.' + w;
/** The outline of the face, from the top of the forehead round. */
export const RIM = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hex = (c: number[]) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// ---------------------------------------------------------------- finding the face
let finder: Promise<FaceLandmarker> | null = null;
/** Loaded only when somebody opens the face sheet. */
export function getFinder(): Promise<FaceLandmarker> {
  return (finder ??= (async () => {
    const [{ FaceLandmarker }, js, wasm] = await Promise.all([import('@mediapipe/tasks-vision'), import('@mediapipe/tasks-vision/vision_wasm_internal.js?url'), import('@mediapipe/tasks-vision/vision_wasm_internal.wasm?url')]);
    const abs = (u: string) => new URL(u, document.baseURI).href;
    return FaceLandmarker.createFromOptions({ wasmLoaderPath: abs(js.default), wasmBinaryPath: abs(wasm.default) }, { baseOptions: { modelAssetPath: abs('face_landmarker.task'), delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: 0.4 });
  })().catch(e => { finder = null; throw e; }));
}

/** Take the camera's grain out of the skin; edges stay sharp. */
function toy(im: ImageData, w: number) {
  const s = new Uint8ClampedArray(im.data), d = im.data, R = 2, E = 34;
  for (let y = R; y < w - R; y++) for (let x = R; x < w - R; x++) {
    const i = (y * w + x) * 4; let r = 0, g = 0, b = 0, n = 0;
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
      const j = i + (v * w + u) * 4, e = Math.abs(s[j] - s[i]) + Math.abs(s[j + 1] - s[i + 1]) + Math.abs(s[j + 2] - s[i + 2]), k = e > E ? 0 : 1 - e / E;
      r += s[j] * k; g += s[j + 1] * k; b += s[j + 2] * k; n += k;
    }
    d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n;
  }
}

/** Even out patchy light on the skin a little, so the game's own light shapes the face. Everything else stays as photographed. */
function paintSkin(d: Uint8ClampedArray, skin: number[], keep: number[][]) {
  const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b, S = lum(skin[0], skin[1], skin[2]), st = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < d.length; i += 4) {
    const L = Math.max(0.05, lum(d[i], d[i + 1], d[i + 2]) / S), far = Math.abs(d[i] / L - skin[0]) + Math.abs(d[i + 1] / L - skin[1]) + Math.abs(d[i + 2] / L - skin[2]);
    const X = (i >> 2) % TEX, Y = Math.floor((i >> 2) / TEX); let safe = 1; for (const [x, y, a, b] of keep) safe = Math.min(safe, st(0.75, 1.25, Math.hypot((X - x) / a, (Y - y) / b)));
    const k = safe * st(95, 25, far) * st(0.38, 0.72, L) * st(1.7, 1.25, L) * 0.3;
    for (let q = 0; q < 3; q++) d[i + q] += (skin[q] - d[i + q]) * k;
  }
}

/** Find the face in a picture. Null when there is none. */
export async function readFace(photo: HTMLCanvasElement): Promise<Face | null> {
  const lm = (await getFinder()).detect(photo).faceLandmarks[0]; if (!lm) return null;
  const W = photo.width, H = photo.height, P = lm.slice(0, N).map(p => [p.x * W, -p.y * H, -p.z * W]);
  // turn the head straight: across the eyes is x, forehead to chin is y
  const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]), dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  const ax = unit(sub(P[263], P[33])); let ay = sub(P[10], P[152]); const k = dot(ay, ax); ay = unit(ay.map((v, i) => v - k * ax[i]));
  const az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]], o = P[168];
  const Q = P.map(p => { const d = sub(p, o); return [dot(d, ax), dot(d, ay), dot(d, az)]; });
  // cut the face out of the photo, with some room round it
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, -y); y1 = Math.max(y1, -y); }
  const side = Math.max(x1 - x0, y1 - y0) * 1.5, cx = (x0 + x1) / 2 - side / 2, cy = (y0 + y1) / 2 - side * 0.56;
  const c = canvas(TEX), g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#806050'; g.fillRect(0, 0, TEX, TEX); g.drawImage(photo, cx, cy, side, side, 0, 0, TEX, TEX);
  const uv: number[] = []; for (const [x, y] of P) uv.push((x - cx) / side, (-y - cy) / side);
  const im = g.getImageData(0, 0, TEX, TEX), d = im.data;
  const mid = (at: [number, number][], rad: number) => { const ch: number[][] = [[], [], []]; for (const [u, v] of at) for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { const X = Math.round(u * TEX) + x, Y = Math.round(v * TEX) + y; if (X < 0 || Y < 0 || X >= TEX || Y >= TEX) continue; const i = (Y * TEX + X) * 4; for (let q = 0; q < 3; q++) ch[q].push(d[i + q]); } return ch.map(a => a.sort((p, q) => p - q)[a.length >> 1] ?? 128); };
  const U = (i: number): [number, number] => [uv[i * 2], uv[i * 2 + 1]];
  let skin = mid([50, 280, 205, 425, 151, 101, 330].map(U), 9);
  const top = U(10), chin = U(152), up = (t: number): [number, number] => [top[0] + (top[0] - chin[0]) * t, top[1] + (top[1] - chin[1]) * t];
  let hair = mid([up(0.12), up(0.16), up(0.2)], 12);
  // rescue photos that are too dark or too bright; otherwise leave people the colour they are
  const lum = 0.3 * skin[0] + 0.59 * skin[1] + 0.11 * skin[2], gain = lum < 80 ? Math.min(1.7, 80 / Math.max(20, lum)) : lum > 210 ? 210 / lum : 1;
  if (gain !== 1) { for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] *= gain; skin = skin.map(v => v * gain); hair = hair.map(v => v * gain); }
  toy(im, TEX); 
  // eyes and mouth stay exactly as they are
  const spot = (l: number, r: number, t: number, b: number, up: number): number[] => { const [A, B, C, D] = [l, r, t, b].map(U), w = Math.hypot(A[0] - B[0], A[1] - B[1]) * TEX; return [((A[0] + B[0]) / 2) * TEX, ((C[1] + D[1]) / 2) * TEX, w * 0.56, Math.max(w * up, Math.abs(C[1] - D[1]) * TEX * 0.62)]; };
  paintSkin(d, skin, [spot(33, 133, 159, 145, 0.3), spot(362, 263, 386, 374, 0.3), spot(61, 291, 0, 17, 0.2)]); g.putImageData(im, 0, 0);
  // skin colour all the way round, so the photo runs into the head without a line; hair and shadows are left out
  const nose = U(4), raw = RIM.map(i => { const u = U(i), m = mid([[u[0] + (nose[0] - u[0]) * 0.16, u[1] + (nose[1] - u[1]) * 0.16]], 12); return Math.abs(m[0] - skin[0]) + Math.abs(m[1] - skin[1]) + Math.abs(m[2] - skin[2]) > 120 ? skin : m; });
  const edge = raw.flatMap((_, i) => [0, 1, 2].map(q => { let s = 0; for (let k = -3; k <= 3; k++) s += raw[(i + k + RIM.length) % RIM.length][q]; return Math.round(s / 7); }));
  const near = Math.abs(hair[0] - skin[0]) + Math.abs(hair[1] - skin[1]) + Math.abs(hair[2] - skin[2]) < 50;
  return { pts: Q.flat().map(v => Math.round((v / side) * 1e4) / 1e4), uv: uv.map(v => Math.round(v * 1e4) / 1e4), skin: hex(skin), hairColor: near ? '#2b1d1a' : hex(hair), hair: near ? 'none' : 'short', edge, canvas: c };
}

// Kept in IndexedDB: localStorage is small and shared with every other game on the same site, and when it was full
// a new face was silently lost and the old one came back.
const have = new Set<Who>(), db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('rooftop-sixer', 1); r.onupgradeneeded = () => r.result.createObjectStore('faces'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db(); try { return await new Promise<T>((ok, no) => { const t = d.transaction('faces', mode), r = f(t.objectStore('faces')); t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error); }); } finally { d.close(); }
}
let turn: Promise<unknown> = Promise.resolve(); // one after the other, so the newest face always wins
export function saveFace(w: Who, f: Face | null) {
  localStorage.removeItem(key(w)); if (f) have.add(w); else have.delete(w); const o = f && { ...f, canvas: f.canvas.toDataURL('image/jpeg', 0.88) };
  return (turn = turn.then(() => store<unknown>('readwrite', s => (o ? s.put(o, w) : s.delete(w)) as IDBRequest<unknown>)).catch(() => { try { if (o) localStorage.setItem(key(w), JSON.stringify(o)); } catch { /* private window: it lasts until the page closes */ } }));
}
export async function loadFace(w: Who): Promise<Face | null> {
  try {
    const f: any = (await store<unknown>('readonly', s => s.get(w)).catch(() => null)) ?? JSON.parse(localStorage.getItem(key(w)) || 'null'); if (!f || f.pts?.length !== N * 3 || f.uv?.length !== N * 2) return null;
    const i = new Image(); i.src = f.canvas; await i.decode(); const c = canvas(i.naturalWidth); c.getContext('2d')!.drawImage(i, 0, 0); have.add(w); return { ...f, canvas: c };
  } catch { return null; }
}

// ---------------------------------------------------------------- sending it to friends
const sent = new WeakMap<Face, Record<string, unknown>>();
/** Small enough for a phone link: a 512 px picture and rounded points, about 60 kB. */
export function packFace(f: Face): Record<string, unknown> {
  let p = sent.get(f); if (p) return p;
  const c = canvas(512); c.getContext('2d')!.drawImage(f.canvas, 0, 0, 512, 512); const r = (a: number[]) => a.map(v => Math.round(v * 1e4) / 1e4);
  p = { pts: r(f.pts), uv: r(f.uv), skin: f.skin, hairColor: f.hairColor, hair: f.hair, edge: f.edge, pic: c.toDataURL('image/jpeg', 0.84) }; sent.set(f, p); return p;
}
/** A short fingerprint, to see whether a friend already has this face. */
export function faceHash(f: Face | null): string { if (!f) return ''; const s = JSON.stringify(packFace(f)); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
/** What arrives from another phone is checked before it is used. */
export async function unpackFace(p: any): Promise<Face | null> {
  const nums = (a: unknown, n: number, lim: number) => Array.isArray(a) && a.length === n && a.every(v => typeof v === 'number' && Math.abs(v) <= lim), col = /^#[0-9a-f]{6}$/i;
  if (!p || !nums(p.pts, N * 3, 5) || !nums(p.uv, N * 2, 3) || !col.test(p.skin) || !col.test(p.hairColor) || !['short', 'long', 'none'].includes(p.hair) || typeof p.pic !== 'string' || p.pic.length > 700000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.pic)) return null;
  if (p.pts[454 * 3] - p.pts[234 * 3] < 0.05) return null; // not a head
  try { const i = new Image(); i.src = p.pic; await i.decode(); const c = canvas(512); c.getContext('2d')!.drawImage(i, 0, 0, 512, 512); return { pts: p.pts, uv: p.uv, skin: p.skin, hairColor: p.hairColor, hair: p.hair, edge: nums(p.edge, RIM.length * 3, 255) ? p.edge : undefined, canvas: c }; } catch { return null; }
}

// ---------------------------------------------------------------- the sheet
interface Hooks { set(w: Who, f: Face | null): void; preview(f: Face | null, w: Who): void; close(): void }
export class FaceSheet {
  private who: Who = 'you'; private stream: MediaStream | null = null; private face: Face | null = null; private open = false; private ask = 0; private busy = false;
  private video: HTMLVideoElement; private file: HTMLInputElement;
  constructor(private el: HTMLElement, private h: Hooks) {
    el.innerHTML = `<div class="card face"><h2>Add your face</h2>
      <div class="seg" id="who"><button data-w="you">You</button><button data-w="partner">Batting partner</button></div>
      <div class="frame"><video playsinline muted></video><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 14c17 0 27 12 27 32 0 22-13 41-27 41S23 68 23 46c0-20 10-32 27-32z" fill="none" stroke="#ffd23f" stroke-width="1.6" stroke-dasharray="4 2.500"/></svg></div>
      <p class="note" aria-live="polite"></p>
      <div class="seg hair"><button data-h="short">Short hair</button><button data-h="long">Long</button><button data-h="none">No hair</button></div>
      <input type="file" accept="image/*" hidden>
      <button class="big" data-f="main"></button>
      <div class="two"><button class="big" data-f="pick">Choose a photo</button><button class="big" data-f="close">Back</button></div>
      <button class="plain" data-f="remove">Remove this face</button></div>`;
    this.video = el.querySelector('video')!; this.file = el.querySelector('[type=file]')!;
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b || this.busy) return;
      if (b.dataset.w) { this.who = b.dataset.w as Who; void this.start(); }
      if (b.dataset.h && this.face) { this.face = { ...this.face, hair: b.dataset.h as Hair }; this.h.preview(this.face, this.who); this.paint(); }
      const f = b.dataset.f;
      if (f === 'main') { if (this.face) { void saveFace(this.who, this.face); this.h.set(this.who, this.face); this.hide(); } else if (this.stream) void this.snap(); else void this.start(true); }
      if (f === 'pick') this.file.click();
      if (f === 'close') { if (this.face) void this.start(); else this.hide(); }
      if (f === 'remove') { void saveFace(this.who, null); this.h.set(this.who, null); this.hide(); }
    });
    this.file.addEventListener('change', async () => {
      const f = this.file.files?.[0]; this.file.value = ''; if (!f) return;
      const i = new Image(), u = URL.createObjectURL(f); i.src = u;
      try { await i.decode(); } catch { this.note('That file could not be opened. Try another photo.'); return; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
      const k = Math.min(1, 1800 / Math.max(i.naturalWidth, i.naturalHeight)), c = canvas(Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k)); c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
      await this.find(c);
    });
    document.addEventListener('visibilitychange', () => { if (!this.open || this.face || this.busy) return; if (document.hidden) this.stop(); else void this.start(); });
  }
  private note(t: string) { this.el.querySelector('.note')!.textContent = t; }
  private paint() {
    const q = (s: string) => this.el.querySelector(s) as HTMLElement, f = this.face;
    this.el.classList.toggle('made', !!f); q('.hair').classList.toggle('hide', !f); q('.frame').classList.toggle('hide', !!f); this.video.style.visibility = this.stream ? '' : 'hidden';
    q('h2').textContent = f ? 'Is this you?' : 'Add your face';
    q('[data-f=main]').textContent = this.busy ? 'One moment…' : f ? 'Use this face' : this.stream ? 'Take photo' : 'Open camera'; q('[data-f=close]').textContent = f ? 'Try again' : 'Back';
    q('[data-f=remove]').classList.toggle('hide', !!f || !have.has(this.who));
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-w],[data-h]')) { const on = b.dataset.w ? b.dataset.w === this.who : b.dataset.h === f?.hair; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  }
  /** `alone`: in a room everybody adds their own face, so no partner */
  show(alone = false) { this.el.classList.toggle('alone', alone); this.open = true; this.who = 'you'; this.el.classList.remove('hide'); getFinder().catch(() => {}); void this.start(); }
  hide() { this.open = false; this.stop(); this.face = null; this.h.preview(null, this.who); this.el.classList.add('hide'); this.h.close(); }
  private stop() { this.ask++; this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }
  /** Your own face uses the front camera, a friend's the back one. */
  private async start(retry = false, keep = '') {
    this.stop(); this.face = null; this.h.preview(null, this.who); if (!keep) this.note('Opening the camera…'); this.paint(); const me = this.ask;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.who === 'you' ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1440 } } });
      if (me !== this.ask) { s.getTracks().forEach(t => t.stop()); return; }
      // a new video element every time: some phones keep showing the last picture of the old one
      const v = document.createElement('video'); v.playsInline = v.muted = true; v.setAttribute('playsinline', ''); this.video.replaceWith(v); this.video = v;
      this.stream = s; this.video.srcObject = s; this.video.classList.toggle('flip', s.getVideoTracks()[0].getSettings().facingMode !== 'environment'); await this.video.play();
      this.note(keep || 'Look straight at the camera, in good light. Move hair off your face.');
    } catch { if (me !== this.ask) return; this.note(keep || (retry ? 'The camera is blocked. Allow it in your browser settings, or choose a photo.' : 'No camera here. You can choose a photo instead.')); }
    this.paint();
  }
  private async snap() {
    const v = this.video; if (!v.videoWidth || this.busy) return; this.busy = true;
    await Promise.race([new Promise<void>(r => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => r()) : r())), new Promise(r => setTimeout(r, 400))]); // a picture from now, not from before
    this.busy = false; if (v !== this.video || !this.open) return;
    const c = canvas(v.videoWidth, v.videoHeight), g = c.getContext('2d')!; if (v.classList.contains('flip')) { g.translate(c.width, 0); g.scale(-1, 1); } g.drawImage(v, 0, 0); void this.find(c);
  }
  private async find(c: HTMLCanvasElement) {
    this.busy = true; this.video.pause(); this.note('Finding your face…'); this.paint(); await new Promise(r => setTimeout(r, 60)); // let the text show first
    let f: Face | null = null, why = 'No face found. Look straight at the camera, or try another photo.';
    try { f = await readFace(c); } catch (e) { console.warn(e); why = 'The face finder could not load. Check your connection and try again.'; }
    this.busy = false; if (!this.open) return;
    if (!f) return void this.start(false, why);
    this.stop(); this.face = f; this.note('Pick the hair. In a match you also get the pot.'); this.h.preview(f, this.who); this.paint();
  }
}
