const CACHE_NAME = 'cifras-letras-cf-v1';
const ASSETS = [
  "./",
  "./index.html",
  "./assets/app.js",
  "./assets/app.css",
  "./assets/workbox-window.prod.es5-CzJxx9q2.js",
  "./assets/aistudio/allwords_36c3ad15.txt",
  "./manifest.webmanifest",
  "./icon.svg",
  "./pwa-192x192.png",
  "./pwa-512x512.png"
];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).catch(() => {}));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});
