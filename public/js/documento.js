// Lê o arquivo que você baixou do banco (PDF, OFX, CSV ou Excel) e compara com os lançamentos. O arquivo não sai do aparelho nem é guardado.
import {
  dataValida,
  diasEntre,
  lerValor,
  loja,
  normalizar,
  parcelaDe,
  somarDias,
  somarMesesData,
  soma,
} from './nucleo.js';
import { dataDoExcel, lerPlanilha } from './planilha.js';
import { repetidos } from './suporte.js';

const erro = (m) => {
  throw new Error(m);
};
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const DATA = String.raw`(?<![\d/.,-])(?:(\d{2})([/.-])(\d{2})(?:\2(20\d{2}|\d{2}))?|(\d{1,2})[ /]?(?:de )?(${MESES.join('|')})(?:[a-zç]{2,6})?\.?(?:[ /](?:de )?(20\d{2}))?)(?![\d/,]|\.\d)`;
const VALOR =
  /(?<![\d.,])([+\-−–]\s?)?(?:R\$\s?)?([+\-−–]\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d%]|\s%)(?:\s?([+\-−–]|(?:CR|DB|C|D)(?![A-Za-zÀ-ú])))?/g;
const temValor = (t) => t.search(VALOR) >= 0; // `search` não guarda posição, ao contrário de `test`
// Linhas que somam ou resumem, e não são lançamentos.
const RESUMO =
  /^\d{1,4} (saldo|s a l d o)\b|^(r\$ )?(saldo|s a l d o|sdo|total|subtotal|sub total|vencimento|limite|valor (total|da fatura|minimo|do documento)|pagamento minimo|fatura (anterior|atual)|despesas do mes|valor antecipado|periodo|emissao|postagem|melhor dia|fechamento|previsao)\b/;
const PAGAMENTO = /\b(pagamento|pagto|pgto)\b/;
// O boleto no fim da fatura tem uma linha com data e valor: número do documento, espécie, aceite, processamento, nosso número.
const BOLETO = /^\d{8,}\b.*\b\d{8,}$|\b(DM|DS|RC|DV|FAT|BDP|OUTROS?)\s+(N|S|N[ÃA]O|SIM)\s+\d{2}\/\d{2}\/\d{4}/i;

/** Dia e mês sem ano: usa o mais recente que não passe da data de referência do documento. */
export function completar(dia, mes, ano, referencia) {
  if (ano) {
    const d = `${ano.length === 2 ? `20${ano}` : ano}-${mes}-${dia}`;
    return dataValida(d) ? d : null;
  }
  for (let a = +referencia.slice(0, 4) + 1, i = 0; i < 5; a--, i++) {
    const d = `${a}-${mes}-${dia}`;
    if (dataValida(d) && d <= somarDias(referencia, 5)) return d;
  }
  return null;
}
export const partes = (m) =>
  m[1]
    ? [m[1], m[3], m[4]]
    : [m[5].padStart(2, '0'), String(MESES.indexOf(m[6].toLowerCase()) + 1).padStart(2, '0'), m[7]];
/** O vencimento escrito no documento e a data completa mais recente. */
function datasDe(linhas, hoje) {
  const limite = somarDias(hoje, 45),
    completas = [];
  for (const [i, l] of linhas.entries())
    for (const m of l.matchAll(new RegExp(DATA, 'gi'))) {
      const [d, mm, a] = partes(m),
        data = a && completar(d, mm, a, hoje);
      if (data && data <= limite && data > '2010')
        completas.push({ data, venc: /vencimento/i.test(`${linhas[i - 1] ?? ''} ${l}`) });
    }
  const v = completas.filter((x) => x.venc); // o vencimento mais citado, porque a fatura também mostra o da próxima
  const vezes = (d) => v.filter((x) => x.data === d).length;
  return {
    vencimento: v.map((x) => x.data).sort((a, b) => vezes(b) - vezes(a) || (a < b ? -1 : 1))[0] ?? null,
    ultima:
      completas
        .map((x) => x.data)
        .sort()
        .at(-1) ?? null,
  };
}
export const vencimentoDe = (linhas, hoje) => datasDe(linhas, hoje).vencimento;
/** A data que situa o documento no tempo: o vencimento, se houver; senão, a data completa mais recente. */
const referenciaDe = (linhas, hoje) => {
  const d = datasDe(linhas, hoje);
  return d.vencimento ?? d.ultima ?? hoje;
};
const limpar = (s) =>
  s
    .replace(/[\t ]+/g, ' ')
    .replace(/^[\s\-–.:|*]+|[\s\-–:|]+$/g, '')
    .trim();
