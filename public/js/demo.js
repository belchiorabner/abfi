// Demonstração: dados fictícios gerados a partir de hoje. Nada aqui é real e nada é gravado.
import { dataLocal, mesDe, nomesDaCompra, patrimonio, soma, somarDias, somarMeses } from './nucleo.js';

const hoje = dataLocal(),
  mesAtual = mesDe(hoje);
let semente = 7;
const sorte = () => {
  semente = (semente * 1103515245 + 12345) % 2147483648;
  return semente / 2147483648;
};
const entre = (a, b) => Math.round((a + sorte() * (b - a)) * 100);
let seq = 0;
const novoId = () => `demo-${++seq}`;

const e = {
  contas: [
    {
      id: 'aurora',
      nome: 'Conta corrente',
      instituicao: 'Banco Aurora',
      final: '4102',
      tipo: 'BANK',
      saldo: 1284735,
      origem: 'pluggy',
    },
    {
      id: 'poupa',
      nome: 'Conta de reserva',
      instituicao: 'Banco Vértice',
      final: '8830',
      tipo: 'BANK',
      saldo: 421090,
      origem: 'pluggy',
    },
    { id: 'carteira', nome: 'Carteira', tipo: 'BANK', saldo: 0, saldoInicial: 60000, origem: 'manual' },
    {
      id: 'cartao',
      nome: 'Aurora Black',
      instituicao: 'Banco Aurora',
      final: '7719',
      tipo: 'CREDIT',
      saldo: 0,
      limite: 1800000,
      origem: 'pluggy',
    },
    { id: 'avulso', nome: 'Cartão Litoral', tipo: 'CREDIT', saldo: 0, origem: 'manual' },
  ].map((c) => ({ moeda: 'BRL', ativa: 1, ...c })),
  transacoes: [],
  faturas: [],
  regras: [],
  categorias: [],
  historico: [],
  investimentos: [
    [
      'Tesouro IPCA+ 2035',
      'FIXED_INCOME',
      'TREASURY',
      'Corretora Norte',
      4821340,
      4100000,
      { indexador: 'IPCA', taxaFixa: 6.12, vencimento: '2035-05-15' },
    ],
    [
      'CDB Banco Vértice',
      'FIXED_INCOME',
      'CDB',
      'Banco Vértice',
      3140025,
      2800000,
      { indexador: 'CDI', taxa: 108, vencimento: somarDias(hoje, 19) },
    ],
    [
      'LCA Banco Aurora',
      'FIXED_INCOME',
      'LCA',
      'Banco Aurora',
      2075510,
      2000000,
      { indexador: 'CDI', taxa: 93, vencimento: somarDias(hoje, 240) },
    ],
    ['Fundo Multimercado Serra', 'MUTUAL_FUND', 'MULTIMARKET_FUND', 'Corretora Norte', 1689000, 1750000, {}],
    ['Ações da carteira Norte', 'EQUITY', 'STOCK', 'Corretora Norte', 2264480, 1980000, {}],
    ['Fundos imobiliários', 'EQUITY', 'REAL_ESTATE_FUND', 'Corretora Norte', 1312070, 1340000, {}],
    ['Bitcoin', null, 'CRIPTO', 'Carteira própria', 612000, 450000, { origem: 'manual' }],
  ].map(([nome, tipo, subtipo, instituicao, saldo, aplicado, x]) => ({
    id: novoId(),
    origem: 'pluggy',
    nome,
    tipo,
    subtipo,
    instituicao,
    saldo,
    aplicado,
    resultado: saldo - aplicado,
    moeda: 'BRL',
    ...x,
  })),
  bens: [
    ['IMOVEL', 'Apartamento na praia', 38000000, 14250000],
    ['VEICULO', 'Carro', 7180000, 0],
  ].map(([tipo, nome, valor, divida]) => ({
    id: novoId(),
    tipo,
    nome,
    valor,
    divida,
    avaliadoEm: somarDias(hoje, -40),
  })),
  orcamentos: [
    ['alimentacao', 110000],
    ['mercado', 220000],
    ['transporte', 90000],
    ['lazer', 60000],
    ['compras', 120000],
  ].map(([categoriaId, limite]) => ({ categoriaId, limite })),
  metas: [
    {
      id: 'm1',
      nome: 'Reserva de emergência',
      alvo: 6000000,
      guardado: 4150000,
      prazo: `${somarMeses(mesAtual, 10)}-01`,
    },
    { id: 'm2', nome: 'Viagem a Portugal', alvo: 1800000, guardado: 520000, prazo: `${somarMeses(mesAtual, 7)}-01` },
  ],
  // [nome, valor, dia, como aparece no extrato, no cartão]
  fixas: [
    ['Salário', 1460000, 5, 'Salário'],
    ['Aluguel', -320000, 1, 'Aluguel'],
    ['Condomínio', -78000, 1, 'Condomínio'],
    ['Plano de saúde', -89000, 6, 'Plano de saúde'],
    ['Luz', -20000, 9, 'Energia elétrica'],
    ['Diarista', -36000, 28, ''],
    ['Streaming de vídeo', -5590, 4, 'Streaming de vídeo', 1],
  ].map(([nome, valor, dia, texto, noCartao = 0]) => ({
    id: novoId(),
    nome,
    valor,
    dia,
    texto: texto || null,
    noCartao,
    criadaEm: `${somarMeses(mesAtual, -6)}-01`,
    meses: {},
  })),
  conexoes: [
    { id: 'x1', instituicao: 'Banco Aurora', consentimentoAte: somarDias(hoje, 290) },
    { id: 'x2', instituicao: 'Banco Vértice', consentimentoAte: somarDias(hoje, 290) },
    { id: 'x3', instituicao: 'Corretora Norte', consentimentoAte: somarDias(hoje, 11) },
  ].map((c) => ({
    status: 'UPDATED',
    erro: null,
    avisos: null,
    atualizadoEm: `${hoje}T09:12:00.000Z`,
    sincronizadoEm: new Date().toISOString(),
    ...c,
  })),
  pluggy: { configurado: true, origem: 'app', final: 'demo' },
  sincronizando: false,
  conferidos: [],
};
const lancar = (data, contaId, descricao, valor, categoriaAuto, mais = {}) =>
  e.transacoes.push({
    id: novoId(),
    contaId,
    origem: contaId === 'carteira' ? 'manual' : 'pluggy',
    data,
    descricao,
    valor,
    moeda: 'BRL',
    status: 'POSTED',
    categoriaAuto,
    pareada: 0,
    ignorada: 0,
    categoriaUsuario: null,
    descricaoUsuario: null,
    nota: null,
    ...mais,
  });

