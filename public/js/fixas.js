// Contas fixas: o que vence todo mês, o que já foi pago e quanto deve sobrar no fim do mês. Funções puras, como em nucleo.js.
import {
  diasEntre,
  faturasAPagar,
  fimDoMes,
  loja,
  mesDe,
  normalizar,
  resumoDoCartao,
  semParcela,
  soma,
  somarMeses,
  vencimentoEmAberto,
} from './nucleo.js';

/** Conta do dia 31 vence no último dia dos meses mais curtos. */
export const vencimentoEm = (mes, dia) => [`${mes}-${String(dia).padStart(2, '0')}`, fimDoMes(mes)].sort()[0];

/* ---------- qual lançamento pagou qual conta ---------- */
const VIZINHO = 7, // dias em que um pagamento feito no mês ao lado ainda vale para este
  MESMO_VALOR = 5, // sem o nome bater, o valor exato só vale perto do vencimento
  ESPERA = 5; // dias em que uma entrada atrasada ainda conta na previsão
const emPalavras = (s) => ` ${normalizar(s).replace(/[^a-z0-9]+/g, ' ')} `.replace(/ +/g, ' ');
/** O texto da conta aparece no lançamento? Nome curto precisa ser a palavra inteira: "Luz" não é "Luziânia". */
function citada(fixa, l) {
  const alvo = emPalavras(fixa.texto || fixa.nome).trimEnd();
  if (alvo.length < 3) return false;
  return emPalavras(`${l.descricao} ${l.titulo}`).includes(alvo.length > 5 ? alvo : `${alvo} `);
}
/** O mês a que este pagamento se refere: vale o vencimento mais próximo dele. */
function mesPago(fixa, data) {
  const m = mesDe(data);
  return [m, somarMeses(m, -1), somarMeses(m, 1)]
    .map((mes) => ({ mes, dias: Math.abs(diasEntre(vencimentoEm(mes, fixa.dia), data)) }))
    .filter((x) => x.mes === m || x.dias <= VIZINHO)
    .sort((a, b) => a.dias - b.dias)[0].mes;
}
/** Quanto menor, mais provável que este lançamento seja o pagamento da conta. Infinito: não é. */
function distancia(fixa, l, mes) {
  if (Math.sign(l.valor) !== Math.sign(fixa.valor) || mesPago(fixa, l.data) !== mes) return Infinity;
  const dias = Math.abs(diasEntre(vencimentoEm(mes, fixa.dia), l.data)),
    vezes = l.valor / fixa.valor;
  if (citada(fixa, l)) return vezes >= 0.4 && vezes <= 2.5 ? dias + Math.abs(vezes - 1) * 10 : Infinity;
  // Quem disse como a conta aparece no extrato não quer que o valor decida.
  return !fixa.texto && vezes === 1 && dias <= MESMO_VALOR ? 50 + dias : Infinity;
}
/**
 * Cada conta fixa em um mês: { fixa, vencimento, valor, lancamento, situacao }.
 * `situacao`: feita | lancada (você já registrou, com data futura) | prevista | atrasada | anterior (venceu antes de
 * você cadastrar). O que você marca, em `meses`, vale mais que a procura.
 */
export function acompanharFixas(estado, mes, hoje) {
  const perto = estado.lancamentos.filter(
      (l) => l.moeda === 'BRL' && l.conta && Math.abs(diasEntre(`${mes}-15`, l.data)) <= 30,
    ),
    achados = new Map(),
    usados = new Set();
  const pares = estado.fixas
    .filter((f) => f.meses[mes] !== 'aberta')
    .flatMap((fixa) => perto.map((l) => ({ fixa, l, d: distancia(fixa, l, mes) })))
    .filter((p) => p.d < Infinity)
    .sort((a, b) => a.d - b.d);
  for (const { fixa, l } of pares)
    if (!achados.has(fixa.id) && !usados.has(l.id)) {
      achados.set(fixa.id, l);
      usados.add(l.id);
    }
  return estado.fixas
    .map((fixa) => {
      const vencimento = vencimentoEm(mes, fixa.dia),
        lancamento = achados.get(fixa.id) ?? null,
        marca = fixa.meses[mes];
      let situacao = 'atrasada';
      if (marca === 'paga' || (lancamento && lancamento.data <= hoje)) situacao = 'feita';
      else if (lancamento) situacao = 'lancada';
      else if (vencimento >= hoje) situacao = 'prevista';
      else if (!marca && vencimento < fixa.criadaEm) situacao = 'anterior';
      return { fixa, vencimento, valor: lancamento?.valor ?? fixa.valor, lancamento, situacao };
    })
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : a.valor - b.valor));
}

/* ---------- quanto deve sobrar ---------- */
/** O que ainda falta pagar dos cartões até uma data, com a fatura aberta que vence antes dela. */
function faturasAte(estado, fim, hoje) {
  return estado.contas
    .filter((c) => c.ativa && c.tipo === 'CREDIT' && c.moeda === 'BRL')
    .flatMap((c) => {
      const r = resumoDoCartao(c, estado, hoje),
        lista = faturasAPagar(r).map((f) => ({ valor: f.falta, vencimento: f.vencimento, estimada: false }));
      if (r.emAberto > 0) lista.push({ valor: r.emAberto, vencimento: vencimentoEmAberto(r), estimada: true });
      return lista;
    })
    .filter((f) => f.vencimento <= fim);
}
/**
 * O saldo das contas no último dia do mês, se só acontecer o que já se sabe: o que está nelas hoje, as contas fixas que
 * faltam, os lançamentos com data futura e as faturas. O gasto do dia a dia não entra.
 */
