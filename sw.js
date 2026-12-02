const CACHE = 'pulse-musicify-startup-recovery-200';
const ASSETS = ['./','index.html','app.js','advanced.js','youtube.js','manifest.json','icon.png','premium.css','premium.js','ultra.js','jam.js','jam-qr.js','smart.js','polish.js','discovery84.js','audius841.js','clean85.js','smart86.js','catalogue87.js','global89.js','lyrics90.js','audio91.js','dna92.js','dj93.js','mix94.js','providers95.js','connect96.js','design100.js','design100.css','signature.css','signature.js','lyrics101.js','performance105.js','ultimate109.js','dashboard110.js','dashboard110.css','experience111.js','experience111.css','playlist112.js','playlist112.css','intelligence120.js','intelligence120.css','world122.js','world122.css','music123.js','final130.js','background132.js','stream140.js','reliability141.js','intelligence142.js','intelligence142.css','version.json','playback143.js','discovery144.js','player145.js','free147.js','clean148.js','clean148.css','discovery149.js','discovery149.css','premium150.js','premium150.css','taste151.js','taste151.css','ultimate170.js','ultimate170.css','features171.js','features171.css','search175.js','pro175.js','pro175.css','audius181.js','offline180.js','offline180.css','core190.js','core190.css','stability191.js','stability191.css','ultimate200.js','ultimate200.css'];
const root = self.registration.scope;
const url = p => new URL(p, root).href;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // A failed optional asset must not prevent recovery worker installation.
    await Promise.allSettled(ASSETS.map(async p => {
      const response = await fetch(url(p), {cache:'reload'});
      if(response.ok) await cache.put(url(p), response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
async function networkFirst(request, key, navigation) {
  let response;
  try {
    response = await fetch(request, {cache:'no-store'});
    if(response.ok) {
      try { const cache = await caches.open(CACHE); await cache.put(key, response.clone()); } catch (_) {}
      return response;
    }
  } catch (_) {}
  try {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key);
    if(cached) return cached;
  } catch (_) {}
  if(response) return response;
  if(navigation) return new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Musicify recovery</title><body style="background:#111;color:white;font:18px system-ui;padding:24px"><h1>Musicify is offline</h1><p>Reconnect to the internet and reopen Musicify. Your library has not been deleted.</p><a style="color:#9f9" href="./">Retry</a></body>', {status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
  return new Response('Resource unavailable offline', {status:503});
}
self.addEventListener('fetch', event => {
  const r = event.request;
  if(r.method !== 'GET' || !r.url.startsWith(root) || r.headers.has('range')) return;
  const u = new URL(r.url);
  if(r.mode === 'navigate') {
    if(u.pathname !== new URL(root).pathname && u.pathname !== new URL(url('index.html')).pathname) return;
    event.respondWith(networkFirst(r,url('index.html'),true));
  } else if (/\.(js|css|png|json)$/.test(u.pathname)) {
    event.respondWith(networkFirst(r,r.url,false));
  }
});
