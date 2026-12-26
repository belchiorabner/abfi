import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { PluggyClient } from 'pluggy-sdk';
import { preparar, resumoDoMes } from '../public/js/nucleo.js';
import { abrirBanco } from '../server/banco.js';
import { criarServidor } from '../server/index.js';
import { converterTransacao, diaDe, explicarErro } from '../public/js/motor/conversao.js';

const HOJE = '2026-12-20',
  ITEM = '8f3c1a2b-0000-4000-8000-000000000001';
const jwt =
  [{ alg: 'none' }, { exp: 4102444800 }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') +
  '.x';
const tx = (id, amount, type, date, mais = {}) => ({
  id,
  amount,
  type,
  date,
  description: id,
  currencyCode: 'BRL',
  amountInAccountCurrency: null,
  status: 'POSTED',
  categoryId: null,
  creditCardMetadata: null,
  ...mais,
});

let falha = null,
  dados,
  pluggy,
  app,
  url,
  cookie,
  b;
const inicial = () => ({
  item: {
    id: ITEM,
    status: 'UPDATED',
    connector: { name: 'Banco Teste' },
    lastUpdatedAt: '2026-12-20T09:00:00.000Z',
    consentExpiresAt: '2027-12-01T00:00:00.000Z',
  },
  contas: [
    {
      id: 'banco',
      type: 'BANK',
      subtype: 'CHECKING_ACCOUNT',
      name: 'Conta',
      number: '0001/12345-6',
      balance: 1500.55,
      currencyCode: 'BRL',
    },
    {
      id: 'cartao',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      name: 'Cartão',
      number: '4321',
      balance: 800,
      currencyCode: 'BRL',
      creditData: { creditLimit: 5000, availableCreditLimit: 4200, balanceDueDate: '2027-01-10T00:00:00.000Z' },
    },
  ],
  tx: {
    banco: [
      tx('salario', 5000, 'CREDIT', '2026-12-05T03:00:00.000Z', { categoryId: '01010000' }),
      tx('pagou-fatura', -650.4, 'DEBIT', '2026-12-10T15:00:00.000Z', { categoryId: '05070000' }),
      tx('luz', 120.1, 'DEBIT', '2026-12-12T03:00:00.000Z', { categoryId: '17020002' }),
    ],
    cartao: [
      tx('mercado', 200, 'DEBIT', '2026-12-08T03:00:00.000Z', { categoryId: '10000000' }),
      tx('credito-recebido', -650.4, 'CREDIT', '2026-12-11T03:00:00.000Z'),
      tx('pendente', 90, 'DEBIT', '2026-12-19T03:00:00.000Z', { status: 'PENDING' }),
    ],
  },
  faturas: [
    {
      id: 'f1',
      dueDate: '2026-12-10T00:00:00.000Z',
      billClosingDate: '2026-12-03T00:00:00.000Z',
      totalAmount: 650.4,
      payments: [],
    },
  ],
  investimentos: Array.from({ length: 501 }, (_, i) => ({
    id: `inv${i}`,
    name: `CDB ${i}`,
    type: 'FIXED_INCOME',
    subtype: 'CDB',
    balance: 10.5,
    amountOriginal: 10,
    amountProfit: 0.5,
    currencyCode: 'BRL',
    rate: 110,
    rateType: 'CDI',
    status: 'ACTIVE',
  })).concat({ id: 'zerado', name: 'x', type: 'FIXED_INCOME', balance: 0, status: 'TOTAL_WITHDRAWAL' }),
});

const chamar = async (metodo, caminho, corpo, mais = {}) => {
  const r = await fetch(url + caminho, {
    method: metodo,
    headers: { 'x-abfi': '1', 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...mais },
    body: metodo === 'GET' ? undefined : JSON.stringify(corpo ?? {}),
  });
  const c = r.headers.get('set-cookie');
  if (c) cookie = c.split(';')[0];
  return { status: r.status, corpo: await r.json(), cabecalhos: r.headers };
};
const estado = async () => preparar((await chamar('GET', '/api/estado')).corpo);

before(async () => {
  dados = inicial();
  pluggy = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'),
      q = u.searchParams;
    const mandar = (s, c) => {
      res.writeHead(s, { 'content-type': 'application/json' });
      res.end(JSON.stringify(c));
    };
    if (u.pathname === '/auth') {
      let s = '';
      for await (const p of req) s += p;
      return JSON.parse(s).clientSecret === 'certo'
        ? mandar(200, { apiKey: jwt })
        : mandar(401, { code: 401, message: 'Client keys are invalid' });
    }
    if (req.headers['x-api-key'] !== jwt) return mandar(403, { code: 403, message: 'x' });
    if (falha && u.pathname.startsWith(falha)) return mandar(500, { code: 500, message: 'x' });
    if (u.pathname.startsWith('/items/'))
      return u.pathname.endsWith(ITEM)
        ? mandar(200, dados.item)
        : mandar(404, { code: 404, message: 'item not found' });
    if (u.pathname === '/accounts') return mandar(200, { results: dados.contas, page: 1, total: 2, totalPages: 1 });
    if (u.pathname === '/v2/transactions') {
      // duas páginas por cursor, com caracteres que exigem codificação
      const lista = dados.tx[q.get('accountId')] ?? [];
      return q.get('after') === 'a+b/c='
        ? mandar(200, { results: lista.slice(2), next: null })
        : mandar(200, { results: lista.slice(0, 2), next: `?accountId=x&after=${encodeURIComponent('a+b/c=')}` });
    }
    if (u.pathname === '/bills') return mandar(200, { results: dados.faturas, page: 1, totalPages: 1 });
    if (u.pathname === '/investments') {
      const p = +q.get('page'),
        t = +q.get('pageSize');
      return mandar(200, {
        results: dados.investimentos.slice((p - 1) * t, p * t),
        page: p,
        totalPages: Math.ceil(dados.investimentos.length / t),
      });
    }
    mandar(404, {});
  });
  await new Promise((r) => pluggy.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${pluggy.address().port}`;
  b = abrirBanco(':memory:');
  b.gravar('contas', { id: 'c-carteira', origem: 'manual', tipo: 'BANK', nome: 'Carteira' });
  app = criarServidor({ b, hoje: () => HOJE, criarCliente: (c) => new PluggyClient({ ...c, baseUrl }) }).servidor;
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${app.address().port}`;
  console.error = () => {};
});
after(() => {
  app.close();
  pluggy.close();
  app.closeAllConnections();
  pluggy.closeAllConnections();
});

