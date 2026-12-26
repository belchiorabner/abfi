// Lê a fatura de um cartão que não conecta e prepara as compras para você conferir. Nada é gravado aqui.
import { palpite } from './categorias.js';
import { abrirArquivo, lancamentosDe, vencimentoDe } from './documento.js';
import { ehImagem, lerImagens } from './imagem.js';
import {
  diasEntre,
  dizEstorno,
  lerRegras,
  lerValor,
  loja,
  normalizar,
  parcelaDe,
  soma,
  somarDias,
  somarMesesData,
} from './nucleo.js';

const PAGAMENTO = /\b(pagamento|pagto|pgto)s?\b|^credito por pagamento/,
  DINHEIRO = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d%])/g;
const ROTULOS = [
  /\b(total|valor) (total )?(d?esta|da sua|da|a pagar d?esta) fatura\b/,
  /\b(total|valor) a pagar\b/,
  /\bpagamento total\b|\btotal da fatura atual\b|\bvalor total\b/,
  /^total\b/,
];
const NAO_E = /anterior|minimo|proxima|parcelad|financiad|limite|encargos|juros|saque/;
const PROXIMAS = /\b(proximas? faturas?|lancamentos futuros|(parcelas|compras) futuras|parcelas a vencer)\b/;

/** Todos os valores que o arquivo chama de total, do nome mais certo ao mais vago. */
export function totaisDe(linhas) {
  const achados = [],
    valoresDe = (s) => [...s.matchAll(DINHEIRO)].map((m) => lerValor(m[0])).filter(Boolean),
    vezes = new Map();
  for (const l of linhas) for (const v of valoresDe(l)) vezes.set(v, (vezes.get(v) ?? 0) + 1);
  for (const [i, linha] of linhas.entries()) {
    const celulas = linha.split('\t');
    for (const [k, c] of celulas.entries()) {
      const nome = normalizar(c.replace(DINHEIRO, ' ')),
        grau = ROTULOS.findIndex((r) => r.test(nome));
      if (grau < 0 || NAO_E.test(nome)) continue;
      // O valor está na mesma célula, na seguinte ou logo abaixo, na mesma coluna.
      const abaixo = linhas[i + 1]?.split('\t') ?? [],
        v =
          valoresDe(c)[0] ??
          (celulas[k + 1] && !/[a-z]{3}/i.test(celulas[k + 1]) ? valoresDe(celulas[k + 1])[0] : undefined) ??
          (abaixo.length === celulas.length ? valoresDe(abaixo[k])[0] : valoresDe(linhas[i + 1] ?? '')[0]);
      if (v) achados.push({ v, grau });
      // Dois quadros lado a lado, com alturas um pouco diferentes: "Limite", "Total da fatura", o valor de um e o do outro.
      const primeiro = (s) => (/^(r\$ ?)?\d[\d.]*,\d{2}(\t|$)/i.test(s ?? '') ? valoresDe(s)[0] : null);
      if (v && !valoresDe(linha).length && primeiro(linhas[i + 1]) === v) {
        const w = primeiro(linhas[i + 2]);
        if (w) achados.push({ v: w, grau });
      }
    }
  }
  // Com o mesmo nome, vale o que a fatura mais repete: o total aparece em quase toda página.
  return [...new Set(achados.sort((a, b) => a.grau - b.grau || vezes.get(b.v) - vezes.get(a.v)).map((x) => x.v))];
}

/** Cada parcela conta no mês dela. A fatura traz a data da compra; alguns bancos já trazem a da parcela. */
export function dataNaFatura(x, vencimento) {
  if (!(x.parcela > 1)) return x.dataCompra;
  const d = somarMesesData(x.dataCompra, x.parcela - 1);
  return d <= vencimento ? d : x.dataCompra >= somarDias(vencimento, -45) ? x.dataCompra : somarDias(vencimento, -10);
}

