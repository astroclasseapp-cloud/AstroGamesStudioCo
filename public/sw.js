// Service worker minimal : rend le portail installable et garde les fichiers statiques disponibles hors ligne.
// Il ne met JAMAIS l'API en cache (données privées) : tout ce qui est /api/ passe directement par le réseau.
const CACHE = 'ag-static-v2';

self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.indexOf('/api/') === 0) return;
  // Réseau d'abord (toujours la dernière version), cache en secours.
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req).then(function (hit) { return hit || (req.mode === 'navigate' ? (caches.match('/app') || caches.match('/')) : undefined) || Response.error(); }); }));
});
