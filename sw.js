// Lets the game open without internet. The page itself always comes from the network when there is one, so updates show at once.
const FILES = ["./","./icon.svg","./manifest.webmanifest","./assets/baloo-2-latin-700-normal-CqTg7A15.woff2","./assets/baloo-2-latin-800-normal-BbF3Etk1.woff2","./assets/dist-CDGU_2Iz.js","./assets/index-CI2xHxgX.css","./assets/index-g9K6yEG3.js","./assets/jsQR-B3cf5FWB.js","./assets/qrcode-1taQyzA1.js"], GAME = 'rs-game-0f5cba02c7', BIG = 'rs-big';
self.addEventListener('install', e => { e.waitUntil(caches.open(GAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())); });
// other games live on this site too: only ever touch our own caches
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rs-game-') && n !== GAME).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), root = new URL('./', self.location.href); if (r.method !== 'GET' || !u.href.startsWith(root.href)) return;
  if (r.mode === 'navigate') {
    const kept = () => caches.match(root.href, { ignoreSearch: true });
    e.respondWith(Promise.race([fetch(r), new Promise((_, no) => setTimeout(no, 4000))]).catch(async () => (await kept()) || fetch(r))); return;
  }
  e.respondWith(caches.match(r, { ignoreVary: true }).then(hit => hit || fetch(r).then(a => {
    if (a.ok && /vision|face_landmarker/.test(u.pathname)) { const b = a.clone(); e.waitUntil(caches.open(BIG).then(async c => { if (u.pathname.endsWith('.wasm')) for (const k of await c.keys()) if (k.url.endsWith('.wasm') && k.url !== r.url) await c.delete(k); await c.put(r, b); })); }
    return a;
  })));
});
