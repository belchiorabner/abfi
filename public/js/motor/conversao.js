// Fronteira com a Pluggy: conversão dos dados dela para o formato do app. Vale para o servidor e para o iPhone.
import { categoriaDaPluggy } from '../categorias.js';
import { dizPagamentoNoCartao, somarMesesData } from '../nucleo.js';

const centavos = (v) => (v == null ? null : Math.round(v * 100));
const brasilia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const hojeEmBrasilia = () => brasilia.format(new Date());

/** Dia no Brasil. Meia-noite UTC exata é data sem hora: vale o próprio dia, não a véspera. */
export function diaDe(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  const iso = d.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : brasilia.format(d);
}
const instante = (v) => (v == null ? null : new Date(v).toISOString());
const ultimos4 = (s) =>
  String(s ?? '')
    .replace(/\D/g, '')
    .slice(-4) || null;

export function converterConexao(item) {
  return {
    id: item.id,
    instituicao: item.connector?.name ?? null,
    status: item.status,
    atualizadoEm: instante(item.lastUpdatedAt),
    consentimentoAte: diaDe(item.consentExpiresAt),
  };
}

export function converterConta(a, item) {
  const credito = a.type === 'CREDIT';
  return {
    id: a.id,
    origem: 'pluggy',
    conexaoId: item.id,
    tipo: a.type,
    subtipo: a.subtype ?? null,
    nome: a.marketingName || a.name || item.connector?.name || 'Conta',
    final: ultimos4(a.number),
    instituicao: item.connector?.name ?? null,
    moeda: a.currencyCode ?? 'BRL',
    saldo: centavos(a.balance) ?? 0,
    ativa: 1,
    limite: credito ? centavos(a.creditData?.creditLimit) : null,
    limiteDisponivel: credito ? centavos(a.creditData?.availableCreditLimit) : null,
    fechamento: credito ? diaDe(a.creditData?.balanceCloseDate) : null,
    vencimento: credito ? diaDe(a.creditData?.balanceDueDate) : null,
    aplicacaoAutomatica: credito ? null : centavos(a.bankData?.automaticallyInvestedBalance),
  };
}

export function converterTransacao(t, conta) {
  // Conta: `type` diz a direção. Cartão: o sinal diz (positivo = compra, negativo = pagamento ou estorno).
  const bruto = centavos(t.amountInAccountCurrency ?? t.amount);
  const valor =
    conta.tipo === 'CREDIT'
      ? -bruto || 0
      : t.type === 'DEBIT'
        ? -Math.abs(bruto) || 0
        : t.type === 'CREDIT'
          ? Math.abs(bruto)
          : bruto;
  const c = t.creditCardMetadata ?? {};
  const dataOrigem = diaDe(t.date);
  const dataCompra = diaDe(c.purchaseDate);
  // Alguns bancos datam todas as parcelas com o dia da compra; nesse caso cada parcela vai para o seu mês.
  const data =
    c.installmentNumber > 1 && dataCompra === dataOrigem
      ? somarMesesData(dataCompra, c.installmentNumber - 1)
      : dataOrigem;
  const pagador = t.paymentData?.payer?.documentNumber?.value?.replace(/\D/g, '');
  const recebedor = t.paymentData?.receiver?.documentNumber?.value?.replace(/\D/g, '');
  const descricao = String(t.description || t.descriptionRaw || 'Sem descrição');
  let categoriaAuto = categoriaDaPluggy(t.categoryId);
  if (conta.tipo === 'CREDIT') {
    if (valor > 0 && (t.operationType === 'PAGAMENTO_FATURA' || dizPagamentoNoCartao(descricao)))
      categoriaAuto = 'pagamento-cartao';
  } else if (t.operationType === 'TRANSFERENCIA_SALDO_RESERVADO') categoriaAuto = 'aplicacoes';
  else if (pagador && pagador === recebedor) categoriaAuto = 'entre-contas';
  return {
    id: t.id,
    contaId: conta.id,
    origem: 'pluggy',
    data,
    dataOrigem,
    descricao,
    valor,
    moeda: t.amountInAccountCurrency != null ? conta.moeda : (t.currencyCode ?? conta.moeda),
    status: t.status ?? 'POSTED',
    categoriaAuto,
    parcela: c.installmentNumber ?? null,
    parcelas: c.totalInstallments ?? null,
    dataCompra,
  };
}