test('sem sessão nada é lido; sem o cabeçalho próprio nada é gravado', async () => {
  assert.equal((await chamar('GET', '/api/estado')).status, 401);
  assert.equal((await chamar('POST', '/api/primeiro-acesso', { senha: 'senha-longa' }, { 'x-abfi': '0' })).status, 403);
  assert.equal((await chamar('POST', '/api/primeiro-acesso', { senha: 'curta' })).status, 400);
  assert.equal((await chamar('POST', '/api/primeiro-acesso', { senha: 'senha-longa' })).status, 200);
  assert.equal((await chamar('POST', '/api/primeiro-acesso', { senha: 'outra-senha' })).status, 409);
  assert.equal((await chamar('GET', '/api/estado')).status, 200);
});
test('arquivos: serve o app e não deixa sair da pasta pública', async () => {
  for (const c of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/data/abfi.db', '/.env', '/js/', '/%'])
    assert.ok((await fetch(url + c)).status >= 400, c);
  const r = await fetch(url + '/js/nucleo.js');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
});
test('credencial errada explica o que fazer; a certa é guardada e nunca volta inteira', async () => {
  const r = await chamar('PUT', '/api/pluggy', { clientId: 'abc-1234', clientSecret: 'errado' });
  assert.equal(r.status, 400);
  assert.match(r.corpo.erro, /recusou o acesso/);
  assert.equal((await chamar('PUT', '/api/pluggy', { clientId: 'abc-1234', clientSecret: 'certo' })).status, 200);
  const e = await chamar('GET', '/api/estado');
  assert.deepEqual(e.corpo.pluggy, { configurado: true, origem: 'app', final: '1234' });
  assert.ok(!JSON.stringify(e.corpo).includes('certo'));
});
test('itemId inválido ou de outro lugar é recusado com orientação', async () => {
  assert.match((await chamar('POST', '/api/conexoes', { itemId: 'xyz' })).corpo.erro, /formato/);
  assert.match(
    (await chamar('POST', '/api/conexoes', { itemId: ITEM.replace(/1$/, '9') })).corpo.erro,
    /Conexões na API/,
  );
});
test('primeira sincronização: sinais, páginas, fatura paga e investimentos', async () => {
  assert.equal((await chamar('POST', '/api/conexoes', { itemId: ITEM })).status, 200);
  const e = await estado(),
    v = Object.fromEntries(e.lancamentos.map((l) => [l.id, l]));
  assert.equal(e.lancamentos.length, 6);
  assert.equal(v.salario.valor, 500000);
  assert.equal(v.luz.valor, -12010);
  assert.equal(v.mercado.valor, -20000);
  assert.equal(v['credito-recebido'].valor, 65040);
  assert.equal(v['pagou-fatura'].categoria.id, 'pagamento-cartao');
  assert.equal(v['credito-recebido'].categoria.id, 'pagamento-cartao');
  const r = resumoDoMes(e.lancamentos, '2026-12', HOJE);
  assert.deepEqual([r.entrou, r.saiu, r.faturas, r.cartao], [500000, 12010 + 65040, 65040, 20000 + 9000]);
  assert.equal(e.investimentos.length, 501);
  assert.equal(e.investimentos[0].saldo, 1050);
  assert.deepEqual(e.historico, [{ data: HOJE, contas: 150055, cartoes: 80000, investimentos: 501 * 1050, bens: 0 }]);
  assert.equal(e.contas.find((c) => c.id === 'cartao').vencimento, '2027-01-10');
});
test('cartão cadastrado à mão: fatura vira dívida, acha o pagamento e conta como gasto uma vez', async () => {
  const c0 = await estado(),
    saldoAntes = c0.historico.at(-1).cartoes;
  assert.equal(
    (
      await chamar('POST', '/api/cartoes', {
        nome: 'Cartão Litoral',
        total: 12345,
        vencimento: '2026-12-28',
        paga: false,
      })
    ).status,
    200,
  );
  let e = await estado(),
    k = e.contas.find((c) => c.nome === 'Cartão Litoral'),
    f = e.faturas.find((x) => x.contaId === k.id);
  assert.deepEqual([k.tipo, k.origem, k.saldo, f.total, f.pago], ['CREDIT', 'manual', 12345, 12345, 0]);
  assert.equal(e.historico.at(-1).cartoes, saldoAntes + 12345);
  // Não aceita lançamento, segunda fatura no mesmo mês, nem mexer em fatura que veio do banco.
  assert.equal(
    (
      await chamar('POST', '/api/lancamentos', {
        itens: [{ contaId: k.id, data: HOJE, valor: -100, descricao: 'x', categoriaId: 'outros' }],
      })
    ).status,
    404,
  );
  assert.equal(
    (await chamar('POST', '/api/faturas', { contaId: k.id, total: 1, vencimento: '2026-12-02' })).status,
    400,
  );
  assert.equal((await chamar('PATCH', '/api/faturas/f1', { total: 1, vencimento: '2026-12-02' })).status, 404);
  assert.equal((await chamar('DELETE', '/api/cartoes/cartao')).status, 404);
  // O débito de R$ 120,10 é a conta de luz. O valor igual não basta para ele virar pagamento: é preciso você dizer que é.
  assert.equal(
    (await chamar('PATCH', `/api/faturas/${f.id}`, { total: 12010, vencimento: '2026-12-15', paga: false })).status,
    200,
  );
  e = await estado();
  assert.deepEqual(
    [e.faturas.find((x) => x.contaId === k.id).pago, e.lancamentos.find((l) => l.id === 'luz').categoria.id],
    [0, 'moradia'],
  );
  await chamar('PATCH', '/api/lancamentos/luz', {
    categoriaId: 'cartao-externo',
    descricao: 'luz',
    nota: '',
    ignorada: false,
  });
  e = await estado();
  f = e.faturas.find((x) => x.contaId === k.id);
  const luz = e.lancamentos.find((l) => l.id === 'luz');
  assert.deepEqual(
    [f.pago, luz.categoria.id, luz.contabiliza, e.contas.find((c) => c.id === k.id).saldo],
    [12010, 'cartao-externo', true, 0],
  );
  await chamar('POST', '/api/sincronizar');
  e = await estado();
  assert.equal(e.lancamentos.find((l) => l.id === 'luz').categoria.id, 'cartao-externo');
  assert.equal(e.lancamentos.find((l) => l.id === 'pagou-fatura').categoria.id, 'pagamento-cartao');
  await chamar('PATCH', '/api/lancamentos/luz', { categoriaId: null, descricao: 'luz', nota: '', ignorada: false });
  await chamar('DELETE', `/api/cartoes/${k.id}`);
  await chamar('POST', '/api/sincronizar');
  e = await estado();
  assert.equal(
    e.faturas.some((x) => x.contaId === k.id),
    false,
  );
  assert.notEqual(e.lancamentos.find((l) => l.id === 'luz').categoria.id, 'cartao-externo');
  assert.equal(e.historico.at(-1).cartoes, saldoAntes);
});
test('repetir a sincronização não duplica nem perde o que você editou', async () => {
  await chamar('PATCH', '/api/lancamentos/mercado', {
    categoriaId: 'lazer',
    nota: 'festa',
    descricao: 'Mercado da festa',
  });
  await chamar('PATCH', '/api/lancamentos/pendente', { categoriaId: 'viagem' });
  dados.tx.cartao[2] = tx('confirmada', 90, 'DEBIT', '2026-12-20T03:00:00.000Z'); // a pendente foi confirmada com outro ID
  await chamar('POST', '/api/sincronizar');
  const e = await estado(),
    v = Object.fromEntries(e.lancamentos.map((l) => [l.id, l]));
  assert.equal(e.lancamentos.length, 6);
  assert.deepEqual([v.mercado.categoria.id, v.mercado.nota, v.mercado.titulo], ['lazer', 'festa', 'Mercado da festa']);
  assert.equal(v.pendente, undefined);
  assert.equal(v.confirmada.categoria.id, 'viagem');
});
test('falha parcial mantém os dados anteriores e avisa', async () => {
  falha = '/investments';
  dados.contas[0].balance = 2000;
  await chamar('POST', '/api/sincronizar');
  let e = await estado();
  assert.equal(e.investimentos.length, 501);
  assert.equal(e.contas.find((c) => c.id === 'banco').saldo, 200000);
  assert.match(e.conexoes[0].avisos, /Investimentos/);
  falha = '/items';
  await chamar('POST', '/api/sincronizar');
  e = await estado();
  assert.equal(e.lancamentos.length, 6);
  assert.match(e.conexoes[0].erro, /erro 500/);
  falha = null;
  dados.item.status = 'UPDATING';
  dados.tx.banco = [];
  dados.investimentos = [];
  await chamar('POST', '/api/sincronizar');
  e = await estado();
  assert.equal(e.lancamentos.length, 6);
  assert.equal(e.investimentos.length, 501);
  assert.equal(e.conexoes[0].erro, null);
  dados = inicial();
  dados.investimentos.length = 2;
  await chamar('POST', '/api/sincronizar');
  e = await estado();
  assert.equal(e.investimentos.length, 2);
});
test('lançamentos manuais: conta manual, parcelas, edição e exclusão das próximas', async () => {
  const item = { contaId: 'c-carteira', data: '2026-12-01', descricao: 'Curso', valor: -3000, categoriaId: 'educacao' };
  assert.equal((await chamar('POST', '/api/lancamentos', { itens: [{ ...item, contaId: 'banco' }] })).status, 404);
  assert.equal((await chamar('POST', '/api/lancamentos', { itens: [{ ...item, valor: 1.5 }] })).status, 400);
  assert.equal((await chamar('POST', '/api/lancamentos', { itens: [{ ...item, data: '2026-02-30' }] })).status, 400);
  await chamar('POST', '/api/lancamentos', {
    itens: ['2026-12-01', '2027-01-01', '2027-02-01'].map((data, i) => ({
      ...item,
      data,
      parcela: i + 1,
      parcelas: 3,
    })),
  });
  let e = await estado(),
    curso = e.lancamentos.filter((l) => l.titulo === 'Curso');
  assert.equal(curso.length, 3);
  assert.equal(e.contas.find((c) => c.id === 'c-carteira').saldo, -3000);
  const segunda = curso.find((l) => l.data === '2027-01-01');
  await chamar('PATCH', `/api/lancamentos/${segunda.id}`, { ...item, data: '2027-01-02', valor: -4000 });
  await chamar('DELETE', `/api/lancamentos/${segunda.id}`, { proximas: true });
  e = await estado();
  assert.equal(e.lancamentos.filter((l) => l.titulo === 'Curso').length, 1);
  assert.equal((await chamar('DELETE', '/api/lancamentos/luz')).status, 404);
});
test('orçamento, meta, regra, categoria e posição manual', async () => {
  assert.equal((await chamar('PUT', '/api/orcamentos/mercado', { limite: 90000 })).status, 200);
  assert.equal((await chamar('PUT', '/api/orcamentos/nao-existe', { limite: 1 })).status, 400);
  assert.equal(
    (await chamar('POST', '/api/metas', { nome: 'Reserva', alvo: 1000000, guardado: 0, prazo: '2027-06-01' })).status,
    200,
  );
  assert.equal((await chamar('POST', '/api/regras', { texto: 'LUZ', categoriaId: 'lazer' })).status, 200);
  assert.equal((await chamar('POST', '/api/categorias', { nome: 'Escritório', tipo: 'despesa' })).status, 200);
  assert.equal(
    (await chamar('POST', '/api/investimentos', { nome: 'Bitcoin', subtipo: 'CRIPTO', saldo: 200, aplicado: 150 }))
      .status,
    200,
  );
  let e = await estado();
  const cat = e.categorias[0];
  assert.equal(e.lancamentos.find((l) => l.id === 'luz').categoria.id, 'lazer');
  assert.equal(e.investimentos.find((i) => i.nome === 'Bitcoin').resultado, 50);
  await chamar('PATCH', '/api/lancamentos/mercado', { categoriaId: cat.id });
  await chamar('DELETE', `/api/categorias/${cat.id}`);
  e = await estado();
  assert.equal(e.lancamentos.find((l) => l.id === 'mercado').categoria.id, 'mercado');
});
test('conferência: o que você marca como certo fica guardado e pode voltar', async () => {
  assert.deepEqual((await estado()).conferidos, []);
  await chamar('POST', '/api/conferidos', { chave: 'repetido:a,b' });
  await chamar('POST', '/api/conferidos', { chave: 'repetido:a,b' });
  assert.deepEqual((await estado()).conferidos, ['repetido:a,b']);
  assert.equal((await chamar('POST', '/api/conferidos', {})).status, 400);
  await chamar('DELETE', '/api/conferidos');
  assert.deepEqual((await estado()).conferidos, []);
});
test('remover o banco apaga só o que veio dele', async () => {
  assert.equal((await chamar('DELETE', `/api/conexoes/${ITEM}`)).status, 200);
  const e = await estado();
  assert.deepEqual(
    [e.contas.map((c) => c.id), e.investimentos.map((i) => i.nome), e.faturas.length],
    [['c-carteira'], ['Bitcoin'], 0],
  );
});
test('senha errada bloqueia depois de cinco tentativas; sair encerra a sessão', async () => {
  await chamar('POST', '/api/sair');
  assert.equal((await chamar('GET', '/api/estado')).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await chamar('POST', '/api/entrar', { senha: 'x' })).status, 401);
  assert.equal((await chamar('POST', '/api/entrar', { senha: 'senha-longa' })).status, 429);
});
test('datas da Pluggy: fuso de Brasília sem recuar datas sem hora', () => {
  assert.equal(diaDe('2026-12-15T03:00:00.000Z'), '2026-12-15');
  assert.equal(diaDe('2026-12-15T00:00:00.000Z'), '2026-12-15');
  assert.equal(diaDe('2026-12-15T01:30:00.000Z'), '2026-12-14');
  assert.equal(diaDe(new Date('2026-12-15T12:00:00Z')), '2026-12-15');
  assert.equal(diaDe('2026-12-15'), '2026-12-15');
  assert.equal(diaDe(null), null);
});
test('casos da conversão: parcelas, moeda estrangeira, mesma titularidade e estorno', () => {
  const cartao = { id: 'k', tipo: 'CREDIT', moeda: 'BRL' },
    banco = { id: 'b', tipo: 'BANK', moeda: 'BRL' };
  const parc = (date) =>
    converterTransacao(
      tx('p', 50, 'DEBIT', date, {
        creditCardMetadata: { installmentNumber: 3, totalInstallments: 10, purchaseDate: '2026-10-31T03:00:00.000Z' },
      }),
      cartao,
    ).data;
  assert.equal(parc('2026-10-31T03:00:00.000Z'), '2026-12-31');
  assert.equal(parc('2026-12-05T03:00:00.000Z'), '2026-12-05');
  const usd = converterTransacao(
    tx('u', 10, 'DEBIT', '2026-12-05', { currencyCode: 'USD', amountInAccountCurrency: 55.9 }),
    cartao,
  );
  assert.deepEqual([usd.valor, usd.moeda], [-5590, 'BRL']);
  assert.equal(converterTransacao(tx('u', 10, 'DEBIT', '2026-12-05', { currencyCode: 'USD' }), cartao).moeda, 'USD');
  const doc = { documentNumber: { value: '111.222.333-44' } };
  assert.equal(
    converterTransacao(
      tx('s', -10, 'DEBIT', '2026-12-05', {
        categoryId: '05070000',
        paymentData: { payer: doc, receiver: { documentNumber: { value: '11122233344' } } },
      }),
      banco,
    ).categoriaAuto,
    'entre-contas',
  );
  const estorno = converterTransacao(
    tx('e', -30, 'CREDIT', '2026-12-05', { categoryId: '08000000', description: 'Estorno loja' }),
    cartao,
  );
  assert.deepEqual([estorno.valor, estorno.categoriaAuto], [3000, 'compras']);
  assert.equal(
    converterTransacao(tx('g', -30, 'CREDIT', '2026-12-05', { description: 'Pagamento recebido' }), cartao)
      .categoriaAuto,
    'pagamento-cartao',
  );
});
test('erros da Pluggy viram orientação (respostas copiadas da API real)', () => {
  assert.match(
    explicarErro({ code: 401, codeDescription: 'CLIENT_KEYS_UNAUTHORIZED', message: 'client keys are invalid' }),
    /recusou o acesso/,
  );
  assert.match(
    explicarErro({
      response: {
        statusCode: 400,
        body: { code: 400, codeDescription: 'INVALID_PARAMETERS', message: 'clientId must be a UUID' },
      },
    }),
    /Client ID ou o Client Secret está incompleto/,
  );
  assert.match(
    explicarErro({
      code: 403,
      codeDescription: 'API_KEY_MISSING_OR_INVALID',
      message: 'Missing or invalid authorization token',
    }),
    /recusou o acesso/,
  );
  assert.match(explicarErro({ code: 403, message: 'Forbidden' }), /não liberou este dado/);
  assert.match(explicarErro({ code: 'ENOTFOUND', message: 'getaddrinfo' }), /sem conexão/);
});