/** Interpreta os lançamentos lidos: o que é compra, estorno ou pagamento, e qual das colunas de valor vale. */
export function interpretar({ itens, formato, linhas, ...tela }, hoje) {
  const totais = [...new Set([...(tela.totais ?? []), ...totaisDe(linhas)])],
    vencimento = tela.vencimento ?? vencimentoDe(linhas, hoje),
    solto = ['pdf', 'texto', 'imagem'].includes(formato),
    emDolar = linhas.some((l) => /us\$|\bdolar\b/i.test(normalizar(l)));
  // Algumas faturas listam também o que só vem nas próximas, depois de um título que diz isso.
  let depois = false;
  const adiante = solto
    ? linhas.map((l) => {
        const t = normalizar(l);
        depois = PROXIMAS.test(t) || (depois && !/^(lancamentos|compras|transacoes|detalhamento)\b/.test(t));
        return depois;
      })
    : [];
  // Com mais de um valor na linha (dólar e real, compra e parcela), vale a coluna que fecha com o total da fatura.
  const colunas = {
    ultima: (v) => v.at(-1),
    maior: (v) => v.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a)),
    primeira: (v) => v[0],
  };
  const montar = (coluna) => {
    const lidos = itens.map((x) => {
      const { v, marcado } = x.valores ? colunas[coluna](x.valores) : { v: x.valor, marcado: x.marcado };
      return { x, v, marcado, paga: PAGAMENTO.test(normalizar(x.descricao)) };
    });
    // Uns bancos escrevem a compra com sinal de mais, outros com sinal de menos: compra é o que há em maior número.
    const contam = lidos.filter((l) => !l.paga),
      mais = contam.filter((l) => l.v > 0).length,
      compra = mais * 2 >= contam.length ? 1 : -1;
    return lidos.map(({ x, v, marcado, paga }) => {
      const credito = v * compra < 0 || (solto && !marcado && (paga || dizEstorno(x.descricao)));
      return {
        descricao: x.descricao.slice(0, 200),
        dataCompra: x.data,
        valor: credito ? Math.abs(v) : -Math.abs(v),
        parcela: x.parcela ?? null,
        parcelas: x.parcelas ?? null,
        pagamento: paga && credito,
        futura: Boolean(adiante[x.linha]),
        semData: Boolean(x.semData),
      };
    });
  };
  const somaDe = (l) =>
      -soma(
        l.filter((x) => !x.pagamento),
        (x) => x.valor,
      ),
    ordem = emDolar ? ['maior', 'ultima', 'primeira'] : ['ultima', 'maior', 'primeira'];
  for (const c of ordem)
    for (const semFuturas of [false, true]) {
      const l = montar(c),
        usadas = semFuturas ? l.filter((x) => !x.futura) : l,
        s = somaDe(usadas);
      if (s > 0 && totais.includes(s))
        return { itens: l.map((x) => ({ ...x, futura: semFuturas && x.futura })), vencimento, total: s, formato };
    }
  const l = montar(ordem[0]),
    total = totais[0] ?? null,
    sobra = total != null && somaDe(l) > total;
  return { itens: l.map((x) => ({ ...x, futura: sobra && x.futura })), vencimento, total, formato };
}
/** Um arquivo do banco, ou os prints da fatura, todos de uma vez. */
export async function lerFaturaDe(arquivos, { hoje, senha, andamento }) {
  const lista = arquivos instanceof Blob ? [arquivos] : [...(arquivos ?? [])],
    fotos = [];
  if (!lista.length) throw new Error('Escolha o arquivo, ou os prints da fatura.');
  for (const a of lista) if (ehImagem(new Uint8Array(await a.slice(0, 16).arrayBuffer()))) fotos.push(a);
  if (fotos.length && fotos.length === lista.length) {
    const fecha = (lido) => {
      const r = interpretar(lido, hoje);
      return (
        r.total == null ||
        -soma(
          r.itens.filter((x) => !x.pagamento && !x.futura),
          (x) => x.valor,
        ) === r.total
      );
    };
    return interpretar(await lerImagens(fotos, { hoje, andamento, fecha }), hoje);
  }
  if (lista.length > 1)
    throw new Error('Escolha um arquivo só. Mais de um de uma vez, apenas se forem prints da mesma fatura.');
  const [arquivo] = lista;
  return interpretar(lancamentosDe(await abrirArquivo(arquivo, senha), { cartao: true, hoje }), hoje);
}

