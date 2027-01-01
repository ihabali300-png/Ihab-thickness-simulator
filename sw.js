/* IHAB Thickness app: network-first for the page (edits show on refresh), cache fallback for offline. */
const CACHE = 'ihab-thk-v141';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'card.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'assets/studio.hdr', 'assets/hardware.glb', 'ai/frame-colors.js', 'ai/lens-journey.js', 'assets/face.glb']).catch(() => {}))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'ihab-ai-v1').map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const same = new URL(req.url).origin === location.origin;
  // cross-origin isolation (COOP/COEP + CORP) on the page, workers, AND ORT .mjs/.wasm pthread sub-workers → 4 CPU threads without deadlock
  const iso = res => {
    if (!res || res.type === 'opaque') return res;
    const isIsoTarget = req.mode === 'navigate' || req.destination === 'worker' || req.destination === 'sharedworker'
      || (same && /\.(mjs|wasm)($|\?)/.test(req.url));
    if (!isIsoTarget) return res;
    const h = new Headers(res.headers);
    h.set('Cross-Origin-Opener-Policy', 'same-origin');
    h.set('Cross-Origin-Embedder-Policy', 'credentialless');
    h.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(res.body, { status:res.status, statusText:res.statusText, headers:h });
  };
  // big AI files (runtime, OpenCV, models — never change under the same name): cache-first in a cache that survives updates.
  // Our own small .js (lens-ai.js, card-measure.js, rimless*.js) go network-first below so fixes arrive.
  if (/\/models\//.test(req.url) || /\/ai\/(transformers\.min\.js|opencv\.js|.*\.wasm|.*\.mjs)$/.test(req.url)){
    e.respondWith(caches.open('ihab-ai-v1').then(c => c.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }))).then(iso));
    return;
  }
  e.respondWith(fetch(same ? new Request(req, { cache:'no-cache' }) : req).then(res => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return iso(res); })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(iso)));
});
