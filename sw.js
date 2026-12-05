const CACHE = 'loyly-journal-shell-v107';
const FILES = ['./assets/mood-filled/1.svg','./assets/mood-filled/2-head.svg','./assets/mood-filled/2-mouth.svg','./assets/mood-filled/3-head.svg','./assets/mood-filled/3-mouth.svg','./assets/mood-filled/4-head.svg','./assets/mood-filled/4-mouth.svg','./assets/mood-filled/5.svg','./assets/home-botanical.png','./assets/home-texture.png','./assets/membership-key.svg','./assets/fonts/lora.ttf','./assets/fonts/plus-jakarta-sans.ttf','./assets/rituals/ritual-lake.png', './assets/rituals/ritual-dip.png', './assets/rituals/ritual-sauna.png', './assets/rituals/ritual-chevron.svg', './', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './assets/olo-notes-logo.svg', './assets/paper.svg', './assets/botanical.svg', './assets/mood-1.svg', './assets/mood-2.svg', './assets/mood-3.svg', './assets/mood-4.svg', './assets/mood-5.svg', './assets/rituals/mindful-reset.jpg', './assets/rituals/first-dip.jpg', './assets/rituals/nordic-contrast.jpg', './assets/rituals/pure-sauna.jpg', './assets/mood-tooltip-beak.svg', './assets/mood-tooltip-beak-stroke.svg'];
FILES.push('./assets/auth-apple.png', './assets/auth-google.png', './assets/welcome-landscape.webp');
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('loyly-journal-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const shell = new URL('./index.html', self.registration.scope);
  const root = new URL('./', self.registration.scope);
  if (event.request.mode === 'navigate' && (url.pathname === shell.pathname || url.pathname === root.pathname)) {
    // OAuth and email links carry credentials or errors in the URL. Serve the
    // cached app shell at that URL so only the browser handles the callback.
    event.respondWith(caches.match(shell.href, { cacheName: CACHE }).then(cached => cached || fetch(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request, { cacheName: CACHE }).then(cached => cached || fetch(event.request)));
});
