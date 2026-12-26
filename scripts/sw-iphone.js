// Guarda o app inteiro no aparelho, para abrir sem internet. Dados financeiros nunca passam por aqui.
// Uma versão nova é baixada em segundo plano e entra quando o app é fechado e aberto de novo.
const CACHE = 'abfi-__VERSAO__',
  ARQUIVOS = __ARQUIVOS__;
// O leitor de imagens entra aqui na primeira vez que é usado e continua valendo nas versões seguintes, enquanto não mudar.
const LEITOR = 'leitor-__LEITOR__';
self.addEventListener('install', (e) =>
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) =>
        Promise.all(
          ks
            .filter((k) => /^(abfi|razao|leitor)-/.test(k) && ![CACHE, LEITOR].includes(k))
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.startsWith(`${self.registration.scope}ocr/`)) {
    return e.respondWith(
      caches.open(LEITOR).then(async (c) => {
        const g = await c.match(e.request, { ignoreSearch: true });
        if (g) return g;
        const r = await fetch(e.request);
        if (r.ok) await c.put(e.request, r.clone()).catch(() => {});
        return r;
      }),
    );
  }
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }))
      .then((r) => r ?? fetch(e.request)),
  );
});
