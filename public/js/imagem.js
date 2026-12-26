// Lê a fatura a partir de imagens: prints do app do banco ou foto do papel. O texto é reconhecido no próprio aparelho; a imagem não é enviada nem guardada.
import { completar, DATA, emCelulas, emColunas, emLinhas, lerLinhas, MESES, partes } from './documento.js';
import { dataValida, diasEntre, lerValor, normalizar, somarDias } from './nucleo.js';

const erro = (m) => {
  throw new Error(m);
};
const comeca = (b, ...n) => n.every((x, i) => x == null || b[i] === x),
  nome = (b, i) => String.fromCharCode(...b.slice(i, i + 4));
/** PNG, JPEG, WebP ou HEIC, pelos primeiros bytes. */
export const ehImagem = (b) =>
  comeca(b, 0x89, 0x50, 0x4e, 0x47) ||
  comeca(b, 0xff, 0xd8, 0xff) ||
  (nome(b, 0) === 'RIFF' && nome(b, 8) === 'WEBP') ||
  (nome(b, 4) === 'ftyp' && /^(hei|hev|mif|msf|avi)/.test(nome(b, 8)));

/* ---------- da imagem ao texto ---------- */
const PASTA = new URL('../ocr/', import.meta.url),
  PECAS = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'por.traineddata.gz'];
async function abrirLeitor() {
  // Na primeira vez, o leitor é baixado (5 MB). Depois disso, fica no aparelho e funciona sem internet.
  try {
    await Promise.all(
      PECAS.map(async (p) => {
        const r = await fetch(new URL(p, PASTA));
        if (!r.ok) throw new Error(p);
        await r.arrayBuffer();
      }),
    );
  } catch {
    erro(
      'Não consegui baixar o leitor de imagens, que só é preciso na primeira vez. Confira a internet e tente de novo.',
    );
  }
  const de = (p) => new URL(p, PASTA).href;
  try {
    const { default: T } = await import('../ocr/tesseract.esm.min.js'),
      w = await T.createWorker('por', 1, {
        workerPath: de(PECAS[1]),
        corePath: de(PECAS[2]),
        langPath: PASTA.href.replace(/\/$/, ''),
        workerBlobURL: false,
        cacheMethod: 'none',
        errorHandler: () => {},
      });
    return w;
  } catch {
    return erro('O leitor de imagens não abriu neste aparelho. Baixe a fatura em PDF no app do banco.');
  }
}
async function naTela(arquivo) {
  let foto;
  try {
    foto = await createImageBitmap(arquivo);
  } catch {
    erro(`Não consegui abrir a imagem ${arquivo.name}. Tente um print em PNG ou JPEG.`);
  }
  // Letra miúda é ampliada; foto enorme é reduzida, para caber na memória do aparelho.
  const { width: l, height: a } = foto,
    escala = Math.min(l < 900 ? 2 : 1, Math.sqrt(12e6 / (l * a))),
    tela = document.createElement('canvas');
  tela.width = Math.round(l * escala);
  tela.height = Math.round(a * escala);
  tela.getContext('2d').drawImage(foto, 0, 0, tela.width, tela.height);
  foto.close();
  return tela;
}
/** As palavras reconhecidas, no mesmo formato em que o PDF entrega as dele. */
export function emPedacos(blocos) {
  const linhas = (blocos ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)),
    alturas = linhas
      .filter((l) => l.confidence > 70)
      .map((l) => l.bbox.y1 - l.bbox.y0)
      .sort((a, b) => a - b),
    h = (alturas[alturas.length >> 1] ?? 20) * 1.35;
  return linhas.flatMap((l) => {
    const y = -(l.baseline.y0 + l.baseline.y1) / 2;
    // Palavra duvidosa costuma ser um ícone. Número nunca é descartado: sem o valor, a compra sumiria sem aviso.
    return l.words
      .filter((w) => w.confidence >= 40 || /\d/.test(w.text))
      .map((w) => ({ str: w.text, transform: [h, 0, 0, h, w.bbox.x0, y], width: w.bbox.x1 - w.bbox.x0 }));
  });
}
/** Enganos comuns do reconhecimento: "RS 7.40" é "R$ 7,40", "| de out" é "1 de out", e "O8 JAN" é "08 JAN". */
export const acertar = (t) =>
  t
    .replace(/(^|[^A-Za-z])R\s?[S5$](?=\s?[-+−–]?\s?\d)/g, '$1R$')
    .replace(/(R\$\s?[-+−–]?\s?\d[\d.]*)[.](\d{2})(?!\d)/g, '$1,$2')
    .replace(/(^|\s)[|lI](?= de [a-zç]{3})/g, '$11')
    .replace(/(^|\s)O(?=\d[ /])/g, '$10');

