/* Service worker do app de controle (só para /controle*). Permite instalar no Android.
   Rede primeiro: o controle precisa estar online; a cópia guardada só abre a tela se a rede falhar. */
const CACHE = 'gec-controle-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || !/^\/controle(\.html)?$/.test(u.pathname)) return;
  e.respondWith(
    fetch(req).then((r) => {
      const copia = r.clone();
      caches.open(CACHE).then((c) => c.put(req, copia)).catch(() => {});
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
