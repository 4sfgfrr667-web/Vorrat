// Service Worker: App offline verfügbar machen. Bei Änderungen VERSION erhöhen.
const VERSION = 'vorrat-v28';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'favicon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'fonts/caveat-latin-500-normal.woff2', 'fonts/caveat-latin-700-normal.woff2', 'fonts/karla-latin-400-normal.woff2', 'fonts/karla-latin-500-normal.woff2', 'fonts/karla-latin-700-normal.woff2', 'fonts/courier-prime-latin-400-normal.woff2', 'fonts/courier-prime-latin-700-normal.woff2', 'rezepte.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(d => new Request(d, { cache: 'reload' })))).then(() => self.skipWaiting())); });
// Nur eigene alte Versionen löschen: Mausi liegt unter derselben Adresse und hat hier auch ihren Speicher.
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('vorrat-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Erst vom Gerät (startet sofort, auch bei schlechtem Netz), sonst aus dem Netz. Eine neue VERSION lädt der Browser im Hintergrund, sie ist beim nächsten Öffnen da.
// Ausnahme rezepte.json: erst Netz (neue Rezepte kommen sofort), nach 4 Sekunden oder offline vom Gerät.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // GitHub-API etc. nie cachen
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const da = await cache.match(e.request, { ignoreSearch: true });
    const rezepte = url.pathname.endsWith('/rezepte.json');
    if (da && !rezepte) return da;
    const netz = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()).catch(() => { }); return r; });
    try {
      if (!da) return await netz;
      const r = await Promise.race([netz, new Promise(ok => setTimeout(ok, 4000))]);
      return r && r.ok ? r : da;
    } catch (err) {
      return da || (e.request.mode === 'navigate' && await cache.match('index.html')) || Response.error();
    }
  })());
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./'))); });