let faturaAnterior = 0;
for (let i = -11; i <= 0; i++) {
  const mes = somarMeses(mesAtual, i),
    d = (n) => `${mes}-${String(n).padStart(2, '0')}`,
    passou = (n) => d(n) <= hoje;
  const dia = () => 1 + Math.floor(sorte() * 28);
  const conta = (n, ...r) => passou(n) && lancar(d(n), ...r);
  conta(5, 'aurora', 'Salário', 1460000, 'salario');
  if (i % 2 === 0) conta(12, 'aurora', 'Pix recebido Consultoria', entre(1400, 3600), 'honorarios');
  conta(1, 'aurora', 'Aluguel', -320000, 'moradia');
  conta(1, 'aurora', 'Condomínio', -78000, 'moradia');
  conta(9, 'aurora', 'Energia elétrica', -entre(140, 260), 'moradia');
  conta(11, 'aurora', 'Internet fibra', -11990, 'servicos');
  conta(6, 'aurora', 'Plano de saúde', -89000, 'saude');
  conta(7, 'aurora', 'Aplicação CDB', -200000, 'aplicacoes');
  conta(8, 'aurora', 'Pix para reserva', -60000, 'entre-contas');
  conta(8, 'poupa', 'Pix de conta própria', 60000, 'entre-contas');
  conta(20, 'poupa', 'Rendimento', entre(18, 34), 'rendimentos');
  const inicio = seq,
    antes = e.transacoes.length;
  const cartao = (n, desc, v, cat, mais) => conta(n, 'cartao', desc, v, cat, mais);
  for (let k = 0; k < 6; k++)
    cartao(dia(), ['Supermercado Lume', 'Hortifruti da Vila', 'Empório Central'][k % 3], -entre(90, 460), 'mercado');
  for (let k = 0; k < 9; k++)
    cartao(
      i === 0 ? 1 + k * 2 : dia(),
      ['Restaurante Sálvia', 'Delivery Prato Feito', 'Café Esquina', 'Bar do Porto'][k % 4],
      -(i === 0 ? entre(120, 210) : entre(28, 150)),
      'alimentacao',
    );
  for (let k = 0; k < 5; k++)
    cartao(dia(), ['Corrida por aplicativo', 'Posto Avenida', 'Estacionamento'][k % 3], -entre(18, 210), 'transporte');
  cartao(4, 'Streaming de vídeo', -5590, 'digital');
  cartao(4, 'Streaming de música', -2190, 'digital');
  cartao(15, 'Armazenamento em nuvem', -1490, 'digital');
  cartao(i === 0 ? 1 : dia(), 'Cinema', -entre(60, 180), 'lazer');
  cartao(dia(), 'Livraria Página Dois', -entre(50, 240), 'compras');
  cartao(dia(), 'Farmácia Sol', -entre(25, 190), 'saude');
  if (i >= -4)
    cartao(16, `Notebook ${i + 5}/10`, -54900, 'compras', {
      parcela: i + 5,
      parcelas: 10,
      dataCompra: `${somarMeses(mesAtual, -4)}-16`,
    });
  const total = -e.transacoes
    .slice(antes)
    .filter((t) => t.contaId === 'cartao' && inicio < seq)
    .reduce((s, t) => s + t.valor, 0);
  if (faturaAnterior) {
    conta(10, 'aurora', 'Pagamento fatura Aurora Black', -faturaAnterior, 'pagamento-cartao');
    conta(10, 'cartao', 'Pagamento recebido', faturaAnterior, 'pagamento-cartao');
    e.faturas.push({
      id: novoId(),
      contaId: 'cartao',
      fechamento: somarDias(d(1), -1),
      vencimento: d(10),
      total: faturaAnterior,
      minimo: Math.round(faturaAnterior * 0.15),
      pago: passou(10) ? faturaAnterior : 0,
    });
  }
  if (i === 0)
    Object.assign(
      e.contas.find((c) => c.id === 'cartao'),
      { saldo: total + 5 * 54900 + (passou(10) ? 0 : faturaAnterior), vencimento: `${somarMeses(mes, 1)}-10` },
    );
  faturaAnterior = total;
}
for (let k = 0; k < 2; k++) lancar(somarDias(hoje, -3), 'cartao', 'Posto Avenida', -18000, 'transporte');
lancar(somarDias(hoje, -6), 'carteira', 'Feira de domingo', -8600, 'outros', { categoriaUsuario: 'mercado' });
Object.assign(
  e.contas.find((c) => c.id === 'cartao'),
  { limiteDisponivel: 1800000 - e.contas.find((c) => c.id === 'cartao').saldo },
);

