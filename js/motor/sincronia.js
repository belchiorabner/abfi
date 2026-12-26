import { diasEntre, patrimonio, somarDias } from '../nucleo.js';
import { converterConexao, converterConta, converterFatura, converterInvestimento, converterTransacao, explicarErro, todasAsPaginas } from './conversao.js';

const PRIMEIRA_CARGA = 365, RELEITURA = 120;

export async function sincronizar(b, cliente, hoje) {
  for (const { id } of b.todos('SELECT id FROM conexoes')) {
    try {
      const lido = await lerConexao(b, cliente, id, hoje);
      // Removida pela pessoa enquanto a leitura acontecia: não traz de volta.
      if (!b.um('SELECT 1 AS sim FROM conexoes WHERE id = ?', id)) continue;
      b.transacao(() => gravarConexao(b, lido, hoje));
    } catch (e) {
      b.executar('UPDATE conexoes SET erro = ?, sincronizadoEm = ? WHERE id = ?', explicarErro(e), new Date().toISOString(), id);
    }
  }
  b.transacao(() => parearPagamentos(b, hoje));
}

/** Lê tudo antes de gravar. O que falhar volta como null, e o dado que já existia é mantido. */
async function lerConexao(b, cliente, id, hoje) {
  const item = await cliente.fetchItem(id);
  const contas = (await cliente.fetchAccounts(id)).results.map((a) => converterConta(a, item));
  const avisos = [];
  const tentar = async (oQue, f) => { try { return await f(); } catch (e) { avisos.push(`${oQue}: ${explicarErro(e)}`); return null; } };
  const extratos = [];
  for (const conta of contas) {
    const jaTem = b.um('SELECT 1 AS sim FROM transacoes WHERE contaId = ? LIMIT 1', conta.id);
    const desde = somarDias(hoje, -(jaTem ? RELEITURA : PRIMEIRA_CARGA));
    extratos.push({
      conta, desde,
      transacoes: await tentar(`Extrato de ${conta.nome}`, async () => (await cliente.fetchAllTransactions(conta.id, { dateFrom: desde })).map((t) => converterTransacao(t, conta))),
      faturas: conta.tipo !== 'CREDIT' ? null
        : await tentar(`Faturas de ${conta.nome}`, async () => (await todasAsPaginas((p) => cliente.fetchCreditCardBills(conta.id, p))).map((f) => converterFatura(f, conta.id))),
    });
  }
  const investimentos = await tentar('Investimentos', async () => (await todasAsPaginas((p) => cliente.fetchInvestments(id, undefined, p)))
    .filter((i) => i.status !== 'TOTAL_WITHDRAWAL' && i.balance !== 0).map((i) => converterInvestimento(i, item)));
  return { item, contas, extratos, investimentos, avisos };
}

function gravarConexao(b, { item, contas, extratos, investimentos, avisos }) {
  // Só remove o que sumiu quando a Pluggy diz que a coleta terminou bem; no meio de uma atualização a lista pode vir incompleta.
  const completa = item.status === 'UPDATED';
  b.gravar('conexoes', { ...converterConexao(item), erro: null, avisos: avisos.join('\n') || null, sincronizadoEm: new Date().toISOString() });
  if (completa) b.executar('UPDATE contas SET ativa = 0 WHERE conexaoId = ?', item.id);
  for (const c of contas) b.gravar('contas', c);
  for (const { conta, desde, transacoes, faturas } of extratos) {
    if (transacoes) gravarTransacoes(b, conta.id, transacoes, desde, completa);
    for (const f of faturas ?? []) if (f.vencimento) b.gravar('faturas', f);
  }
  if (investimentos) {
    if (completa && item.statusDetail?.investments?.isUpdated !== false) {
      const vieram = new Set(investimentos.map((i) => i.id));
      for (const { id } of b.todos('SELECT id FROM investimentos WHERE conexaoId = ?', item.id)) if (!vieram.has(id)) b.executar('DELETE FROM investimentos WHERE id = ?', id);
    }
    for (const i of investimentos) b.gravar('investimentos', i);
  }
}

function gravarTransacoes(b, contaId, transacoes, desde, completa) {
  const vieram = new Set(transacoes.map((t) => t.id));
  const novas = transacoes.filter((t) => !b.um('SELECT 1 AS sim FROM transacoes WHERE id = ?', t.id));
  for (const t of transacoes) if (t.data) b.gravar('transacoes', t);
  if (!completa) return;
  // Dois dias de folga na borda da janela, para diferença de fuso não apagar lançamento antigo.
  const sumiram = b.todos("SELECT * FROM transacoes WHERE contaId = ? AND origem = 'pluggy' AND dataOrigem >= ?", contaId, somarDias(desde, 2)).filter((t) => !vieram.has(t.id));
  for (const velha of sumiram) {
    // Compra pendente pode trocar de ID ao ser confirmada: suas edições acompanham o lançamento novo.
    if (velha.categoriaUsuario || velha.descricaoUsuario || velha.nota || velha.ignorada) {
      const i = novas.findIndex((n) => n.valor === velha.valor && Math.abs(diasEntre(n.dataOrigem, velha.dataOrigem)) <= 5);
      if (i >= 0) {
        const [nova] = novas.splice(i, 1);
        b.executar('UPDATE transacoes SET categoriaUsuario = ?, descricaoUsuario = ?, nota = ?, ignorada = ? WHERE id = ?', velha.categoriaUsuario, velha.descricaoUsuario, velha.nota, velha.ignorada, nova.id);
      }
    }
    b.executar('DELETE FROM transacoes WHERE id = ?', velha.id);
  }
}

/**
 * Pagar a fatura não é gasto novo: as compras já foram contadas no cartão. Marca o débito na conta e o crédito
 * no cartão de mesmo valor, com até 3 dias de distância, e os créditos que a própria fatura lista como pagamento.
 */
