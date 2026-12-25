// All sound is made in the browser: nothing to download.
let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
export let muted = localStorage.getItem('rs.mute') === '1';
export function setMuted(m: boolean) { muted = m; localStorage.setItem('rs.mute', m ? '1' : '0'); if (ctx) out.gain.value = m ? 0 : 0.85; }
export function unlock() {
  if (ctx) { if (ctx.state !== 'running') void ctx.resume(); return; }
  try { const s = (navigator as any).audioSession; if (s) s.type = 'playback'; } catch { /* older phones */ }
  try { ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch { return; }
  const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 4; c.connect(ctx.destination);
  out = ctx.createGain(); out.gain.value = muted ? 0 : 0.85; out.connect(c);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  void ctx.resume();
}
for (const e of ['pointerup', 'touchend', 'keydown'] as const) document.addEventListener(e, unlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()); });

function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function hiss(f: number, qv: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass', at = 0, attack = 0.003, f1 = f) {
  if (!ctx) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; s.loop = true; b.type = type; b.Q.value = qv; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
const dhol = (at: number, low: boolean, v = 0.6) => { if (low) { tone(150, 58, 0.24, v, 'sine', at); hiss(300, 1, 0.05, v * 0.3, 'lowpass', at); } else { tone(420, 330, 0.09, v * 0.45, 'triangle', at); hiss(2600, 1.4, 0.05, v * 0.35, 'bandpass', at); } };
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* no buzzer */ } };

export const sfx = {
  tick: () => tone(900, 700, 0.05, 0.12, 'triangle'),
  steps: () => { for (let i = 0; i < 7; i++) hiss(260 + (i % 2) * 90, 1.2, 0.06, 0.12 + i * 0.012, 'bandpass', i * (0.21 - i * 0.008)); },
  release: () => hiss(900, 0.8, 0.2, 0.12, 'bandpass', 0, 0.05, 2200),
  bounce: (v: number) => { const k = Math.min(1, v / 8); tone(260 + k * 60, 120, 0.09, 0.32 * k, 'sine'); hiss(1500, 0.9, 0.035, 0.18 * k); },
  whoosh: () => hiss(500, 1.1, 0.24, 0.3, 'bandpass', 0, 0.07, 1500),
  /** the sound the whole game is about */
  bat: (q: number, perfect: boolean) => {
    const v = 0.35 + q * 0.5; hiss(2400, 0.7, 0.028, v); tone(720, 390, 0.06, v * 0.7, 'triangle'); tone(230, 105, 0.13, v, 'sine');
    if (perfect) { tone(118, 48, 0.42, 0.75, 'sine'); [1046, 1568, 2093].forEach((f, i) => tone(f, f * 0.995, 0.75 - i * 0.12, 0.09, 'sine', 0.025 + i * 0.035)); buzz([28, 20, 45]); } else buzz(q > 0.5 ? 22 : 10);
  },
  edge: () => { hiss(3800, 2, 0.03, 0.4); tone(1400, 900, 0.04, 0.2, 'triangle'); },
  wall: () => { tone(140, 60, 0.2, 0.5); hiss(500, 0.8, 0.1, 0.3); },
  thud: () => { tone(170, 70, 0.13, 0.35); hiss(700, 0.7, 0.05, 0.14); },
  glass: () => { hiss(5200, 0.6, 0.5, 0.42, 'highpass'); for (let i = 0; i < 16; i++) tone(2300 + Math.random() * 3800, 1900 + Math.random() * 2500, 0.1 + Math.random() * 0.22, 0.08, 'sine', Math.random() * 0.55); buzz([15, 25, 15, 25, 30]); },
  stumps: () => { [0, 0.035, 0.08, 0.17, 0.29].forEach((t, i) => { tone(900 - i * 90, 420, 0.09, 0.42 - i * 0.05, 'triangle', t); hiss(1900, 1.5, 0.05, 0.3 - i * 0.04, 'bandpass', t); }); buzz([50, 30, 70]); },
  boing: () => { if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; for (let i = 0; i < 12; i++) o.frequency.setValueAtTime(190 + (i % 2 ? 130 : 0) * (1 - i / 12) + i * 6, t + i * 0.035); g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45); o.connect(g).connect(out); o.start(t); o.stop(t + 0.46); },
  cheer: (big: number) => { for (let i = 0; i < 4; i++) hiss(620 + i * 420, 1.3, 1.1 + big * 1.4, 0.1 + big * 0.13, 'bandpass', i * 0.04, 0.18, 760 + i * 380); if (big > 0.6) for (let i = 0; i < 3; i++) tone(1500 + i * 160, 2500 + i * 130, 0.35, 0.035, 'sine', 0.25 + i * 0.27); },
  aww: () => { for (const f of [330, 392, 277]) tone(f, f * 0.62, 0.95, 0.09, 'sawtooth'); hiss(560, 1.4, 0.95, 0.16, 'bandpass', 0, 0.1, 330); },
  dhol: () => { [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 16].forEach(i => dhol(0.15 + i * 0.098, i % 4 === 0 || i === 14, 0.5)); },
  pop: () => tone(420, 980, 0.09, 0.16, 'sine'),
  win: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.38, 0.15, 'triangle', i * 0.11)); sfx.dhol(); },
  lose: () => { [392, 370, 349, 294].forEach((f, i) => tone(f, i === 3 ? f * 0.8 : f, i === 3 ? 0.9 : 0.27, 0.13, 'sawtooth', i * 0.28)); },
  buzz,
};
