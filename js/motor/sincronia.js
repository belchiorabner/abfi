import {
  diasEntre,
  dizEstorno,
  dizPagarCartao,
  lerRegras,
  loja,
  normalizar,
  patrimonio,
  somarDias,
} from '../nucleo.js';
import {
  converterConexao,
  converterConta,
  converterFatura,
  converterInvestimento,
  converterTransacao,
  explicarErro,
  todasAsPaginas,
} from './conversao.js';

const PRIMEIRA_CARGA = 365,
  RELEITURA = 120,
  ESQUECER = 60;
const menor = (a, b) => (a < b ? a : b);
// "PAG*Loja" é nome de vendedor na maquininha, e não pagamento.
const DE_CARTAO = ['pagamento-cartao', 'cartao-externo'],
  FALA_EM_PAGAR = /\b(pagamento|pagto|pgto|pag(?!\*)|fatura|debito aut\w*|deb aut\w*)\b/;

export async function sincronizar(b, cliente, hoje) {
  for (const { id } of b.todos('SELECT id FROM conexoes')) {
    try {
      const lido = await lerConexao(b, cliente, id, hoje);
      // Removida pela pessoa enquanto a leitura acontecia: não traz de volta.
      if (!b.um('SELECT 1 AS sim FROM conexoes WHERE id = ?', id)) continue;
      b.transacao(() => gravarConexao(b, lido, hoje));
    } catch (e) {
      b.executar(
        'UPDATE conexoes SET erro = ?, sincronizadoEm = ? WHERE id = ?',
        explicarErro(e),
        new Date().toISOString(),
        id,
      );
    }
  }
  b.transacao(() => parearPagamentos(b, hoje));
}

/** Lê tudo antes de gravar. O que falhar volta como null, e o dado que já existia é mantido. */
async function lerConexao(b, cliente, id, hoje) {
  const item = await cliente.fetchItem(id);
  const contas = (await cliente.fetchAccounts(id)).results.map((a) => converterConta(a, item));
  const avisos = [];
  const tentar = async (oQue, f) => {
    try {
      return await f();
    } catch (e) {
      avisos.push(`${oQue}: ${explicarErro(e)}`);
      return null;
    }
  };
  const extratos = [];
  for (const conta of contas) {
    // Enquanto nenhuma leitura vier completa, pede os 12 meses. Depois, sempre desde antes da última completa, para não deixar buraco.
    const lidaEm = b.um('SELECT lidaEm FROM contas WHERE id = ?', conta.id)?.lidaEm;
    const desde = lidaEm
      ? menor(somarDias(hoje, -RELEITURA), somarDias(lidaEm, -30))
      : somarDias(hoje, -PRIMEIRA_CARGA);
    extratos.push({
      conta,
      desde,
      transacoes: await tentar(`Extrato de ${conta.nome}`, async () =>
        (await cliente.fetchAllTransactions(conta.id, { dateFrom: desde })).map((t) => converterTransacao(t, conta)),
      ),
      faturas:
        conta.tipo !== 'CREDIT'
          ? null
          : await tentar(`Faturas de ${conta.nome}`, async () =>
              (await todasAsPaginas((p) => cliente.fetchCreditCardBills(conta.id, p))).map((f) =>
                converterFatura(f, conta.id),
              ),
            ),
    });
  }
  const investimentos = await tentar('Investimentos', async () =>
    (await todasAsPaginas((p) => cliente.fetchInvestments(id, undefined, p)))
      .filter((i) => i.status !== 'TOTAL_WITHDRAWAL' && i.balance !== 0)
      .map((i) => converterInvestimento(i, item)),
  );
  return { item, contas, extratos, investimentos, avisos };
}

function gravarConexao(b, { item, contas, extratos, investimentos, avisos }, hoje) {
  // Só remove o que sumiu quando a Pluggy diz que a coleta terminou bem; no meio de uma atualização a lista pode vir incompleta.
  const veio = (produto) => item.status === 'UPDATED' && item.statusDetail?.[produto]?.isUpdated !== false;
  if (contas.length && veio('accounts')) b.executar('UPDATE contas SET ativa = 0 WHERE conexaoId = ?', item.id);
  // A conta aponta para a conexão, que precisa existir antes dela.
  b.gravar('conexoes', converterConexao(item));
  for (const c of contas) b.gravar('contas', c);
  for (const { conta, desde, transacoes, faturas } of extratos) {
    if (transacoes && !gravarTransacoes(b, conta.id, transacoes, { desde, hoje, completa: veio('transactions') }))
      avisos.push(
        `Extrato de ${conta.nome}: o banco mandou uma lista incompleta. Mantive os lançamentos que já estavam aqui`,
      );
    for (const f of faturas ?? []) if (f.vencimento) b.gravar('faturas', f);
  }
  if (investimentos) {
    if (veio('investments')) {
      const vieram = new Set(investimentos.map((i) => i.id));
      for (const { id } of b.todos('SELECT id FROM investimentos WHERE conexaoId = ?', item.id))
        if (!vieram.has(id)) b.executar('DELETE FROM investimentos WHERE id = ?', id);
    }
    for (const i of investimentos) b.gravar('investimentos', i);
  }
  b.gravar('conexoes', {
    id: item.id,
    erro: null,
    avisos: avisos.join('\n') || null,
    sincronizadoEm: new Date().toISOString(),
  });
}

/** Grava o que veio. Devolve false se a lista parece incompleta: nesse caso, nada sai do app. */
function gravarTransacoes(b, contaId, transacoes, { desde, hoje, completa }) {
  const vieram = new Set(transacoes.map((t) => t.id));
  const novas = transacoes.filter((t) => t.data && !b.um('SELECT 1 AS sim FROM transacoes WHERE id = ?', t.id));
  for (const t of transacoes) if (t.data) b.gravar('transacoes', { ...t, sumiuEm: null });
  if (!completa) return true;
  // Dois dias de folga na borda da janela, para diferença de fuso não esconder lançamento antigo.
  const daJanela = b.todos(
    "SELECT * FROM transacoes WHERE contaId = ? AND origem = 'pluggy' AND dataOrigem >= ?",
    contaId,
    somarDias(desde, 2),
  );
  const trocas = casarTrocados(
    daJanela.filter((t) => !vieram.has(t.id)),
    novas,
  );
  passarAdiante(b, trocas);
  // Só o período que o app relê sempre pode encolher; o que é mais antigo fica, mesmo que o banco pare de mandar.
  const limite = somarDias(hoje, -RELEITURA + 2),
    visiveis = daJanela.filter((t) => t.dataOrigem >= limite && !t.sumiuEm);
  const sumiram = visiveis.filter((t) => !vieram.has(t.id) && !trocas.some(([velha]) => velha.id === t.id));
  if (sumiram.length >= 5 && sumiram.length > visiveis.length / 2) return false;
  for (const { id } of sumiram) b.executar('UPDATE transacoes SET sumiuEm = ? WHERE id = ?', hoje, id);
  b.executar('DELETE FROM transacoes WHERE contaId = ? AND sumiuEm < ?', contaId, somarDias(hoje, -ESQUECER));
  b.executar('UPDATE contas SET lidaEm = ? WHERE id = ?', hoje, contaId);
  return true;
}

/* ---------- lançamento que troca de código ---------- */
const editada = (t) => Boolean(t.categoriaUsuario || t.descricaoUsuario || t.nota || t.ignorada);
const nomeDaLoja = (t) => loja(t, { n: t.parcela ?? 0, de: t.parcelas ?? 0 }),
  numeroDoDia = (d) => Date.parse(d) / 864e5;
/** Junta cada lançamento antigo com o novo que ficou no lugar dele, um para um: [[antigo, novo]]. */
export function casarTrocados(antigas, novas, folga = 5) {
  if (!antigas.length || !novas.length) return [];
  const porDia = new Map(),
    candidatos = [];
  for (const x of novas) {
    const d = numeroDoDia(x.dataOrigem);
    porDia.set(d, [...(porDia.get(d) ?? []), { x, nome: nomeDaLoja(x) }]);
  }
  for (const a of antigas) {
    const d = numeroDoDia(a.dataOrigem),
      nome = nomeDaLoja(a),
      pendente = a.status === 'PENDING';
    for (let k = -folga; k <= folga; k++)
      for (const { x, nome: outro } of porDia.get(d + k) ?? []) {
        const dias = Math.abs(k),
          igual = a.valor === x.valor,
          mesma = Boolean(nome) && nome === outro;
        // Compra pendente pode mudar de valor ao ser confirmada (gorjeta, combustível, câmbio): aceita até 30% na mesma loja.
        const ajustada =
          !igual &&
          mesma &&
          pendente &&
          Math.sign(a.valor) === Math.sign(x.valor) &&
          Math.abs(a.valor - x.valor) <= Math.abs(a.valor) * 0.3;
        // Com outro nome, só o pendente, que o banco costuma renomear, ou o que tem a mesma data. Senão, seria outra compra herdando as suas edições.
        if (ajustada || (igual && (mesma || (!a.sumiuEm && (pendente || dias <= 1)))))
          candidatos.push({ a, x, custo: dias + (igual ? 0 : 20) + (mesma ? 0 : 10) + (editada(a) ? 0 : 0.5) });
      }
  }
  const usados = new Set(),
    pares = [];
  for (const { a, x } of candidatos.sort((p, q) => p.custo - q.custo))
    if (!usados.has(a) && !usados.has(x)) {
      usados.add(a).add(x);
      pares.push([a, x]);
    }
  return pares;
}
/** O novo herda as suas edições e o que você já conferiu. O antigo sai. */
export function passarAdiante(b, pares) {
  if (!pares.length) return;
  for (const [a, x] of pares) {
    if (editada(a) && !editada(x))
      b.executar(
        'UPDATE transacoes SET categoriaUsuario = ?, descricaoUsuario = ?, nota = ?, ignorada = ? WHERE id = ?',
        a.categoriaUsuario,
        a.descricaoUsuario,
        a.nota,
        a.ignorada,
        x.id,
      );
    b.executar('UPDATE faturas SET recusado = ? WHERE recusado = ?', x.id, a.id);
    b.executar('DELETE FROM transacoes WHERE id = ?', a.id);
  }
  const conferidos = JSON.parse(b.ajuste('conferidos') ?? '[]'),
    mapa = new Map(pares.map(([a, x]) => [a.id, x.id]));
  if (conferidos.length)
    b.ajustar(
      'conferidos',
      JSON.stringify(
        conferidos.map((chave) => {
          const [tipo, ids] = [chave.slice(0, chave.indexOf(':')), chave.slice(chave.indexOf(':') + 1).split(',')];
          return ids.some((id) => mapa.has(id))
            ? `${tipo}:${ids
                .map((id) => mapa.get(id) ?? id)
                .sort()
                .join(',')}`.slice(0, 400)
            : chave;
        }),
      ),
    );
}

/**
 * O mesmo banco conectado de novo, com outro código: a conexão nova recebe o histórico, os nomes, as categorias
 * e as notas da antiga, que sai. `pares`: [[conta antiga, conta nova]].
 */
export function juntarConexoes(b, antigaId, novaId, pares, hoje) {
  for (const [velha, nova] of pares) {
    const de = (id) => b.todos('SELECT * FROM transacoes WHERE contaId = ?', id),
      novas = de(nova.id),
      primeira = novas.map((t) => t.dataOrigem).sort()[0];
    passarAdiante(
      b,
      casarTrocados(
        de(velha.id).filter((t) => !t.sumiuEm),
        novas,
        3,
      ),
    );
    // Mais antigo do que a conexão nova alcança: muda de conta. O resto já está lá.
    b.executar(
      'UPDATE transacoes SET contaId = ? WHERE contaId = ? AND dataOrigem < ?',
      nova.id,
      velha.id,
      primeira ?? '9999',
    );
    b.executar(
      'UPDATE faturas SET contaId = ? WHERE contaId = ? AND vencimento NOT IN (SELECT vencimento FROM faturas WHERE contaId = ?)',
      nova.id,
      velha.id,
      nova.id,
    );
    b.executar('DELETE FROM contas WHERE id = ?', velha.id);
  }
  // Conta que a conexão nova não trouxe: fica só como histórico, sem saldo.
  b.executar('UPDATE contas SET conexaoId = ?, ativa = 0 WHERE conexaoId = ?', novaId, antigaId);
  b.executar('DELETE FROM conexoes WHERE id = ?', antigaId);
  parearPagamentos(b, hoje);
}

/**
 * Pagar a fatura não é gasto novo: as compras já foram contadas no cartão. Marca o débito na conta e o crédito no
 * cartão de mesmo valor, com até 3 dias de distância, e os créditos que a própria fatura lista como pagamento.
 * O valor igual não basta: um estorno e um Pix podem coincidir. Um dos lados precisa parecer pagamento de fatura.
 */
export function parearPagamentos(b, hoje) {
  b.executar('UPDATE transacoes SET pareada = 0 WHERE pareada = 1');
  const linhas = b.todos(
    "SELECT t.id, t.contaId, t.data, t.valor, t.descricao, t.categoriaAuto, c.tipo FROM transacoes t JOIN contas c ON c.id = t.contaId WHERE t.origem = 'pluggy' AND t.sumiuEm IS NULL AND t.data <= ? ORDER BY t.id",
    hoje,
  );
  const debitos = linhas.filter((l) => l.tipo === 'BANK' && l.valor < 0),
    creditos = linhas.filter((l) => l.tipo === 'CREDIT' && l.valor > 0);
  const faturas = b
    .todos('SELECT contaId, vencimento, fechamento, total, pagamentos FROM faturas')
    .map((f) => ({ ...f, pagamentos: JSON.parse(f.pagamentos) }));
  const longe = (x, y) => Math.abs(diasEntre(x, y));
  const recebeu = new Map(
    creditos.map((c) => [
      c.id,
      c.categoriaAuto === 'pagamento-cartao' ||
        (!dizEstorno(c.descricao) &&
          (FALA_EM_PAGAR.test(normalizar(c.descricao)) ||
            faturas.some(
              (f) =>
                f.contaId === c.contaId &&
                (f.pagamentos.some((p) => p.valor === c.valor && longe(p.data, c.data) <= 3) ||
                  (f.total === c.valor &&
                    c.data >= (f.fechamento ?? somarDias(f.vencimento, -12)) &&
                    c.data <= somarDias(f.vencimento, 15))),
            ))),
    ]),
  );
  const pagou = new Map(debitos.map((d) => [d.id, DE_CARTAO.includes(d.categoriaAuto) || dizPagarCartao(d.descricao)]));
  const pares = creditos.flatMap((c) =>
    debitos
      .filter(
        (d) =>
          d.valor === -c.valor &&
          longe(d.data, c.data) <= 3 &&
          (recebeu.get(c.id) || (pagou.get(d.id) && !dizEstorno(c.descricao))),
      )
      .map((d) => ({ c, d, custo: longe(d.data, c.data) + (recebeu.get(c.id) ? 0 : 10) + (pagou.get(d.id) ? 0 : 5) })),
  );
  const usadas = new Set();
  for (const { c, d } of pares.sort((x, y) => x.custo - y.custo))
    if (!usadas.has(c.id) && !usadas.has(d.id)) usadas.add(c.id).add(d.id);
  for (const f of faturas) {
    for (const p of f.pagamentos) {
      if (creditos.some((x) => usadas.has(x.id) && x.contaId === f.contaId && x.valor === p.valor && x.data === p.data))
        continue;
      const c = creditos.find(
        (x) => !usadas.has(x.id) && x.contaId === f.contaId && x.valor === p.valor && x.data === p.data,
      );
      if (c) usadas.add(c.id);
    }
  }
  for (const id of usadas) b.executar('UPDATE transacoes SET pareada = 1 WHERE id = ?', id);
  // Sem nenhum cartão conectado, o pagamento da fatura é o único registro daquele gasto: conta como despesa.
  const temCartao = b.um(
    "SELECT 1 AS sim FROM contas WHERE tipo = 'CREDIT' AND origem = 'pluggy' AND ativa = 1 LIMIT 1",
  );
  b.executar(
    `UPDATE transacoes SET categoriaAuto = ? WHERE origem = 'pluggy' AND valor < 0 AND categoriaAuto = ?`,
    ...(temCartao ? ['pagamento-cartao', 'cartao-externo'] : ['cartao-externo', 'pagamento-cartao']),
  );
  quitarManuais(b, hoje);
}

/* ---------- fatura cadastrada à mão ---------- */
const NO_DEBITO = /\bcompra\b|cartao (de )?deb|\bdebito (visa|master|elo)/;
/** Este débito pode ser o pagamento desta fatura? O que você escolheu, na categoria ou em uma regra, vale mais que o palpite. */
function pagaEsta(f, d, pelaRegra, antiga = false) {
  const dias = diasEntre(d.data, f.vencimento),
    escolha = d.categoriaUsuario ?? pelaRegra(d.descricao);
  if (-d.valor !== f.total || dias < -10 || dias > 20 || d.id === f.recusado) return false;
  if (escolha) return DE_CARTAO.includes(escolha);
  // Sem escolha sua: o banco diz que é cartão, ou é um Pix, boleto ou sem categoria com centavos iguais. Compra em loja não vale.
  return (
    DE_CARTAO.includes(d.categoriaAuto) ||
    dizPagarCartao(d.descricao) ||
    ((antiga || f.total % 100 !== 0) &&
      ['transferencias', 'outros'].includes(d.categoriaAuto) &&
      !NO_DEBITO.test(normalizar(d.descricao)))
  );
}
/** Desfaz a ligação entre a fatura e o débito que a tinha quitado. */
export function soltarFatura(b, f) {
  const elo = JSON.parse(f.pagamentos)[0];
  if (!elo) return;
  if (elo.id && elo.antes)
    b.executar(
      "UPDATE transacoes SET categoriaAuto = ? WHERE id = ? AND categoriaAuto IN ('cartao-externo', 'pagamento-cartao')",
      elo.antes,
      elo.id,
    );
  b.executar("UPDATE faturas SET pago = ?, pagamentos = '[]' WHERE id = ?", elo.marcada ? f.total : 0, f.id);
}
/** As contas vão sair do app com os lançamentos delas. A fatura que foi paga por ali continua paga. */
export function manterPagas(b, contas) {
  for (const f of b.todos("SELECT * FROM faturas WHERE contaId IN (SELECT id FROM contas WHERE origem = 'manual')")) {
    const elo = JSON.parse(f.pagamentos)[0],
      d = elo?.id && b.um('SELECT contaId FROM transacoes WHERE id = ?', elo.id);
    if (d && contas.includes(d.contaId)) b.executar("UPDATE faturas SET pagamentos = '[]' WHERE id = ?", f.id);
  }
}
/**
 * Fatura de cartão cadastrado à mão: acha na conta o débito de mesmo valor e a dá como paga. Esse débito conta como
 * gasto, porque as compras desse cartão não aparecem no app. Se o débito some ou muda de categoria, ela volta a dever.
 */
export function quitarManuais(b, hoje) {
  const faturas = b.todos(
    "SELECT f.* FROM faturas f JOIN contas c ON c.id = f.contaId WHERE c.origem = 'manual' ORDER BY f.vencimento",
  );
  if (!faturas.length) return;
  const pelaRegra = lerRegras(b.todos('SELECT * FROM regras')),
    usados = new Set(),
    abertas = [];
  const debitos = b.todos(
    "SELECT t.id, t.origem, t.data, t.valor, t.descricao, t.categoriaAuto, t.categoriaUsuario FROM transacoes t JOIN contas c ON c.id = t.contaId WHERE c.tipo = 'BANK' AND t.valor < 0 AND t.pareada = 0 AND t.sumiuEm IS NULL AND t.data <= ? ORDER BY t.data",
    hoje,
  );
  const ligar = (f, d, elo) => {
    usados.add(d.id);
    const marcar = d.origem === 'pluggy' && d.categoriaAuto !== 'cartao-externo';
    b.executar(
      'UPDATE faturas SET pago = total, pagamentos = ? WHERE id = ?',
      JSON.stringify([
        {
          data: d.data,
          valor: -d.valor,
          id: d.id,
          antes: elo?.antes ?? (marcar ? d.categoriaAuto : null),
          marcada: elo ? Boolean(elo.marcada) : f.pago >= f.total,
          antiga: elo ? !elo.id || Boolean(elo.antiga) : false,
        },
      ]),
      f.id,
    );
    if (marcar) b.executar("UPDATE transacoes SET categoriaAuto = 'cartao-externo' WHERE id = ?", d.id);
  };
  // Primeiro, confere as que já estão ligadas a um débito; depois, procura para as outras.
  for (const f of faturas) {
    const elo = JSON.parse(f.pagamentos)[0];
    if (!elo) {
      abertas.push(f);
      continue;
    }
    const d = debitos.find(
      (x) => !usados.has(x.id) && (elo.id ? x.id === elo.id : x.data === elo.data && x.valor === -elo.valor),
    );
    // A marca que a própria ligação deixou no débito não serve de prova: vale a categoria de antes dela.
    // Ligação feita antes da 1.6.0, sem o código do débito: o valor redondo não a desfaz.
    if (d && pagaEsta(f, { ...d, categoriaAuto: elo.antes ?? d.categoriaAuto }, pelaRegra, !elo.id || elo.antiga)) {
      ligar(f, d, elo);
      continue;
    }
    if (!d && diasEntre(f.vencimento, hoje) > 60) continue; // o débito saiu do app com a conta dele: a fatura antiga continua paga
    soltarFatura(b, f);
    if (d) d.categoriaAuto = elo.antes && DE_CARTAO.includes(d.categoriaAuto) ? elo.antes : d.categoriaAuto;
    abertas.push({ ...f, pago: elo.marcada ? f.total : 0 });
  }
  for (const f of abertas) {
    const claro = (x) =>
      DE_CARTAO.includes(x.categoriaUsuario ?? pelaRegra(x.descricao) ?? x.categoriaAuto) ? 0 : 100;
    const d = debitos
      .filter((x) => !usados.has(x.id) && pagaEsta(f, x, pelaRegra))
      .sort(
        (x, y) =>
          claro(x) + Math.abs(diasEntre(x.data, f.vencimento)) - claro(y) - Math.abs(diasEntre(y.data, f.vencimento)),
      )[0];
    if (d) ligar(f, d);
  }
}

export function contasComSaldo(b, hoje) {
  // Cartão cadastrado à mão deve o que falta pagar das faturas informadas.
  return b
    .todos(
      `SELECT c.*, CASE WHEN c.origem = 'manual' AND c.tipo = 'CREDIT'
      THEN COALESCE((SELECT SUM(MAX(0, total - pago)) FROM faturas f WHERE f.contaId = c.id), 0) WHEN c.origem = 'manual'
      THEN c.saldo + COALESCE((SELECT SUM(valor) FROM transacoes t WHERE t.contaId = c.id AND t.data <= ?), 0) ELSE c.saldo END AS saldoAtual FROM contas c ORDER BY c.tipo, c.origem DESC, c.nome`,
      hoje,
    )
    .map(({ saldoAtual, saldo, ...c }) => ({
      ...c,
      saldoInicial: c.origem === 'manual' && c.tipo === 'BANK' ? saldo : null,
      saldo: saldoAtual,
    }));
}

/** Uma foto do patrimônio por dia: é ela que desenha a linha de evolução. */
export function registrarDia(b, hoje) {
  const p = patrimonio(contasComSaldo(b, hoje), b.todos('SELECT * FROM investimentos'), b.todos('SELECT * FROM bens'));
  // Tudo zerado só vira ponto se hoje já tem um: assim, excluir o que entrou por engano também corrige a linha.
  if (p.contas || p.cartoes || p.investimentos || p.bens || b.um('SELECT 1 AS sim FROM historico WHERE data = ?', hoje))
    b.gravar(
      'historico',
      { data: hoje, contas: p.contas, cartoes: p.cartoes, investimentos: p.investimentos, bens: p.bens },
      'data',
    );
}
