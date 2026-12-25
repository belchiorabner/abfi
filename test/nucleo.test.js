import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CATEGORIAS, categoriaDaPluggy } from '../public/js/categorias.js';
import * as n from '../public/js/nucleo.js';

const HOJE = '2026-12-20';
const base = { contas: [{ id: 'b', nome: 'Conta', tipo: 'BANK', moeda: 'BRL', ativa: 1, saldo: 100000 }], transacoes: [], regras: [], categorias: [], faturas: [], investimentos: [], orcamentos: [], conexoes: [] };
let seq = 0;
const t = (data, valor, categoriaAuto, mais = {}) => ({ id: `t${++seq}`, contaId: 'b', data, valor, categoriaAuto, descricao: 'x', moeda: 'BRL', ignorada: 0, pareada: 0, categoriaUsuario: null, ...mais });
const com = (transacoes, mais = {}) => n.preparar({ ...base, ...mais, transacoes });

test('lerValor entende o formato brasileiro e recusa o que não é valor', () => {
  for (const [s, v] of [['1.234,56', 123456], ['R$ 1.234', 123400], ['1234.56', 123456], ['1,15', 115], ['0,1', 10], ['12', 1200], ['-3,50', -350], ['1.234.567,89', 123456789]]) assert.equal(n.lerValor(s), v, s);
  for (const s of ['', 'abc', '1,234', '1,2,3', '12.34,5', '1.23.4', null]) assert.equal(n.lerValor(s), null, String(s));
});
test('datas: meses, fim de mês e ano bissexto', () => {
  assert.equal(n.somarMeses('2026-12', 1), '2027-01');
  assert.equal(n.somarMeses('2026-01', -1), '2025-12');
  assert.equal(n.somarMeses('2026-06', -18), '2024-12');
  assert.equal(n.somarMesesData('2027-01-31', 1), '2027-02-28');
  assert.equal(n.somarMesesData('2028-01-31', 1), '2028-02-29');
  assert.equal(n.diasEntre('2026-12-30', '2027-01-02'), 3);
  assert.equal(n.somarDias('2026-03-01', -1), '2026-02-28');
  assert.ok(!n.dataValida('2026-02-30')); assert.ok(n.dataValida('2028-02-29')); assert.ok(!n.dataValida('oi'));
});
test('parcelamento fecha no centavo e a repetição mantém o dia', () => {
  const p = n.gerarSerie({ data: '2026-01-31', valor: -10000, descricao: 'TV' }, 'parcelar', 3);
  assert.deepEqual(p.map((x) => x.valor), [-3334, -3333, -3333]);
  assert.deepEqual(p.map((x) => x.data), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.equal(n.gerarSerie({ data: '2026-01-10', valor: -500, descricao: 'a' }, 'repetir', 4).reduce((s, x) => s + x.valor, 0), -2000);
});
test('resumo: neutros, ignorados, outra moeda e futuros ficam fora; estorno abate a despesa', () => {
  const e = com([
    t('2026-12-01', 500000, 'salario'), t('2026-12-02', -30000, 'mercado'), t('2026-12-03', 5000, 'mercado'),
    t('2026-12-04', -100000, 'aplicacoes'), t('2026-12-05', -20000, 'pagamento-cartao'), t('2026-12-06', -7000, 'lazer', { ignorada: 1 }),
    t('2026-12-07', -9000, 'viagem', { moeda: 'USD' }), t('2026-12-08', -4000, 'transferencias'), t('2026-12-09', 6000, 'transferencias'),
    t('2026-12-28', -80000, 'moradia'), t('2026-11-30', -1, 'lazer'),
  ]);
  const r = n.resumoDoMes(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual([r.entrou, r.saiu, r.resultado], [506000, 29000, 477000]);
  assert.equal(r.previsto.saiu, 80000);
  assert.equal(r.resultado, e.lancamentos.filter((l) => l.contabiliza && l.data.startsWith('2026-12') && l.data <= HOJE).reduce((s, l) => s + l.valor, 0));
  assert.deepEqual(n.despesasPorCategoria(e.lancamentos, '2026-12', HOJE).map((x) => [x.categoria.id, x.total]), [['mercado', 25000], ['transferencias', 4000]]);
});
test('categoria: escolha sua vence a regra, a regra vence a automática', () => {
  const regras = [{ id: 'r', texto: 'Padaria São João', categoriaId: 'alimentacao' }];
  const e = com([t('2026-12-01', -1, 'mercado', { descricao: 'COMPRA PADARIA SAO JOAO 12' }), t('2026-12-01', -1, 'mercado', { descricao: 'padaria são joão', categoriaUsuario: 'lazer' }), t('2026-12-01', -1, 'mercado')], { regras });
  assert.deepEqual(e.lancamentos.map((l) => l.categoria.id).sort(), ['alimentacao', 'lazer', 'mercado']);
});
test('patrimônio soma contas e investimentos, desconta cartões e separa outra moeda', () => {
  const p = n.patrimonio([{ tipo: 'BANK', saldo: 1000, ativa: 1, moeda: 'BRL' }, { tipo: 'CREDIT', saldo: 300, ativa: 1, moeda: 'BRL' }, { tipo: 'BANK', saldo: 999, ativa: 0, moeda: 'BRL' }, { tipo: 'BANK', saldo: 50, ativa: 1, moeda: 'USD' }], [{ saldo: 5000, moeda: 'BRL' }]);
  assert.deepEqual([p.total, p.foraDaSoma], [5700, 1]);
});
test('bens entram no patrimônio só pela parte já paga, e uma dívida maior que o valor diminui o total', () => {
  const conta = [{ tipo: 'BANK', saldo: 1000, ativa: 1, moeda: 'BRL' }];
  const p = n.patrimonio(conta, [], [{ valor: 50000000, divida: 20000000 }, { valor: 7000000, divida: 0 }]); assert.deepEqual([p.bens, p.total], [37000000, 37001000]);
  assert.equal(n.patrimonio(conta, [], [{ valor: 5000, divida: 8000 }]).total, -2000); assert.equal(n.patrimonio(conta, []).total, 1000);
});
test('orçamento e metas', () => {
  const e = com([t('2026-12-02', -30000, 'mercado')], { orcamentos: [{ categoriaId: 'mercado', limite: 25000 }, { categoriaId: 'lazer', limite: 10000 }] });
  const o = n.acompanharOrcamentos(e, '2026-12', HOJE);
  assert.deepEqual(o.map((x) => [x.categoria.id, x.estourou, x.restante]), [['mercado', true, -5000], ['lazer', false, 10000]]);
  assert.equal(n.acompanharMeta({ alvo: 120000, guardado: 0, prazo: '2027-12-01' }, HOJE).porMes, 10000);
  assert.ok(n.acompanharMeta({ alvo: 100, guardado: 0, prazo: '2026-01-01' }, HOJE).atrasada);
});
test('cartão: fatura em aberto só conta depois do fechamento; parcelas restantes', () => {
  const cartao = { id: 'k', nome: 'Cartão', tipo: 'CREDIT', moeda: 'BRL', ativa: 1, saldo: 0 };
  const k = { contaId: 'k' };
  const e = com([t('2026-12-01', -1000, 'mercado', k), t('2026-12-10', -2000, 'mercado', k), t('2026-12-11', 500, 'mercado', k), t('2026-12-12', 9000, 'pagamento-cartao', k), t('2027-01-10', -700, 'mercado', k),
    t('2026-11-15', -5000, 'compras', { ...k, descricao: 'Loja 2/10', parcela: 2, parcelas: 10 }), t('2026-12-15', -5000, 'compras', { ...k, descricao: 'Loja 3/10', parcela: 3, parcelas: 10 })],
  { contas: [cartao], faturas: [{ id: 'f', contaId: 'k', fechamento: '2026-12-05', vencimento: '2026-12-22', total: 9000, pago: 0 }] });
  const r = n.resumoDoCartao(cartao, e, HOJE);
  assert.equal(r.emAberto, 2000 - 500 + 5000);
  assert.deepEqual(r.parcelamentos.map((p) => [p.nome, p.faltam, p.restante, p.termina]), [['Loja', 7, 35000, '2027-07']]);
  assert.match(n.avisos(e, HOJE, String, String)[0].texto, /vence em 2 dias/);
  assert.equal(n.resumoDoCartao(cartao, { ...e, faturas: [] }, HOJE).emAberto, null);
});
test('alocação soma 100% e as taxas saem legíveis', () => {
  const a = n.alocacao([{ tipo: 'FIXED_INCOME', subtipo: 'CDB', saldo: 300, moeda: 'BRL' }, { tipo: 'FIXED_INCOME', subtipo: 'LCI', saldo: 100, moeda: 'BRL' }, { tipo: 'EQUITY', subtipo: 'STOCK', saldo: 600, moeda: 'BRL' }]);
  assert.deepEqual(a.map((x) => [x.classe, x.fracao]), [['Ações', 0.6], ['Renda fixa bancária', 0.4]]);
  assert.equal(n.descreverTaxa({ indexador: 'CDI', taxa: 110 }), '110% CDI');
  assert.equal(n.descreverTaxa({ indexador: 'IPCA', taxa: 100, taxaFixa: 6.15 }), 'IPCA + 6,15%');
  assert.equal(n.descreverTaxa({ taxaFixa: 12.5 }), '12,5% a.a.');
});
test('toda categoria da Pluggy cai numa categoria que existe', () => {
  const ids = new Set(CATEGORIAS.map((c) => c.id));
  for (const [id, esperado] of [['01010000', 'salario'], ['05100000', 'pagamento-cartao'], ['05090004', 'transferencias'], ['04020000', 'entre-contas'], ['03060000', 'rendimentos'], ['03020000', 'aplicacoes'], ['07020002', 'educacao'], ['07010002', 'servicos'], ['19050001', 'transporte'], ['200300000', 'seguros'], ['17020002', 'moradia'], [null, 'outros'], ['88000000', 'outros']]) {
    assert.equal(categoriaDaPluggy(id), esperado, String(id)); assert.ok(ids.has(esperado));
  }
});
