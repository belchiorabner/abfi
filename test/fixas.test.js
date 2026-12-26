// Contas fixas, previsão do fim do mês e a média das categorias.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acompanharFixas, fixasParaAvisar, preverFimDoMes, sugerirFixas, vencimentoEm } from '../public/js/fixas.js';
import { fimDoMes, mediaPorCategoria, preparar } from '../public/js/nucleo.js';

const HOJE = '2026-12-20';
let seq = 0;
const t = (data, valor, descricao, categoriaAuto = 'moradia', mais = {}) => ({
  id: `t${++seq}`,
  contaId: 'banco',
  origem: 'pluggy',
  data,
  valor,
  descricao,
  categoriaAuto,
  moeda: 'BRL',
  status: 'POSTED',
  ignorada: 0,
  pareada: 0,
  categoriaUsuario: null,
  descricaoUsuario: null,
  ...mais,
});
const fixa = (nome, valor, dia, mais = {}) => ({
  id: nome,
  nome,
  valor,
  dia,
  texto: null,
  noCartao: 0,
  criadaEm: '2026-01-01',
  meses: {},
  ...mais,
});
const conta = (id, tipo, saldo) => ({ id, nome: id, tipo, saldo, moeda: 'BRL', ativa: 1, origem: 'pluggy' });
const com = (transacoes, fixas = [], mais = {}) =>
  preparar({
    contas: [conta('banco', 'BANK', 500000), conta('visa', 'CREDIT', 0)],
    regras: [],
    categorias: [],
    faturas: [],
    investimentos: [],
    orcamentos: [],
    conexoes: [],
    historico: [],
    transacoes,
    fixas,
    ...mais,
  });
const situacoes = (e, mes = '2026-12') => acompanharFixas(e, mes, HOJE).map((x) => [x.fixa.nome, x.situacao]);