for (let i = -3; i <= 1; i++) {
  const vencimento = `${somarMeses(mesAtual, i)}-08`,
    total = [81240, 64990, 129415, 90870, 118260][i + 3];
  e.faturas.push({
    id: novoId(),
    contaId: 'avulso',
    fechamento: null,
    vencimento,
    total,
    minimo: null,
    pago: vencimento <= hoje ? total : 0,
  });
}
const manuais = () =>
  e.contas
    .filter((c) => c.origem === 'manual')
    .forEach((c) => {
      if (c.tipo === 'CREDIT') {
        c.saldo = e.faturas.filter((f) => f.contaId === c.id).reduce((s, f) => s + Math.max(0, f.total - f.pago), 0);
        return;
      }
      c.saldo =
        c.saldoInicial +
        e.transacoes.filter((t) => t.contaId === c.id && t.data <= hoje).reduce((s, t) => s + t.valor, 0);
    });
manuais();
{
  const p = patrimonio(e.contas, e.investimentos, e.bens);
  for (let s = 52; s >= 0; s--) {
    const f = 1 - s * 0.0046 - (s ? (sorte() - 0.5) * 0.012 : 0);
    e.historico.push({
      data: somarDias(hoje, -7 * s),
      contas: Math.round(p.contas * f),
      cartoes: s ? Math.round(p.cartoes * (0.8 + sorte() * 0.3)) : p.cartoes,
      investimentos: Math.round(p.investimentos * f),
      bens: p.bens,
    });
  }
}

