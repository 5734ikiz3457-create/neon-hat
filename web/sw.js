// NEON HAT çevrimdışı katmanı: uygulama kabuğu önbelleğe alınır, telefon ana ekranından çevrimdışı açılır.
const VER = 'neonhat-v1';
const SHELL = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './game.js', './world.js', './entities.js', './vehicles.js', './ai.js',
  './audio.js', './controls.js', './three.js', './vendor/three.module.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // kendi dosyalarımız: önbellek önce, yoksa ağa düş ve biriktir
  if (url.origin === self.location.origin) {
    e.respondWith(caches.match(e.request).then(hit =>
      hit || fetch(e.request).then(res => {
        const copy = res.clone();
        caches.open(VER).then(c => c.put(e.request, copy));
        return res;
      })));
    return;
  }
  // cdn üç boyut yedeği: ağ önce, erişilemezse önbellekten
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(VER).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});
