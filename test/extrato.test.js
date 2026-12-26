// Leitura do extrato de uma conta que não conecta: sinal, saldo, categoria, o que já está no app e a gravação.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lerLinhas } from '../public/js/documento.js';
import {
  diferencaDoSaldo,
  interpretarExtrato,
  lerExtratoDe,
  outraConta,
  prepararExtrato,
} from '../public/js/extrato.js';
import { criarApi } from '../public/js/motor/api.js';
import { criarBanco, iniciar } from '../public/js/motor/banco.js';
import { abrirMotor } from '../public/js/motor/sqlite.js';
import { preparar } from '../public/js/nucleo.js';
import { explicar } from '../public/js/suporte.js';
import { abrirBanco } from '../server/banco.js';

const HOJE = '2026-12-20';
/** Linhas como o leitor de PDF entrega: a tabulação separa as colunas. */
const doPdf = (texto) => {
  const linhas = texto.split('\n');
  return interpretarExtrato({ linhas, formato: 'pdf', itens: lerLinhas(linhas, { cartao: false, hoje: HOJE }) });
};
const doArquivo = (nome, texto) =>
  lerExtratoDe(new File([texto], nome, { type: 'text/plain' }), { hoje: HOJE, senha: '' });
const curto = (r) => r.itens.map((x) => [x.data.slice(5), x.valor, x.descricao]);
const fecha = (r) =>
  diferencaDoSaldo(
    r.itens.map((x) => x.valor),
    r.saldo,
  );

