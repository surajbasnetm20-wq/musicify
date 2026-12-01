// Musicify 18.0 - Service Worker
const CACHE = 'pulse-musicify-v18.1-jam';
const ASSETS = ['./','index.html','app.js','providers.js','jam-qr.js','jam-pro.js','manifest.json','icon.png','version.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));

self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => {
        return Promise.all(keys.filter(k => k.startsWith('pulse-musicify-') && k !== CACHE).map(k => caches.delete(k)));
    }).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
    if (e.request.method === 'GET' && e.request.url.startsWith(self.registration.scope)) {
        e.respondWith(fetch(e.request).then(r => r.ok ? r : caches.match(e.request)).catch(() => caches.match(e.request)));
    } else {
        e.respondWith(fetch(e.request));
    }
});