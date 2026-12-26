// Leitores de fatura e de investimentos. Todos os dados são inventados.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { casa, classificar, cotejar, lerInvestimentos, lerPosicoes } from '../public/js/carteira.js';
import { palpite } from '../public/js/categorias.js';
import { emColunas, emLinhas, lerDocumento } from '../public/js/documento.js';
import {
  dataNaFatura,
  depoisDoVencimento,
  interpretar,
  jaConectado,
  lerFaturaDe,
  sugerir,
  totaisDe,
} from '../public/js/fatura.js';
import { acertar, diaDaTela, ehImagem, emPedacos, juntarTelas, lerTela } from '../public/js/imagem.js';
import { criarApi } from '../public/js/motor/api.js';
import { criarBanco, iniciar } from '../public/js/motor/banco.js';
import { abrirMotor } from '../public/js/motor/sqlite.js';
import { despesasPorCategoria, normalizar, preparar, resumoDoMes } from '../public/js/nucleo.js';
import { dataDoExcel, lerPlanilha } from '../public/js/planilha.js';
import { conferir, explicar } from '../public/js/suporte.js';
import { abrirBanco } from '../server/banco.js';

const HOJE = '2026-12-20',
  arquivo = (nome, corpo) => new File([corpo], nome),
  pasta = new URL('../public/sqlite/', import.meta.url),
  modulo = { exports: {} };
new Function('module', 'exports', readFileSync(new URL('sql-wasm-browser.js', pasta), 'utf8'))(modulo, modulo.exports);
const SQL = await modulo.exports({ wasmBinary: readFileSync(new URL('sql-wasm-browser.wasm', pasta)) });
/** Um .xlsx mínimo: { aba: [[célula]] }. */
function planilha(abas, { comprimir = true, extra = {} } = {}) {
  const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    comuns = [],
    nomes = Object.keys(abas),
    col = (i) => String.fromCharCode(65 + i);
  const celula = (c, ref) =>
      c === ''
        ? ''
        : typeof c === 'number'
          ? `<c r="${ref}"><v>${c}</v></c>`
          : `<c r="${ref}" t="s"><v>${comuns.push(c) - 1}</v></c>`,
    folhas = nomes.map(
      (n) =>
        `<worksheet><sheetData>${abas[n].map((l, y) => `<row r="${y + 1}">${l.map((c, x) => celula(c, col(x) + (y + 1))).join('')}</row>`).join('')}</sheetData></worksheet>`,
    );
  const arquivos = {
    'xl/workbook.xml': `<workbook><sheets>${nomes.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="r${i}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${nomes.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join('')}</Relationships>`,
    'xl/sharedStrings.xml': `<sst>${comuns.map((c) => `<si><t>${esc(c)}</t></si>`).join('')}</sst>`,
    ...Object.fromEntries(folhas.map((f, i) => [`xl/worksheets/s${i}.xml`, f])),
    ...extra,
  };
  const locais = [],
    centrais = [];
  let pos = 0;
  for (const [nome, corpo] of Object.entries(arquivos)) {
    const n = Buffer.from(nome),
      dados = comprimir ? deflateRawSync(corpo) : Buffer.from(corpo),
      l = Buffer.alloc(30),
      c = Buffer.alloc(46),
      m = comprimir ? 8 : 0;
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(m, 8);
    l.writeUInt32LE(dados.length, 18);
    l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(m, 10);
    c.writeUInt32LE(dados.length, 20);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(pos, 42);
    locais.push(l, n, dados);
    centrais.push(c, n);
    pos += 30 + n.length + dados.length;
  }
  const fim = Buffer.alloc(22),
    dir = Buffer.concat(centrais);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(centrais.length / 2, 10);
  fim.writeUInt32LE(dir.length, 12);
  fim.writeUInt32LE(pos, 16);
  return new Uint8Array(Buffer.concat([...locais, dir, fim]));
}
const compras = (r) =>
  r.itens.map((x) => [
    x.dataCompra,
    x.descricao,
    x.valor,
    x.parcela ? `${x.parcela}/${x.parcelas}` : '',
    x.pagamento ? 'pago' : x.futura ? 'futura' : '',
  ]);
const deTexto = (linhas) => lerFaturaDe(arquivo('f.txt', linhas.join('\n')), { hoje: HOJE });

