import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparar, emLinhas, lerCsv, lerDocumento, lerLinhas, lerOfx } from '../public/js/documento.js';
import { despesasPorCategoria, paraCsv, preparar, resumirCompras, resumoDoMes } from '../public/js/nucleo.js';
import { composicaoDoMes, conferir, explicar, PERGUNTAS, procurar } from '../public/js/suporte.js';

const HOJE = '2026-12-20';
let seq = 0;
const conta = (id, tipo, mais = {}) => ({
  id,
  nome: id,
  tipo,
  origem: 'pluggy',
  moeda: 'BRL',
  ativa: 1,
  saldo: 0,
  ...mais,
});
const t = (contaId, data, valor, descricao, categoriaAuto = 'compras', mais = {}) => ({
  id: `t${++seq}`,
  contaId,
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
const com = (transacoes, mais = {}) =>
  preparar({
    contas: [
      conta('banco', 'BANK'),
      conta('banco2', 'BANK'),
      conta('visa', 'CREDIT'),
      conta('carteira', 'BANK', { origem: 'manual' }),
    ],
    faturas: [],
    fixas: [],
    regras: [],
    categorias: [],
    conexoes: [],
    conferidos: [],
    ...mais,
    transacoes,
  });
const tipos = (e) => conferir(e, HOJE).map((g) => [g.tipo, g.casos.length]);

test('explica o par do pagamento de fatura', () => {
  const e = com([
    t('banco', '2026-12-01', -321450, 'PAGAMENTO CARTAO CREDITO', 'pagamento-cartao', { pareada: 1 }),
    t('visa', '2026-12-01', 321450, 'PAGAMENTO DE FATURA', 'pagamento-cartao', { pareada: 1, status: 'PENDING' }),
    t('visa', '2026-11-20', -321450, 'Loja'),
  ]);
  const [sai, entra, compra] = ['banco', 'visa', 'visa'].map((c, i) =>
    e.lancamentos.find((l) => l.contaId === c && (i !== 2 || l.valor < 0) && (i !== 1 || l.valor > 0)),
  );
  for (const [l, conta, frase] of [
    [sai, true, /Conta no "Saiu" de dezembro de 2026: é o pagamento da fatura/],
    [entra, false, /Fora das somas: é o cartão recebendo/],
  ]) {
    const x = explicar(l, e, HOJE);
    assert.equal(x.conta, conta);
    assert.match(x.frase, frase);
    assert.match(x.detalhes.join(' '), /O outro lado é/);
  }
  assert.match(explicar(entra, e, HOJE).detalhes.join(' '), /ainda não confirmou/);
  assert.match(
    explicar(compra, e, HOJE).frase,
    /conta nos gastos de novembro de 2026, em Compras. No "Saiu", entra quando a fatura é paga/,
  );
  assert.equal(explicar(compra, e, HOJE).conta, false);
  assert.deepEqual(tipos(e), []);
  const c = composicaoDoMes(e, '2026-12', HOJE);
  assert.deepEqual([c.saiu, c.conta, c.faturas, c.cartao], [321450, 0, 321450, 0]);
  const nov = composicaoDoMes(e, '2026-11', HOJE);
  assert.deepEqual([nov.saiu, nov.cartao], [0, 321450]);
});
test('Saiu segue a conta, categorias seguem a compra, e o resultado pelas compras mostra o mês no vermelho', () => {
  // Aluguel pela conta e mercado no cartão em novembro; a fatura é paga em dezembro.
  const e = com([
    t('banco', '2026-11-05', 200000, 'Salário', 'salario'),
    t('banco', '2026-11-05', -150000, 'Aluguel', 'moradia'),
    t('visa', '2026-11-20', -80000, 'Mercado X', 'mercado'),
    t('banco', '2026-12-10', -80000, 'PAGTO CARTAO', 'pagamento-cartao', { pareada: 1 }),
    t('visa', '2026-12-10', 80000, 'Pagamento recebido', 'pagamento-cartao', { pareada: 1 }),
  ]);
  const nov = resumoDoMes(e.lancamentos, '2026-11', HOJE),
    dez = resumoDoMes(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual(
    [nov.entrou, nov.saiu, nov.resultado, nov.cartao, nov.faturas, nov.porCompra],
    [200000, 150000, 50000, 80000, 0, -30000],
  );
  assert.deepEqual(
    [dez.entrou, dez.saiu, dez.resultado, dez.cartao, dez.faturas, dez.porCompra],
    [0, 80000, -80000, 0, 80000, 0],
  );
  assert.deepEqual(
    despesasPorCategoria(e.lancamentos, '2026-11', HOJE).map((x) => [x.categoria.id, x.total]),
    [
      ['moradia', 150000],
      ['mercado', 80000],
    ],
  );
  assert.deepEqual(despesasPorCategoria(e.lancamentos, '2026-12', HOJE), []);
  assert.equal(nov.resultado + dez.resultado, nov.porCompra + dez.porCompra); // com a fatura paga, as duas medidas chegam ao mesmo lugar
  assert.deepEqual(
    paraCsv(e.lancamentos)
      .split('\r\n')
      .map((x) => x.split(';').at(-1))
      .sort(),
    ['Compra no cartão', 'Entrou', 'Fora das somas', 'Saiu', 'Saiu', 'Soma em'],
  );
});
test('estorno, crédito, ignorado, dólar, previsto e carteira: cada um na soma certa', () => {
  const e = com([
    t('visa', '2026-12-02', -10000, 'Loja'),
    t('visa', '2026-12-03', 4000, 'Estorno', 'mercado'),
    t('visa', '2026-12-04', 500, 'Cashback', 'outras-receitas'),
    t('visa', '2026-12-05', -7000, 'Dobro', 'compras', { ignorada: 1 }),
    t('visa', '2026-12-05', -9000, 'Hotel', 'viagem', { moeda: 'USD' }),
    t('visa', '2026-12-28', -3000, 'Loja 2/3', 'compras', { parcela: 2, parcelas: 3 }),
    t('carteira', '2026-12-06', -2000, 'Feira', 'mercado', { origem: 'manual' }),
    t('banco', '2026-12-07', -60000, 'BOLETO', 'cartao-externo'),
    t('banco', '2026-12-08', -5000, 'Pix', 'entre-contas'),
    t('banco', '2026-12-29', -1000, 'Luz', 'moradia'),
  ]);
  const r = resumoDoMes(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual([r.entrou, r.saiu, r.faturas, r.cartao, r.porCompra], [0, 62000, 0, 5500, -67500]);
  assert.deepEqual([r.previsto.saiu, r.previsto.cartao], [1000, 3000]);
  assert.equal(r.porCompra, resumirCompras(e.lancamentos.filter((l) => l.data <= HOJE)).resultado);
  for (const [d, f] of [
    ['Estorno', /Reduz os gastos.*fatura menor/],
    ['Cashback', /Não entra no "Entrou"/],
    ['Dobro', /Ignorar/],
    ['Hotel', /outra moeda/],
    ['Loja 2/3', /prevista para/],
    ['Feira', /Conta no "Saiu"/],
    ['BOLETO', /Conta no "Saiu"/],
    ['Pix', /mudou de uma conta/],
    ['Luz', /Previsto para/],
  ])
    assert.match(
      explicar(
        e.lancamentos.find((l) => l.descricao === d),
        e,
        HOJE,
      ).frase,
      f,
      d,
    );
});
test('conferência acha o que conta em dobro e não acusa o que é normal', () => {
  const pix = t('banco', '2026-12-08', -123456, 'PIX ENVIADO', 'transferencias'),
    faturas = [
      { id: 'f', contaId: 'visa', vencimento: '2026-12-10', fechamento: '2026-12-01', total: 123456, pago: 0 },
    ];
  assert.deepEqual(tipos(com([pix], { faturas })), [['fatura', 1]]);
  assert.deepEqual(tipos(com([t('banco', '2026-12-08', -5000, 'PAGTO CARTAO MASTER', 'transferencias')])), [
    ['fatura', 1],
  ]);
  assert.deepEqual(
    tipos(
      com([
        t('banco', '2026-12-08', -5000, 'PAGAMENTO CARTAO DEBITO PADARIA', 'alimentacao'),
        t('banco', '2026-12-09', -9000, 'Pagamento fatura Vivo', 'servicos'),
      ]),
    ),
    [],
  );
  assert.deepEqual(
    tipos(
      com([
        t('visa', '2026-12-08', -18000, 'POSTO 1'),
        t('visa', '2026-12-09', -18000, 'POSTO 1'),
        t('visa', '2026-12-12', -18000, 'POSTO 1'),
        t('visa', '2026-12-08', -450, 'METRO'),
        t('visa', '2026-12-08', -450, 'METRO'),
      ]),
    ),
    [['repetido', 1]],
  );
  // Duas parcelas da mesma compra não são cobrança repetida.
  assert.deepEqual(
    tipos(
      com([
        t('visa', '2026-12-08', -5000, 'LOJA 1/3', 'compras', { parcela: 1, parcelas: 3 }),
        t('visa', '2026-12-08', -5000, 'LOJA 2/3', 'compras', { parcela: 2, parcelas: 3 }),
      ]),
    ),
    [],
  );
  assert.deepEqual(
    tipos(
      com([
        t('carteira', '2026-12-08', -4200, 'Almoço', 'alimentacao', { origem: 'manual' }),
        t('visa', '2026-12-09', -4200, 'RESTAURANTE'),
      ]),
    ),
    [['manual', 1]],
  );
  assert.deepEqual(
    tipos(
      com([
        t('banco', '2026-12-08', -70000, 'PIX', 'transferencias'),
        t('banco2', '2026-12-08', 70000, 'PIX', 'transferencias'),
      ]),
    ),
    [['entre', 1]],
  );
  assert.deepEqual(
    tipos(
      com([t('visa', '2026-10-08', -100, 'x'), t('banco', '2026-12-08', -70000, 'PGTO CARTAO', 'pagamento-cartao')]),
    ),
    [['orfao', 1]],
  );
  assert.deepEqual(
    tipos(
      com([
        t('visa', '2026-10-08', -100, 'x'),
        t('banco', '2026-12-08', -70000, 'PGTO CARTAO', 'entre-contas'),
        t('banco', '2026-12-09', -8000, 'Pix para mim', 'entre-contas'),
      ]),
    ),
    [['fora', 1]],
  );
  const e = com([pix], { faturas }),
    [
      {
        casos: [{ chave }],
      },
    ] = conferir(e, HOJE);
  assert.deepEqual(conferir({ ...e, conferidos: [chave] }, HOJE), []);
});
test('perguntas: acha a resposta certa, o lançamento pelo valor e pelo nome', () => {
  const e = com([t('visa', '2026-12-08', -321450, 'UBER TRIP'), t('visa', '2026-12-09', -100, 'Padaria')]),
    primeira = (s) => procurar(s, e).respostas[0]?.p;
  for (const [s, r] of [
    ['fatura em dobro', /contada duas vezes/],
    ['fui cobrado 2x', /cobrado duas vezes/],
    ['por que está cinza?', /cinza/],
    ['estorno', /estorno/],
    ['pendente', /pendente/],
    ['não reconheço essa compra', /Não reconheço/],
    ['cartão que não conecta', /não está conectado/],
    ['parcelas', /parcelas/],
    ['falta uma compra', /Falta/],
    ['gastei mais do que ganhei?', /Gastei mais/],
    ['mês no vermelho', /Gastei mais/],
    ['por que o saiu é diferente', /"Saiu"/],
    ['ler extrato', /extrato de um banco/],
    ['ler fatura', /fatura de um cartão/],
    ['quanto vai sobrar no fim do mês', /sobrar/],
    ['conta fixa que já paguei', /conta fixa/],
    ['acima da média', /média/],
    ['esconder valores', /escondo/],
    ['face id', /Face ID/],
  ])
    assert.match(primeira(s) ?? '', r, s);
  assert.equal(procurar('o que é 3.214,50?', e).lancamentos[0].descricao, 'UBER TRIP');
  assert.equal(procurar('uber duas vezes', e).lancamentos.length, 1);
  assert.equal(procurar('fatura', e).lancamentos.length, 0);
  assert.deepEqual(procurar('xyzw', e), { respostas: [], lancamentos: [] });
  for (const q of PERGUNTAS) assert.ok(q.r(e, HOJE).filter(Boolean).length, q.p);
});

const resumo = (itens) =>
  itens.map((x) => [x.data, x.descricao, x.valor, x.parcela ? `${x.parcela}/${x.parcelas}` : '']);
test('fatura em PDF: duas colunas, parcelas, dólar, totais e virada de ano', () => {
  const linhas = [
    'Vencimento 10/01/2027\tTotal da fatura R$ 1.234,56',
    'Data\tDescrição\tValor',
    '28/11\tMERCADO LUME\t150,00\t02/12\tFARMACIA SOL\t35,90',
    '12/08\tLOJA X 05/10\t99,90',
    '05/12\tAMAZON US\t10,00\t55,30',
    '10/12\tPAGAMENTO EFETUADO\t-1.000,00',
    '15 DEZ\t99 TAXI\tR$ 23,40',
    'Total de compras\t363,50',
    'Próximas faturas',
    '12/08\tLOJA X 06/10\t99,90',
    '3 18/12\tCINEMA\t40,00',
    'Limite de crédito\t10.000,00',
    'Juros 12,50% ao mês',
  ];
  const itens = lerLinhas(linhas, { cartao: true, hoje: HOJE });
  assert.deepEqual(resumo(itens), [
    ['2026-11-28', 'MERCADO LUME', 15000, ''],
    ['2026-12-02', 'FARMACIA SOL', 3590, ''],
    ['2026-08-12', 'LOJA X 05/10', 9990, '5/10'],
    ['2026-12-05', 'AMAZON US', 1000, ''],
    ['2026-12-10', 'PAGAMENTO EFETUADO', -100000, ''],
    ['2026-12-15', '99 TAXI', 2340, ''],
    ['2026-12-18', 'CINEMA', 4000, ''],
  ]);
  const e = com(
    [
      t('visa', '2026-11-28', -15000, 'Mercado Lume'),
      t('visa', '2026-12-03', -3590, 'Farmacia'),
      t('visa', '2026-12-12', -9990, 'Loja X 5/10', 'compras', { parcela: 5, parcelas: 10, dataCompra: '2026-08-12' }),
      t('visa', '2026-12-05', -5530, 'Amazon'),
      t('visa', '2026-12-15', -2340, '99 Taxi'),
      t('visa', '2026-12-15', -2340, '99 Taxi'),
      t('visa', '2026-12-18', -4000, 'Cinema'),
      t('visa', '2026-12-10', 100000, 'Pagamento recebido', 'pagamento-cartao'),
    ],
    { faturas: [{ id: 'f', contaId: 'visa', vencimento: '2027-01-10', fechamento: null, total: 40350, pago: 0 }] },
  );
  const r = comparar({ itens, formato: 'pdf' }, 'visa', e, HOJE);
  assert.deepEqual(
    [r.pares.length, r.soNoArquivo.length, r.soNoApp.map((x) => [x.l.descricao, x.repete]), r.estranho],
    [7, 0, [['99 Taxi', true]], false],
  );
  assert.equal(r.total, 15000 + 3590 + 9990 + 5530 + 2340 + 4000);
  assert.equal(r.fatura.id, 'f');
});
test('extrato em PDF: data só no primeiro do dia, saldo ao lado, sinal no fim e descrição quebrada', () => {
  const linhas = [
    'Período: 01/12/2026 a 15/12/2026',
    '01/12\tSALDO ANTERIOR\t\t1.000,00',
    '01/12\tPIX ENVIADO JOAO\t100,00-\t900,00',
    'TARIFA MENSAL\t12,30-\t887,70',
    '05/12\tSALARIO\t5.000,00\t5.887,70',
    '08/12 PAGAMENTO CARTAO CREDITO',
    'CARTAO VISA\t543,20-\t5.344,50',
    'SALDO EM 15/12\t5.344,50',
  ];
  const itens = lerLinhas(linhas, { cartao: false, hoje: HOJE });
  assert.deepEqual(resumo(itens), [
    ['2026-12-01', 'PIX ENVIADO JOAO', -10000, ''],
    ['2026-12-01', 'TARIFA MENSAL', -1230, ''],
    ['2026-12-05', 'SALARIO', 500000, ''],
    ['2026-12-08', 'PAGAMENTO CARTAO CREDITO CARTAO VISA', -54320, ''],
  ]);
  const e = com([
    t('banco', '2026-12-01', -10000, 'Pix enviado'),
    t('banco', '2026-12-05', 500000, 'Salário', 'salario'),
    t('banco', '2026-12-08', -54320, 'Pagamento', 'pagamento-cartao'),
    t('banco', '2026-12-07', -777, 'Só no app'),
  ]);
  const r = comparar({ itens, formato: 'pdf' }, 'banco', e, HOJE);
  assert.deepEqual(
    [r.pares.length, r.soNoArquivo.map((x) => [x.descricao, x.valor]), r.soNoApp.map((x) => x.l.descricao)],
    [3, [['TARIFA MENSAL', -1230]], ['Só no app']],
  );
});
test('OFX e CSV', async () => {
  const ofx =
    'OFXHEADER:100\n<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201120000[-3:BRT]<TRNAMT>-100.50<MEMO>Pix &amp; cia</STMTTRN><STMTTRN><DTPOSTED>20261202<TRNAMT>200<NAME>Fulano<MEMO>Recebido</MEMO></STMTTRN></BANKTRANLIST></OFX>';
  assert.deepEqual(resumo(lerOfx(ofx)), [
    ['2026-12-01', 'Pix & cia', -10050, ''],
    ['2026-12-02', 'Fulano Recebido', 20000, ''],
  ]);
  assert.deepEqual(
    resumo(
      lerCsv('date,title,amount\n2026-12-01,"Loja, a boa - Parcela 2/3",30.10\n2026-12-02,Pagamento recebido,-500', {
        hoje: HOJE,
      }),
    ),
    [
      ['2026-12-01', 'Loja, a boa - Parcela 2/3', 3010, '2/3'],
      ['2026-12-02', 'Pagamento recebido', -50000, ''],
    ],
  );
  assert.deepEqual(
    resumo(
      lerCsv(
        'Conta;123\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n01/12/2026;Pix enviado;Joao;-1.100,00;5,00\n02/12/2026;Saldo do dia;;5,00;5,00',
        { hoje: HOJE },
      ),
    ),
    [['2026-12-01', 'Pix enviado Joao', -110000, '']],
  );
  assert.deepEqual(
    resumo(lerCsv('Data;Descrição;Crédito (R$);Débito (R$)\n01/12/2026;A;;10,00\n02/12/2026;B;20,00;', { hoje: HOJE })),
    [
      ['2026-12-01', 'A', -1000, ''],
      ['2026-12-02', 'B', 2000, ''],
    ],
  );
  assert.deepEqual(
    resumo(
      lerCsv('Data de Compra;Descrição;Parcela;Valor (em US$);Valor (em R$)\n01/12/2026;Curso;3/12;0;45,00', {
        hoje: HOJE,
      }),
    ),
    [['2026-12-01', 'Curso', 4500, '3/12']],
  );
  const ler = (nome, corpo) => lerDocumento(new File([corpo], nome), { cartao: false, hoje: HOJE });
  assert.equal((await ler('a.ofx', ofx)).formato, 'ofx');
  await assert.rejects(ler('a.xlsx', 'PK\x03\x04xxxx'), /planilha está danificada/);
  await assert.rejects(ler('a.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])), /formato antigo do Excel/);
  await assert.rejects(ler('a.txt', 'nada aqui'), /Não reconheci/);
  await assert.rejects(ler('a.csv', ''), /Escolha o arquivo/);
  assert.match(
    (
      await ler(
        'a.csv',
        new Uint8Array([
          ...new TextEncoder().encode('Data;Descri'),
          0xe7,
          0xe3,
          ...new TextEncoder().encode('o;Valor\n01/12/2026;P'),
          0xe3,
          ...new TextEncoder().encode('o;-5,00'),
        ]),
      )
    ).itens[0].descricao,
    /Pão/,
  );
});
test('comparação na conta errada é avisada, e o que é anterior aos dados do app não vira falta', () => {
  const e = com([t('banco', '2026-12-01', -10000, 'A')]),
    item = (data, valor) => ({ data, valor, descricao: 'x', marcado: true, outros: [], parcela: null, parcelas: null });
  const r = comparar(
    {
      itens: [item('2025-01-01', -1), item('2026-12-05', -2), item('2026-12-06', -3), item('2026-12-07', -4)],
      formato: 'ofx',
    },
    'banco',
    e,
    HOJE,
  );
  assert.deepEqual([r.estranho, r.antigos, r.soNoArquivo.length], [true, 1, 3]);
  const k = com([t('visa', '2026-12-08', 54320, 'Pagamento', 'pagamento-cartao'), t('visa', '2026-12-01', -5, 'x')]),
    pagou = { ...item('2026-12-08', -54320), descricao: 'PAGAMENTO CARTAO' };
  assert.equal(
    comparar({ itens: [pagou, item('2026-12-05', 500000)], formato: 'ofx' }, 'visa', k, HOJE).estranho,
    true,
  );
});
test('pedaços do PDF viram linhas, com tabulação entre colunas', () => {
  const p = (str, x, y, width) => ({ str, width, transform: [9, 0, 0, 9, x, y] });
  assert.deepEqual(
    emLinhas([
      p('150,00', 200, 700.4, 30),
      p('28/11', 20, 700, 22),
      p('MERCADO', 60, 700, 45),
      p('LUME', 107.5, 700, 20),
      p('Total', 20, 680, 20),
    ]),
    ['28/11\tMERCADO LUME\t150,00', 'Total'],
  );
});
test('compra que o banco chama de pagamento de fatura continua sendo gasto', () => {
  // Valor que aumenta a fatura é compra. Só o que diminui, ou diz ser pagamento, é pagamento.
  const e = com([
    t('visa', '2026-12-05', -25000, 'LOJA DE MOVEIS SUL', 'pagamento-cartao'),
    t('visa', '2026-12-06', -7000, 'PAGAMENTO DE FATURA', 'pagamento-cartao'),
    t('visa', '2026-12-07', 30000, 'PAGAMENTO RECEBIDO', 'pagamento-cartao'),
  ]);
  const [recebido, desfeito, compra] = e.lancamentos;
  assert.deepEqual([compra.categoria.id, compra.contabiliza, compra.compraNoCartao], ['outros', true, true]);
  assert.deepEqual([desfeito.categoria.id, recebido.categoria.id], ['pagamento-cartao', 'pagamento-cartao']);
  assert.deepEqual(
    despesasPorCategoria(e.lancamentos, '2026-12', HOJE).map((x) => [x.categoria.id, x.total]),
    [['outros', 25000]],
  );
  assert.match(
    explicar(compra, e, HOJE).detalhes.join(' '),
    /O banco classificou como pagamento de fatura. Mas ele aumenta a fatura/,
  );
  const escolhida = com([
    t('visa', '2026-12-05', -25000, 'LOJA', 'pagamento-cartao', { categoriaUsuario: 'pagamento-cartao' }),
  ]).lancamentos[0];
  assert.equal(escolhida.categoria.id, 'pagamento-cartao'); // a sua escolha vale mais
});