test('só o que saiu tem sinal: o resto entrou, e a soma fecha com o saldo', () => {
  const r = doPdf(`data\tlançamentos\tvalor (R$)\tsaldo (R$)
31/10/2026\tSALDO ANTERIOR\t1.000,00
03/11/2026\tPIX TRANSF FULANO 03/11\t-150,00
03/11/2026\tSALDO DO DIA\t850,00
05/11/2026\tEMPRESA X\t4.200,55
05/11/2026\tPAG BOLETO CONDOMINIO\t-780,10
30/11/2026\tSALDO DO DIA\t4.270,45`);
  assert.deepEqual(curto(r), [
    ['11-03', -15000, 'PIX TRANSF FULANO 03/11'],
    ['11-05', 420055, 'EMPRESA X'],
    ['11-05', -78010, 'PAG BOLETO CONDOMINIO'],
  ]);
  assert.deepEqual([r.de, r.ate, r.saldo.final, fecha(r)], ['2026-11-03', '2026-11-05', 427045, 0]);
});
test('sem sinal nenhum, o saldo ao lado diz o que entrou e o que saiu', () => {
  const r = doPdf(`Data\tHistórico\tDocto.\tCrédito (R$)\tDébito (R$)\tSaldo (R$)
31/10/2026\tSALDO ANTERIOR\t2.000,00
03/11/2026\tTRANSFERENCIA PIX REM: MARIA\t0912345\t300,00\t2.300,00
04/11/2026\tCOMPRA CARTAO DEB PADARIA\t0123456\t25,50\t2.274,50
CONTA DE LUZ\t0998877\t199,90\t2.074,60
12/11/2026\tDEPOSITO EM DINHEIRO\t0000001\t500,00\t2.574,60`);
  assert.deepEqual(
    r.itens.map((x) => [x.valor, x.duvida]),
    [
      [30000, false],
      [-2550, false],
      [-19990, false],
      [50000, false],
    ],
  );
  assert.deepEqual([r.saldo.inicial, r.saldo.final, fecha(r)], [200000, 257460, 0]);
});
test('letra ou menos depois do valor, documento em branco e código na frente do saldo', () => {
  const bb = doPdf(`Dt. balancete\tHistórico\tValor R$\tSaldo
30/10/2026\t000 Saldo Anterior\t100,00 C
03/11/2026\t976 TED-Crédito em Conta\t2.500,00 C\t2.600,00 C
04/11/2026\t470 Pix - Enviado\t1.000,00 D
04/11/2026\t109 Pagamento de Boleto\t199,99 D\t1.400,01 C
30/11/2026\t999 S A L D O\t1.400,01 C`);
  assert.deepEqual(
    bb.itens.map((x) => x.valor),
    [250000, -100000, -19999],
  );
  assert.equal(fecha(bb), 0);
  const sant = doPdf(`Data\tDescrição\tNº Documento\tMovimentos (R$)\tSaldo (R$)
SALDO EM 31/10\t50,00
03/11/2026\tPIX RECEBIDO JOANA\t-\t500,00
04/11/2026\tCOMPRA CARTAO DEB MERCADO LUME\t333444\t120,00-
05/11/2026\tDEBITO AUT. TELEFONE\t-\t80,00-\t350,00
SALDO EM 30/11\t350,00`);
  assert.deepEqual(
    sant.itens.map((x) => x.valor),
    [50000, -12000, -8000],
  );
  assert.deepEqual([sant.saldo.inicial, fecha(sant)], [5000, 0]);
});
test('títulos de entradas e saídas valem para o que vem abaixo', () => {
  const r = doPdf(`Saldo final do período\tR$ 1.249,00
Saldo inicial\t1.000,00
Total de entradas\t+400,00
Total de saídas\t-151,00
03 NOV 2026\tTotal de entradas\t+ 400,00
Pix\tJOANA - 000\t400,00
04 NOV 2026\tTotal de saídas\t- 151,00
Compra\tMERCADO LUME\t100,00
Pix\tPEDRO - 111\t51,00`);
  assert.deepEqual(
    r.itens.map((x) => x.valor),
    [40000, -10000, -5100],
  );
  assert.equal(fecha(r), 0);
});
test('CSV e OFX: coluna de tipo, saldo do mais novo para o mais antigo, e dúvida quando nada diz', async () => {
  const inter = await doArquivo(
    'a.csv',
    'Extrato\nSaldo ;480,00\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n10/12/2026;Pix enviado;PEDRO;-20,00;480,00\n09/12/2026;Pix recebido;ANA;100,00;500,00\n08/12/2026;Compra;MERCADO;-50,00;400,00\n',
  );
  assert.deepEqual(
    inter.itens.map((x) => x.valor),
    [-2000, 10000, -5000],
  );
  assert.deepEqual([inter.saldo.final, fecha(inter)], [48000, 0]);
  const tipo = await doArquivo(
    'b.csv',
    'Data;Descrição;Valor;Tipo\n03/12/2026;JOANA;400,00;C\n04/12/2026;MERCADO;100,00;D\n',
  );
  assert.deepEqual(
    tipo.itens.map((x) => [x.valor, x.duvida]),
    [
      [40000, false],
      [-10000, false],
    ],
  );
  const mudo = await doArquivo(
    'c.csv',
    'Data;Descrição;Valor\n03/12/2026;PIX RECEBIDO JOANA;400,00\n04/12/2026;MERCADO;100,00\n',
  );
  assert.deepEqual(
    mudo.itens.map((x) => [x.valor, x.duvida]),
    [
      [40000, false],
      [-10000, true],
    ],
  );
  const ofx = (saldo) =>
    doArquivo(
      'd.ofx',
      `<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261203<TRNAMT>1500.00<FITID>1<MEMO>TED</STMTTRN><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261204<TRNAMT>-89.90<FITID>2<MEMO>DROGARIA</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>${saldo}<DTASOF>20261215</LEDGERBAL></OFX>`,
    );
  assert.deepEqual((await ofx('1650.00')).saldo, { inicial: null, final: 165000, data: '2026-12-15' });
  assert.equal((await ofx('0.00')).saldo, null, 'há banco que manda zero sem ser zero');
});

/* ---------- categoria e o que já está no app ---------- */
const t = (contaId, data, valor, descricao, categoriaAuto, mais = {}) => ({
  id: `${contaId}${data}${valor}`,
  contaId,
  origem: 'arquivo',
  data,
  valor,
  descricao,
  categoriaAuto,
  moeda: 'BRL',
  ignorada: 0,
  categoriaUsuario: null,
  descricaoUsuario: null,
  ...mais,
});
const estado = (transacoes, mais = {}) =>
  preparar({
    contas: [
      { id: 'sol', nome: 'Sol', tipo: 'BANK', origem: 'manual', ativa: 1, moeda: 'BRL', saldo: 0 },
      { id: 'lua', nome: 'Lua', tipo: 'BANK', origem: 'pluggy', ativa: 1, moeda: 'BRL', saldo: 0 },
      { id: 'visa', nome: 'Visa', tipo: 'CREDIT', origem: 'pluggy', ativa: 1, moeda: 'BRL', saldo: 0 },
    ],
    regras: [],
    categorias: [],
    faturas: [],
    investimentos: [],
    orcamentos: [],
    conexoes: [],
    fixas: [],
    transacoes,
    ...mais,
  });