export function preverFimDoMes(estado, hoje) {
  const fim = fimDoMes(mesDe(hoje)),
    contas = estado.contas.filter((c) => c.ativa && c.tipo === 'BANK' && c.moeda === 'BRL'),
    ids = new Set(contas.map((c) => c.id)),
    faturas = faturasAte(estado, fim, hoje);
  // Entrada atrasada há dias pode já estar no saldo, sem o app ter reconhecido: contar de novo prometeria dinheiro que não existe.
  const faltam = acompanharFixas(estado, mesDe(hoje), hoje).filter(
    ({ fixa, situacao, vencimento }) =>
      !fixa.noCartao &&
      (situacao === 'prevista' ||
        (situacao === 'atrasada' && (fixa.valor < 0 || diasEntre(vencimento, hoje) <= ESPERA))),
  );
  // O pagamento de fatura que você já agendou é a própria fatura.
  const daFatura = faturas.map((f) => f.valor);
  const agendados = estado.lancamentos.filter((l) => {
    if (l.data <= hoje || l.data > fim || !ids.has(l.contaId) || l.moeda !== 'BRL' || l.ignorada) return false;
    if (l.categoria.id === 'entre-contas') return false;
    const i = ['pagamento-cartao', 'cartao-externo'].includes(l.categoria.id) ? daFatura.indexOf(-l.valor) : -1;
    if (i >= 0) daFatura.splice(i, 1);
    return i < 0;
  });
  const valores = [...faltam, ...agendados].map((x) => x.valor),
    saldo = soma(contas, (c) => c.saldo),
    entradas = soma(
      valores.filter((v) => v > 0),
      (v) => v,
    ),
    saidas =
      -soma(
        valores.filter((v) => v < 0),
        (v) => v,
      ) || 0,
    emFaturas = soma(faturas, (f) => f.valor);
  return {
    fim,
    saldo,
    entradas,
    saidas,
    faturas: emFaturas,
    estimada: faturas.some((f) => f.estimada),
    sobra: saldo + entradas - saidas - emFaturas,
  };
}

/* ---------- avisos e sugestões ---------- */
/** Contas a pagar que vencem em até 3 dias ou que venceram sem o app achar o pagamento. */
export const fixasParaAvisar = (estado, hoje) =>
  acompanharFixas(estado, mesDe(hoje), hoje).filter(
    ({ fixa, situacao, vencimento }) =>
      fixa.valor < 0 &&
      !fixa.noCartao &&
      (situacao === 'atrasada' || (situacao === 'prevista' && diasEntre(hoje, vencimento) <= 3)),
  );

const MESES_OLHADOS = 4,
  MINIMO = 1000, // centavos
  NAO_E_FIXA = ['pagamento-cartao', 'cartao-externo', 'entre-contas', 'aplicacoes'];
/** O começo que todas as descrições têm em comum: o banco costuma pôr a data ou um código no fim. */
function comecoComum(textos) {
  const [a, ...outros] = textos;
  let n = a.length;
  for (const b of outros) while (normalizar(a.slice(0, n)) !== normalizar(b.slice(0, n))) n--;
  const comum = n === a.length ? a : a.slice(0, n).replace(/[\s\d/*.:-]+$/, '');
  return (comum.length >= 4 ? comum : semParcela(a)).trim().slice(0, 80);
}
/** O que se repete uma vez por mês, com valor e dia parecidos, e ainda não está cadastrado. */
export function sugerirFixas(estado, hoje) {
  const meses = Array.from({ length: MESES_OLHADOS }, (_, i) => somarMeses(mesDe(hoje), -1 - i)),
    grupos = new Map();
  for (const l of estado.lancamentos) {
    if (l.data < `${meses.at(-1)}-01` || l.data > hoje || l.moeda !== 'BRL' || l.ignorada || !l.conta) continue;
    if (l.origem === 'manual' || l.parcelas > 1 || Math.abs(l.valor) < MINIMO || NAO_E_FIXA.includes(l.categoria.id))
      continue;
    const nome = loja(l, { n: 0, de: 0 })
      .replace(/\b\d+\b/g, '')
      .trim();
    if (!nome) continue;
    const chave = `${l.conta.tipo}|${Math.sign(l.valor)}|${nome}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const sugestoes = [];
  for (const lista of grupos.values()) {
    const porMes = meses.map((m) => lista.filter((l) => mesDe(l.data) === m)),
      valores = lista.map((l) => Math.abs(l.valor)),
      dias = lista.map((l) => Number(l.data.slice(8))).sort((a, b) => a - b);
    if (porMes.some((m) => m.length > 1) || porMes.filter((m) => m.length).length < 3) continue;
    if (Math.max(...valores) > 2 * Math.min(...valores) || dias.at(-1) - dias[0] > 8) continue;
    // A lista vem da mais nova para a mais antiga.
    const [ultimo] = lista;
    if (estado.fixas.some((f) => Math.sign(f.valor) === Math.sign(ultimo.valor) && citada(f, ultimo))) continue;
    const texto = comecoComum(lista.map((l) => l.descricao));
    sugestoes.push({
      nome: (ultimo.descricaoUsuario ? semParcela(ultimo.titulo) : texto).slice(0, 60),
      texto,
      valor: ultimo.valor,
      dia: dias[Math.floor(dias.length / 2)],
      noCartao: ultimo.conta.tipo === 'CREDIT' ? 1 : 0,
    });
  }
  return sugestoes.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor)).slice(0, 12);
}
