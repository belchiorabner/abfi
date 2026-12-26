// Guarda o app inteiro no aparelho, para abrir sem internet. Dados financeiros nunca passam por aqui.
// Uma versão nova é baixada em segundo plano e entra quando o app é fechado e aberto de novo.
const CACHE = 'abfi-6f74ea309244', ARQUIVOS = ["./","app.webmanifest","css/app.css","fontes/archivo.woff2","icones/icone-180.png","icones/icone-192.png","icones/icone-512.png","icones/icone-mascara-512.png","icones/icone.svg","js/app.js","js/armazem.js","js/carteira.js","js/categorias.js","js/demo.js","js/documento.js","js/fatura.js","js/graficos.js","js/motor/aparelho.js","js/motor/api.js","js/motor/banco.js","js/motor/cliente.js","js/motor/cofre.js","js/motor/conversao.js","js/motor/sincronia.js","js/motor/sqlite.js","js/nucleo.js","js/planilha.js","js/suporte.js","js/tela.js","js/versao.js","pdf/pdf.js","pdf/pdf.worker.js","sqlite/sql-wasm-browser.js","sqlite/sql-wasm-browser.wasm"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(abfi|razao)-/.test(k) && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