export function parearPagamentos(b, hoje) {
  b.executar('UPDATE transacoes SET pareada = 0 WHERE pareada = 1');
  const linhas = b.todos("SELECT t.id, t.contaId, t.data, t.valor, c.tipo FROM transacoes t JOIN contas c ON c.id = t.contaId WHERE t.origem = 'pluggy' AND t.data <= ? ORDER BY t.id", hoje);
  const debitos = linhas.filter((l) => l.tipo === 'BANK' && l.valor < 0), creditos = linhas.filter((l) => l.tipo === 'CREDIT' && l.valor > 0);
  const pares = creditos.flatMap((c) => debitos.filter((d) => d.valor === -c.valor && Math.abs(diasEntre(d.data, c.data)) <= 3).map((d) => ({ c, d, dist: Math.abs(diasEntre(d.data, c.data)) })));
  const usadas = new Set();
  for (const { c, d } of pares.sort((x, y) => x.dist - y.dist)) if (!usadas.has(c.id) && !usadas.has(d.id)) usadas.add(c.id).add(d.id);
  for (const f of b.todos('SELECT contaId, pagamentos FROM faturas')) {
    for (const p of JSON.parse(f.pagamentos)) {
      if (creditos.some((x) => usadas.has(x.id) && x.contaId === f.contaId && x.valor === p.valor && x.data === p.data)) continue;
      const c = creditos.find((x) => !usadas.has(x.id) && x.contaId === f.contaId && x.valor === p.valor && x.data === p.data);
      if (c) usadas.add(c.id);
    }
  }
  for (const id of usadas) b.executar('UPDATE transacoes SET pareada = 1 WHERE id = ?', id);
  // Sem nenhum cartão conectado, o pagamento da fatura é o único registro daquele gasto: conta como despesa.
  const temCartao = b.um("SELECT 1 AS sim FROM contas WHERE tipo = 'CREDIT' AND origem = 'pluggy' AND ativa = 1 LIMIT 1");
  b.executar(`UPDATE transacoes SET categoriaAuto = ? WHERE origem = 'pluggy' AND valor < 0 AND categoriaAuto = ?`, ...(temCartao ? ['pagamento-cartao', 'cartao-externo'] : ['cartao-externo', 'pagamento-cartao']));
  quitarManuais(b, hoje);
}

/**
 * Fatura de cartão cadastrado à mão: acha na conta o débito de mesmo valor e a dá como paga. Esse débito conta como
 * gasto, porque as compras desse cartão não aparecem no app. Valor redondo só vale se o banco já o tratar como cartão.
 */
export function quitarManuais(b, hoje) {
  const faturas = b.todos("SELECT f.id, f.vencimento, f.total FROM faturas f JOIN contas c ON c.id = f.contaId WHERE c.origem = 'manual' ORDER BY f.vencimento"), deCartao = ['pagamento-cartao', 'cartao-externo'];
  if (!faturas.length) return;
  const debitos = b.todos("SELECT t.id, t.data, t.valor, t.categoriaAuto, t.categoriaUsuario FROM transacoes t JOIN contas c ON c.id = t.contaId WHERE c.tipo = 'BANK' AND t.valor < 0 AND t.pareada = 0 AND t.data <= ? ORDER BY t.data", hoje);
  const usados = new Set();
  for (const f of faturas) {
    const d = debitos.find((x) => {
      const dias = diasEntre(x.data, f.vencimento), categoria = x.categoriaUsuario ?? x.categoriaAuto;
      return !usados.has(x.id) && -x.valor === f.total && dias >= -10 && dias <= 20 && (deCartao.includes(categoria) || (!x.categoriaUsuario && f.total % 100 !== 0));
    });
    if (!d) continue;
    usados.add(d.id);
    b.executar('UPDATE faturas SET pago = total, pagamentos = ? WHERE id = ?', JSON.stringify([{ data: d.data, valor: -d.valor }]), f.id);
    b.executar("UPDATE transacoes SET categoriaAuto = 'cartao-externo' WHERE id = ? AND origem = 'pluggy'", d.id);
  }
}

export function contasComSaldo(b, hoje) {
  // Cartão cadastrado à mão deve o que falta pagar das faturas informadas.
  return b.todos(`SELECT c.*, CASE WHEN c.origem = 'manual' AND c.tipo = 'CREDIT'
      THEN COALESCE((SELECT SUM(MAX(0, total - pago)) FROM faturas f WHERE f.contaId = c.id), 0) WHEN c.origem = 'manual'
      THEN c.saldo + COALESCE((SELECT SUM(valor) FROM transacoes t WHERE t.contaId = c.id AND t.data <= ?), 0) ELSE c.saldo END AS saldoAtual FROM contas c ORDER BY c.tipo, c.origem DESC, c.nome`, hoje)
    .map(({ saldoAtual, saldo, ...c }) => ({ ...c, saldoInicial: c.origem === 'manual' && c.tipo === 'BANK' ? saldo : null, saldo: saldoAtual }));
}

/** Uma foto do patrimônio por dia: é ela que desenha a linha de evolução. */
export function registrarDia(b, hoje) {
  const p = patrimonio(contasComSaldo(b, hoje), b.todos('SELECT * FROM investimentos'), b.todos('SELECT * FROM bens'));
  // Tudo zerado só vira ponto se hoje já tem um: assim, excluir o que entrou por engano também corrige a linha.
  if (p.contas || p.cartoes || p.investimentos || p.bens || b.um('SELECT 1 AS sim FROM historico WHERE data = ?', hoje)) b.gravar('historico', { data: hoje, contas: p.contas, cartoes: p.cartoes, investimentos: p.investimentos, bens: p.bens }, 'data');
}