/* ---------- do texto da tela aos lançamentos ---------- */
const SEMANA = /^(dom|seg|ter|qua|qui|sex|s[aá]b)[a-zç]*(-feira)?[.,]?\s+/i,
  DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'],
  SO_DATA = new RegExp(`^${DATA}$`, 'i'),
  ABRE_COM_DATA = new RegExp(`^${DATA}\\s*`, 'i');
const VALOR = /(?:^|\s)([+\-−–—]\s?)?(?:R\$\s?)?([+\-−–—]\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})$/,
  PARCELA = /\bparcelas?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\b/i,
  PARCELA_NO_FIM = /\s\(?(\d{1,2})\s?(?:\/|de)\s?(\d{1,2})\)?$/;
const NOMES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
// O quadro do alto, com o mês e o valor da fatura.
const CAPA = new RegExp(
  `^(fatura )?(de )?((${NOMES}|${MESES.join('|')})( de)?( 20\\d\\d)? ?(aberta|fechada|atual|parcial|paga|vencida|em aberto)?|fatura( (atual|aberta|fechada|parcial))?|(aberta|fechada|atual))$`,
);
const NAO_E =
  /^(limite|disponivel|utilizado|saldo|total|valor (total|da|minimo)|pagamento minimo|minimo|antecipar|pagar|resumo|melhor dia|fechamento|encargos|economi|cashback acumulado)\b/;
// Nome de categoria do banco, que aparece junto da compra e não é a loja.
const DO_BANCO =
  /^(outros?|viage(m|ns)|entretenimento|compras?|alimentacao|restaurantes?|transportes?|supermercados?|mercados?|saude|educacao|servicos?|lazer|moradia|casa|vestuario|assinaturas?|eletronicos|combustivel|farmacias?|pets?|beleza|pagamentos?|sem categoria|cartao (virtual|fisico))$/;
const palavras = (t) =>
    normalizar(t)
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  temNome = (t) => /[a-zà-ú]{3}/i.test(t);

