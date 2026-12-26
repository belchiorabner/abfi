// Regras de cálculo. Funções puras: mesmas entradas, mesmas saídas. Valores sempre em centavos.
// Convenção: valor > 0 é dinheiro que entra para você; valor < 0 é dinheiro que sai.
import { CATEGORIAS } from './categorias.js';

/* ---------- datas (sempre texto AAAA-MM-DD ou AAAA-MM) ---------- */
const doisDigitos = (n) => String(n).padStart(2, '0');
export const dataLocal = (d = new Date()) =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
export const mesDe = (data) => data.slice(0, 7);
export const fimDoMes = (mes) => somarDias(`${somarMeses(mes, 1)}-01`, -1);
export function somarMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}`;
}
export function somarMesesData(data, n) {
  const mes = somarMeses(mesDe(data), n);
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${doisDigitos(Math.min(Number(data.slice(8, 10)), ultimo))}`;
}
const diaUtc = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;
export const diasEntre = (de, ate) => diaUtc(ate) - diaUtc(de);
export const somarDias = (d, n) => new Date((diaUtc(d) + n) * 86400000).toISOString().slice(0, 10);
export const dataValida = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && somarDias(d, 0) === d;

/* ---------- dinheiro ---------- */
/** "1.234,56" → 123456. Aceita também "1234.56" e "R$ 1.234". Devolve null se não for um valor. */
export function lerValor(texto) {
  let s = String(texto ?? '')
    .replace(/R\$|\s/g, '')
    .replace('−', '-');
  if (s.includes(',')) {
    if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return null;
    s = s.replaceAll('.', '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const v = Math.round(Number(s) * 100);
  return Number.isSafeInteger(v) ? v : null;
}
export const normalizar = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
export const soma = (lista, f) => lista.reduce((t, x) => t + f(x), 0);

/* ---------- lançamentos ---------- */
/** Repetição mensal ou parcelamento. No parcelamento, os centavos que sobram vão nas primeiras parcelas. */
export function gerarSerie({ data, valor, descricao, ...resto }, modo, n) {
  if (modo === 'nao') return [{ ...resto, data, valor, descricao }];
  const sinal = Math.sign(valor),
    total = Math.abs(valor),
    base = Math.floor(total / n),
    sobra = total - base * n;
  return Array.from({ length: n }, (_, i) => ({
    ...resto,
    descricao,
    data: somarMesesData(data, i),
    valor: modo === 'parcelar' ? sinal * (base + (i < sobra ? 1 : 0)) : valor,
    ...(modo === 'parcelar' ? { parcela: i + 1, parcelas: n } : {}),
  }));
}

/* ---------- pagamento de fatura, pelo texto ---------- */
const PAGA_CARTAO =
  /\b(pagamento|pagto|pgto|pag|debito aut\w*|deb aut\w*)\b.*\b(cartao|cartoes)\b|\bfatura\b.*\bcartao\b|\bcartao\b.*\bfatura\b/;
export const dizPagarCartao = (descricao) => {
  const t = normalizar(descricao);
  return PAGA_CARTAO.test(t) && !/cartao (de )?deb/.test(t);
};
const RECEBIDO_NO_CARTAO =
  /\b(pagamento|pagto|pgto)\b.*\b(recebido|efetuado|fatura|cartao|debito automatico)\b|^(pagamento|pagto|pgto)$/;
/** No extrato do cartão: é a fatura sendo paga? */
export const dizPagamentoNoCartao = (descricao) => RECEBIDO_NO_CARTAO.test(normalizar(descricao));
export const dizEstorno = (descricao) =>
  /\b(estorn\w*|devoluc\w*|devolvid\w*|reembols\w*|cancelad\w*|cancelamento|cashback)\b/.test(normalizar(descricao));

/* ---------- parcelas da mesma compra ---------- */
// O banco manda cada parcela como um lançamento solto. Para o nome valer na compra inteira, é preciso reconhecer as irmãs.
const NO_FIM = /(\d{1,2})(\s*(?:\/|de)\s*)(\d{1,2})\s*$/i;
export function parcelaDe(t) {
  if (t.origem === 'manual') return t.serie && t.parcelas > 1 ? { n: t.parcela, de: t.parcelas } : null;
  if (t.parcelas > 1) return t.parcela ? { n: t.parcela, de: t.parcelas } : null;
  const m = t.descricao.match(NO_FIM); // alguns bancos só escrevem "2/10" na descrição
  return m && +m[1] >= 1 && +m[3] > 1 && +m[1] <= +m[3] ? { n: +m[1], de: +m[3] } : null;
}
export const loja = (t, p) =>
  normalizar(t.descricao)
    .replace(new RegExp(`(?<!\\d)0?${p.n}\\s*(/|de)\\s*0?${p.de}(?!\\d)`, 'g'), ' ')
    .replace(/\bparc(ela)?\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** `a` vem antes de `b`. Loja e número de parcelas já são iguais; faltam o valor (a diferença é só de centavos) e a data. */
function mesmaCompra(a, b) {
  const passo = b.p.n - a.p.n,
    x = a.t.dataCompra,
    y = b.t.dataCompra;
  if (!passo || Math.abs(a.t.valor - b.t.valor) >= a.p.de) return false;
  if (x && y) return Math.abs(diasEntre(x, y)) <= 1 || Math.abs(diasEntre(somarMesesData(x, passo), y)) <= 3; // 31 de um mês pode ser 28 do outro
  return (
    a.t.data === b.t.data ||
    somarMeses(mesDe(a.t.data), passo) === mesDe(b.t.data) ||
    Math.abs(diasEntre(somarMesesData(a.t.data, passo), b.t.data)) <= 5
  );
}
/** Mapa de cada parcela para todas as da mesma compra, em ordem. */
function agruparCompras(transacoes) {
  const grupos = new Map(),
    compras = new Map();
  for (const t of transacoes) {
    const p = parcelaDe(t);
    if (!p) continue;
    const chave = t.origem === 'manual' ? `serie|${t.serie}` : `${t.contaId}|${p.de}|${loja(t, p)}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), { t, p }]);
  }
  for (const [chave, itens] of grupos) {
    const separadas = [];
    for (const x of itens.sort((a, b) => a.p.n - b.p.n || (a.t.data < b.t.data ? -1 : 1))) {
      const compra = separadas.find((c) => chave.startsWith('serie|') || c.every((y) => mesmaCompra(y, x)));
      if (compra) compra.push(x);
      else separadas.push([x]);
    }
    for (const c of separadas) for (const x of c) compras.set(x.t.id, c);
  }
  return compras;
}
/** "Sofá 2/10" dado à parcela 2 vira "Sofá 3/10" na parcela 3. */
const nomeNaParcela = (nome, de, para) =>
  nome.replace(NO_FIM, (tudo, n, meio, total) =>
    +n === de.n && +total === de.de
      ? `${n[0] === '0' ? String(para.n).padStart(2, '0') : para.n}${meio}${total}`
      : tudo,
  );
/** O nome que cada parcela irmã deve ter quando `id` passa a se chamar `nome` (null volta ao nome do banco). */
export function nomesDaCompra(transacoes, id, nome) {
  const compra = agruparCompras(transacoes).get(id) ?? [],
    esta = compra.find((x) => x.t.id === id);
  return compra
    .filter((x) => x !== esta)
    .map((x) => ({ id: x.t.id, nome: nome && nomeNaParcela(nome, esta.p, x.p), descricao: x.t.descricao }));
}

/** Com mais de uma regra possível, vale a de texto mais longo: "Uber Eats" ganha de "Uber". Devolve a categoria ou undefined. */
export function lerRegras(regras) {
  const lista = regras
    .map((r) => ({ id: r.categoriaId, alvo: normalizar(r.texto) }))
    .sort((a, b) => b.alvo.length - a.alvo.length);
  return (descricao) => {
    const texto = normalizar(descricao);
    return lista.find((r) => texto.includes(r.alvo))?.id;
  };
}
/** Junta categoria efetiva e conta em cada lançamento. Ordem: escolha sua > regra > automática. */
export function preparar(estado) {
  const categorias = new Map([...CATEGORIAS, ...estado.categorias].map((c) => [c.id, c]));
  const contas = new Map(estado.contas.map((c) => [c.id, c]));
  const pelaRegra = lerRegras(estado.regras);
  const compras = agruparCompras(estado.transacoes);
  // Fatura lida de um arquivo: as compras dela já estão no app, então o débito que a pagou deixa de contar nas categorias.
  const lidas = new Set(estado.transacoes.map((t) => t.faturaId).filter(Boolean)),
    pagou = new Map(estado.faturas.filter((f) => f.pagaPor && lidas.has(f.id)).map((f) => [f.pagaPor, f]));
  const lancamentos = estado.transacoes.map((t) => {
    // Parcela que chegou do banco depois de você renomear a compra: herda o nome.
    const compra = compras.get(t.id),
      renomeada = !t.descricaoUsuario && t.origem !== 'manual' && compra?.findLast((x) => x.t.descricaoUsuario);
    const descricaoUsuario = renomeada
      ? nomeNaParcela(renomeada.t.descricaoUsuario, renomeada.p, compra.find((x) => x.t === t).p)
      : t.descricaoUsuario;
    const conta = contas.get(t.contaId),
      vale = !t.ignorada && t.moeda === 'BRL',
      cartao = conta?.tipo === 'CREDIT',
      faturaPaga = pagou.get(t.id) ?? null;
    // No cartão, o que aumenta a fatura é compra, mesmo que o banco a classifique como pagamento.
    const engano =
      cartao && t.valor < 0 && t.categoriaAuto === 'pagamento-cartao' && !dizPagamentoNoCartao(t.descricao);
    const escolhida =
        t.categoriaUsuario ??
        pelaRegra(t.descricao) ??
        (t.pareada ? 'pagamento-cartao' : engano ? 'outros' : t.categoriaAuto),
      id = faturaPaga && escolhida === 'cartao-externo' ? 'pagamento-cartao' : escolhida;
    const categoria = categorias.get(id) ?? categorias.get('outros');
    const natureza = categoria.tipo === 'misto' ? (t.valor < 0 ? 'despesa' : 'receita') : categoria.tipo;
    return {
      ...t,
      descricaoUsuario,
      categoria,
      natureza,
      conta,
      titulo: descricaoUsuario || t.descricao,
      emParcelas: Boolean(compra),
      faturaPaga,
      engano,
      contabiliza: vale && natureza !== 'neutro', // é gasto ou ganho: vai para as categorias e os limites, na data da compra
      naConta: vale && !cartao && (natureza !== 'neutro' || categoria.id === 'pagamento-cartao'), // mexeu no dinheiro: vai para Entrou e Saiu
      compraNoCartao: vale && cartao && natureza !== 'neutro', // entra no Saiu depois, dentro da fatura paga
    };
  });
  lancamentos.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : a.id < b.id ? 1 : -1));
  return { ...estado, categoriasTodas: [...categorias.values()], lancamentos };
}

/** Estorno reduz a despesa em vez de virar receita. Entrou − saiu = soma dos valores. */
function entrouSaiu(lista) {
  const entrou = soma(
      lista.filter((l) => l.natureza === 'receita'),
      (l) => l.valor,
    ),
    saiu =
      -soma(
        lista.filter((l) => l.natureza !== 'receita'),
        (l) => l.valor,
      ) || 0;
  return { entrou, saiu, resultado: entrou - saiu };
}
/**
 * Entrou, Saiu e Resultado seguem o dinheiro na conta: a compra no cartão só pesa quando a fatura é paga.
 * `cartao` são as compras do período, e `porCompra` é o resultado com elas no lugar das `faturas` pagas.
 */
export function resumir(lista) {
  const r = entrouSaiu(lista.filter((l) => l.naConta)),
    faturas =
      -soma(
        lista.filter((l) => l.naConta && l.natureza === 'neutro'),
        (l) => l.valor,
      ) || 0,
    cartao =
      -soma(
        lista.filter((l) => l.compraNoCartao),
        (l) => l.valor,
      ) || 0;
  return { ...r, faturas, cartao, porCompra: r.resultado + faturas - cartao };
}
/** Gastos e receitas pela data da compra, inclusive no cartão. O pagamento da fatura não entra. */
export const resumirCompras = (lista) => entrouSaiu(lista.filter((l) => l.contabiliza));
export function resumoDoMes(lancamentos, mes, hoje) {
  const doMes = lancamentos.filter((l) => mesDe(l.data) === mes);
  return { ...resumir(doMes.filter((l) => l.data <= hoje)), previsto: resumir(doMes.filter((l) => l.data > hoje)) };
}
/** O que ficou fora das somas por estar em outra moeda: [{ moeda, quantos, valor }]. */
export function emOutraMoeda(lista) {
  const mapa = new Map();
  for (const l of lista)
    if (l.moeda !== 'BRL' && !l.ignorada && l.natureza !== 'neutro') {
      const x = mapa.get(l.moeda) ?? { moeda: l.moeda, quantos: 0, valor: 0 };
      x.quantos++;
      x.valor += l.valor;
      mapa.set(l.moeda, x);
    }
  return [...mapa.values()];
}
export function serieMensal(lancamentos, ate, n, hoje) {
  return Array.from({ length: n }, (_, i) => {
    const mes = somarMeses(ate, i - n + 1);
    return { mes, ...resumoDoMes(lancamentos, mes, hoje) };
  });
}
export function despesasPorCategoria(lancamentos, mes, hoje) {
  const mapa = new Map();
  for (const l of lancamentos) {
    if (!l.contabiliza || l.natureza !== 'despesa' || mesDe(l.data) !== mes || l.data > hoje) continue;
    const x = mapa.get(l.categoria.id) ?? { categoria: l.categoria, total: 0 };
    x.total -= l.valor;
    mapa.set(l.categoria.id, x);
  }
  return [...mapa.values()].filter((x) => x.total !== 0).sort((a, b) => b.total - a.total);
}
/**
 * Quanto você costuma gastar em cada categoria: a média dos meses anteriores, até 6. No mês atual, eles contam só até o
 * dia de hoje, para comparar o mesmo pedaço do mês. O primeiro mês com dados fica de fora, porque pode estar pela metade.
 */
export function mediaPorCategoria(lancamentos, mes, hoje) {
  const atual = mesDe(hoje),
    primeiro = lancamentos.reduce((d, l) => (l.data < d ? l.data : d), hoje),
    meses = [1, 2, 3, 4, 5, 6].map((n) => somarMeses(mes, -n)).filter((m) => primeiro < `${m}-01`);
  if (mes > atual || meses.length < 2) return null;
  const ateDia = mes === atual && hoje !== fimDoMes(mes) ? hoje.slice(8) : '31',
    totais = new Map();
  for (const l of lancamentos) {
    if (!l.contabiliza || l.natureza !== 'despesa' || l.data.slice(8) > ateDia || !meses.includes(mesDe(l.data)))
      continue;
    totais.set(l.categoria.id, (totais.get(l.categoria.id) ?? 0) - l.valor);
  }
  return {
    meses: meses.length,
    ateDia: ateDia === '31' ? null : Number(ateDia),
    de: (categoriaId) => Math.round((totais.get(categoriaId) ?? 0) / meses.length),
  };
}

/* ---------- patrimônio ---------- */
export const TIPOS_DE_BEM = { IMOVEL: 'Imóvel', VEICULO: 'Veículo', OUTRO: 'Outro' };
/** De um bem financiado, só a parte já paga é patrimônio. */
export const liquido = (bem) => bem.valor - bem.divida;
export function patrimonio(contas, investimentos, bens = []) {
  const c = contas.filter((x) => x.ativa && x.moeda === 'BRL');
  const i = investimentos.filter((x) => x.moeda === 'BRL');
  const r = {
    contas: soma(
      c.filter((x) => x.tipo === 'BANK'),
      (x) => x.saldo,
    ),
    cartoes: soma(
      c.filter((x) => x.tipo === 'CREDIT'),
      (x) => x.saldo,
    ),
    investimentos: soma(i, (x) => x.saldo),
    bens: soma(bens, liquido),
    foraDaSoma: contas.filter((x) => x.ativa && x.moeda !== 'BRL').length + investimentos.length - i.length,
  };
  return { ...r, total: r.contas + r.investimentos + r.bens - r.cartoes };
}

/* ---------- planejamento ---------- */
export function acompanharOrcamentos(estado, mes, hoje) {
  const gastos = new Map(despesasPorCategoria(estado.lancamentos, mes, hoje).map((x) => [x.categoria.id, x.total]));
  const nomes = new Map(estado.categoriasTodas.map((c) => [c.id, c]));
  return estado.orcamentos
    .filter((o) => nomes.has(o.categoriaId))
    .map((o) => {
      const gasto = gastos.get(o.categoriaId) ?? 0;
      return {
        categoria: nomes.get(o.categoriaId),
        limite: o.limite,
        gasto,
        restante: o.limite - gasto,
        fracao: gasto / o.limite,
        estourou: gasto > o.limite,
      };
    })
    .sort((a, b) => b.fracao - a.fracao);
}
export function acompanharMeta(meta, hoje) {
  const falta = Math.max(0, meta.alvo - meta.guardado);
  const meses = meta.prazo
    ? Math.max(1, (+meta.prazo.slice(0, 4) - +hoje.slice(0, 4)) * 12 + (+meta.prazo.slice(5, 7) - +hoje.slice(5, 7)))
    : null;
  return {
    ...meta,
    falta,
    fracao: Math.min(1, meta.guardado / meta.alvo),
    atrasada: Boolean(meta.prazo && meta.prazo < hoje && falta > 0),
    porMes: meses && falta && meta.prazo >= hoje ? Math.ceil(falta / meses) : null,
  };
}

/* ---------- cartões ---------- */
export function resumoDoCartao(conta, estado, hoje) {
  const manual = conta.origem === 'manual',
    creditos = estado.lancamentos.filter(
      (l) =>
        l.contaId === conta.id && l.valor > 0 && !l.ignorada && l.categoria.id === 'pagamento-cartao' && l.data <= hoje,
    );
  const debitos = manual
    ? []
    : estado.lancamentos.filter(
        (l) =>
          l.conta?.tipo === 'BANK' &&
          l.valor < 0 &&
          !l.ignorada &&
          (l.categoria.id === 'pagamento-cartao' || dizPagarCartao(l.descricao)) &&
          l.data <= hoje,
      );
  const ordem = estado.faturas
      .filter((f) => f.contaId === conta.id)
      .sort((a, b) => (a.vencimento < b.vencimento ? 1 : -1)),
    fechou = (f) => f.fechamento ?? somarDias(f.vencimento, -12);
  // Nem todo banco lista os pagamentos dentro da fatura: os créditos que chegaram ao cartão depois do fechamento também valem.
  const faturas = ordem.map((f, i) => {
    const fim = [somarDias(f.vencimento, 15), ...(i ? [fechou(ordem[i - 1])] : [])].sort()[0],
      noPrazo = (l) => l.data > fechou(f) && l.data <= fim;
    const pago = Math.max(
      f.pago,
      manual ? 0 : soma(creditos.filter(noPrazo), (l) => l.valor),
      debitos.some((l) => -l.valor === f.total && noPrazo(l)) || estado.conferidos?.includes(`paga:${f.id}`)
        ? f.total
        : 0,
    );
    return { ...f, pago, quitada: pago >= f.total, falta: Math.max(0, f.total - pago) };
  });
  // No cartão conectado, só a última fatura pode estar vencida: quando a seguinte fecha, o que faltou já está dentro dela.
  const vencida = (f, i) =>
    !f.quitada && f.vencimento < hoje && (manual || (i === 0 && f.falta > 100 && diasEntre(f.vencimento, hoje) <= 60));
  const fechamento =
    faturas
      .map((f) => f.fechamento)
      .filter((d) => d && d <= hoje)
      .sort()
      .at(-1) ?? null;
  const compras = estado.lancamentos.filter(
    (l) => l.contaId === conta.id && !l.ignorada && l.natureza !== 'neutro' && l.moeda === 'BRL',
  );
  // Sem a data do último fechamento não há como estimar a fatura em aberto: melhor não mostrar do que inventar.
  const emAberto = fechamento
    ? -soma(
        compras.filter((l) => l.data > fechamento && l.data <= hoje),
        (l) => l.valor,
      ) || 0
    : null;
  const proxima = faturas.filter((f) => f.vencimento >= hoje).at(-1) ?? null;
  return {
    conta,
    faturas,
    fechamento,
    emAberto,
    proxima,
    paga: Boolean(proxima?.quitada),
    manual,
    vencidas: faturas.filter(vencida),
    vencimento: proxima?.vencimento ?? (conta.vencimento && conta.vencimento >= hoje ? conta.vencimento : null),
    parcelamentos: parcelamentos(compras, hoje),
  };
}
/** As faturas que ainda pedem pagamento. No cartão conectado, é uma só: a que vai vencer ou a última que venceu. */
export const faturasAPagar = (r) =>
  r.manual ? r.faturas.filter((f) => !f.quitada) : r.proxima && !r.paga ? [r.proxima] : r.vencidas;
/** A fatura em aberto vence um mês depois da última que fechou. */
export const vencimentoEmAberto = (r) => somarMesesData(r.faturas[0].vencimento, 1);
/** Todas as faturas juntas, dos cartões conectados e dos cadastrados à mão: por cartão e por mês de vencimento. */
export function resumoDasFaturas(estado, hoje) {
  const meses = new Map(),
    somarNoMes = (data, conta, valor, estimada) => {
      if (!valor) return;
      const m = mesDe(data);
      meses.set(m, [...(meses.get(m) ?? []), { conta, valor, estimada }]);
    };
  const cartoes = estado.contas
    .filter((c) => c.ativa && c.tipo === 'CREDIT' && c.moeda === 'BRL')
    .map((conta) => {
      const r = resumoDoCartao(conta, estado, hoje),
        aPagar = faturasAPagar(r);
      for (const f of r.faturas) somarNoMes(f.vencimento, conta, f.total, false);
      if (r.emAberto) somarNoMes(vencimentoEmAberto(r), conta, r.emAberto, true);
      const fechado = soma(aPagar, (f) => f.falta);
      return {
        conta,
        manual: r.manual,
        fechado,
        emAberto: r.emAberto ?? 0,
        semValor: !r.manual && r.emAberto == null && !r.faturas.length,
        vencimento: aPagar.map((f) => f.vencimento).sort()[0] ?? null,
        vencida: r.vencidas.length > 0,
        total: fechado + (r.emAberto ?? 0),
      };
    })
    .sort((a, b) => b.total - a.total);
  const fechado = soma(cartoes, (c) => c.fechado),
    emAberto = soma(cartoes, (c) => c.emAberto);
  return {
    cartoes,
    fechado,
    emAberto,
    total: fechado + emAberto,
    meses: [...meses]
      .map(([mes, partes]) => ({
        mes,
        partes,
        total: soma(partes, (p) => p.valor),
        estimada: partes.some((p) => p.estimada),
      }))
      .sort((a, b) => (a.mes < b.mes ? 1 : -1)),
  };
}
/** "Loja 2/10" → "Loja" */
export const semParcela = (s) => s.replace(/\s*(parc(ela)?\.?\s*)?\d{1,2}\s*(\/|de)\s*\d{1,2}\s*$/i, '').trim() || s;
function parcelamentos(compras, hoje) {
  const grupos = new Map();
  for (const l of compras) {
    if (!(l.parcelas > 1) || l.valor >= 0 || l.data > hoje) continue;
    const nome = semParcela(l.titulo);
    const chave = [normalizar(nome), l.parcelas, l.dataCompra ?? ''].join('|');
    const g = grupos.get(chave);
    if (!g || l.parcela > g.parcela)
      grupos.set(chave, { nome, parcela: l.parcela, parcelas: l.parcelas, valor: -l.valor, data: l.data });
  }
  return [...grupos.values()]
    .map((g) => ({
      ...g,
      faltam: g.parcelas - g.parcela,
      restante: (g.parcelas - g.parcela) * g.valor,
      termina: somarMeses(mesDe(g.data), g.parcelas - g.parcela),
    }))
    .filter((g) => g.faltam > 0 && g.termina >= mesDe(hoje))
    .sort((a, b) => b.restante - a.restante);
}

/* ---------- investimentos ---------- */
const CLASSES = {
  TREASURY: 'Tesouro Direto',
  CDB: 'Renda fixa bancária',
  LCI: 'Renda fixa bancária',
  LCA: 'Renda fixa bancária',
  LC: 'Renda fixa bancária',
  CRI: 'Crédito privado',
  CRA: 'Crédito privado',
  DEBENTURES: 'Crédito privado',
  CORPORATE_DEBT: 'Crédito privado',
  STOCK: 'Ações',
  REAL_ESTATE_FUND: 'Fundos imobiliários',
  ETF: 'ETFs e BDRs',
  BDR: 'ETFs e BDRs',
  MUTUAL_FUND: 'Fundos',
  OPTION: 'Derivativos',
  DERIVATIVES: 'Derivativos',
  RETIREMENT: 'Previdência',
  STRUCTURED_NOTE: 'COE',
  CRIPTO: 'Cripto',
};
const POR_TIPO = {
  MUTUAL_FUND: 'Fundos',
  FIXED_INCOME: 'Renda fixa',
  EQUITY: 'Renda variável',
  ETF: 'ETFs e BDRs',
  COE: 'COE',
  SECURITY: 'Previdência',
};
export const classeDe = (i) => CLASSES[i.subtipo] ?? POR_TIPO[i.tipo] ?? 'Outros';
export function alocacao(investimentos) {
  const mapa = new Map();
  const lista = investimentos.filter((i) => i.moeda === 'BRL');
  const total = soma(lista, (i) => i.saldo);
  for (const i of lista) mapa.set(classeDe(i), (mapa.get(classeDe(i)) ?? 0) + i.saldo);
  return [...mapa]
    .map(([classe, valor]) => ({ classe, valor, fracao: total ? valor / total : 0 }))
    .sort((a, b) => b.valor - a.valor);
}
export function descreverTaxa(i) {
  const n = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (i.indexador && i.taxaFixa) return `${i.indexador} + ${n(i.taxaFixa)}%`;
  if (i.indexador && i.taxa) return `${n(i.taxa)}% ${i.indexador}`;
  if (i.taxaFixa) return `${n(i.taxaFixa)}% a.a.`;
  return i.indexador ?? '';
}
export function resultadoInvestimentos(investimentos) {
  const com = investimentos.filter((i) => i.moeda === 'BRL' && i.resultado != null);
  return { valor: soma(com, (i) => i.resultado), posicoes: com.length, de: investimentos.length };
}

/* ---------- o mesmo banco conectado duas vezes ---------- */
/** Mesmo tipo e mesmo final. Se as duas têm bastante extrato no mesmo período, ele também precisa bater. */
function mesmaConta(a, b, transacoes) {
  if (a.tipo !== b.tipo || a.moeda !== b.moeda || (a.final && b.final ? a.final !== b.final : a.nome !== b.nome))
    return false;
  const de = (c) => transacoes.filter((t) => t.contaId === c.id),
    [x, y] = [de(a), de(b)],
    datas = (l) => l.map((t) => t.data).sort();
  const [dx, dy] = [datas(x), datas(y)],
    inicio = [dx[0], dy[0]].sort().at(-1),
    fim = [dx.at(-1), dy.at(-1)].sort()[0],
    juntas = x.filter((t) => t.data >= inicio && t.data <= fim);
  const chaves = new Set(y.map((t) => `${t.data}|${t.valor}`)),
    iguais = juntas.filter((t) => chaves.has(`${t.data}|${t.valor}`)).length;
  return a.final && b.final ? juntas.length < 5 || iguais >= juntas.length * 0.3 : iguais >= 3;
}
/** Conexões do mesmo banco que trazem a mesma conta. A mais nova fica; a antiga passa o histórico para ela. */
export function conexoesRepetidas(estado) {
  const ordem = [...estado.conexoes].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    contasDe = (c) => estado.contas.filter((x) => x.conexaoId === c.id),
    casos = [];
  for (const [i, antiga] of ordem.entries())
    for (const nova of ordem.slice(i + 1)) {
      if (!antiga.instituicao || antiga.instituicao !== nova.instituicao) continue;
      const pares = [];
      for (const a of contasDe(antiga)) {
        const par = contasDe(nova).find((x) => !pares.some((p) => p[1] === x) && mesmaConta(a, x, estado.transacoes));
        if (par) pares.push([a, par]);
      }
      if (pares.length) casos.push({ antiga, nova, pares });
    }
  return casos;
}

/* ---------- avisos ---------- */
export const DIAS_DE_BACKUP = 30;
export const ESTADOS_COM_ERRO = {
  LOGIN_ERROR: 'precisa ser autorizada de novo',
  WAITING_USER_INPUT: 'espera uma ação sua',
  WAITING_USER_ACTION: 'espera uma ação sua',
  OUTDATED: 'falhou na última atualização',
};
export function avisos(estado, hoje, dinheiro, dataCurta) {
  const lista = [];
  const add = (critico, texto, rota) => lista.push({ critico, texto, rota });
  const quando = (d) => ((n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`))(diasEntre(hoje, d));
  for (const c of estado.contas.filter((x) => x.ativa && x.tipo === 'CREDIT')) {
    const r = resumoDoCartao(c, estado, hoje);
    const qual = (f) =>
      f.pago > 0
        ? `Fatura ${c.nome}: faltam ${dinheiro(f.falta)} de ${dinheiro(f.total)}. Ela`
        : `Fatura ${c.nome} de ${dinheiro(f.total)}`;
    if (r.proxima && !r.paga && diasEntre(hoje, r.proxima.vencimento) <= 7)
      add(true, `${qual(r.proxima)} vence ${quando(r.proxima.vencimento)}`, 'cartoes');
    for (const f of r.vencidas)
      add(
        true,
        `${qual(f)} venceu em ${dataCurta(f.vencimento)}${r.manual ? '. Se já pagou, marque como paga' : ', e ainda não achei o pagamento'}`,
        'cartoes',
      );
  }
  for (const c of estado.contas.filter((x) => x.ativa && x.tipo === 'BANK' && x.saldo < 0))
    add(true, `${c.nome} está negativa em ${dinheiro(-c.saldo)}`, 'resumo');
  for (const o of acompanharOrcamentos(estado, mesDe(hoje), hoje))
    if (o.estourou) add(true, `${o.categoria.nome} passou ${dinheiro(-o.restante)} do limite do mês`, 'planejamento');
  for (const { nova } of conexoesRepetidas(estado))
    add(
      true,
      `${nova.instituicao} está conectado duas vezes, e os valores contam em dobro. Junte as duas conexões`,
      'conexoes',
    );
  // Só na versão do iPhone, que guarda tudo no aparelho, existe `backupEm`.
  if (estado.backupEm) {
    const dias = diasEntre(dataLocal(new Date(estado.backupEm)), hoje);
    if (dias >= DIAS_DE_BACKUP) add(false, `O último backup foi há ${dias} dias. Faça um novo`, 'conexoes');
  } else if (estado.backupEm === null && estado.historico.length > 1)
    add(true, 'Nenhum backup feito ainda. Se você perder o aparelho, perde os dados', 'conexoes');
  for (const x of estado.conexoes) {
    const nome = x.instituicao ?? 'Conexão';
    if (x.erro) add(true, `${nome}: ${x.erro}`, 'conexoes');
    else if (ESTADOS_COM_ERRO[x.status]) add(true, `${nome} ${ESTADOS_COM_ERRO[x.status]}`, 'conexoes');
    else if (x.atualizadoEm && diasEntre(x.atualizadoEm.slice(0, 10), hoje) > 3)
      add(true, `${nome} está sem dados novos há ${diasEntre(x.atualizadoEm.slice(0, 10), hoje)} dias`, 'conexoes');
    if (x.consentimentoAte && diasEntre(hoje, x.consentimentoAte) <= 15)
      add(
        true,
        x.consentimentoAte < hoje
          ? `A autorização de ${nome} venceu`
          : `A autorização de ${nome} vence ${quando(x.consentimentoAte)}`,
        'conexoes',
      );
  }
  for (const i of estado.investimentos)
    if (i.vencimento && i.vencimento >= hoje && diasEntre(hoje, i.vencimento) <= 30)
      add(false, `${i.nome} vence ${quando(i.vencimento)}, em ${dataCurta(i.vencimento)}`, 'investimentos');
  return lista;
}

/* ---------- exportação ---------- */
/** CSV para Excel em português. Texto que começa como fórmula ganha apóstrofo, para a planilha não executá-lo. */
export function paraCsv(lancamentos, hoje) {
  const texto = (s) =>
    `"${String(s ?? '')
      .replace(/^[=+\-@\t\r]/, "'$&")
      .replaceAll('"', '""')}"`;
  const linhas = lancamentos.map((l) =>
    [
      l.data.split('-').reverse().join('/'),
      texto(l.titulo),
      texto(l.categoria.nome),
      texto(l.conta?.nome),
      (l.valor / 100).toFixed(2).replace('.', ','),
      l.moeda,
      l.ignorada ? 'sim' : 'não',
      texto(l.nota),
      l.data > hoje && (l.naConta || l.compraNoCartao)
        ? 'Previsto'
        : l.naConta
          ? l.natureza === 'receita'
            ? 'Entrou'
            : 'Saiu'
          : l.compraNoCartao
            ? 'Compra no cartão'
            : 'Fora das somas',
    ].join(';'),
  );
  return '\ufeff' + ['Data;Descrição;Categoria;Conta;Valor;Moeda;Ignorado;Nota;Soma em', ...linhas].join('\r\n');
}