export function converterFatura(f, contaId) {
  const pagamentos = (f.payments ?? []).map((p) => ({ data: diaDe(p.paymentDate), valor: centavos(p.amount) }));
  return {
    id: f.id,
    contaId,
    vencimento: diaDe(f.dueDate),
    fechamento: diaDe(f.billClosingDate),
    total: centavos(f.totalAmount) ?? 0,
    minimo: centavos(f.minimumPaymentAmount),
    pago: pagamentos.reduce((s, p) => s + p.valor, 0),
    pagamentos: JSON.stringify(pagamentos),
  };
}

export function converterInvestimento(i, item) {
  return {
    id: i.id,
    origem: 'pluggy',
    conexaoId: item.id,
    nome: i.name || i.code || 'Investimento',
    tipo: i.type ?? null,
    subtipo: i.subtype ?? null,
    instituicao: i.institution?.name || item.connector?.name || null,
    moeda: i.currencyCode ?? 'BRL',
    saldo: centavos(i.balance) ?? 0,
    bruto: centavos(i.amount),
    aplicado: centavos(i.amountOriginal),
    resultado: centavos(i.amountProfit),
    quantidade: i.quantity ?? null,
    taxa: i.rate ?? null,
    indexador: i.rateType ?? null,
    taxaFixa: i.fixedAnnualRate ?? null,
    vencimento: diaDe(i.dueDate),
    referencia: diaDe(i.date),
  };
}

/** Percorre todas as páginas dos endpoints paginados por número. */
export async function todasAsPaginas(buscar) {
  const itens = [];
  for (let page = 1; ; page++) {
    const r = await buscar({ page, pageSize: 500 });
    itens.push(...r.results);
    if (page >= (r.totalPages ?? 1)) return itens;
  }
}

/** O SDK rejeita com o corpo da resposta ou com um erro de rede. Aqui vira uma frase que diz o que fazer. */
export function explicarErro(e) {
  const corpo = e?.response?.body ?? e;
  const codigo = Number(e?.response?.statusCode ?? corpo?.code ?? corpo?.statusCode) || 0;
  const motivo = `${corpo?.codeDescription ?? ''} ${corpo?.message ?? ''}`;
  if (codigo === 401 || /CLIENT_KEYS|API_KEY/.test(motivo))
    return 'a Pluggy recusou o acesso. Confira o Client ID e o Client Secret no Passport';
  if (codigo === 403)
    return 'a Pluggy não liberou este dado para o seu acesso. Confira no Passport o que você compartilhou';
  if (codigo === 400 && /client(Id|Secret)/i.test(motivo))
    return 'o Client ID ou o Client Secret está incompleto. Copie os dois de novo no Passport';
  if (codigo === 404)
    return 'a Pluggy não encontrou este itemId. Copie o ID em "Conexões na API", no Passport; os IDs da Carteira e do MCP não servem';
  if (codigo === 429) return 'a Pluggy pediu para esperar. Tente de novo em alguns minutos';
  if (codigo === 400) return 'a Pluggy não aceitou o pedido. Confira se o itemId foi copiado por inteiro';
  if (
    ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ERR_REQUEST_ERROR', 'SEM_REDE'].includes(
      e?.code,
    )
  )
    return 'sem conexão com a Pluggy. Confira a internet';
  return `a Pluggy respondeu com erro${codigo ? ` ${codigo}` : ''}`;
}
