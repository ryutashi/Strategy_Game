const VERSION = 'seed2-strategy-12';
const FILES = ['./', 'index.html', 'rules.js', 'ui.js', 'data.json', 'base.jpg', 'label.png', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...['sita','zino','bern','seit','moiz','ringo','tant','moher','saku','lido','band','haken','porta','raba','roco','arsen','falc'].flatMap(k => [`flag-${k}.png`, `mini-${k}.png`])];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => { if (e.request.method !== 'GET') return; e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
