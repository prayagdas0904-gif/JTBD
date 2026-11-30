const CACHE = 'jtbd-v8-extension-bridge';
const FILES = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest', './assets/jtbd-logo.png', './assets/jtbd-favicon.png', './assets/jtbd-icon-192.png', './assets/jtbd-icon-512.png'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
));
self.addEventListener('fetch', event => {
  // Cache only the JTBD app shell. Do not cache Reader API responses or job-page content.
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match('./index.html'))));
});
