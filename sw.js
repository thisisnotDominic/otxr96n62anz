// Offline support: keep a copy of the page; use the network when it answers quickly.
const CACHE = 'xfer-v1';
const FILES = ['./', './manifest.json', './icon-192.png', './icon-512.png'];
const WAIT_MS = 3500;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;   // live flight data etc. go straight to the network
  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  const key = isPage ? './' : req;

  if (!isPage) {   // icons, manifest: cache first
    e.respondWith(caches.match(key).then(hit => hit || fetch(req)));
    return;
  }
  // page: network first (so updates arrive), saved copy if offline or slow
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req, {cache: 'no-cache'}).then(res => {
      if (res.ok) cache.put('./', res.clone());
      return res;
    });
    const saved = await cache.match('./');
    if (!saved) return net;
    const timeout = new Promise(r => setTimeout(() => r(null), WAIT_MS));
    try {
      const res = await Promise.race([net, timeout]);
      if (res && res.ok) return res;
    } catch (err) { /* offline */ }
    e.waitUntil(net.catch(() => {}));   // let a late response still refresh the copy
    return saved;
  })());
});