const x = (data, valor, descricao) => ({ data, valor, descricao, duvida: false });

test('categoria: regra, costume, texto do banco e fatura de cartão que está ou não no app', () => {
  const e = estado(
    [
      t('visa', '2026-12-07', 80000, 'PAGAMENTO RECEBIDO', 'pagamento-cartao'),
      t('lua', '2026-11-04', -9000, 'PIX ENVIADO CLINICA MAR', 'transferencias', { categoriaUsuario: 'saude' }),
    ],
    { regras: [{ id: 'r', texto: 'escola', categoriaId: 'educacao' }] },
  );
  const itens = [
    x('2026-12-08', -80000, 'PAGTO FATURA CARTAO'),
    x('2026-12-08', -12345, 'PAGTO FATURA CARTAO'),
    x('2026-12-09', -9500, 'PIX ENVIADO CLINICA MAR'),
    x('2026-12-09', -50000, 'BOLETO ESCOLA AZUL'),
    x('2026-12-05', 400000, 'SALARIO'),
    x('2026-12-10', 35, 'REND PAGO APLIC AUT'),
    x('2026-12-10', -19000, 'CONTA DE LUZ'),
    x('2026-12-11', -3000, 'TARIFA CESTA'),
    x('2026-12-12', -7000, 'PIX ENVIADO PEDRO'),
    x('2026-12-13', -4590, 'COMPRA DEB FARMACIA SOL'),
  ];
  assert.deepEqual(
    prepararExtrato(itens, e, 'sol').map((i) => i.categoria),
    [
      'pagamento-cartao',
      'cartao-externo',
      'saude',
      'educacao',
      'salario',
      'rendimentos',
      'moradia',
      'tarifas',
      'transferencias',
      'saude',
    ],
  );
});
test('o que já está na conta é achado um a um; arquivo de outra conta é avisado', () => {
  const e = estado([
    t('sol', '2026-12-03', -1000, 'PADARIA', 'alimentacao'),
    t('sol', '2026-12-04', -2000, 'Almoço', 'alimentacao', { origem: 'manual' }),
    t('lua', '2026-12-05', -3100, 'A', 'outros'),
    t('lua', '2026-12-06', -3200, 'B', 'outros'),
    t('lua', '2026-12-07', -3300, 'C', 'outros'),
  ]);
  const itens = [
    x('2026-12-03', -1000, 'PADARIA'),
    x('2026-12-03', -1000, 'PADARIA'),
    x('2026-12-06', -2000, 'RESTAURANTE MAR'),
    x('2026-12-09', -2000, 'RESTAURANTE MAR'),
  ];
  assert.deepEqual(
    prepararExtrato(itens, e, 'sol').map((i) => Boolean(i.noApp)),
    [true, false, true, false],
  );
  assert.equal(outraConta(itens, e, 'sol'), null);
  const daLua = [x('2026-12-05', -3100, 'A'), x('2026-12-06', -3200, 'B'), x('2026-12-07', -3300, 'C')];
  assert.equal(outraConta(daLua, e, 'sol').conta.id, 'lua');
  assert.equal(outraConta(daLua, e, 'lua'), null);
});

/* ---------- gravação ---------- */
const pasta = new URL('../public/sqlite/', import.meta.url),
  modulo = { exports: {} };
new Function('module', 'exports', readFileSync(new URL('sql-wasm-browser.js', pasta), 'utf8'))(modulo, modulo.exports);
const SQL = await modulo.exports({ wasmBinary: readFileSync(new URL('sql-wasm-browser.wasm', pasta)) });

