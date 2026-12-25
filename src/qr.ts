/** A QR code as a picture (loaded only when one is shown). */
export async function qrPicture(text: string, level: 'L' | 'M' = 'M'): Promise<string> { const { default: make } = await import('qrcode-generator'), q = make(0, level); q.addData(text); q.make(); return q.createDataURL(8, 32); }

/** Reads QR codes from the back camera until `got` says yes. Returns how to stop it. */
export async function scan(video: HTMLVideoElement, got: (text: string) => boolean): Promise<() => void> {
  const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), openCamera()]); let on = true; const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  const stop = () => { on = false; s.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  video.srcObject = s; void video.play().catch(() => {});
  const look = () => {
    if (!on) return; const w = video.videoWidth, h = video.videoHeight;
    if (w) { const side = Math.min(w, h), n = Math.min(720, side); c.width = c.height = n; g.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, n, n); const r = jsQR(g.getImageData(0, 0, n, n).data, n, n, { inversionAttempts: 'dontInvert' }); if (r?.data && got(r.data)) return stop(); }
    setTimeout(look, 120);
  };
  look(); return stop;
}
export const openCamera = () => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } });
