import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIAS, categoriaDaPluggy } from '../public/js/categorias.js';
import * as n from '../public/js/nucleo.js';

const HOJE = '2026-12-20';
const base = {
  contas: [{ id: 'b', nome: 'Conta', tipo: 'BANK', moeda: 'BRL', ativa: 1, saldo: 100000 }],
  transacoes: [],
  regras: [],
  categorias: [],
  faturas: [],
  investimentos: [],
  orcamentos: [],
  conexoes: [],
};
let seq = 0;
const t = (data, valor, categoriaAuto, mais = {}) => ({
  id: `t${++seq}`,
  contaId: 'b',
  data,
  valor,
  categoriaAuto,
  descricao: 'x',
  moeda: 'BRL',
  ignorada: 0,
  pareada: 0,
  categoriaUsuario: null,
  ...mais,
});
const com = (transacoes, mais = {}) => n.preparar({ ...base, ...mais, transacoes });

test('lerValor entende o formato brasileiro e recusa o que não é valor', () => {
  for (const [s, v] of [
    ['1.234,56', 123456],
    ['R$ 1.234', 123400],
    ['1234.56', 123456],
    ['1,15', 115],
    ['0,1', 10],
    ['12', 1200],
    ['-3,50', -350],
    ['1.234.567,89', 123456789],
  ])
    assert.equal(n.lerValor(s), v, s);
  for (const s of ['', 'abc', '1,234', '1,2,3', '12.34,5', '1.23.4', null])
    assert.equal(n.lerValor(s), null, String(s));
});
test('datas: meses, fim de mês e ano bissexto', () => {
  assert.equal(n.somarMeses('2026-12', 1), '2027-01');
  assert.equal(n.somarMeses('2026-01', -1), '2025-12');
  assert.equal(n.somarMeses('2026-06', -18), '2024-12');
  assert.equal(n.somarMesesData('2027-01-31', 1), '2027-02-28');
  assert.equal(n.somarMesesData('2028-01-31', 1), '2028-02-29');
  assert.equal(n.diasEntre('2026-12-30', '2027-01-02'), 3);
  assert.equal(n.somarDias('2026-03-01', -1), '2026-02-28');
  assert.ok(!n.dataValida('2026-02-30'));
  assert.ok(n.dataValida('2028-02-29'));
  assert.ok(!n.dataValida('oi'));
});
test('parcelamento fecha no centavo e a repetição mantém o dia', () => {
  const p = n.gerarSerie({ data: '2026-01-31', valor: -10000, descricao: 'TV' }, 'parcelar', 3);
  assert.deepEqual(
    p.map((x) => x.valor),
    [-3334, -3333, -3333],
  );
  assert.deepEqual(
    p.map((x) => x.data),
    ['2026-01-31', '2026-02-28', '2026-03-31'],
  );
  assert.equal(
    n.gerarSerie({ data: '2026-01-10', valor: -500, descricao: 'a' }, 'repetir', 4).reduce((s, x) => s + x.valor, 0),
    -2000,
  );
});
test('resumo: neutros, ignorados, outra moeda e futuros ficam fora; a fatura paga conta; estorno abate a despesa', () => {
  const e = com([
    t('2026-12-01', 500000, 'salario'),
    t('2026-12-02', -30000, 'mercado'),
    t('2026-12-03', 5000, 'mercado'),
    t('2026-12-04', -100000, 'aplicacoes'),
    t('2026-12-05', -20000, 'pagamento-cartao'),
    t('2026-12-06', -7000, 'lazer', { ignorada: 1 }),
    t('2026-12-07', -9000, 'viagem', { moeda: 'USD' }),
    t('2026-12-08', -4000, 'transferencias'),
    t('2026-12-09', 6000, 'transferencias'),
    t('2026-12-28', -80000, 'moradia'),
    t('2026-11-30', -1, 'lazer'),
  ]);
  const r = n.resumoDoMes(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual([r.entrou, r.saiu, r.resultado], [506000, 49000, 457000]);
  assert.equal(r.previsto.saiu, 80000);
  assert.equal(
    r.resultado,
    e.lancamentos
      .filter((l) => l.naConta && l.data.startsWith('2026-12') && l.data <= HOJE)
      .reduce((s, l) => s + l.valor, 0),
  );
  assert.deepEqual(
    n.despesasPorCategoria(e.lancamentos, '2026-12', HOJE).map((x) => [x.categoria.id, x.total]),
    [
      ['mercado', 25000],
      ['transferencias', 4000],
    ],
  );
});
test('categoria: escolha sua vence a regra, a regra vence a automática', () => {
  const regras = [{ id: 'r', texto: 'Padaria São João', categoriaId: 'alimentacao' }];
  const e = com(
    [
      t('2026-12-01', -1, 'mercado', { descricao: 'COMPRA PADARIA SAO JOAO 12' }),
      t('2026-12-01', -1, 'mercado', { descricao: 'padaria são joão', categoriaUsuario: 'lazer' }),
      t('2026-12-01', -1, 'mercado'),
    ],
    { regras },
  );
  assert.deepEqual(e.lancamentos.map((l) => l.categoria.id).sort(), ['alimentacao', 'lazer', 'mercado']);
});
test('patrimônio soma contas e investimentos, desconta cartões e separa outra moeda', () => {
  const p = n.patrimonio(
    [
      { tipo: 'BANK', saldo: 1000, ativa: 1, moeda: 'BRL' },
      { tipo: 'CREDIT', saldo: 300, ativa: 1, moeda: 'BRL' },
      { tipo: 'BANK', saldo: 999, ativa: 0, moeda: 'BRL' },
      { tipo: 'BANK', saldo: 50, ativa: 1, moeda: 'USD' },
    ],
    [{ saldo: 5000, moeda: 'BRL' }],
  );
  assert.deepEqual([p.total, p.foraDaSoma], [5700, 1]);
});
test('bens entram no patrimônio só pela parte já paga, e uma dívida maior que o valor diminui o total', () => {
  const conta = [{ tipo: 'BANK', saldo: 1000, ativa: 1, moeda: 'BRL' }];
  const p = n.patrimonio(
    conta,
    [],
    [
      { valor: 50000000, divida: 20000000 },
      { valor: 7000000, divida: 0 },
    ],
  );
  assert.deepEqual([p.bens, p.total], [37000000, 37001000]);
  assert.equal(n.patrimonio(conta, [], [{ valor: 5000, divida: 8000 }]).total, -2000);
  assert.equal(n.patrimonio(conta, []).total, 1000);
});
test('renomear vale para a compra inteira, inclusive a parcela que chega depois, e não alcança compra parecida', () => {
  const p = (id, parcela, data, valor, mais = {}) =>
    t(data, valor, 'compras', {
      id,
      contaId: 'k',
      origem: 'pluggy',
      descricao: `LOJA AZUL ${parcela}/3`,
      parcela,
      parcelas: 3,
      dataCompra: null,
      ...mais,
    });
  const nomes = (lista) => Object.fromEntries(com(lista).lancamentos.map((l) => [l.id, l.titulo])),
    alvo = (lista, id, nome) => n.nomesDaCompra(lista, id, nome).map((x) => [x.id, x.nome]);
  const a = [p('a1', 1, '2026-10-31', -3334), p('a2', 2, '2026-12-01', -3333), p('a3', 3, '2026-12-31', -3333)];
  const outras = [
    p('valor', 2, '2026-11-30', -9000),
    p('mes', 3, '2027-02-20', -3333),
    p('mesma', 1, '2026-10-31', -3333),
    p('conta', 2, '2026-11-30', -3333, { contaId: 'outra' }),
    p('vezes', 2, '2026-11-30', -3333, { parcelas: 6, descricao: 'LOJA AZUL 2/6' }),
    p('nome', 2, '2026-11-30', -3333, { descricao: 'LOJA VERDE 2/3' }),
    t('2026-11-30', -3333, 'compras', { id: 'avista', contaId: 'k', origem: 'pluggy', descricao: 'LOJA AZUL' }),
  ];
  assert.deepEqual(alvo([...a, ...outras], 'a2', 'Sofá'), [
    ['a1', 'Sofá'],
    ['a3', 'Sofá'],
  ]);
  assert.deepEqual(alvo(a, 'a2', 'Sofá 2/3'), [
    ['a1', 'Sofá 1/3'],
    ['a3', 'Sofá 3/3'],
  ]);
  assert.deepEqual(alvo(a, 'a2', null), [
    ['a1', null],
    ['a3', null],
  ]);
  const lista = [{ ...a[0], descricaoUsuario: 'Sofá' }, a[1], a[2], ...outras],
    r = nomes(lista);
  assert.deepEqual([r.a1, r.a2, r.a3], ['Sofá', 'Sofá', 'Sofá']);
  for (const o of outras) assert.equal(r[o.id], o.descricao);
  // com a data da compra: decide por ela, mesmo que o banco a empurre um mês por parcela
  const d = (id, parcela, dataCompra, data = `2026-1${parcela - 1}-15`) => p(id, parcela, data, -5000, { dataCompra });
  assert.deepEqual(
    alvo(
      [d('x1', 1, '2026-10-03'), d('x2', 2, '2026-10-03'), d('y1', 1, '2026-10-20'), d('y2', 2, '2026-10-20')],
      'y1',
      'B',
    ),
    [['y2', 'B']],
  );
  assert.deepEqual(alvo([d('x1', 1, '2026-10-31'), d('x2', 2, '2026-11-30'), d('x3', 3, '2026-12-31')], 'x3', 'C'), [
    ['x1', 'C'],
    ['x2', 'C'],
  ]);
  // bancos que só escrevem a parcela no texto, no fim ou no meio
  const s = (id, descricao, data, mais = {}) =>
    t(data, -700, 'compras', { id, contaId: 'k', origem: 'pluggy', descricao, ...mais });
  assert.deepEqual(
    alvo(
      [
        s('s1', 'Curso - Parcela 1/4', '2026-10-05'),
        s('s2', 'Curso - Parcela 2/4', '2026-11-05'),
        s('s3', 'Curso 05/12', '2026-12-05'),
      ],
      's1',
      'Inglês',
    ),
    [['s2', 'Inglês']],
  );
  assert.deepEqual(
    alvo(
      [
        s('m1', 'MKT 01/10 SAO PAULO', '2026-10-05', { parcela: 1, parcelas: 10 }),
        s('m2', 'MKT 02/10 SAO PAULO', '2026-11-05', { parcela: 2, parcelas: 10 }),
      ],
      'm2',
      'TV',
    ),
    [['m1', 'TV']],
  );
  // nas contas manuais, só parcelas da mesma série; o que se repete todo mês continua com nome próprio
  const m = (id, serie, mais) =>
    t('2026-12-01', -100, 'compras', { id, contaId: 'c', origem: 'manual', descricao: 'Curso', serie, ...mais });
  assert.deepEqual(
    alvo(
      [
        m('1', 's', { parcela: 1, parcelas: 2 }),
        m('2', 's', { parcela: 2, parcelas: 2 }),
        m('3', 'z', { parcela: 2, parcelas: 2 }),
      ],
      '1',
      'Aula',
    ),
    [['2', 'Aula']],
  );
  assert.deepEqual(alvo([m('1', 's'), m('2', 's')], '1', 'Aula'), []);
});
test('orçamento e metas', () => {
  const e = com([t('2026-12-02', -30000, 'mercado')], {
    orcamentos: [
      { categoriaId: 'mercado', limite: 25000 },
      { categoriaId: 'lazer', limite: 10000 },
    ],
  });
  const o = n.acompanharOrcamentos(e, '2026-12', HOJE);
  assert.deepEqual(
    o.map((x) => [x.categoria.id, x.estourou, x.restante]),
    [
      ['mercado', true, -5000],
      ['lazer', false, 10000],
    ],
  );
  assert.equal(n.acompanharMeta({ alvo: 120000, guardado: 0, prazo: '2027-12-01' }, HOJE).porMes, 10000);
  assert.ok(n.acompanharMeta({ alvo: 100, guardado: 0, prazo: '2026-01-01' }, HOJE).atrasada);
});
test('cartão: fatura em aberto só conta depois do fechamento; parcelas restantes', () => {
  const cartao = { id: 'k', nome: 'Cartão', tipo: 'CREDIT', moeda: 'BRL', ativa: 1, saldo: 0 };
  const k = { contaId: 'k' };
  const e = com(
    [
      t('2026-12-01', -1000, 'mercado', k),
      t('2026-12-10', -2000, 'mercado', k),
      t('2026-12-11', 500, 'mercado', k),
      t('2026-12-12', 9000, 'pagamento-cartao', k),
      t('2027-01-10', -700, 'mercado', k),
      t('2026-11-15', -5000, 'compras', { ...k, descricao: 'Loja 2/10', parcela: 2, parcelas: 10 }),
      t('2026-12-15', -5000, 'compras', { ...k, descricao: 'Loja 3/10', parcela: 3, parcelas: 10 }),
    ],
    {
      contas: [cartao],
      faturas: [{ id: 'f', contaId: 'k', fechamento: '2026-12-05', vencimento: '2026-12-22', total: 9000, pago: 0 }],
    },
  );
  const r = n.resumoDoCartao(cartao, e, HOJE);
  assert.equal(r.emAberto, 2000 - 500 + 5000);
  assert.deepEqual(
    r.parcelamentos.map((p) => [p.nome, p.faltam, p.restante, p.termina]),
    [['Loja', 7, 35000, '2027-07']],
  );
  // O banco não listou o pagamento na fatura, mas o crédito de mesmo valor chegou ao cartão depois do fechamento: está paga.
  assert.equal(r.paga, true);
  assert.equal(n.avisos(e, HOJE, String, String).length, 0);
  const semPagar = { ...e, lancamentos: e.lancamentos.filter((l) => l.categoria.id !== 'pagamento-cartao') };
  assert.equal(n.resumoDoCartao(cartao, semPagar, HOJE).paga, false);
  assert.match(n.avisos(semPagar, HOJE, String, String)[0].texto, /vence em 2 dias/);
  assert.equal(n.resumoDoCartao(cartao, { ...e, faturas: [] }, HOJE).emAberto, null);
});
test('alocação soma 100% e as taxas saem legíveis', () => {
  const a = n.alocacao([
    { tipo: 'FIXED_INCOME', subtipo: 'CDB', saldo: 300, moeda: 'BRL' },
    { tipo: 'FIXED_INCOME', subtipo: 'LCI', saldo: 100, moeda: 'BRL' },
    { tipo: 'EQUITY', subtipo: 'STOCK', saldo: 600, moeda: 'BRL' },
  ]);
  assert.deepEqual(
    a.map((x) => [x.classe, x.fracao]),
    [
      ['Ações', 0.6],
      ['Renda fixa bancária', 0.4],
    ],
  );
  assert.equal(n.descreverTaxa({ indexador: 'CDI', taxa: 110 }), '110% CDI');
  assert.equal(n.descreverTaxa({ indexador: 'IPCA', taxa: 100, taxaFixa: 6.15 }), 'IPCA + 6,15%');
  assert.equal(n.descreverTaxa({ taxaFixa: 12.5 }), '12,5% a.a.');
});
test('toda categoria da Pluggy cai numa categoria que existe', () => {
  const ids = new Set(CATEGORIAS.map((c) => c.id));
  for (const [id, esperado] of [
    ['01010000', 'salario'],
    ['05100000', 'pagamento-cartao'],
    ['05090004', 'transferencias'],
    ['04020000', 'entre-contas'],
    ['03060000', 'rendimentos'],
    ['03020000', 'aplicacoes'],
    ['07020002', 'educacao'],
    ['07010002', 'servicos'],
    ['19050001', 'transporte'],
    ['200300000', 'seguros'],
    ['17020002', 'moradia'],
    [null, 'outros'],
    ['88000000', 'outros'],
  ]) {
    assert.equal(categoriaDaPluggy(id), esperado, String(id));
    assert.ok(ids.has(esperado));
  }
});

test('todas as faturas: soma cartões conectados e cadastrados à mão, por cartão e por mês', () => {
  const c = (id, origem) => ({ id, origem, nome: id, tipo: 'CREDIT', moeda: 'BRL', ativa: 1, saldo: 0 }),
    f = (id, contaId, vencimento, total, pago, fechamento = null) => ({
      id,
      contaId,
      vencimento,
      total,
      pago,
      fechamento,
    });
  const e = com(
    [t('2026-12-10', -2000, 'mercado', { contaId: 'k' }), t('2026-12-04', -900, 'mercado', { contaId: 'k' })],
    {
      contas: [c('k', 'pluggy'), c('mao', 'manual'), c('vazio', 'pluggy')],
      faturas: [
        f('1', 'k', '2026-11-22', 7000, 7000, '2026-11-05'),
        f('2', 'k', '2026-12-22', 9000, 0, '2026-12-05'),
        f('3', 'mao', '2026-12-10', 4000, 0),
        f('4', 'mao', '2027-01-10', 3000, 0),
        f('5', 'mao', '2026-11-10', 1000, 1000),
      ],
    },
  );
  const r = n.resumoDasFaturas(e, HOJE),
    por = Object.fromEntries(r.cartoes.map((x) => [x.conta.id, x]));
  assert.deepEqual([r.fechado, r.emAberto, r.total], [9000 + 4000 + 3000, 2000, 18000]);
  assert.deepEqual([por.k.total, por.mao.total, por.mao.vencida, por.vazio.semValor], [11000, 7000, true, true]);
  // A aberta do cartão conectado cai no mês seguinte ao da última fechada.
  assert.deepEqual(
    r.meses.map((m) => [m.mes, m.total, m.estimada]),
    [
      ['2027-01', 5000, true],
      ['2026-12', 13000, false],
      ['2026-11', 8000, false],
    ],
  );
  assert.match(
    n
      .avisos(e, HOJE, String, String)
      .map((a) => a.texto)
      .join('|'),
    /Fatura mao de 4000 venceu em 2026-12-10/,
  );
});