test('vencimento no dia 31 cai no fim dos meses curtos', () => {
  assert.equal(fimDoMes('2028-02'), '2028-02-29');
  assert.equal(vencimentoEm('2027-02', 31), '2027-02-28');
  assert.equal(vencimentoEm('2026-12', 5), '2026-12-05');
});
test('acha o pagamento pelo texto, ou pelo mesmo valor perto do vencimento, e nunca usa um lançamento duas vezes', () => {
  const e = com(
    [
      t('2026-12-04', -198217, 'PIX ENVIADO IMOBILIARIA LUA'),
      t('2026-12-11', -20350, 'ENERGIA ELETRICA S.A.'),
      t('2026-12-10', -20000, 'POSTO LUZIANIA', 'transporte'),
      t('2026-12-06', 500000, 'SALARIO', 'salario'),
    ],
    [
      fixa('Aluguel', -190000, 5, { texto: 'Imobiliária Lua' }),
      fixa('Luz', -18000, 9, { texto: 'energia elétrica' }),
      fixa('Academia', -20000, 10),
      fixa('Clube', -20000, 10),
      fixa('Salário', 500000, 5),
      fixa('Internet', -9990, 28),
      fixa('Água', -7000, 12),
    ],
  );
  assert.deepEqual(situacoes(e), [
    ['Aluguel', 'feita'],
    ['Salário', 'feita'],
    ['Luz', 'feita'],
    ['Academia', 'feita'],
    ['Clube', 'atrasada'],
    ['Água', 'atrasada'],
    ['Internet', 'prevista'],
  ]);
  // Vale o valor que saiu de verdade.
  assert.equal(acompanharFixas(e, '2026-12', HOJE)[0].valor, -198217);
  assert.deepEqual(
    fixasParaAvisar(e, HOJE).map((x) => x.fixa.nome),
    ['Clube', 'Água'],
  );
  assert.deepEqual(fixasParaAvisar(com([], [fixa('Internet', -9990, 23)]), HOJE).length, 1);
  assert.deepEqual(fixasParaAvisar(com([], [fixa('Internet', -9990, 24)]), HOJE).length, 0);
});
test('nome curto não casa com pedaço de outra palavra, e o texto informado vale mais que o valor', () => {
  const e = com([t('2026-12-09', -18000, 'HOTEL LUZIANIA')], [fixa('Luz', -18100, 9)]);
  assert.deepEqual(situacoes(e), [['Luz', 'atrasada']]);
  const outro = com([t('2026-12-09', -18000, 'QUALQUER')], [fixa('Luz', -18000, 9, { texto: 'energia' })]);
  assert.deepEqual(situacoes(outro), [['Luz', 'atrasada']]);
});
test('pagamento feito perto da virada vale para o vencimento mais próximo', () => {
  const e = com(
    [t('2026-11-30', -150000, 'ALUGUEL'), t('2026-11-01', -150000, 'ALUGUEL')],
    [fixa('Aluguel', -150000, 1)],
  );
  assert.deepEqual(situacoes(e, '2026-11'), [['Aluguel', 'feita']]);
  assert.deepEqual(situacoes(e, '2026-12'), [['Aluguel', 'feita']]);
});
test('o que você marca vale mais, e o que venceu antes do cadastro não é cobrado', () => {
  const e = com(
    [t('2026-12-05', -150000, 'ALUGUEL')],
    [
      fixa('Aluguel', -150000, 5, { meses: { '2026-12': 'aberta' } }),
      fixa('Diarista', -20000, 8, { meses: { '2026-12': 'paga' } }),
      fixa('Clube', -9000, 10, { criadaEm: '2026-12-15' }),
    ],
  );
  assert.deepEqual(situacoes(e), [
    ['Aluguel', 'atrasada'],
    ['Diarista', 'feita'],
    ['Clube', 'anterior'],
  ]);
});
test('previsão: saldo, o que falta entrar e sair e as faturas do mês, sem contar nada duas vezes', () => {
  const e = com(
    [
      t('2026-12-02', -150000, 'ALUGUEL'),
      t('2026-12-28', -30000, 'Dentista', 'saude', { origem: 'manual' }),
      t('2026-12-29', -9990, 'Internet', 'servicos', { origem: 'manual' }),
      t('2027-01-03', -70000, 'Janeiro', 'saude', { origem: 'manual' }),
    ],
    [
      fixa('Aluguel', -150000, 2),
      fixa('Internet', -9990, 28),
      fixa('Diarista', -20000, 24),
      fixa('Streaming', -4990, 25, { noCartao: 1 }),
      fixa('Bônus', 80000, 22),
      // Entrada atrasada há mais de cinco dias já pode estar no saldo: não promete dinheiro.
      fixa('Aluguel recebido', 120000, 10),
    ],
  );
  assert.deepEqual(preverFimDoMes(e, HOJE), {
    fim: '2026-12-31',
    saldo: 500000,
    entradas: 80000,
    saidas: 30000 + 9990 + 20000,
    faturas: 0,
    estimada: false,
    sobra: 520010,
  });
});
test('sugere o que se repete todo mês, e não o que já está cadastrado', () => {
  const meses = ['2026-08', '2026-09', '2026-10', '2026-11'],
    lista = meses
      .flatMap((m, i) => [
        t(`${m}-05`, -180000 - i, `IMOBILIARIA LUA ${m.slice(5)}/26`),
        t(`${m}-1${i}`, -10000, 'CLUBE SOL', 'lazer'),
        t(`${m}-03`, -5000, 'PADARIA', 'alimentacao'),
        t(`${m}-13`, -5200, 'PADARIA', 'alimentacao'),
        t(`${m}-20`, -90000, 'PAGAMENTO DE FATURA', 'pagamento-cartao'),
        t(`${m}-08`, -4990, 'STREAMING', 'digital', { contaId: 'visa' }),
      ])
      .reverse();
  const nomes = (fixas) => sugerirFixas(com(lista, fixas), HOJE).map((s) => [s.nome, s.dia, s.noCartao]);
  assert.deepEqual(nomes([]), [
    ['IMOBILIARIA LUA', 5, 0],
    ['CLUBE SOL', 12, 0],
    ['STREAMING', 8, 1],
  ]);
  assert.deepEqual(
    nomes([fixa('Aluguel', -180000, 5, { texto: 'imobiliaria lua' })]).map(([nome]) => nome),
    ['CLUBE SOL', 'STREAMING'],
  );
});
test('média: mês atual compara só até o mesmo dia; o primeiro mês, que pode estar pela metade, fica fora', () => {
  const e = com([
    t('2026-12-10', -50000, 'a'),
    t('2026-11-10', -30000, 'b'),
    t('2026-11-25', -90000, 'c'),
    t('2026-10-20', -10000, 'd'),
    t('2026-09-15', -99900, 'primeiro'),
  ]);
  const atual = mediaPorCategoria(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual([atual.meses, atual.ateDia, atual.de('moradia'), atual.de('lazer')], [2, 20, 20000, 0]);
  const cheio = mediaPorCategoria(e.lancamentos, '2026-12', '2026-12-31');
  assert.deepEqual([cheio.ateDia, cheio.de('moradia')], [null, 65000]);
  assert.equal(mediaPorCategoria(e.lancamentos, '2026-11', HOJE), null, 'só um mês completo antes');
  assert.equal(mediaPorCategoria(e.lancamentos, '2027-01', HOJE), null, 'mês que não começou');
});