function montar(data, texto) {
  const valores = [...texto.matchAll(VALOR)]
    .map((m) => {
      const v = lerValor(`${m[3]},${m[4]}`),
        s = m[1] ?? m[2] ?? m[5] ?? '';
      return { v, sinal: /[-−–D]/.test(s) ? -1 : 1, marcado: Boolean(s), i: m.index, fim: m.index + m[0].length };
    })
    .filter((x) => x.v);
  if (!valores.length) return null;
  let descricao = limpar(texto.slice(0, valores[0].i));
  if (!/[a-zà-ú]{2}/i.test(descricao)) descricao = limpar(texto.slice(valores[0].fim, valores[1]?.i));
  if (!/[a-zà-ú]{2}/i.test(descricao) || RESUMO.test(normalizar(descricao)) || BOLETO.test(descricao)) return null;
  const p = descricao.match(/(?<![\d/])(\d{1,2})\s?(?:\/|de)\s?(\d{1,2})(?![\d/])(?!.*\d{1,2}\s?\/\s?\d{1,2})/i),
    parcelado = p && +p[1] >= 1 && +p[2] > 1 && +p[1] <= +p[2];
  return {
    data,
    descricao,
    valor: valores[0].v * valores[0].sinal,
    marcado: valores[0].marcado,
    outros: valores.slice(1).map((x) => x.v),
    valores: valores.map((x) => ({ v: x.v * x.sinal, marcado: x.marcado })),
    parcela: parcelado ? +p[1] : null,
    parcelas: parcelado ? +p[2] : null,
  };
}

/** Linhas de texto, com tabulação onde há um vão de coluna, viram lançamentos. */
export function lerLinhas(linhas, { cartao, hoje }) {
  const referencia = referenciaDe(linhas, hoje),
    itens = [];
  let aberto = null,
    ultimo = null; // `aberto`: tem data, mas o valor ainda não apareceu
  let i = -1;
  const guardar = (x) => {
    if (x) {
      itens.push({ ...x, linha: i });
      ultimo = x.data;
    }
    return x;
  };
  for (const inteira of linhas) {
    i++;
    // No extrato da conta, um traço sozinho em uma coluna é número de documento em branco, e não sinal de menos.
    const linha = cartao ? inteira : inteira.replace(/\t[-–](?=\t|$)/g, '');
    const datas = [...linha.matchAll(new RegExp(DATA, 'gi'))].filter((m) => {
      const antes = linha.slice(0, m.index);
      return (
        /(^|\t)\s*(\S{1,3}\s+)?$/.test(antes) ||
        [...antes.matchAll(VALOR)].some((v) => !antes.slice(v.index + v[0].length).trim())
      );
    });
    const trechos = [];
    for (const m of datas) {
      const [d, mm, a] = partes(m),
        atual = trechos.at(-1);
      if (atual && !temValor(linha.slice(atual.inicio, m.index))) continue; // segunda data da mesma linha, ou parcela "04/10"
      const data = completar(d, mm, a, referencia);
      if (!data) continue;
      if (atual) atual.fim = m.index;
      trechos.push({ data, inicio: m.index + m[0].length, fim: linha.length });
    }
    if (!trechos.length) {
      if (aberto && !RESUMO.test(normalizar(linha))) {
        const x = montar(aberto.data, `${aberto.texto} ${linha}`);
        if (x) guardar(x);
        else if (!temValor(linha) && aberto.linhas < 3) {
          aberto.texto += ` ${linha}`;
          aberto.linhas++;
          continue;
        }
        aberto = null;
        continue;
      }
      // No extrato da conta, muitos bancos escrevem a data só no primeiro lançamento do dia.
      if (!cartao && ultimo && /^\s*[a-zà-ú]/i.test(linha) && linha.includes('\t')) guardar(montar(ultimo, linha));
      continue;
    }
    aberto = null;
    for (const t of trechos) {
      const texto = linha.slice(t.inicio, t.fim);
      if (temValor(texto)) {
        const x = montar(t.data, texto);
        if (x) guardar(x);
        else ultimo = RESUMO.test(normalizar(limpar(texto))) ? t.data : ultimo;
      } else aberto = { data: t.data, texto, linhas: 1 };
    }
  }
  return semFuturas(itens);
}
/** Algumas faturas listam também as parcelas das próximas: fica só a menor de cada compra. */
function semFuturas(itens) {
  const chave = (x) => [loja(x, { n: x.parcela, de: x.parcelas }), x.parcelas, x.data].join('|'),
    menor = new Map();
  for (const x of itens) if (x.parcelas) menor.set(chave(x), Math.min(x.parcela, menor.get(chave(x)) ?? 99));
  return itens.filter((x) => !x.parcelas || x.parcela === menor.get(chave(x)));
}