test('planilha do Excel: textos, números, datas, aba escondida, prefixos e arquivos ruins', async () => {
  for (const comprimir of [true, false])
    assert.deepEqual(await lerPlanilha(planilha({ 'A & B': [['Olá <mundo>', '', 12.5], [], ['x']] }, { comprimir })), [
      { nome: 'A & B', linhas: [['Olá <mundo>', '', 12.5], [], ['x']] },
    ]);
  const x = {
    'xl/workbook.xml':
      '<x:workbook><x:sheets><x:sheet name="Oculta" state="hidden" r:id="r0"/><x:sheet name="Boa" r:id="r1"/></x:sheets></x:workbook>',
    'xl/worksheets/s1.xml':
      '<x:worksheet><x:sheetData><x:row r="1"><x:c r="B1" t="inlineStr"><x:is><x:t>dentro &#233;</x:t></x:is></x:c><x:c r="C1" t="e"><x:v>#N/A</x:v></x:c><x:c r="D1" t="str"><x:f>A1</x:f><x:v>fórmula</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  };
  assert.deepEqual(await lerPlanilha(planilha({ Oculta: [['nao']], Boa: [['x']] }, { extra: x })), [
    { nome: 'Boa', linhas: [['', 'dentro é', '', 'fórmula']] },
  ]);
  assert.deepEqual(
    [dataDoExcel(46357), dataDoExcel(46357.9), dataDoExcel(5), dataDoExcel('46357')],
    ['2026-12-01', '2026-12-01', null, null],
  );
  await assert.rejects(lerPlanilha(planilha({ A: [[]] })), /vazia/);
  await assert.rejects(lerPlanilha(planilha({ A: [['x']] }).slice(0, 200)), /danificada/);
  // A mesma planilha serve para a comparação do Suporte.
  const lido = await lerDocumento(
    arquivo(
      'e.xlsx',
      planilha({
        Extrato: [['Conta 1'], ['Data', 'Descrição', 'Valor (R$)'], [46357, 'Pix', -10.5], ['02/12/2026', 'Total', 5]],
      }),
    ),
    { cartao: false, hoje: HOJE },
  );
  assert.deepEqual(
    [lido.formato, lido.itens.map((i) => [i.data, i.descricao, i.valor])],
    ['planilha', [['2026-12-01', 'Pix', -1050]]],
  );
});

test('fatura: compra, estorno, pagamento, parcela, vencimento e total', async () => {
  const r = await deTexto([
    'Vencimento\t10/12/2026',
    'Total da fatura anterior\tR$ 500,00',
    'Total desta fatura\tR$ 330,00',
    '09 NOV\tMercado Lume\tR$ 250,00',
    '10 NOV\tPagamento em 10 NOV\t−R$ 500,00',
    '12 SET\tLoja Sofá - Parcela 3/10\tR$ 100,00',
    '15 NOV\tEstorno Loja\t−R$ 20,00',
  ]);
  assert.deepEqual([r.vencimento, r.total], ['2026-12-10', 33000]);
  assert.deepEqual(compras(r), [
    ['2026-11-09', 'Mercado Lume', -25000, '', ''],
    ['2026-11-10', 'Pagamento em 10 NOV', 50000, '', 'pago'],
    ['2026-09-12', 'Loja Sofá - Parcela 3/10', -10000, '3/10', ''],
    ['2026-11-15', 'Estorno Loja', 2000, '', ''],
  ]);
  // Coluna em dólar e lista das próximas faturas.
  const d = await deTexto([
    'Vencimento 10/12/2026',
    'Total desta fatura\t160,20',
    'Data\tHistórico\tUS$\tR$',
    '05/11\tAMAZON\t20,00\t110,20',
    '06/11\tPADARIA\t50,00',
    'Compras parceladas - próximas faturas',
    '07/11\tGELADEIRA 02/05\t400,00',
  ]);
  assert.deepEqual(
    compras(d).map((x) => [x[1], x[2], x[4]]),
    [
      ['AMAZON', -11020, ''],
      ['PADARIA', -5000, ''],
      ['GELADEIRA 02/05', -40000, 'futura'],
    ],
  );
  // OFX e CSV: cada banco usa um sinal. Compra é o que aparece mais.
  const ofx = (s) =>
    `<OFX>${[
      [-1, 'Mercado'],
      [-2, 'Posto'],
      [5, 'Pagamento recebido'],
    ]
      .map(([v, m]) => `<STMTTRN><DTPOSTED>20261201<TRNAMT>${v * s}<MEMO>${m}</STMTTRN>`)
      .join('')}</OFX>`;
  for (const s of [1, -1])
    assert.deepEqual(
      compras(await lerFaturaDe(arquivo('a.ofx', ofx(s)), { hoje: HOJE })).map((x) => [x[2], x[4]]),
      [
        [-100, ''],
        [-200, ''],
        [500, 'pago'],
      ],
    );
  assert.deepEqual(
    totaisDe(['Total da sua fatura', 'R$ 1.234,56', 'Pagamento mínimo\t100,00', 'Total\t9,00']),
    [123456, 900],
  );
  await assert.rejects(deTexto(['Uma carta do banco, sem nenhuma compra para ler aqui.']), /Não reconheci/);
});
test('fatura em duas colunas: cada lado é lido sozinho', () => {
  const p = (str, x, y, width = str.length * 5) => ({ str, width, height: 9, transform: [9, 0, 0, 9, x, y] }),
    linha = (y, a, b) => [
      p(a[0], 40, y),
      p(a[1], 85, y),
      p(a[2], 240, y),
      ...(b ? [p(b[0], 320, y), p(b[1], 365, y), p(b[2], 520, y)] : []),
    ];
  const pagina = [
    ...linha(700, ['02/11', 'POSTO', '180,00'], ['12/11', 'HOTEL', '800,00']),
    ...linha(686, ['05/11', 'PADARIA', '35,55'], ['13/11', 'LIVRARIA', '90,00']),
    p('Total', 365, 672),
    p('890,00', 520, 672),
    p('06/11', 40, 672),
    p('FEIRA', 85, 672),
    p('12,00', 240, 672),
  ];
  assert.deepEqual(emColunas(pagina).map(emLinhas), [
    ['02/11\tPOSTO\t180,00', '05/11\tPADARIA\t35,55', '06/11\tFEIRA\t12,00'],
    ['12/11\tHOTEL\t800,00', '13/11\tLIVRARIA\t90,00', 'Total\t890,00'],
  ]);
  // Extrato com duas datas na mesma linha não é página de duas colunas.
  const extrato = [
    p('02/11', 40, 700),
    p('PIX', 85, 700),
    p('10,00', 240, 700),
    p('03/11', 320, 700),
    p('500,00', 480, 700),
    p('04/11', 40, 686),
    p('TED', 85, 686),
    p('20,00', 240, 686),
    p('05/11', 320, 686),
    p('480,00', 480, 686),
  ];
  assert.equal(emColunas(extrato).length, 1);
  assert.equal(emColunas([]).length, 1);
});
test('data de cada compra na fatura e aviso de vencimento errado', () => {
  const x = (dataCompra, parcela = null) => ({ dataCompra, parcela, parcelas: parcela && 10 });
  assert.equal(dataNaFatura(x('2026-11-09'), '2026-12-10'), '2026-11-09');
  assert.equal(dataNaFatura(x('2026-09-12', 3), '2026-12-10'), '2026-11-12');
  assert.equal(dataNaFatura(x('2026-11-12', 3), '2026-12-10'), '2026-11-12'); // o banco já trouxe a data da parcela
  assert.equal(dataNaFatura(x('2026-08-20', 9), '2026-12-10'), '2026-11-30');
  assert.equal(depoisDoVencimento([x('2026-11-09'), x('2026-12-11')], '2026-12-10').dataCompra, '2026-12-11');
  assert.equal(depoisDoVencimento([x('2026-12-10')], '2026-12-10'), null);
});
test('categoria pelo nome da loja, sem confundir palavras parecidas', () => {
  const de = Object.fromEntries(
    [
      'Uber *Trip',
      'IFOOD *REST',
      'Netflix.com',
      'Mercado Lume',
      'Mercado Pago',
      'Drogaria Sol',
      'POSTO AVENIDA',
      'Zyx Qwerty',
      '99 Tecnologia',
      'Loja 99 Coisas',
    ].map((s) => [s, palpite(normalizar(s)) ?? null]),
  );
  assert.deepEqual(
    [
      de['Uber *Trip'],
      de['IFOOD *REST'],
      de['Mercado Lume'],
      de['Drogaria Sol'],
      de['POSTO AVENIDA'],
      de['99 Tecnologia'],
    ],
    ['transporte', 'alimentacao', 'mercado', 'saude', 'transporte', 'transporte'],
  );
  assert.deepEqual([de['Mercado Pago'], de['Zyx Qwerty'], de['Loja 99 Coisas']], [null, null, null]);
});

test('investimentos: classe de cada um e a mesma casa com nomes diferentes', () => {
  const c = [
    ['PETR4', 'STOCK'],
    ['TAEE11 - TRANSMISSORA', 'STOCK'],
    ['HGLG11', 'REAL_ESTATE_FUND'],
    ['BOVA11', 'ETF'],
    ['AAPL34 - APPLE', 'ETF'],
    ['CDB BANCO X 110% CDI', 'CDB'],
    ['LCI BANCO Y', 'CDB'],
    ['CRA RAIZ', 'DEBENTURES'],
    ['DEB ENERGIA', 'DEBENTURES'],
    ['Tesouro Selic 2029', 'TREASURY'],
    ['SERRA FIC FIM', 'MUTUAL_FUND'],
    ['PREV VGBL RF', 'RETIREMENT'],
    ['Bitcoin', 'CRIPTO'],
    ['COE Bolsa', 'STRUCTURED_NOTE'],
    ['Coisa estranha', 'OUTROS'],
  ];
  for (const [nome, classe] of c) assert.equal(classificar(nome, null), classe, nome);
  assert.equal(classificar('Coisa estranha', null, 'Fundos de Investimentos'), 'MUTUAL_FUND');
  assert.equal(classificar('XPTO11', null, 'ETF'), 'ETF');
  assert.equal(casa('XP INVESTIMENTOS CCTVM S/A'), casa('XP'));
  assert.equal(casa('Banco Inter S.A.'), casa('Inter'));
  assert.equal(casa('NU INVEST CORRETORA DE VALORES S.A.'), casa('Nubank'));
  assert.equal(casa('BB Investimentos'), casa('Banco do Brasil'));
  assert.notEqual(casa('Mercado Bitcoin'), casa('Mercado Pago'));
  assert.equal(casa(null), null);
});
test('investimentos: planilha com uma aba por tipo, e planilha com blocos em uma aba só', async () => {
  const XP = 'XP INVESTIMENTOS CCTVM S/A',
    ler = (abas) => lerInvestimentos(arquivo('p.xlsx', planilha(abas)), { hoje: HOJE }),
    resumo = (r) =>
      r.posicoes.map((p) => [p.nome, p.subtipo, p.instituicao, p.saldo, p.aplicado, p.vencimento, p.emprestimo]);
  assert.deepEqual(
    resumo(
      await ler({
        Acoes: [
          ['Produto', 'Instituição', 'Código de Negociação', 'Quantidade', 'Preço de Fechamento', 'Valor Atualizado'],
          ['PETR4 - PETROLEO', XP, 'PETR4', 100, 38.5, 3850],
          ['', '', '', '', 'Total', 3850],
        ],
        'Renda Fixa': [
          ['Produto', 'Instituição', 'Vencimento', 'Valor Atualizado MTM', 'Valor Atualizado CURVA'],
          ['CDB - BANCO M', XP, '10/01/2028', '-', 1123.45],
        ],
        'Tesouro Direto': [
          [
            'Produto',
            'Instituição',
            'Vencimento',
            'Valor Aplicado',
            'Valor bruto',
            'Valor líquido',
            'Valor Atualizado',
          ],
          ['Tesouro Selic 2029', 'Corretora Norte', 47178, 7000, 8000.12, 7900.34, 8000.12],
        ],
        'Empréstimo de Ativos': [
          ['Produto', 'Instituição', 'Quantidade', 'Valor Atualizado'],
          ['VALE3 - VALE', XP, 10, 600],
        ],
        'Proventos Recebidos': [
          ['Produto', 'Valor líquido'],
          ['PETR4', 12],
        ],
      }),
    ),
    [
      ['PETR4 - PETROLEO', 'STOCK', 'XP', 385000, null, null, false],
      ['CDB - BANCO M', 'CDB', 'XP', 112345, null, '2028-01-10', false],
      ['Tesouro Selic 2029', 'TREASURY', 'Corretora Norte', 790034, 700000, '2029-03-01', false],
      ['VALE3 - VALE', 'STOCK', 'XP', 60000, null, null, true],
    ],
  );
  const r = await ler({
    'Sua carteira': [
      ['Ações', '', 'R$ 3.000,00'],
      ['36,6% | Renda Variável', 'Posição', '% Alocação', 'Último preço (R$)'],
      ['VALE3', 'R$\u00a03.000,00', '30%', 'R$ 60,00'],
      ['CSMG3', 'R$ 0,00', '0%', 'R$ 20,00'],
      [],
      ['Fundos de Investimentos', 'R$ 4.000,00'],
      ['27% | Pós-Fixado', 'Posição', 'Valor aplicado', 'Valor líquido'],
      ['Trend FIC FI RF', 'R$ 4.000,00', 'R$ 3.500,00', 'R$ 3.900,00'],
      [],
      ['Proventos'],
      ['Ativo', 'Valor provisionado líquido', 'Previsão'],
      ['VALE3', 'R$ 100,00', '10/01/2027'],
    ],
  });
  assert.deepEqual(resumo(r), [
    ['VALE3', 'STOCK', null, 300000, null, null, false],
    ['Trend FIC FI RF', 'MUTUAL_FUND', null, 390000, 350000, null, false],
  ]);
  assert.deepEqual(r.totais, [300000, 400000]);
  await assert.rejects(
    ler({
      A: [
        ['Data', 'Histórico', 'Valor'],
        ['01/12/2026', 'APLICAÇÃO', 10],
      ],
    }),
    /Não reconheci nenhum investimento/,
  );
  await assert.rejects(lerInvestimentos(arquivo('a.ofx', '<OFX></OFX>'), { hoje: HOJE }), /extrato de conta/);
});
test('investimentos: em PDF, a posição na página diz a coluna; dólar fica de fora', () => {
  let y = 800;
  const f = (...cs) => {
    y -= 11;
    return { aba: null, pdf: true, celulas: cs.map(([t, x, fim]) => ({ t, x, fim, y, h: 8 })) };
  };
  const r = lerPosicoes(
    [
      f(['Renda Fixa', 40, 90]),
      f(['Ativo', 40, 60], ['Vencimento', 230, 270], ['Valor', 340, 360], ['Valor', 420, 440], ['Valor', 500, 520]),
      f(['aplicado', 325, 360], ['bruto', 420, 440], ['líquido', 490, 520]),
      f(
        ['CDB BANCO ALFA', 40, 150],
        ['15/08/2028', 230, 275],
        ['10.000,00', 320, 360],
        ['12.500,00', 400, 440],
        ['12.125,00', 480, 520],
      ),
      f(['LCI BANCO BETA', 40, 150], ['20/03/2027', 230, 275], ['5.300,00', 400, 440], ['5.290,00', 480, 520]),
      f(['Total', 40, 60], ['17.415,00', 480, 520]),
      f(['Tesouro Selic 2029', 40, 150], ['US$ 10,00', 480, 520]),
    ],
    HOJE,
  );
  assert.deepEqual(
    r.posicoes.map((p) => [p.nome, p.saldo, p.aplicado, p.vencimento]),
    [
      ['CDB BANCO ALFA', 1212500, 1000000, '2028-08-15'],
      ['LCI BANCO BETA', 529000, null, '2027-03-20'],
    ],
  );
  assert.deepEqual([r.totais, r.emDolar], [[1741500], 1]);
  // Sem cabeçalho: vale a coluna que fecha com o total.
  const s = lerPosicoes(
    [
      f(['Tesouro Direto', 40, 100]),
      f(['Tesouro IPCA 2035', 40, 100], ['4.500,00', 300, 340], ['4.000,00', 400, 440]),
      f(['Tesouro Selic 2029', 40, 100], ['1.100,00', 300, 340], ['1.000,00', 400, 440]),
      f(['Total', 40, 60], ['5.600,00', 300, 340]),
    ],
    HOJE,
  );
  assert.deepEqual(
    s.posicoes.map((p) => [p.saldo, p.incerta]),
    [
      [450000, false],
      [110000, false],
    ],
  );
});
test('investimentos: cabeçalho em três alturas, colunas grudadas, código com número na frente e nome acima da tabela', () => {
  const pagina = () => {
    let y = 800;
    const f = (dy, ...cs) => {
      y -= dy;
      return { aba: null, pdf: true, celulas: cs.map(([t, x, fim]) => ({ t, x, fim, y, h: 8 })) };
    };
    // "Valor" em cima, "Código Ativo" no meio, "Líquido (R$)" embaixo; "IOF Previsto IR Previsto" chega como um texto só.
    const cab = (dy) => [
      f(
        dy,
        ['Valor', 286, 304],
        ['IOF Previsto IR Previsto', 334, 417],
        ['Valor Bruto Valor Mercado', 427, 520],
        ['Valor', 526, 544],
      ),
      f(
        5,
        ['Código Ativo', 13, 58],
        ['Vencimento', 75, 116],
        ['Aplicação', 131, 166],
        ['Taxa', 186, 203],
        ['Indexador', 235, 270],
      ),
      f(
        5,
        ['Aplicado (R$)(R$)', 286, 348],
        ['(R$)', 380, 395],
        ['(R$)', 427, 442],
        ['(01/12/2026)', 469, 514],
        ['Líquido (R$)', 526, 569],
      ),
    ];
    const linha = (dy, codigo, vence, aplicado, bruto, mercado, liquido) =>
      f(
        dy,
        [codigo, 13, 66],
        [vence, 75, 119],
        ['10/05/2026', 131, 174],
        ['100,00%', 186, 218],
        ['CDI', 235, 248],
        [`${aplicado} 0,00`, 286, 351],
        ['0,00', 380, 396],
        [`${bruto} ${mercado}`, 427, 500],
        [liquido, 526, 558],
      );
    return { f, cab, linha };
  };
  const ver = (r) => r.posicoes.map((p) => [p.nome, p.subtipo, p.saldo, p.bruto, p.aplicado, p.vencimento, p.incerta]);
  let { f, cab, linha } = pagina();
  const r = lerPosicoes(
    [
      f(10, ['Extrato de posição em 01/12/2026', 13, 200]),
      f(30, ['Valor Bruto', 503, 570]),
      f(4, ['100%', 26, 44], ['Renda Fixa', 82, 176]),
      f(9, ['R$ 6.430,00', 503, 580]),
      f(40, ['CDB COFRE EXEMPLO', 13, 160]),
      ...cab(27),
      linha(16, 'CDB00000X00', '10/05/2028', 'R$ 90,00', 'R$ 110,00', '-', 'R$ 109,00'),
      f(40, ['LCI PRE 100 EX BANCO B', 13, 122]),
      ...cab(27),
      linha(16, '00A00000001', '20/03/2027', 'R$ 5.000,00', 'R$ 5.300,00', '-', 'R$ 5.300,00'),
      f(40, ['CRI EXEMPLO E1S1 COMPANHIA C', 13, 337]),
      ...cab(27),
      linha(16, '00B0000002', '15/08/2029', 'R$ 600,00', 'R$ 620,00', 'R$ 590,00', 'R$ 620,00'),
      linha(16, '00B0000003', '15/08/2029', 'R$ 380,00', 'R$ 400,00', 'R$ 390,00', 'R$ 400,00'),
    ],
    HOJE,
  );
  assert.deepEqual(ver(r), [
    ['CDB COFRE EXEMPLO', 'CDB', 10900, 11000, 9000, '2028-05-10', false],
    ['LCI PRE 100 EX BANCO B', 'CDB', 530000, 530000, 500000, '2027-03-20', false],
    ['CRI EXEMPLO E1S1 COMPANHIA C', 'DEBENTURES', 62000, 62000, 60000, '2029-08-15', false],
    ['CRI EXEMPLO E1S1 COMPANHIA C', 'DEBENTURES', 40000, 40000, 38000, '2029-08-15', false],
  ]);
  assert.deepEqual(r.totais, [643000]);
  assert.equal(
    r.posicoes.reduce((s, p) => s + p.bruto, 0),
    643000,
  );
  assert.ok(r.posicoes.every((p) => !p.repetida)); // o total do arquivo é o bruto
  // A página vira: o cabeçalho se repete sem o nome, e o cliente no topo não vira nome de investimento. Debênture com código de cara de ação.
  ({ f, cab, linha } = pagina());
  const v = lerPosicoes(
    [
      f(10, ['Renda Fixa', 13, 90]),
      f(40, ['DEB EXEMPLO ENERGIA D', 13, 160]),
      f(300, ['Página 1 de 2', 13, 60]),
      ...(({ f, cab, linha }) => [
        f(0, ['FULANO DE TAL', 13, 90]),
        f(11, ['CPF 000.000.000-00', 13, 90]),
        ...cab(30),
        linha(16, 'DEBE11', '15/08/2030', 'R$ 100,00', 'R$ 120,00', '-', 'R$ 118,00'),
      ])(pagina()),
    ],
    HOJE,
  );
  assert.deepEqual(ver(v), [
    ['DEBE11 - DEB EXEMPLO ENERGIA D', 'DEBENTURES', 11800, 12000, 10000, '2030-08-15', false],
  ]);
  // Sem nenhum cabeçalho, o código com número na frente também vale, com o nome de cima.
  ({ f } = pagina());
  assert.deepEqual(
    ver(
      lerPosicoes(
        [
          f(10, ['Renda Fixa', 13, 90]),
          f(40, ['LCI EXEMPLO B', 13, 160]),
          f(20, ['00A00000001', 13, 66], ['20/03/2027', 75, 119], ['R$ 53,00', 526, 558]),
        ],
        HOJE,
      ),
    ),
    [['LCI EXEMPLO B', 'CDB', 5300, 5300, null, '2027-03-20', false]],
  );
  // Lista de movimentações com cabeçalho em duas alturas continua fora.
  ({ f } = pagina());
  assert.deepEqual(
    ver(
      lerPosicoes(
        [
          f(10, ['Renda Fixa', 13, 90]),
          f(40, ['Valor', 300, 320]),
          f(5, ['Data', 13, 40], ['Descrição', 75, 119]),
          f(5, ['(R$)', 300, 315]),
          f(16, ['10/11/2026', 13, 60], ['APLICAÇÃO CDB', 75, 140], ['R$ 53,00', 300, 340]),
        ],
        HOJE,
      ),
    ),
    [],
  );
  assert.equal(classificar('DEB EXEMPLO', 'DEBE11'), 'DEBENTURES');
  assert.equal(classificar('KNXX11 FII DE CRI', 'KNXX11'), 'REAL_ESTATE_FUND');
});
test('fatura: arquivo com bloco vazio na frente, total ao lado do limite e linha do boleto', async () => {
  const csv = 'Data;Descrição;Valor\n01/12/2026;Mercado;10,00\n',
    zeros = (n, t) => new File([new Uint8Array(n), t], 'f.pdf');
  assert.deepEqual(
    compras(await lerFaturaDe(zeros(5000, csv), { hoje: HOJE })).map((x) => [x[1], x[2]]),
    [['Mercado', -1000]],
  );
  await assert.rejects(lerFaturaDe(zeros(5000, ''), { hoje: HOJE }), /veio vazio/);
  await assert.rejects(lerFaturaDe([], { hoje: HOJE }), /Escolha o arquivo/);
  await assert.rejects(lerFaturaDe([zeros(0, csv), zeros(0, csv)], { hoje: HOJE }), /um arquivo só/);
  const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), 'x'.repeat(50)], 'p.png');
  await assert.rejects(lerDocumento(png, { cartao: true, hoje: HOJE }), /Isto é uma imagem/);
  await assert.rejects(lerInvestimentos(png, { hoje: HOJE }), /Isto é uma imagem/);
  const r = await deTexto([
    'Limite de crédito total',
    'Total da sua fatura',
    'R$ 9.000,00',
    'R$ 330,00\tData de Vencimento',
    'Este é o valor\t08/12/2026',
    'Fatura atual\tR$ 330,00',
    '20 de ago. 2026\tLJ *FAROL (Parcela 04 de 09)\t-\tR$ 80,00',
    '11 de nov. 2026\tVOO *44120AB (Parcela 01 de 03)\t-\tR$ 250,00',
    'Total CARTÃO 1111****2222\tR$ 330,00',
    '27/11/2026\t11122233344 OUTROS N 27/11/2026 00998877665\tR$ 330,00',
  ]);
  assert.deepEqual(
    [r.vencimento, r.total, compras(r).map((x) => [x[0], x[2], x[3]])],
    [
      '2026-12-08',
      33000,
      [
        ['2026-08-20', -8000, '4/9'],
        ['2026-11-11', -25000, '1/3'],
      ],
    ],
  );
  // Mesmo sem a soma fechar, o total é o valor que a fatura repete, e não o limite.
  assert.equal(
    totaisDe([
      'Limite de crédito total',
      'Total da sua fatura',
      'R$ 9.000,00',
      'R$ 330,00\tData de Vencimento',
      'Fatura atual\tR$ 330,00',
    ])[0],
    33000,
  );
});

