'use strict';
/* Service worker da interface: guarda os arquivos da pagina e a ultima copia dos dados,
   para o app abrir rapido e funcionar sem internet (so leitura). Edicoes sempre vao ao servidor. */
const VERSAO = 'fin-v15';
const PAGINA = ['/', '/index.html', '/app.js', '/inicio.js', '/estilo.css', '/inter-latin.woff2', '/manifest.webmanifest', '/icone.svg', '/icone-192.png', '/icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(PAGINA)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== 'fin-dados').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname === '/api/dados') {
    // Rede primeiro; sem rede, a ultima copia boa. Sessao recusada apaga a copia.
    e.respondWith((async () => {
      const cache = await caches.open('fin-dados');
      try {
        const r = await fetch(req);
        if (r.ok) await cache.put('/api/dados', r.clone());
        else if (r.status === 401) await cache.delete('/api/dados');
        return r;
      } catch {
        const guardada = await cache.match('/api/dados');
        if (!guardada) throw new Error('sem rede');
        const h = new Headers(guardada.headers); h.set('X-Fin-Offline', '1');
        return new Response(await guardada.blob(), { status: 200, headers: h });
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  // Pagina: rede primeiro (para pegar versao nova), cache se estiver sem rede.
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    try {
      const r = await fetch(req);
      if (r.ok && PAGINA.includes(url.pathname)) await cache.put(req, r.clone());
      return r;
    } catch {
      return (await cache.match(req)) || (await cache.match('/index.html'));
    }
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'sair') e.waitUntil(caches.delete('fin-dados'));
});