/** "Sexta, 13 de mar": sem o ano, é o dia da semana que diz qual é. */
export function diaDaTela(texto, hoje) {
  const t = texto.trim();
  if (/^hoje$/i.test(t)) return hoje;
  if (/^ontem$/i.test(t)) return somarDias(hoje, -1);
  const semana = t.match(SEMANA),
    m = t.slice(semana?.[0].length ?? 0).match(SO_DATA);
  if (!m) return null;
  const [d, mes, ano] = partes(m),
    qual = semana && DIAS.indexOf(normalizar(semana[1]));
  if (semana && !ano)
    for (let a = +hoje.slice(0, 4), i = 0; i < 6; a--, i++) {
      const x = `${a}-${mes}-${d}`;
      if (dataValida(x) && x <= somarDias(hoje, 5) && new Date(`${x}T12:00:00Z`).getUTCDay() === qual) return x;
    }
  return completar(d, mes, ano, hoje);
}
/** Vencimento sem ano: o mais perto de hoje. */
function vencimentoDaTela(textos, hoje) {
  for (const t of textos) {
    if (!/\bvenc/.test(normalizar(t))) continue;
    const m = t.match(new RegExp(`(?:^|\\s)${DATA}`, 'i'));
    if (!m) continue;
    const [d, mes, ano] = partes(m),
      y = +hoje.slice(0, 4),
      datas = (ano ? [ano.length === 2 ? `20${ano}` : ano] : [y - 1, y, y + 1])
        .map((a) => `${a}-${mes}-${d}`)
        .filter(dataValida);
    if (datas.length) return datas.sort((a, b) => Math.abs(diasEntre(hoje, a)) - Math.abs(diasEntre(hoje, b)))[0];
  }
  return null;
}
/** Uma tela do app do banco. `linhas`: as fileiras de células, de cima para baixo. */
export function lerTela(linhas, hoje) {
  const filas = linhas
    .map((l) => l.map((c) => ({ ...c, t: acertar(c.t) })).filter((c) => /[a-z0-9]/i.test(c.t)))
    .filter((l) => l.length)
    .map((celulas) => {
      const texto = celulas.map((c) => c.t).join(' '),
        k = /us\$|\busd\b|€/i.test(texto) ? -1 : celulas.findLastIndex((c) => VALOR.test(c.t)),
        m = k >= 0 && celulas[k].t.match(VALOR);
      return {
        celulas,
        texto,
        y: celulas[0].y,
        h: celulas[0].h,
        dia: m ? null : diaDaTela(texto, hoje),
        valor: m && {
          v: lerValor(`${m[3]},${m[4]}`) * (/[-−–—]/.test(m[1] ?? m[2] ?? '') ? -1 : 1),
          marcado: Boolean(m[1] ?? m[2]),
          x: celulas[k].x,
          antes: [...celulas.slice(0, k).map((c) => c.t), celulas[k].t.slice(0, m.index)].join(' ').trim(),
        },
      };
    });
  const itens = [],
    totais = [];
  let dia = null;
  // As linhas de um lançamento ficam juntas; entre um e outro, há um vão maior.
  const vizinhas = (i, passo) => {
    const r = [];
    for (
      let k = i + passo;
      filas[k] && !filas[k].dia && !filas[k].valor && Math.abs(filas[k].y - filas[k - passo].y) <= filas[i].h * 2.2;
      k += passo
    )
      r.push(filas[k]);
    return passo < 0 ? r.reverse() : r;
  };
  for (const [i, f] of filas.entries()) {
    if (f.dia) {
      dia = f.dia;
      for (const x of itens) if (!x.data) x.depois ??= dia;
      continue;
    }
    if (!f.valor?.v) continue;
    const { v, marcado, x } = f.valor;
    let antes = f.valor.antes,
      data = null;
    const m = antes.match(ABRE_COM_DATA);
    if (m) {
      data = completar(...partes(m), hoje);
      antes = antes.slice(m[0].length);
    }
    // O ícone ao lado às vezes vira uma ou duas letras: abaixo do valor, só conta o que está alinhado com ele.
    const sozinho = !temNome(antes),
      acima = vizinhas(i, -1)
        .map((l) => l.texto)
        .filter(temNome),
      perto = vizinhas(i, 1),
      abaixo = perto
        .map((l) => (sozinho ? l.celulas.filter((c) => c.x >= x - l.h) : l.celulas).map((c) => c.t).join(' '))
        .filter(Boolean);
    const juntas = [antes, ...abaixo],
      p = juntas.map((t) => t.match(PARCELA)).find(Boolean) ?? juntas.map((t) => t.match(PARCELA_NO_FIM)).find(Boolean),
      parcelado = p && +p[1] >= 1 && +p[2] > 1 && +p[1] <= +p[2];
    if (!data) data = abaixo.map((t) => diaDaTela(t, hoje)).find(Boolean) ?? dia;
    const nomes = abaixo.filter((t) => temNome(t) && !PARCELA.test(t) && !diaDaTela(t, hoje)),
      semBanco = (l) => l.filter((t) => !DO_BANCO.test(palavras(t)));
    const descricao = (
        sozinho
          ? (semBanco(nomes).length
              ? nomes
              : semBanco(acima).length
                ? semBanco(acima)
                : nomes.length
                  ? nomes
                  : acima
            ).join(' ')
          : antes
      )
        .split(/\s+/)
        .filter((t) => /[a-zà-ú0-9]/i.test(t))
        .join(' '),
      capa = palavras([...acima, sozinho ? '' : antes].join(' '));
    // No quadro do alto, o valor é maior e fica mais longe do título.
    const titulo =
      filas[i - 1] && !filas[i - 1].valor && filas[i - 1].y - f.y <= f.h * 3.5 ? palavras(filas[i - 1].texto) : '';
    if (!dia && (CAPA.test(capa) || (sozinho && CAPA.test(titulo)))) {
      totais.push(Math.abs(v));
      continue;
    }
    if (
      !descricao ||
      NAO_E.test(palavras(descricao)) ||
      (!data && (CAPA.test(palavras(descricao)) || NAO_E.test(capa)))
    )
      continue;
    // `fraca`: a tela cortou o nome, e só sobrou a categoria do banco.
    itens.push({
      data,
      descricao,
      valor: v,
      marcado,
      valores: [{ v, marcado }],
      outros: [],
      parcela: parcelado ? +p[1] : null,
      parcelas: parcelado ? +p[2] : null,
      fraca: DO_BANCO.test(palavras(descricao)),
    });
  }
  return {
    itens,
    totais,
    vencimento: vencimentoDaTela(
      filas.map((f) => f.texto),
      hoje,
    ),
  };
}
const pedacosDoNome = (t) =>
  new Set(
    palavras(t)
      .split(' ')
      .filter((p) => p.length > 2),
  );