test('fatura em prints: datas, nome abaixo ou ao lado do valor, parcelas, total e prints que se repetem', () => {
  const HJ = '2026-12-26',
    tela = (...ls) => {
      let y = 0;
      return ls.map(([dy, ...cs]) => {
        y -= dy;
        return cs.map(([t, x]) => ({ t, x, fim: x + t.length * 14, y, h: 38 }));
      });
    };
  assert.deepEqual(
    [
      'Sexta, 13 de mar',
      'Quarta, 20 de ago',
      'Quarta-feira, 20 de agosto',
      'Quinta, 1 de out',
      '18 DEZ',
      'Ontem',
      'Hoje',
      'Resumo',
      '09:41',
    ].map((t) => diaDaTela(t, HJ)),
    ['2026-03-13', '2025-08-20', '2025-08-20', '2026-10-01', '2026-12-18', '2026-12-25', HJ, null, null],
  );
  assert.deepEqual(
    ['RS 7.40', '-R5 2.345.67', 'Quinta, | de out', 'Vencimento O8 JAN', 'CARROS 10', 'R$ 2.345,67'].map(acertar),
    ['R$ 7,40', '-R$ 2.345,67', 'Quinta, 1 de out', 'Vencimento 08 JAN', 'CARROS 10', 'R$ 2.345,67'],
  );
  const um = lerTela(
    tela(
      [100, ['09:41', 146], ['49', 1112]],
      [350, ['Janeiro', 128], ['Aberta', 300]],
      [90, ['R$ 978,50', 130]],
      [140, ['Dia de vencimento', 99], ['10/01', 1124]],
      [110, ['Melhor dia de compra', 99], ['03/01', 1116]],
      [180, ['Despesas da fatura', 76]],
      [150, ['Sexta, 18 de dez', 74]],
      [170, ['Outros', 290]],
      [57, ['ão', 75], ['-R$ 7,50', 290]],
      [57, ['ASSINATURA LUME', 290]],
      [150, ['Compras', 290]],
      [57, ['-R$ 89,90', 290]],
      [57, ['&P', 75], ['MERCADO SOL', 290], ['—', 560], ['RECIFE', 628]],
      [44, ['BRA', 290]],
      [150, ['Quinta, | de out', 73]],
      [170, ['Outros', 290]],
      [57, ['+R$ 990,00', 290]],
      [57, ['PAGAMENTO RECEBIDO', 290]],
      [150, ['Sábado, 12 de set', 74]],
      [170, ['Viagem', 290]],
      [57, ['-R$ 700,00', 290]],
    ),
    HJ,
  );
  assert.deepEqual(
    [um.totais, um.vencimento, um.itens.map((x) => [x.data, x.descricao, x.valor, x.fraca])],
    [
      [97850],
      '2027-01-10',
      [
        ['2026-12-18', 'ASSINATURA LUME', -750, false],
        ['2026-12-18', 'MERCADO SOL RECIFE BRA', -8990, false],
        ['2026-10-01', 'PAGAMENTO RECEBIDO', 99000, false],
        ['2026-09-12', 'Viagem', -70000, true],
      ],
    ],
  );
  // O segundo print repete o fim do primeiro, e o primeiro item dele está sem o dia. O nome que o primeiro cortou vem do segundo.
  const dois = lerTela(
    tela(
      [400, ['Outros', 290]],
      [57, ['+R$ 990,00', 290]],
      [57, ['PAGAMENTO RECEBIDO', 290]],
      [150, ['Sábado, 12 de set', 74]],
      [170, ['Viagem', 290]],
      [57, ['-R$ 700,00', 290]],
      [57, ['VOO 44120AB CURITIBA', 290]],
      [57, ['Parcela 2 de 5', 290]],
      [150, ['Quarta, 20 de ago', 74]],
      [170, ['Compras', 290]],
      [57, ['-R$ 181,10', 290]],
      [57, ['LJ FAROL', 290]],
      [57, ['Parcela 17 de 18', 290]],
    ),
    HJ,
  );
  const itens = juntarTelas([um, dois]),
    r = interpretar({ itens, formato: 'imagem', linhas: [], totais: um.totais, vencimento: um.vencimento }, HJ);
  assert.deepEqual(compras(r), [
    ['2026-12-18', 'ASSINATURA LUME', -750, '', ''],
    ['2026-12-18', 'MERCADO SOL RECIFE BRA', -8990, '', ''],
    ['2026-10-01', 'PAGAMENTO RECEBIDO', 99000, '', 'pago'],
    ['2026-09-12', 'VOO 44120AB CURITIBA', -70000, '2/5', ''],
    ['2025-08-20', 'LJ FAROL', -18110, '17/18', ''],
  ]);
  assert.deepEqual([r.total, r.vencimento, r.itens.some((x) => x.semData)], [97850, '2027-01-10', false]);
  // Só o segundo print: o dia que não aparece é aproximado, e o app avisa. Compras iguais no mesmo print são duas.
  assert.deepEqual(
    juntarTelas([
      lerTela(
        tela(
          [400, ['-R$ 5,00', 290]],
          [57, ['CAFE SERRA', 290]],
          [150, ['Sábado, 12 de set', 74]],
          [170, ['-R$ 5,00', 290]],
          [57, ['CAFE SERRA', 290]],
          [150, ['-R$ 5,00', 290]],
          [57, ['CAFE SERRA', 290]],
        ),
        HJ,
      ),
    ]).map((x) => [x.data, x.valor, Boolean(x.semData)]),
    [
      ['2026-09-12', -500, true],
      ['2026-09-12', -500, false],
      ['2026-09-12', -500, false],
    ],
  );
  // Outro desenho: loja à esquerda e valor à direita, com a categoria embaixo.
  const claro = lerTela(
    tela(
      [100, ['Fatura atual', 64]],
      [60, ['R$ 345,60', 65]],
      [50, ['Vencimento O8 JAN', 62]],
      [140, ['18 DEZ', 62]],
      [120, ['Padaria Aurora', 64], ['R$ 25,60', 1000]],
      [59, ['Restaurante', 64]],
      [127, ['Posto Ipê', 64], ['R$150,00', 1000]],
      [59, ['Transporte', 64]],
      [140, ['Ontem', 62]],
      [120, ['Livraria Cais', 64], ['R$ 200,00', 1000]],
      [59, ['Parcela 2/4', 64]],
      [127, ['Estorno de Livraria Cais', 64], ['-R$ 30,00', 1000]],
    ),
    HJ,
  );
  assert.deepEqual(
    [claro.totais, claro.vencimento, claro.itens.map((x) => [x.data, x.descricao, x.valor, x.parcela])],
    [
      [34560],
      '2027-01-08',
      [
        ['2026-12-18', 'Padaria Aurora', 2560, null],
        ['2026-12-18', 'Posto Ipê', 15000, null],
        ['2026-12-25', 'Livraria Cais', 20000, 2],
        ['2026-12-25', 'Estorno de Livraria Cais', -3000, null],
      ],
    ],
  );
  // Limite, saldo e valor mínimo não são compras; dólar ao lado do valor em real também não.
  assert.deepEqual(
    lerTela(
      tela(
        [100, ['Limite disponível', 64]],
        [57, ['R$ 9.000,00', 64]],
        [140, ['18 DEZ', 62]],
        [120, ['LOJA NORTE', 64], ['R$ 55,00', 1000]],
        [57, ['US$ 10,00', 64]],
      ),
      HJ,
    ).itens.map((x) => [x.descricao, x.valor]),
    [['LOJA NORTE', 5500]],
  );
  // Palavra duvidosa sai, menos número. E o tipo do arquivo é pelo conteúdo.
  const palavra = (text, confidence, x) => ({ text, confidence, bbox: { x0: x, x1: x + 40, y0: 0, y1: 28 } }),
    linha = {
      confidence: 90,
      bbox: { y0: 0, y1: 28 },
      baseline: { y0: 28, y1: 28 },
      words: [palavra('&€', 12, 0), palavra('R$', 80, 50), palavra('7,50', 30, 100)],
    };
  assert.deepEqual(
    emPedacos([{ paragraphs: [{ lines: [linha] }] }]).map((p) => p.str),
    ['R$', '7,50'],
  );
  assert.deepEqual(emPedacos(null), []);
  assert.deepEqual(
    [
      [0xff, 0xd8, 0xff, 0xe0],
      [...'RIFF0000WEBP'].map((c) => c.charCodeAt(0)),
      [0, 0, 0, 24, ...[...'ftypheic'].map((c) => c.charCodeAt(0))],
      [0x25, 0x50, 0x44, 0x46],
      [],
    ].map((b) => ehImagem(new Uint8Array(b))),
    [true, true, true, false, false],
  );
});
test('investimentos: atualiza o que já existe, não repete o que vem do banco e mostra o que saiu', () => {
  const inv = (id, nome, instituicao, saldo, origem = 'manual', mais = {}) => ({
      id,
      nome,
      instituicao,
      saldo,
      origem,
      vencimento: null,
      ...mais,
    }),
    lida = (nome, instituicao, saldo, mais = {}) => ({ nome, instituicao, saldo, vencimento: null, ...mais });
  const e = {
    investimentos: [
      inv('a', 'PETR4', 'XP', 100),
      inv('b', 'CDB X', 'XP', 500, 'manual', { vencimento: '2027-01-01' }),
      inv('c', 'CDB X', 'XP', 900, 'manual', { vencimento: '2028-01-01' }),
      inv('d', 'VALE3', 'XP', 50),
      inv('o', 'Bitcoin', 'Carteira fria', 5),
      inv('p', 'CDB Banco', 'Banco Inter', 10, 'pluggy'),
    ],
  };
  const r = cotejar(
    [
      lida('PETR4 - PETROLEO', 'XP', 120),
      lida('CDB X', 'XP', 910, { vencimento: '2028-01-01' }),
      lida('CDB X', 'XP', 505, { vencimento: '2027-01-01' }),
      lida('CDB Novo', 'INTER', 7),
      lida('ITUB4', 'XP', 8),
    ],
    e,
  );
  assert.deepEqual(
    r.itens.map((p) => [p.atual?.id ?? null, p.conectada]),
    [
      ['a', null],
      ['c', null],
      ['b', null],
      [null, 'Banco Inter'],
      [null, null],
    ],
  );
  assert.deepEqual(
    r.ausentes.map((i) => i.id),
    ['d'],
  );
  assert.deepEqual(cotejar([lida('ITUB4', null, 8)], e, 'XP').itens[0].instituicao, 'XP');
});