test('gravar: servidor e iPhone iguais; o saldo vira o do banco, e desfazer tira só aquele arquivo', async () => {
  for (const b of [abrirBanco(':memory:'), criarBanco(await abrirMotor(undefined, SQL))]) {
    iniciar(b);
    const api = criarApi({ b, criarCliente: () => null, hoje: () => HOJE }),
      ler = async () => preparar(await api.atender('GET', '/api/estado', {})),
      recusa = (corpo, msg) => assert.rejects(api.atender('POST', '/api/extratolido', corpo), msg);
    const item = (data, descricao, valor, mais = {}) => ({
      data,
      descricao,
      valor,
      auto: 'outros',
      categoriaId: null,
      ...mais,
    });
    await api.atender('POST', '/api/extratolido', {
      contaId: null,
      nome: 'Banco Sol',
      saldo: { valor: 372490, data: '2026-12-10' },
      itens: [
        item('2026-12-03', 'PIX PEDRO', -15000),
        item('2026-12-05', 'SALARIO', 420055, { auto: 'salario', categoriaId: 'honorarios' }),
      ],
    });
    let e = await ler();
    const conta = e.contas.find((c) => c.nome === 'Banco Sol');
    assert.equal(conta.saldo, 372490);
    assert.equal(e.lancamentos.find((l) => l.descricao === 'SALARIO').categoria.id, 'honorarios');
    // O segundo arquivo, sem saldo: o de hoje anda com os lançamentos.
    await api.atender('POST', '/api/extratolido', {
      contaId: conta.id,
      saldo: null,
      itens: [item('2026-12-12', 'MERCADO', -2490), item('2026-12-13', 'POSTO', -10000)],
    });
    e = await ler();
    assert.equal(e.contas.find((c) => c.id === conta.id).saldo, 360000);
    const posto = e.lancamentos.find((l) => l.descricao === 'POSTO');
    assert.match(explicar(posto, e, HOJE).detalhes.join(' '), /arquivo do extrato/);
    await api.atender('DELETE', `/api/lancamentos/${posto.id}`, { leitura: true });
    e = await ler();
    assert.deepEqual(e.lancamentos.map((l) => l.descricao).sort(), ['PIX PEDRO', 'SALARIO']);
    assert.equal(e.contas.find((c) => c.id === conta.id).saldo, 360000);
    await recusa({ contaId: 'nao-existe', itens: [item('2026-12-12', 'x', -1)] }, /encontrado/i);
    await recusa({ contaId: null, nome: '', itens: [item('2026-12-12', 'x', -1)] }, /nome/i);
    await recusa({ contaId: conta.id, itens: [item('2026-13-12', 'x', -1)] }, /data/i);
    await recusa({ contaId: conta.id, itens: [] }, /./);
    assert.equal((await ler()).lancamentos.length, 2, 'recusa não deixa nada pela metade');
  }
});
test('contas fixas: gravar, corrigir a situação do mês e recusar o que não faz sentido', async () => {
  for (const b of [abrirBanco(':memory:'), criarBanco(await abrirMotor(undefined, SQL))]) {
    iniciar(b);
    const api = criarApi({ b, criarCliente: () => null, hoje: () => HOJE }),
      ler = async () => (await api.atender('GET', '/api/estado', {})).fixas,
      dados = { nome: 'Aluguel', valor: -150000, dia: 5, texto: '', noCartao: false };
    await api.atender('POST', '/api/fixas', dados);
    const [f] = await ler();
    assert.deepEqual(
      { ...f, id: 0 },
      { id: 0, nome: 'Aluguel', valor: -150000, dia: 5, texto: null, noCartao: 0, criadaEm: HOJE, meses: {} },
    );
    await api.atender('PATCH', `/api/fixas/${f.id}`, {
      ...dados,
      texto: 'Imobiliária',
      mes: '2026-12',
      situacao: 'paga',
    });
    assert.deepEqual([(await ler())[0].texto, (await ler())[0].meses], ['Imobiliária', { '2026-12': 'paga' }]);
    await api.atender('PATCH', `/api/fixas/${f.id}`, { ...dados, mes: '2026-12', situacao: '' });
    assert.deepEqual((await ler())[0].meses, {});
    for (const ruim of [{ nome: ' ' }, { valor: 0 }, { valor: 1.5 }, { dia: 0 }, { dia: 32 }, { dia: 'x' }])
      await assert.rejects(api.atender('POST', '/api/fixas', { ...dados, ...ruim }), JSON.stringify(ruim));
    await assert.rejects(api.atender('PATCH', `/api/fixas/${f.id}`, { ...dados, mes: '2026-13', situacao: 'paga' }));
    await api.atender('DELETE', `/api/fixas/${f.id}`, {});
    assert.deepEqual(await ler(), []);
  }
});
