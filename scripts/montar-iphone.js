// Monta em iphone/ a versão que roda inteira no aparelho: só arquivos estáticos, prontos para qualquer hospedagem com HTTPS.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url)),
  origem = join(raiz, 'public'),
  destino = join(raiz, 'iphone');
rmSync(destino, { recursive: true, force: true });
cpSync(origem, destino, { recursive: true });

// O navegador só deixa esta página conversar com a própria origem e com a Pluggy.
const politica =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.pluggy.ai; object-src 'none'; base-uri 'none'; form-action 'none'";
const pagina = readFileSync(join(origem, 'index.html'), 'utf8'),
  marca = '<title>AbFi</title>\n';
if (!pagina.includes(marca)) throw new Error('index.html mudou: não achei o título.');
writeFileSync(
  join(destino, 'index.html'),
  pagina
    .replace(
      '<meta charset="utf-8">\n',
      `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${politica}">\n`,
    )
    .replace(
      marca,
      `${marca}<meta name="abfi-aparelho" content="sim">\n<meta name="robots" content="noindex">\n<meta name="referrer" content="no-referrer">\n`,
    ),
);
writeFileSync(join(destino, '.nojekyll'), '');

const arquivos = readdirSync(destino, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) =>
    join(f.parentPath, f.name)
      .slice(destino.length + 1)
      .replaceAll('\\', '/'),
  )
  .filter((f) => !/^(sw\.js|\.nojekyll)$|LICENSE/.test(f))
  .sort();
// O leitor de imagens pesa 5 MB e nem todo mundo usa: fica fora da instalação e é guardado na primeira leitura.
const leitor = arquivos.filter((f) => f.startsWith('ocr/')),
  base = arquivos.filter((f) => !leitor.includes(f)),
  marcaDe = (lista) => {
    const h = createHash('sha256');
    for (const f of lista) h.update(f).update(readFileSync(join(destino, f)));
    return h.digest('hex').slice(0, 12);
  };
writeFileSync(
  join(destino, 'sw.js'),
  readFileSync(join(raiz, 'scripts', 'sw-iphone.js'), 'utf8')
    .replace('__VERSAO__', marcaDe(base))
    .replace('__LEITOR__', marcaDe(leitor))
    .replace('__ARQUIVOS__', JSON.stringify(['./', ...base.filter((f) => f !== 'index.html')])),
);
console.log(`Pronto: ${arquivos.length} arquivos em iphone/`);