/* ---------- gravar ---------- */
const noServidor = async () => abrirBanco(':memory:'),
  noAparelho = async () => criarBanco(await abrirMotor(undefined, SQL));
const item = (data, descricao, valor, auto = 'outros', mais = {}) => ({
  data,
  dataCompra: data,
  descricao,
  valor,
  auto,
  categoriaId: null,
  ...mais,
});
async function percurso(b) {
  let n = 0;
  const ids = mock.method(globalThis.crypto, 'randomUUID', () => `id-${++n}`),
    api = criarApi({ b, hoje: () => HOJE }),
    fotos = [];
  const chamar = (m, c, d = {}) => api.atender(m, `/api/${c}`, d),
    foto = async () => {
      const e = JSON.parse(JSON.stringify(await chamar('GET', 'estado')));
      fotos.push(e);
      return preparar(e);
    };
  try {
    iniciar(b);
    b.gravar('conexoes', { id: 'cx', instituicao: 'Banco' });
    b.gravar('contas', { id: 'banco', origem: 'pluggy', conexaoId: 'cx', tipo: 'BANK', nome: 'Conta', saldo: 100000 });
    b.gravar('contas', { id: 'visa', origem: 'pluggy', conexaoId: 'cx', tipo: 'CREDIT', nome: 'Visa', saldo: 0 });
    const debito = (id, data, valor, descricao, categoriaAuto) =>
      b.gravar('transacoes', {
        id,
        contaId: 'banco',
        origem: 'pluggy',
        data,
        dataOrigem: data,
        descricao,
        valor,
        categoriaAuto,
      });
    debito('deb', '2026-12-11', -33000, 'PAGTO CARTAO LUME', 'pagamento-cartao');
    const fatura = {
      nome: 'Lume',
      vencimento: '2026-12-10',
      total: 33000,
      paga: false,
      itens: [
        item('2026-11-09', 'Mercado Sul', -25000, 'mercado'),
        item('2026-11-12', 'Sofá 3/10', -10000, 'outros', {
          parcela: 3,
          parcelas: 10,
          dataCompra: '2026-09-12',
          categoriaId: 'compras',
        }),
        item('2026-11-15', 'Estorno', 2000),
      ],
    };
    await chamar('POST', 'faturalida', fatura);
    const um = await foto();
    // Editar, ler de novo e continuar com o que foi editado.
    const sofa = um.lancamentos.find((l) => l.parcela === 3);
    await chamar('PATCH', `lancamentos/${sofa.id}`, {
      categoriaId: 'moradia',
      descricao: 'Sofá da sala',
      nota: 'garantia',
      ignorada: false,
    });
    await chamar('POST', 'conferidos', { chave: `repetido:${sofa.id}` });
    await chamar('POST', 'faturalida', {
      ...fatura,
      paga: true,
      contaId: sofa.contaId,
      itens: [
        ...fatura.itens.map((i) => ({ ...i, categoriaId: i.parcela ? 'moradia' : null })),
        item('2026-11-20', 'Padaria', -500),
      ],
    });
    const dois = await foto();
    const recusas = [];
    for (const d of [
      { ...fatura, itens: [] },
      { ...fatura, nome: 'Outro', itens: [item('2026-11-09', 'a', -1), item('2026-13-09', 'b', -1)] },
      { ...fatura, contaId: 'visa' },
      { ...fatura, contaId: sofa.contaId, itens: [item('2026-11-09', 'a', 0)] },
    ])
      await chamar('POST', 'faturalida', d).then(
        () => recusas.push('passou'),
        (e) => recusas.push(`${e.status} ${e.message}`),
      );
    const tres = await foto();
    await chamar('DELETE', `lancamentos/${tres.lancamentos.find((l) => l.descricao === 'Padaria').id}`);
    const quatro = await foto();
    await chamar('DELETE', `faturas/${quatro.faturas[0].id}`);
    const cinco = await foto();
    await chamar('POST', 'posicoes', {
      itens: [
        { nome: 'PETR4', subtipo: 'STOCK', instituicao: 'XP', saldo: 100, aplicado: null, vencimento: null },
        { nome: 'CDB', subtipo: 'CDB', instituicao: 'XP', saldo: 200, aplicado: 150, vencimento: '2028-01-01' },
      ],
    });
    let i = (await foto()).investimentos;
    await chamar('POST', 'posicoes', {
      itens: [{ ...i.find((x) => x.nome === 'PETR4'), saldo: 130 }],
      excluir: [i.find((x) => x.nome === 'CDB').id],
    });
    i = (await foto()).investimentos;
    for (const d of [
      {},
      {
        itens: [
          { nome: 'Novo', subtipo: 'CDB', saldo: 5 },
          { nome: '', subtipo: 'CDB', saldo: 5 },
        ],
      },
      { itens: [{ id: 'nao-existe', nome: 'x', subtipo: 'CDB', saldo: 1 }] },
      { excluir: ['nao-existe'] },
    ])
      await chamar('POST', 'posicoes', d).then(
        () => recusas.push('passou'),
        (e) => recusas.push(`${e.status} ${e.message}`),
      );
    const fim = await foto();
    return { fotos, recusas, um, dois, tres, quatro, cinco, i, fim };
  } finally {
    ids.mock.restore();
  }
}
test('gravar o que foi lido: servidor e iPhone iguais, sem contar em dobro e sem perder o que você editou', async () => {
  const s = await percurso(await noServidor()),
    a = await percurso(await noAparelho());
  assert.deepEqual([a.fotos, a.recusas], [s.fotos, s.recusas]);
  const { um, dois, tres, quatro, cinco } = s,
    deb = (e) => e.lancamentos.find((l) => l.id === 'deb');
  const cartao = um.contas.find((c) => c.nome === 'Lume');
  assert.deepEqual(
    [um.faturas.length, um.faturas[0].pago, um.faturas[0].pagaPor, cartao.saldo, um.lancamentos.length],
    [1, 33000, 'deb', 0, 4],
  );
  // A fatura paga entra no "Saiu"; nas categorias, contam só as compras, no mês de cada uma.
  assert.equal(deb(um).categoria.id, 'pagamento-cartao');
  assert.equal(resumoDoMes(um.lancamentos, '2026-12', HOJE).saiu, 33000);
  assert.deepEqual(despesasPorCategoria(um.lancamentos, '2026-12', HOJE), []);
  assert.deepEqual(
    despesasPorCategoria(um.lancamentos, '2026-11', HOJE)
      .map((x) => [x.categoria.id, x.total])
      .slice(0, 2),
    [
      ['mercado', 25000],
      ['compras', 10000],
    ],
  );
  assert.match(
    explicar(deb(um), um, HOJE).detalhes.join(' '),
    /Pagou a fatura de dezembro de 2026 de Lume, que você leu de um arquivo/,
  );
  assert.deepEqual(conferir(um, HOJE), []);
  const sofa = dois.lancamentos.find((l) => l.parcela === 3);
  assert.deepEqual(
    [dois.lancamentos.length, dois.faturas.length, sofa.titulo, sofa.nota, sofa.categoria.id, deb(dois).faturaPaga?.id],
    [5, 1, 'Sofá da sala', 'garantia', 'moradia', dois.faturas[0].id],
  );
  assert.deepEqual(dois.conferidos, [`repetido:${sofa.id}`]);
  // Pedido recusado não grava nada pela metade.
  assert.deepEqual(tres.lancamentos, dois.lancamentos);
  assert.deepEqual(tres.contas, dois.contas);
  assert.ok(!s.recusas.includes('passou'));
  assert.equal(quatro.lancamentos.length, 4);
  // Sem a fatura, as compras saem com ela, e o débito volta a ser só um pagamento.
  assert.deepEqual(
    cinco.lancamentos.map((l) => l.id),
    ['deb'],
  );
  assert.equal(cinco.faturas.length, 0);
  assert.deepEqual(
    s.i.map((x) => [x.nome, x.saldo]),
    [['PETR4', 130]],
  );
  assert.deepEqual(s.fim.investimentos, s.i);
});
test('dados da versão 1.6 ganham a coluna nova sem perder nada', async () => {
  const motor = await abrirMotor(undefined, SQL);
  motor.exec(
    "CREATE TABLE transacoes (id TEXT PRIMARY KEY, contaId TEXT NOT NULL, origem TEXT NOT NULL, data TEXT NOT NULL, dataOrigem TEXT NOT NULL, descricao TEXT NOT NULL, valor INTEGER NOT NULL, moeda TEXT NOT NULL DEFAULT 'BRL', status TEXT NOT NULL DEFAULT 'POSTED', categoriaAuto TEXT, pareada INTEGER NOT NULL DEFAULT 0, parcela INTEGER, parcelas INTEGER, dataCompra TEXT, serie TEXT, categoriaUsuario TEXT, descricaoUsuario TEXT, nota TEXT, ignorada INTEGER NOT NULL DEFAULT 0, sumiuEm TEXT)",
  );
  motor.exec(
    "INSERT INTO transacoes (id, contaId, origem, data, dataOrigem, descricao, valor, nota) VALUES ('x', 'c-carteira', 'manual', '2026-12-01', '2026-12-01', 'Feira', -100, 'oi')",
  );
  const novo = await abrirMotor(motor.exportar(), SQL);
  criarBanco(novo);
  const b = criarBanco(novo);
  iniciar(b);
  const [x] = (await criarApi({ b, hoje: () => HOJE }).atender('GET', '/api/estado', {})).transacoes;
  assert.deepEqual([x.id, x.nota, x.faturaId], ['x', 'oi', null]);
});