const nome = (t) => loja(t, parcelaDe(t) ?? { n: 0, de: 0 }),
  lido = (x) => ({ origem: 'arquivo', descricao: x.descricao, parcela: x.parcela, parcelas: x.parcelas });
/**
 * Categoria de cada compra. `auto` é o palpite do app: a categoria que você já usa para a mesma loja ou, sem ela, o
 * nome da loja. `categoria` é a que vale agora: a que esta compra já tem no app, uma regra sua, ou o palpite.
 */
export function sugerir(itens, e, contaId, faturaId) {
  const pelaRegra = lerRegras(e.regras),
    daLoja = new Map(),
    usados = new Set();
  // Do mais antigo ao mais novo, para valer a escolha mais recente.
  for (const l of [...e.lancamentos].reverse())
    if (l.natureza === 'despesa' && !['outros', 'cartao-externo'].includes(l.categoria.id))
      daLoja.set(nome(l), l.categoria.id);
  const doCartao = e.lancamentos.filter((l) => l.contaId === contaId),
    mesma = (l, x) =>
      l.valor === x.valor &&
      (l.dataCompra ?? l.data) === x.dataCompra &&
      (l.parcela ?? null) === x.parcela &&
      nome(l) === nome(lido(x));
  const base = itens.map((x) => {
    const antes = doCartao.find((l) => !usados.has(l) && mesma(l, x));
    if (antes) usados.add(antes);
    const nesta = antes && antes.faturaId === faturaId,
      auto = daLoja.get(nome(lido(x))) ?? palpite(normalizar(x.descricao)) ?? 'outros';
    return {
      ...x,
      auto,
      categoria: x.pagamento ? 'pagamento-cartao' : nesta ? antes.categoria.id : (pelaRegra(x.descricao) ?? auto),
      noutra: antes && !nesta ? (antes.faturaId ?? 'solta') : null,
    };
  });
  // Estorno sem categoria própria fica com a da compra devolvida.
  return base.map((x) => {
    if (x.valor <= 0 || x.pagamento || x.categoria !== 'outros') return x;
    const c = base.find((y) => y.valor === -x.valor && y.categoria !== 'outros')?.categoria;
    return c ? { ...x, auto: c, categoria: c } : x;
  });
}
/** A fatura é de um cartão que já está conectado? Então a maioria das compras já está no app, e lançar de novo contaria em dobro. */
export function jaConectado(itens, e) {
  const compras = itens.filter((x) => !x.pagamento && x.valor < 0);
  let melhor = null;
  for (const conta of e.contas.filter((c) => c.tipo === 'CREDIT' && c.origem !== 'manual')) {
    const dele = e.lancamentos.filter((l) => l.contaId === conta.id && l.valor < 0),
      usados = new Set(),
      quais = new Set();
    for (const x of compras) {
      const l = dele.find(
        (y) =>
          !usados.has(y) &&
          y.valor === x.valor &&
          [y.data, y.dataCompra].some((d) => d && Math.abs(diasEntre(d, x.dataCompra)) <= 3),
      );
      if (l) {
        usados.add(l);
        quais.add(x);
      }
    }
    if (quais.size >= 3 && quais.size >= compras.length / 2 && quais.size > (melhor?.quais.size ?? 0))
      melhor = { conta, quais };
  }
  return melhor;
}
/** Uma compra com data posterior ao vencimento denuncia vencimento errado. */
export const depoisDoVencimento = (itens, vencimento) =>
  itens.find((x) => diasEntre(vencimento, x.dataCompra) > 0) ?? null;
