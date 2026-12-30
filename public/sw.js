// JazzDojo service worker: cache-first so the app (and its samples) work offline after the first visit.
// The first visit only caches the app itself; the samples are cached as they are used, and the rest a few at a time
// once the page asks for it (after it has loaded its own sounds), so the first open does not fight for the network.
// Opening the app with no connection (also from a shared link) always gets the saved page.
const CACHE = 'jazzdojo-__VERSION__';
const FILES = __FILES__;
const SHELL = FILES.filter(f => (!/^samples\//.test(f) && f !== 'standards.json') || f === 'samples/manifest.json');
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// A new version keeps the sounds the old one had already saved (they do not change between versions), so the app still
// plays offline right after an update, before it has had the chance to download them again.
async function carryOver(old) {
  const c = await caches.open(CACHE);
  for (const k of old) {
    const o = await caches.open(k);
    for (const req of await o.keys()) {
      const path = new URL(req.url).pathname;
      if (!/\/samples\/.+\.mp3$/.test(path) || (await c.match(req, { ignoreSearch: true }))) continue;
      const res = await o.match(req);
      if (res) await c.put(req, res);
    }
  }
}
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(async keys => {
    const old = keys.filter(k => k !== CACHE && k.startsWith('jazzdojo-'));
    try { await carryOver(old); } catch (err) { /* nothing to keep */ }
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
  }).then(() => self.clients.claim()));
});
async function warm() {
  const c = await caches.open(CACHE);
  const todo = [];
  for (const f of FILES) if (!(await c.match(f, { ignoreSearch: true }))) todo.push(f);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(f => fetch(f).then(r => (r.ok ? c.put(f, r) : null)).catch(() => null)));
  }
}
// when everything is saved, the page is told once, so it can say that the app now works with no connection
self.addEventListener('message', e => {
  if (e.data !== 'warm') return;
  e.waitUntil(warm().then(async () => {
    const c = await caches.open(CACHE);
    for (const f of FILES) if (!(await c.match(f, { ignoreSearch: true }))) return;
    if (e.source) e.source.postMessage('offline-ready');
  }));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && (new URL(req.url).origin === location.origin || req.url.startsWith('https://fonts.'))) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => (req.mode === 'navigate' ? caches.match('index.html', { ignoreSearch: true }) : hit))));
});