test('sugestões: vale o que você já usa; compra que já está no app não entra duas vezes', () => {
  const conta = (id, origem) => ({ id, nome: id, tipo: 'CREDIT', origem, moeda: 'BRL', ativa: 1, saldo: 0 }),
    t = (id, contaId, data, valor, descricao, categoriaAuto, mais = {}) => ({
      id,
      contaId,
      origem: contaId === 'visa' ? 'pluggy' : 'arquivo',
      data,
      dataCompra: data,
      valor,
      descricao,
      categoriaAuto,
      moeda: 'BRL',
      status: 'POSTED',
      ignorada: 0,
      pareada: 0,
      categoriaUsuario: null,
      descricaoUsuario: null,
      parcela: null,
      parcelas: null,
      ...mais,
    });
  const e = preparar({
    contas: [conta('visa', 'pluggy'), conta('lume', 'manual')],
    faturas: [{ id: 'f1', contaId: 'lume', vencimento: '2026-11-10', total: 700, pago: 0, pagaPor: null }],
    regras: [{ id: 'r', texto: 'clube', categoriaId: 'lazer' }],
    categorias: [],
    conexoes: [],
    conferidos: [],
    transacoes: [
      t('1', 'visa', '2026-11-01', -100, 'Bazar Azul', 'educacao'),
      t('2', 'visa', '2026-11-02', -200, 'Feira Norte', 'mercado'),
      t('3', 'visa', '2026-11-03', -300, 'Banca', 'lazer'),
      t('4', 'lume', '2026-11-04', -700, 'Livro', 'educacao', { faturaId: 'f1', categoriaUsuario: 'compras' }),
    ],
  });
  const x = (dataCompra, descricao, valor, mais = {}) => ({
    dataCompra,
    descricao,
    valor,
    parcela: null,
    parcelas: null,
    pagamento: false,
    futura: false,
    ...mais,
  });
  const lidos = [
    x('2026-12-01', 'Bazar Azul', -900),
    x('2026-12-01', 'Clube Sol', -50),
    x('2026-11-04', 'Livro', -700),
    x('2026-12-02', 'Estorno', 900),
    x('2026-12-03', 'Zyx', -5),
    x('2026-12-03', 'Pagamento', 5, { pagamento: true }),
  ];
  assert.deepEqual(
    sugerir(lidos, e, 'lume', null).map((i) => [i.auto, i.categoria, i.noutra]),
    [
      ['educacao', 'educacao', null],
      ['outros', 'lazer', null],
      ['compras', 'compras', 'f1'],
      ['educacao', 'educacao', null],
      ['outros', 'outros', null],
      ['outros', 'pagamento-cartao', null],
    ],
  );
  assert.equal(sugerir(lidos, e, 'lume', 'f1')[2].noutra, null);
  assert.equal(
    jaConectado(
      [x('2026-11-01', 'a', -100), x('2026-11-02', 'b', -200), x('2026-11-03', 'c', -300), x('2026-11-09', 'd', -999)],
      e,
    ).conta.id,
    'visa',
  );
  assert.equal(jaConectado(lidos, e), null);
});
test('conferência: fatura lida e paga com outro valor é avisada', () => {
  const t = (id, contaId, data, valor, descricao, categoriaAuto, mais = {}) => ({
    id,
    contaId,
    origem: 'arquivo',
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
  const e = (debito) =>
    preparar({
      contas: [
        { id: 'lume', nome: 'Lume', tipo: 'CREDIT', origem: 'manual', moeda: 'BRL', ativa: 1, saldo: 0 },
        { id: 'banco', nome: 'Banco', tipo: 'BANK', origem: 'pluggy', moeda: 'BRL', ativa: 1, saldo: 0 },
      ],
      faturas: [{ id: 'f1', contaId: 'lume', vencimento: '2026-12-10', total: 70000, pago: 0, pagaPor: null }],
      regras: [],
      categorias: [],
      conexoes: [],
      conferidos: [],
      transacoes: [
        t('c', 'lume', '2026-11-20', -70000, 'Livraria', 'educacao', { faturaId: 'f1' }),
        t('d', 'banco', '2026-12-10', debito, 'PAGTO CARTAO', 'cartao-externo', { origem: 'pluggy' }),
      ],
    });
  assert.deepEqual(
    conferir(e(-50000), HOJE).map((g) => [g.tipo, g.casos.length]),
    [['fatura', 1]],
  );
  assert.deepEqual(conferir(e(-900000), HOJE), []);
});
test('interpretar usa a coluna que fecha com o total, mesmo sem saber qual é', () => {
  const v = (...vs) => ({
    data: '2026-12-01',
    descricao: 'x',
    valor: vs[0],
    valores: vs.map((n) => ({ v: n, marcado: false })),
  });
  assert.equal(
    interpretar({ itens: [v(100, 5), v(200, 7)], formato: 'pdf', linhas: ['Total desta fatura\t3,00'] }, HOJE).itens[0]
      .valor,
    -100,
  );
  assert.equal(
    interpretar({ itens: [v(100, 5), v(200, 7)], formato: 'pdf', linhas: ['Total desta fatura\t0,12'] }, HOJE).itens[0]
      .valor,
    -5,
  );
});
