// JazzDojo service worker: cache-first so the app (and its samples) work offline after the first visit.
// The first visit only caches the app itself; the samples are cached as they are used, and the rest a few at a time
// once the page asks for it (after it has loaded its own sounds), so the first open does not fight for the network.
const CACHE = 'jazzdojo-__VERSION__';
const FILES = __FILES__;
const SHELL = FILES.filter(f => (!/^samples\//.test(f) && f !== 'standards.json') || f === 'samples/manifest.json');
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function warm() {
  const c = await caches.open(CACHE);
  const todo = [];
  for (const f of FILES) if (!(await c.match(f, { ignoreSearch: true }))) todo.push(f);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(f => fetch(f).then(r => (r.ok ? c.put(f, r) : null)).catch(() => null)));
  }
}
self.addEventListener('message', e => { if (e.data === 'warm') e.waitUntil(warm()); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && (new URL(req.url).origin === location.origin || req.url.startsWith('https://fonts.'))) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => hit)));
});
