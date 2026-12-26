// Lê planilhas do Excel (.xlsx) sem biblioteca: é um zip com um XML por aba. Só valores; fórmulas e formatos não importam aqui.

const LIMITE = 60e6; // descompactado, para um arquivo malformado não travar o aparelho
const erro = (m) => {
  throw new Error(m);
};
const DANIFICADA = 'Esta planilha está danificada ou incompleta. Baixe de novo.';

/** Devolve { nome do arquivo → função que descompacta e devolve o texto }. */
function abrirZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    dec = new TextDecoder();
  let fim = bytes.length - 22;
  while (fim >= 0 && v.getUint32(fim, true) !== 0x06054b50) fim--;
  if (fim < 0) erro(DANIFICADA);
  const arquivos = new Map();
  let p = v.getUint32(fim + 16, true),
    gasto = 0;
  for (let i = v.getUint16(fim + 10, true); i > 0; i--) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) erro(DANIFICADA);
    const metodo = v.getUint16(p + 10, true),
      tamanho = v.getUint32(p + 20, true),
      n = v.getUint16(p + 28, true),
      extra = v.getUint16(p + 30, true),
      nota = v.getUint16(p + 32, true),
      local = v.getUint32(p + 42, true);
    arquivos.set(
      dec
        .decode(bytes.subarray(p + 46, p + 46 + n))
        .replaceAll('\\', '/')
        .replace(/^\//, ''),
      async () => {
        const dados = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true),
          pedaco = bytes.subarray(dados, dados + tamanho);
        if (metodo === 0) return dec.decode(pedaco);
        if (metodo !== 8) erro(DANIFICADA);
        let leitor;
        try {
          leitor = new Blob([pedaco]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        } catch {
          erro('Este aparelho não abre planilhas do Excel. Atualize o iOS, ou baixe o arquivo em PDF ou CSV.');
        }
        const partes = [];
        for (;;) {
          const { done, value } = await leitor.read().catch(() => erro(DANIFICADA));
          if (done) break;
          if ((gasto += value.length) > LIMITE) {
            leitor.cancel().catch(() => {});
            erro('A planilha é grande demais. Baixe só a posição atual.');
          }
          partes.push(value);
        }
        return new Blob(partes).text();
      },
    );
    p += 46 + n + extra + nota;
  }
  return arquivos;
}
const ENTIDADES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const texto = (s) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (t, hex, num, nome) => {
    if (nome) return ENTIDADES[nome.toLowerCase()];
    const c = hex ? parseInt(hex, 16) : Number(num);
    return c <= 0x10ffff ? String.fromCodePoint(c) : t;
  });
const P = '(?:\\w+:)?'; // alguns programas põem um prefixo em todas as marcas: <x:row>
const marcas = (xml, nome) =>
  [...xml.matchAll(new RegExp(`<${P}${nome}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</${P}${nome}>)`, 'g'))].map((m) => ({
    attr: m[1],
    dentro: m[2] ?? '',
  }));
const atributo = (attr, nome) => {
  const m = attr.match(new RegExp(`(?:^|\\s)${nome}="([^"]*)"`));
  return m ? texto(m[1]) : null;
};
const escrito = (xml) =>
  marcas(xml.replace(new RegExp(`<${P}rPh[\\s\\S]*?</${P}rPh>`, 'g'), ''), 't')
    .map((t) => texto(t.dentro))
    .join('');
const coluna = (ref) => [...(ref.match(/^[A-Z]+/)?.[0] ?? '')].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** → [{ nome, linhas: [[célula, …]] }]. Célula é texto, número ou ''. */
export async function lerPlanilha(bytes) {
  const zip = abrirZip(bytes),
    ler = async (nome) => (zip.has(nome) ? zip.get(nome)() : null);
  const livro =
    (await ler('xl/workbook.xml')) ??
    erro('Este arquivo não é uma planilha do Excel que eu consiga ler. Baixe em PDF ou CSV.');
  const ligacoes = new Map(
    marcas((await ler('xl/_rels/workbook.xml.rels')) ?? '', 'Relationship').map((r) => [
      atributo(r.attr, 'Id'),
      atributo(r.attr, 'Target'),
    ]),
  );
  const comuns = marcas((await ler('xl/sharedStrings.xml')) ?? '', 'si').map((s) => escrito(s.dentro)),
    abas = [];
  for (const s of marcas(livro, 'sheet').slice(0, 60)) {
    if (/hidden/i.test(atributo(s.attr, 'state') ?? '')) continue;
    const alvo = ligacoes.get(atributo(s.attr, '(?:\\w+:)?id'));
    if (!alvo) continue;
    const xml = await ler(alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo.replace(/^\.\//, '')}`);
    if (!xml) continue;
    const linhas = marcas(xml, 'row')
      .slice(0, 20000)
      .map((r) => {
        const celulas = [];
        for (const c of marcas(r.dentro, 'c')) {
          const ref = atributo(c.attr, 'r'),
            i = ref ? coluna(ref) : celulas.length,
            tipo = atributo(c.attr, 't'),
            v = marcas(c.dentro, 'v')[0]?.dentro ?? '';
          if (i < 0 || i > 500) continue;
          while (celulas.length < i) celulas.push('');
          celulas[i] =
            tipo === 'inlineStr'
              ? escrito(c.dentro).trim()
              : tipo === 's'
                ? (comuns[Number(v)] ?? '').trim()
                : ['str', 'd'].includes(tipo)
                  ? texto(v).trim()
                  : tipo === 'e' || v === ''
                    ? ''
                    : Number.isFinite(Number(v))
                      ? Number(v)
                      : texto(v).trim();
        }
        return celulas;
      });
    abas.push({ nome: atributo(s.attr, 'name') ?? '', linhas });
  }
  return abas.some((a) => a.linhas.some((l) => l.some((c) => c !== ''))) ? abas : erro('Esta planilha está vazia.');
}
/** O Excel guarda a data como número de dias desde 1900. */
export const dataDoExcel = (v) =>
  typeof v === 'number' && v >= 20000 && v < 80000
    ? new Date((Math.floor(v) - 25569) * 864e5).toISOString().slice(0, 10)
    : null;
