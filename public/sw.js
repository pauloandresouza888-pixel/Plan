/*
 * Service worker do Obra Torta (só em produção — em desenvolvimento o Vite usa
 * HMR e um cache atrapalharia).
 *
 * Estratégia:
 *  - navegação (abrir o jogo): rede primeiro, cache como rede de segurança;
 *  - arquivos com hash do build e ícones: cache primeiro (nunca mudam de nome);
 *  - resto do mesmo domínio: rede com cache de reserva.
 *
 * Não guarda nada de terceiros, não intercepta POST e não mexe em outros hosts.
 */
const CACHE = 'obra-torta-v11';
// Tudo relativo ao escopo de registro: na raiz (`/`) ou numa subpasta do GitHub
// Pages (`/Plan/`) o mesmo arquivo serve.
const SCOPE = self.registration.scope;
const shellPath = (file) => new URL(file, SCOPE).href;
const SHELL = [SCOPE, shellPath('manifest.webmanifest'), shellPath('icon-192.png'), shellPath('icon-512.png'), shellPath('icon-180.png')];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(SCOPE, copy));
          return response;
        })
        .catch(() => caches.match(SCOPE).then((cached) => cached ?? Response.error())),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && (url.pathname.includes('/assets/') || /\.(png|webmanifest)$/.test(url.pathname))) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
