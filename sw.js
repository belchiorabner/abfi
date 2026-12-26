// Guarda o app inteiro no aparelho, para abrir sem internet. Dados financeiros nunca passam por aqui.
// Uma versão nova é baixada em segundo plano e entra quando o app é fechado e aberto de novo.
const CACHE = 'abfi-91f13caa4d43',
  ARQUIVOS = ["./","app.webmanifest","css/app.css","fontes/archivo.woff2","icones/icone-180.png","icones/icone-192.png","icones/icone-512.png","icones/icone-mascara-512.png","icones/icone.svg","js/app.js","js/armazem.js","js/carteira.js","js/categorias.js","js/demo.js","js/documento.js","js/extrato.js","js/fatura.js","js/fixas.js","js/graficos.js","js/imagem.js","js/motor/aparelho.js","js/motor/api.js","js/motor/banco.js","js/motor/cliente.js","js/motor/cofre.js","js/motor/conversao.js","js/motor/rosto.js","js/motor/sincronia.js","js/motor/sqlite.js","js/nucleo.js","js/planilha.js","js/suporte.js","js/tela.js","js/telas/acesso.js","js/telas/cartoes.js","js/telas/conexoes.js","js/telas/dialogo.js","js/telas/estado.js","js/telas/extrato.js","js/telas/fixas.js","js/telas/investimentos.js","js/telas/leitura-extrato.js","js/telas/leitura-fatura.js","js/telas/leitura-investimentos.js","js/telas/leitura.js","js/telas/pecas.js","js/telas/planejamento.js","js/telas/resumo.js","js/telas/rosto.js","js/telas/suporte.js","js/versao.js","pdf/pdf.js","pdf/pdf.worker.js","sqlite/sql-wasm-browser.js","sqlite/sql-wasm-browser.wasm"];
// O leitor de imagens entra aqui na primeira vez que é usado e continua valendo nas versões seguintes, enquanto não mudar.
const LEITOR = 'leitor-b2e5320a071b';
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