function mesmoLancamento(a, b) {
  if (
    a.valor !== b.valor ||
    (a.data && b.data && a.data !== b.data) ||
    (a.parcela && b.parcela && a.parcela !== b.parcela)
  )
    return false;
  if (a.fraca || b.fraca) return true;
  const nomes = pedacosDoNome(a.descricao);
  return palavras(a.descricao) === palavras(b.descricao) || [...pedacosDoNome(b.descricao)].some((p) => nomes.has(p));
}
/** Prints seguidos repetem um pedaço da lista. Cada lançamento fica uma vez só, com o que cada print mostrou dele. */
export function juntarTelas(telas) {
  const tudo = [];
  let ultimo = null; // o dia em que o print anterior terminou
  for (const t of telas) {
    const casados = new Set();
    for (const x of t.itens) {
      const igual = tudo.find((y) => !casados.has(y) && !t.itens.includes(y) && mesmoLancamento(x, y));
      if (igual) {
        casados.add(igual);
        if (igual.fraca && !x.fraca) Object.assign(igual, { descricao: x.descricao, fraca: false });
        igual.data ??= x.data;
        if (!igual.parcela) Object.assign(igual, { parcela: x.parcela, parcelas: x.parcelas });
      } else tudo.push(x);
    }
    // A lista começou no meio de um dia: vale o dia em que o print anterior parou ou, sem ele, o próximo que aparece.
    for (const x of t.itens)
      if (!x.data && !casados.has(x)) {
        x.data = ultimo ?? x.depois ?? null;
        x.semData = true;
      }
    ultimo = t.itens.findLast((x) => x.data)?.data ?? ultimo;
  }
  return tudo.filter((x) => x.data);
}
/** Lê os prints na ordem do nome (IMG_1, IMG_2…). `andamento` recebe um texto curto para a tela; `fecha` diz se a soma bate com o total. */
export async function lerImagens(arquivos, { hoje, andamento = () => {}, fecha = () => true }) {
  if (arquivos.length > 12) erro('São imagens demais de uma vez. O limite é 12.');
  andamento('Preparando o leitor de imagens…');
  const ordem = [...arquivos].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true })),
    w = await abrirLeitor();
  async function ler(modo, aviso) {
    const telas = [],
      linhas = [],
      tabela = [];
    await w.setParameters({ tessedit_pageseg_mode: modo, user_defined_dpi: '300' });
    for (const [i, a] of ordem.entries()) {
      andamento(ordem.length > 1 ? `${aviso} a imagem ${i + 1} de ${ordem.length}…` : `${aviso} a imagem…`);
      const tela = await naTela(a),
        { data } = await w.recognize(tela, {}, { blocks: true, text: false }),
        pedacos = emPedacos(data.blocks);
      tela.width = tela.height = 0;
      telas.push(lerTela(emCelulas(pedacos), hoje));
      const l = emColunas(pedacos).flatMap(emLinhas).map(acertar);
      linhas.push(...l);
      tabela.push(...lerLinhas(l, { cartao: true, hoje }));
    }
    // Foto da fatura em papel é uma tabela, e não uma tela de app: vale a leitura que achou mais.
    const daTela = juntarTelas(telas),
      itens = tabela.length > daTela.length ? tabela.map(({ linha, ...x }) => x) : daTela;
    return {
      itens,
      formato: 'imagem',
      linhas,
      totais: telas.flatMap((t) => t.totais),
      vencimento: telas.map((t) => t.vencimento).find(Boolean) ?? null,
    };
  }
  try {
    // 11: texto solto pela tela. 6: a página como um bloco só. O segundo jeito só vale se fechar a conta que o primeiro não fechou.
    const lido = await ler('11', 'Lendo');
    if (lido.itens.length && fecha(lido)) return lido;
    const outro = await ler('6', 'Conferindo'),
      melhor = outro.itens.length && (!lido.itens.length || fecha(outro)) ? outro : lido;
    return melhor.itens.length
      ? melhor
      : erro(
          'Não reconheci nenhuma compra na imagem. Use prints inteiros da lista de despesas, com a data e o valor aparecendo, ou baixe a fatura em PDF.',
        );
  } finally {
    await w.terminate();
  }
}
