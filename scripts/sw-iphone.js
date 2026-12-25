// Guarda o app inteiro no aparelho, para abrir sem internet. Dados financeiros nunca passam por aqui.
// Uma versão nova é baixada em segundo plano e entra quando o app é fechado e aberto de novo.
const CACHE = 'abfi-__VERSAO__', ARQUIVOS = __ARQUIVOS__;
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(abfi|razao)-/.test(k) && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