/* ---------- formatos ---------- */
export function lerOfx(texto) {
  const campo = (b, nome) =>
    b
      .match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'))?.[1]
      .trim()
      .replace(/&amp;/g, '&') ?? '';
  return [...texto.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi)]
    .map(([, b]) => {
      const d = campo(b, 'DTPOSTED'),
        v = campo(b, 'TRNAMT').replace(/\s/g, ''),
        n = v.includes(',') ? lerValor(v) : Math.round(Number(v) * 100),
        memo = campo(b, 'MEMO'),
        nome = campo(b, 'NAME');
      return {
        data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
        descricao: memo.includes(nome) ? memo || 'Sem descrição' : `${nome} ${memo}`.trim(),
        valor: n,
        marcado: true,
        outros: [],
      };
    })
    .filter((x) => dataValida(x.data) && Number.isSafeInteger(x.valor) && x.valor)
    .map(comParcela);
}
const comParcela = (x) => {
  const p = parcelaDe({ origem: 'pluggy', descricao: x.descricao });
  return { ...x, parcela: p?.n ?? null, parcelas: p?.de ?? null };
};
function separar(linha, sep) {
  const r = [];
  let atual = '',
    aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (aspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else aspas = !aspas;
    } else if (c === sep && !aspas) {
      r.push(atual.trim());
      atual = '';
    } else atual += c;
  }
  return [...r, atual.trim()];
}
/** O texto do CSV em linhas e células, com o separador que mais aparece. */
export function emTabela(texto) {
  const linhas = texto
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const sep = [';', '\t', ',']
    .map((s) => [s, Math.max(0, ...linhas.slice(0, 40).map((l) => separar(l, s).length))])
    .sort((a, b) => b[1] - a[1])[0][0];
  return linhas.map((l) => separar(l, sep));
}
export const lerCsv = (texto, op) => lerTabela(emTabela(texto), op);
/** Tabela com cabeçalho (data, descrição, valor), de CSV ou de planilha. Número de planilha vem como número. */
function lerTabela(tabela, { hoje }) {
  const emCentavos = (c) => (typeof c === 'number' ? Math.round(c * 100) : lerValor(c));
  const lerData = (c) => {
    const s = typeof c === 'number' ? dataDoExcel(c) : c;
    let m = s?.match(/^(20\d{2})-(\d{2})-(\d{2})/);
    if (m) return dataValida(m[0]) ? m[0] : null;
    m = s?.match(new RegExp(`^${DATA}`, 'i'));
    return m ? completar(...partes(m), hoje) : null;
  };
  const nome = (c) => normalizar(c),
    acha = (cab, ...res) => {
      for (const re of res) {
        const i = cab.findIndex((c) => re.test(nome(c)));
        if (i >= 0) return i;
      }
      return -1;
    };
  const topo = tabela.findIndex(
    (l) =>
      l.some((c) => /^(data|date|dt)\b/.test(nome(c))) &&
      l.some((c) => /valor|amount|quantia|debito|credito|montante/.test(nome(c))),
  );
  if (topo < 0) return [];
  const cab = tabela[topo],
    iData = acha(cab, /^data (da |de )?(compra|lancamento|transacao|mov)/, /^(data|date|dt)\b/),
    iValor = acha(cab, /^valor \(?(em )?r\$/, /^(valor|amount|quantia|montante)\b(?!.*us\$)/),
    iDeb = acha(cab, /debito|saida/),
    iCred = acha(cab, /credito|entrada/),
    iParc = acha(cab, /parcela/),
    iSaldo = acha(cab, /^saldo\b/),
    iTipo = acha(cab, /^(tipo|natureza|operacao|d ?\/ ?c|c ?\/ ?d)\b/);
  const iDesc = cab
    .map((c, i) => [i, nome(c)])
    .filter(
      ([i, c]) =>
        ![iData, iValor].includes(i) &&
        /descri|histor|lancamento|estabelecimento|title|memo|detalhe|favorecido/.test(c),
    )
    .map(([i]) => i);
  return tabela
    .slice(topo + 1)
    .map((l) => {
      const data = lerData(l[iData]),
        deb = iDeb >= 0 ? emCentavos(l[iDeb]) : null,
        cred = iCred >= 0 ? emCentavos(l[iCred]) : null,
        valor = (iValor >= 0 ? emCentavos(l[iValor]) : null) ?? (deb ? -Math.abs(deb) : cred ? Math.abs(cred) : null),
        descricao =
          iDesc
            .map((i) => l[i])
            .filter(Boolean)
            .join(' ') || 'Sem descrição',
        p = iParc >= 0 && String(l[iParc] ?? '').match(/(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/);
      if (!data || !valor || RESUMO.test(normalizar(descricao))) return null;
      // Só o extrato da conta usa estes dois: o saldo depois do lançamento e a coluna que diz débito ou crédito.
      const lido = { data, descricao, valor, marcado: true, outros: [] },
        saldo = iSaldo >= 0 ? emCentavos(l[iSaldo]) : null,
        tipo = iTipo >= 0 && normalizar(l[iTipo]).match(/^(d|debito|saida|c|credito|entrada)$/)?.[1][0];
      if (saldo != null) lido.saldo = saldo;
      if (tipo) lido.saiu = tipo === 'd' || tipo === 's';
      else if (iValor < 0) lido.saiu = Boolean(deb);
      return p && +p[2] > 1 ? { ...lido, parcela: +p[1], parcelas: +p[2] } : comParcela(lido);
    })
    .filter(Boolean);
}

/** Junta os pedaços de texto da página em fileiras, da esquerda para a direita. */
function emFileiras(pedacos) {
  const itens = pedacos
      .filter((p) => p.str.trim())
      .map((p) => ({
        t: p.str,
        x: p.transform[4],
        y: p.transform[5],
        l: p.width,
        h: Math.abs(p.transform[3]) || p.height || 8,
      }))
      .sort((a, b) => b.y - a.y || a.x - b.x),
    linhas = [];
  for (const p of itens) {
    const l = linhas.at(-1);
    if (l && Math.abs(l.y - p.y) <= Math.min(l.h, p.h) * 0.45) l.p.push(p);
    else linhas.push({ y: p.y, h: p.h, p: [p] });
  }
  // O negrito falso escreve o mesmo texto duas vezes no mesmo lugar.
  return linhas.map(({ p }) =>
    p.sort((a, b) => a.x - b.x).filter((x, i, l) => !(i && l[i - 1].t === x.t && Math.abs(l[i - 1].x - x.x) < 1)),
  );
}
/** Linhas de texto, com tabulação nos vãos de coluna. */
export const emLinhas = (pedacos) =>
  emFileiras(pedacos).map((p) => {
    let s = '',
      fim = null;
    for (const x of p) {
      const vao = fim == null ? 0 : x.x - fim;
      s += (fim == null ? '' : vao > x.h * 1.2 ? '\t' : vao > x.h * 0.12 && !/\s$/.test(s) ? ' ' : '') + x.t;
      fim = x.x + x.l;
    }
    return s.trim();
  });
/** As mesmas linhas em células, com a posição de cada uma: é ela que diz a qual coluna do cabeçalho um valor pertence. */
export const emCelulas = (pedacos) =>
  emFileiras(pedacos).map((p) => {
    const r = [];
    for (const x of p) {
      const a = r.at(-1),
        vao = a ? x.x - a.fim : Infinity;
      if (vao <= x.h * 0.7) {
        a.t += (vao > x.h * 0.12 && !/\s$/.test(a.t) ? ' ' : '') + x.t;
        a.fim = x.x + x.l;
      } else r.push({ t: x.t, x: x.x, fim: x.x + x.l, y: x.y, h: x.h });
    }
    return r.map((c) => ({ ...c, t: c.t.trim() }));
  });
const COMECA = new RegExp(`^(?:\\S{1,3}\\s+)?${DATA}`, 'i'),
  SO_VALOR = new RegExp(`^(?:${VALOR.source})$`);
/** Faturas costumam ter duas listas de compras lado a lado. Separa a página em duas, para uma não se misturar com a outra. */
export function emColunas(pedacos) {
  const linhas = emCelulas(pedacos),
    datas = linhas.flatMap((l) =>
      l
        .map((c, i) => ({ c, i, l }))
        .filter(({ c, i }) => {
          const m = c.t.match(COMECA);
          return m && /[a-zà-ú]{2}/i.test(c.t.slice(m[0].length) || (l[i + 1]?.t ?? ''));
        }),
    ),
    esquerda = Math.min(...datas.map((d) => d.c.x));
  // A lista da direita: datas alinhadas entre si, longe das da esquerda, com valores dos dois lados.
  const longe = datas.filter((d) => d.c.x > esquerda + 150),
    corte =
      longe.map((d) => d.c.x).find((x) => longe.filter((d) => Math.abs(d.c.x - x) < 8).length >= 2) ?? longe[0]?.c.x;
  if (!corte) return [pedacos];
  const valores = linhas.flat().filter((c) => SO_VALOR.test(c.t)),
    lado = (f) => datas.filter((d) => f(d.c.x)).length;
  if (
    !valores.some((c) => c.x < corte && c.x > esquerda) ||
    !valores.some((c) => c.x > corte) ||
    lado((x) => x < corte - 8) < 2
  )
    return [pedacos];
  return [pedacos.filter((p) => p.transform[4] < corte - 4), pedacos.filter((p) => p.transform[4] >= corte - 4)];
}
async function lerPdf(bytes, senha) {
  let pdf;
  try {
    pdf = await import('../pdf/pdf.js');
  } catch {
    erro('Não consegui abrir o leitor de PDF neste aparelho. Baixe o arquivo em OFX ou CSV no site do banco.');
  }
  pdf.GlobalWorkerOptions.workerSrc = new URL('../pdf/pdf.worker.js', import.meta.url).href;
  const tarefa = pdf.getDocument({
    data: bytes,
    password: senha || undefined,
    isEvalSupported: false,
    disableFontFace: true,
    useWorkerFetch: false,
    useWasm: false,
    enableXfa: false,
    verbosity: 0,
  });
  try {
    const doc = await tarefa.promise,
      linhas = [],
      celulas = [];
    if (doc.numPages > 80) erro('O arquivo tem páginas demais. Baixe um período menor.');
    for (let i = 1; i <= doc.numPages; i++) {
      const t = (await (await doc.getPage(i)).getTextContent()).items.filter((x) => x.str != null);
      linhas.push(...emColunas(t).flatMap(emLinhas));
      celulas.push(...emCelulas(t));
    }
    return { linhas, celulas };
  } catch (e) {
    if (e?.name === 'PasswordException')
      throw Object.assign(
        new Error(
          senha
            ? 'A senha do PDF não confere.'
            : 'Este PDF tem senha. Digite-a no campo Senha do PDF. Costuma ser parte do seu CPF.',
        ),
        { senha: true },
      );
    if (e?.name === 'InvalidPDFException') erro('Este PDF está danificado ou incompleto. Baixe de novo.');
    throw e;
  } finally {
    tarefa.destroy();
  }
}

/** Abre o arquivo e diz o que há nele: linhas de um PDF, abas de uma planilha ou texto puro. */
export async function abrirArquivo(arquivo, senha) {
  if (!arquivo?.size) erro('Escolha o arquivo.');
  if (arquivo.size > 20e6) erro('O arquivo é grande demais. O limite é 20 MB.');
  // Há app de banco que grava um bloco vazio antes da fatura: o arquivo de verdade começa no primeiro byte que não é zero.
  const inteiro = new Uint8Array(await arquivo.arrayBuffer()),
    comeco = inteiro.findIndex((b) => b !== 0);
  if (comeco < 0) erro('O arquivo veio vazio. Baixe de novo no site ou no app do banco.');
  const bytes = comeco ? inteiro.slice(comeco) : inteiro,
    inicio = String.fromCharCode(...bytes.slice(0, 1024));
  if (inicio.includes('%PDF-')) {
    const lido = await lerPdf(bytes, senha);
    if (lido.linhas.join('').length < 40)
      erro('Este PDF é uma imagem, sem texto para ler. Baixe o arquivo no site ou no app do banco.');
    return { formato: 'pdf', ...lido };
  }
  if (inicio.startsWith('PK')) return { formato: 'planilha', abas: await lerPlanilha(bytes) };
  if (inicio.startsWith('\xd0\xcf\x11\xe0'))
    erro(
      'Esta planilha está no formato antigo do Excel (.xls), ou tem senha. Baixe em PDF, OFX ou CSV, ou salve como .xlsx.',
    );
  if (/^(\x89PNG|\xff\xd8\xff|RIFF....WEBP|....ftyp(hei|hev|mif|msf|avi))/s.test(inicio))
    erro('Isto é uma imagem, e aqui o app lê PDF, OFX, CSV ou Excel. Prints só são lidos em Cartões, em "Ler fatura".');
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes);
  }
  return { formato: /<OFX>|OFXHEADER/i.test(texto) ? 'ofx' : 'texto', texto };
}
/** Os lançamentos do arquivo aberto → { itens, formato, linhas }. */
export function lancamentosDe(a, { cartao, hoje }) {
  if (a.formato === 'pdf')
    return { itens: conferirVazio(lerLinhas(a.linhas, { cartao, hoje })), formato: 'pdf', linhas: a.linhas };
  if (a.formato === 'ofx') return { itens: conferirVazio(lerOfx(a.texto)), formato: 'ofx', linhas: [] };
  if (a.formato === 'planilha')
    return {
      itens: conferirVazio(a.abas.flatMap((x) => lerTabela(x.linhas, { hoje }))),
      formato: 'planilha',
      linhas: a.abas.flatMap((x) => x.linhas.map((l) => l.filter((c) => typeof c === 'string' && c).join('\t'))),
    };
  const linhas = a.texto.split(/\r?\n/),
    csv = lerCsv(a.texto, { hoje });
  return {
    itens: conferirVazio(csv.length ? csv : lerLinhas(linhas, { cartao, hoje })),
    formato: csv.length ? 'csv' : 'texto',
    linhas,
  };
}
export async function lerDocumento(arquivo, { cartao, hoje, senha }) {
  const { itens, formato } = lancamentosDe(await abrirArquivo(arquivo, senha), { cartao, hoje });
  return { itens, formato };
}
const conferirVazio = (itens) =>
  itens.length
    ? itens
    : erro(
        'Não reconheci nenhum lançamento neste arquivo. Se ele for do banco, tente outro formato: PDF, OFX, CSV ou Excel.',
      );

