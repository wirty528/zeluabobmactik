const CACHE_NAME = 'zeluabobmactik-beta-v8';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './network.js',
  './game.js',
  './manifest.json',
  './icon.svg',
  './icon-512.png',
  './sprites/pu_idle.png',
  './sprites/pu_win.png',
  './sprites/pu_hurt.png',
  './sprites/z_idle.png',
  './sprites/z_win.png',
  './sprites/z_hurt.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(ASSETS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