const tirar = (lista, id) => {
  e[lista] = e[lista].filter((x) => x.id !== id);
};
const mudar = (lista, id, d) =>
  Object.assign(
    e[lista].find((x) => x.id === id),
    d,
  );
const posicao = (d) => ({ ...d, resultado: d.aplicado == null ? null : d.saldo - d.aplicado });
const rotas = {
  'POST lancamentos': (_, d) => {
    const serie = d.itens.length > 1 ? novoId() : null;
    for (const { categoriaId, ...i } of d.itens)
      lancar(i.data, i.contaId, i.descricao, i.valor, 'outros', {
        ...i,
        origem: 'manual',
        categoriaUsuario: categoriaId,
        serie,
      });
  },
  'PATCH lancamentos': (id, { categoriaId, ...d }) => {
    const t = e.transacoes.find((x) => x.id === id),
      manual = t.origem === 'manual';
    for (const x of nomesDaCompra(e.transacoes, id, !manual && d.descricao === t.descricao ? null : d.descricao))
      e.transacoes.find((y) => y.id === x.id)[manual ? 'descricao' : 'descricaoUsuario'] =
        !manual && x.nome === x.descricao ? null : x.nome;
    Object.assign(
      t,
      { categoriaUsuario: categoriaId, nota: d.nota, ignorada: d.ignorada ? 1 : 0 },
      t.origem === 'manual'
        ? { data: d.data, valor: d.valor, descricao: d.descricao }
        : { descricaoUsuario: d.descricao === t.descricao ? null : d.descricao },
    );
  },
  'DELETE lancamentos': (id, d) => {
    const t = e.transacoes.find((x) => x.id === id),
      saem = e.transacoes.filter((x) =>
        t.serie && (d?.leitura || d?.proximas) ? x.serie === t.serie && (d.leitura || x.data >= t.data) : x === t,
      );
    if (d?.leitura) e.contas.find((c) => c.id === t.contaId).saldoInicial += soma(saem, (x) => x.valor);
    e.transacoes = e.transacoes.filter((x) => !saem.includes(x));
  },
  'POST extratolido': (_, { contaId, nome, saldo, itens }) => {
    if (!contaId) {
      rotas['POST contas'](null, { nome, saldoInicial: 0 });
      contaId = e.contas.at(-1).id;
    }
    const serie = novoId();
    for (const { auto, categoriaId, ...i } of itens)
      lancar(i.data, contaId, i.descricao, i.valor, auto, { origem: 'arquivo', categoriaUsuario: categoriaId, serie });
    if (saldo)
      e.contas.find((c) => c.id === contaId).saldoInicial =
        saldo.valor -
        soma(
          e.transacoes.filter((t) => t.contaId === contaId && t.data <= saldo.data),
          (t) => t.valor,
        );
  },
  'POST contas': (_, d) =>
    e.contas.push({ id: novoId(), origem: 'manual', tipo: 'BANK', moeda: 'BRL', ativa: 1, ...d }),
  'PATCH contas': (id, d) => mudar('contas', id, d),
  'DELETE contas': (id) => {
    tirar('contas', id);
    e.transacoes = e.transacoes.filter((t) => t.contaId !== id);
  },
  'POST cartoes': (_, { nome, ...d }) => {
    const id = novoId();
    e.contas.push({ id, nome, tipo: 'CREDIT', origem: 'manual', moeda: 'BRL', ativa: 1, saldo: 0 });
    rotas['POST faturas'](null, { contaId: id, ...d });
  },
  'PATCH cartoes': (id, d) => mudar('contas', id, d),
  'DELETE cartoes': (id) => {
    tirar('contas', id);
    e.faturas = e.faturas.filter((f) => f.contaId !== id);
    e.transacoes = e.transacoes.filter((t) => t.contaId !== id);
  },
  'POST faturalida': (_, { itens, nome, contaId, paga, ...d }) => {
    if (!contaId) {
      contaId = novoId();
      e.contas.push({ id: contaId, nome, tipo: 'CREDIT', origem: 'manual', moeda: 'BRL', ativa: 1, saldo: 0 });
    }
    let f = e.faturas.find((x) => x.contaId === contaId && mesDe(x.vencimento) === mesDe(d.vencimento));
    if (!f) e.faturas.push((f = { id: novoId(), contaId, fechamento: null, minimo: null }));
    Object.assign(f, d, { pago: paga ? d.total : 0 });
    e.transacoes = e.transacoes.filter((t) => t.faturaId !== f.id);
    for (const { auto, categoriaId, ...i } of itens)
      lancar(i.data, contaId, i.descricao, i.valor, auto, {
        ...i,
        origem: 'arquivo',
        faturaId: f.id,
        categoriaUsuario: categoriaId,
      });
  },
  'POST faturas': (_, { paga, ...d }) =>
    e.faturas.push({ id: novoId(), fechamento: null, minimo: null, ...d, pago: paga ? d.total : 0 }),
  'PATCH faturas': (id, { paga, ...d }) => mudar('faturas', id, { ...d, pago: paga ? d.total : 0 }),
  'DELETE faturas': (id) => {
    tirar('faturas', id);
    e.transacoes = e.transacoes.filter((t) => t.faturaId !== id);
  },
  'PUT orcamentos': (id, { limite }) => {
    e.orcamentos = e.orcamentos.filter((o) => o.categoriaId !== id);
    if (limite) e.orcamentos.push({ categoriaId: id, limite });
  },
  'POST metas': (_, d) => e.metas.push({ id: novoId(), ...d }),
  'PATCH metas': (id, d) => mudar('metas', id, d),
  'DELETE metas': (id) => tirar('metas', id),
  'POST fixas': (_, d) => e.fixas.push({ id: novoId(), criadaEm: hoje, meses: {}, ...d, noCartao: d.noCartao ? 1 : 0 }),
  'PATCH fixas': (id, { mes, situacao, ...d }) => {
    mudar('fixas', id, { ...d, noCartao: d.noCartao ? 1 : 0 });
    const { meses } = e.fixas.find((f) => f.id === id);
    if (situacao) meses[mes] = situacao;
    else delete meses[mes];
  },
  'DELETE fixas': (id) => tirar('fixas', id),
  'POST investimentos': (_, d) => e.investimentos.push({ id: novoId(), origem: 'manual', moeda: 'BRL', ...posicao(d) }),
  'PATCH investimentos': (id, d) => mudar('investimentos', id, posicao(d)),
  'DELETE investimentos': (id) => tirar('investimentos', id),
  'POST posicoes': (_, d) => {
    for (const { id, ...i } of d.itens) rotas[id ? 'PATCH investimentos' : 'POST investimentos'](id, i);
    for (const id of d.excluir) tirar('investimentos', id);
  },
  'POST bens': (_, d) => e.bens.push({ id: novoId(), ...d, avaliadoEm: hoje }),
  'PATCH bens': (id, d) => mudar('bens', id, { ...d, avaliadoEm: hoje }),
  'DELETE bens': (id) => tirar('bens', id),
  'POST regras': (_, d) => {
    e.regras = e.regras.filter((r) => r.texto.toLowerCase() !== d.texto.toLowerCase());
    e.regras.push({ id: novoId(), ...d });
  },
  'DELETE regras': (id) => tirar('regras', id),
  'POST categorias': (_, d) => e.categorias.push({ id: novoId(), ...d }),
  'DELETE categorias': (id) => {
    tirar('categorias', id);
    e.transacoes.forEach((t) => {
      if (t.categoriaUsuario === id) t.categoriaUsuario = null;
    });
    e.regras = e.regras.filter((r) => r.categoriaId !== id);
    e.orcamentos = e.orcamentos.filter((o) => o.categoriaId !== id);
  },
  'POST conferidos': (_, d) => e.conferidos.push(d.chave),
  'DELETE conferidos': () => {
    e.conferidos = [];
  },
  'POST sincronizar': () => {},
};
export async function chamar(metodo, caminho, corpo) {
  const [, , recurso, id] = caminho.split('/');
  if (recurso === 'sessao') return { temSenha: true, dentro: true };
  if (recurso !== 'estado') {
    const f = rotas[`${metodo} ${recurso}`];
    if (!f) throw new Error('Isto só funciona no app instalado, não na demonstração.');
    f(id && decodeURIComponent(id), corpo);
    manuais();
    const p = patrimonio(e.contas, e.investimentos, e.bens);
    Object.assign(e.historico.at(-1), {
      contas: p.contas,
      cartoes: p.cartoes,
      investimentos: p.investimentos,
      bens: p.bens,
    });
  }
  return structuredClone(e);
}