/* ---------- comparação ---------- */
const fichas = (s) =>
  new Set(
    normalizar(s)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );
function distancia(l, x) {
  const p = parcelaDe(l),
    dias = [diasEntre(l.data, x.data)];
  if (p && x.parcelas && (p.n !== x.parcela || p.de !== x.parcelas)) return Infinity;
  if (l.dataCompra) dias.push(diasEntre(l.dataCompra, x.data));
  if (x.parcela > 1) dias.push(diasEntre(l.data, somarMesesData(x.data, x.parcela - 1)));
  const d = Math.min(...dias.map(Math.abs)),
    mesma = p && x.parcelas;
  return d > (mesma ? 35 : 5) ? Infinity : mesma ? d / 10 : d;
}
function casar(lancamentos, itens, valores) {
  const porValor = new Map(),
    pares = [];
  for (const l of lancamentos) porValor.set(l.valor, [...(porValor.get(l.valor) ?? []), l]);
  for (const x of itens)
    for (const v of new Set(valores(x)))
      for (const l of porValor.get(v) ?? []) {
        const d = distancia(l, x);
        if (d === Infinity) continue;
        const a = fichas(l.descricao);
        pares.push({ l, x, custo: d + ([...fichas(x.descricao)].some((f) => a.has(f)) ? 0 : 3) });
      }
  const usados = new Set(),
    feitos = [];
  for (const p of pares.sort((a, b) => a.custo - b.custo))
    if (!usados.has(p.l) && !usados.has(p.x)) {
      usados.add(p.l).add(p.x);
      feitos.push(p);
    }
  return feitos;
}
/** Compara o arquivo com uma conta do app. Nada é alterado: só mostra as diferenças. */
export function comparar({ itens, formato }, contaId, e, hoje) {
  const cartao = e.contas.find((c) => c.id === contaId)?.tipo === 'CREDIT',
    todos = e.lancamentos.filter((l) => l.contaId === contaId && l.moeda === 'BRL' && l.data <= somarDias(hoje, 5));
  // Cada banco usa um sinal: na fatura, a compra costuma vir positiva. Vale o sentido em que mais coisa bate.
  const [sentido, primeiros] = [cartao ? -1 : 1, cartao ? 1 : -1]
    .map((s) => [s, casar(todos, itens, (x) => [x.valor * s])])
    .reduce((a, b) => (b[1].length > a[1].length ? b : a));
  let pares = primeiros;
  if (formato === 'pdf' || formato === 'texto') {
    // sinal em coluna separada, ou valor em dólar antes do valor em real
    const l = new Set(pares.map((p) => p.l)),
      x = new Set(pares.map((p) => p.x));
    pares = [
      ...pares,
      ...casar(
        todos.filter((y) => !l.has(y)),
        itens.filter((y) => !x.has(y)),
        (y) => [...(y.marcado ? [] : [y.valor, -y.valor]), ...(cartao ? y.outros.flatMap((v) => [v, -v]) : [])],
      ),
    ];
  }
  const achados = new Set(pares.map((p) => p.l)),
    lidos = new Set(pares.map((p) => p.x)),
    avulsos = itens.filter((x) => !(x.parcela > 1)),
    datas = (avulsos.length ? avulsos : itens).map((x) => x.data).sort(),
    de = datas[0],
    ate = datas.at(-1);
  const inicio = todos.map((l) => l.data).sort()[0] ?? null,
    dataNoApp = (x) => (x.parcela > 1 ? somarMesesData(x.data, x.parcela - 1) : x.data);
  const soltos = itens.filter((x) => !lidos.has(x)),
    antigos = soltos.filter((x) => !inicio || dataNoApp(x) < inicio);
  const pagamento = (x) => PAGAMENTO.test(normalizar(x.descricao)) && x.valor * sentido > 0;
  const valorReal = (x) => {
    const p = pares.find((y) => y.x === x);
    return p ? p.l.valor : x.valor * sentido;
  };
  const total = cartao
      ? -soma(
          itens.filter((x) => !pagamento(x)),
          valorReal,
        )
      : null,
    faturas = e.faturas.filter(
      (f) => f.contaId === contaId && diasEntre(ate, f.vencimento) >= -5 && diasEntre(ate, f.vencimento) <= 45,
    );
  // O pagamento da fatura está no extrato da conta e no do cartão: sozinho, ele não prova que a conta escolhida é a certa.
  const contam = itens.filter((x) => !(cartao && pagamento(x))),
    estranho = contam.filter((x) => lidos.has(x)).length < contam.length * 0.3;
  return {
    cartao,
    de,
    ate,
    inicio,
    lidos: itens.length,
    pares,
    antigos: antigos.length,
    soNoArquivo: soltos
      .filter((x) => !antigos.includes(x))
      .map((x) => ({ ...x, valor: x.valor * sentido }))
      .sort((a, b) => (a.data < b.data ? 1 : -1)),
    soNoApp: todos
      .filter(
        (l) => !achados.has(l) && l.data >= de && l.data <= ate && !(cartao && l.categoria.id === 'pagamento-cartao'),
      )
      .map((l) => ({
        l,
        repete: pares.some(
          (p) =>
            p.l.valor === l.valor &&
            Math.abs(diasEntre(p.l.data, l.data)) <= 1 &&
            loja(p.l, { n: 0, de: 0 }) === loja(l, { n: 0, de: 0 }),
        ),
        naBorda: diasEntre(de, l.data) <= 2 || diasEntre(l.data, ate) <= 2,
      })),
    repetidas: repetidos(
      itens.map((x, i) => ({
        ...x,
        id: String(i),
        contaId,
        origem: 'pluggy',
        status: 'POSTED',
        valor: x.valor * sentido,
      })),
    ),
    total,
    fatura:
      faturas.find((f) => f.total === total) ??
      faturas.sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))[0] ??
      null,
    estranho,
  };
}
