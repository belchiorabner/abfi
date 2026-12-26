// O que acontece com os dados ao longo do tempo: leituras incompletas, códigos que mudam, faturas e bancos conectados de novo. Tudo inventado.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { criarApi } from '../public/js/motor/api.js';
import { iniciar } from '../public/js/motor/banco.js';
import * as n from '../public/js/nucleo.js';
import { conferir } from '../public/js/suporte.js';
import { VERSAO } from '../public/js/versao.js';
import { abrirBanco } from '../server/banco.js';

const B1 = '11111111-0000-4000-8000-000000000001',
  B2 = '22222222-0000-4000-8000-000000000002',
  HOJE = '2026-12-26';
const conta = (id, saldo = 1000, mais = {}) => ({
  id,
  type: 'BANK',
  subtype: 'CHECKING_ACCOUNT',
  name: 'Conta',
  number: '0001-9',
  balance: saldo,
  currencyCode: 'BRL',
  ...mais,
});
const cartao = (id, saldo = 500, mais = {}) => ({
  id,
  type: 'CREDIT',
  subtype: 'CREDIT_CARD',
  name: 'Cartão',
  number: '1234',
  balance: saldo,
  currencyCode: 'BRL',
  creditData: { creditLimit: 5000, availableCreditLimit: 4500 },
  ...mais,
});
/** No cartão (id com "k"), compra é positiva, como a Pluggy manda. */
const tx = (id, em, date, amount, description, mais = {}) => ({
  id,
  em,
  date,
  amount,
  type: (em.startsWith('k') ? amount > 0 : amount < 0) ? 'DEBIT' : 'CREDIT',
  description,
  currencyCode: 'BRL',
  status: 'POSTED',
  ...mais,
});
const banco = (contas, lista = [], mais = {}) => ({ contas, tx: lista, ...mais });

async function abrir(bancos = {}, dia = HOJE) {
  const b = abrirBanco(':memory:'),
    relogio = { dia },
    desde = {};
  iniciar(b);
  const todas = (campo) => Object.values(bancos).flatMap((x) => x[campo] ?? []);
  const cliente = {
    getApiKey: async () => 'x',
    fetchAccounts: async (id) => ({ results: bancos[id].contas }),
    fetchInvestments: async () => ({ results: [], totalPages: 1 }),
    fetchItem: async (id) => ({
      id,
      connector: { name: 'Banco Teste' },
      status: bancos[id].status ?? 'UPDATED',
      statusDetail: bancos[id].statusDetail,
      lastUpdatedAt: `${relogio.dia}T09:00:00.000Z`,
    }),
    fetchCreditCardBills: async (id) => ({ results: todas('faturas').filter((f) => f.em === id), totalPages: 1 }),
    fetchAllTransactions: async (id, { dateFrom }) => {
      desde[id] = dateFrom;
      return todas('tx').filter((t) => t.em === id && t.date >= dateFrom);
    },
  };
  const api = criarApi({ b, criarCliente: () => cliente, hoje: () => relogio.dia }),
    pedir = (metodo, caminho, corpo = {}) => api.atender(metodo, `/api/${caminho}`, corpo);
  await pedir('PUT', 'pluggy', { clientId: 'inventado', clientSecret: 'inventado' });
  for (const id of Object.keys(bancos)) await pedir('POST', 'conexoes', { itemId: id });
  const estado = async () => n.preparar(await pedir('GET', 'estado')),
    um = async (id) => (await estado()).lancamentos.find((l) => l.id === id);
  return { b, relogio, desde, pedir, estado, um, buscar: () => pedir('POST', 'sincronizar') };
}
const real = (c) => `R$ ${(c / 100).toFixed(2)}`,
  avisos = (e, dia = HOJE) => n.avisos(e, dia, real, (d) => d).map((x) => x.texto);
const editar = (a, id, mais) =>
  a.pedir('PATCH', `lancamentos/${id}`, { categoriaId: null, descricao: 'x', nota: '', ignorada: false, ...mais });
const categorias = (e) => Object.fromEntries(e.lancamentos.map((l) => [l.id, l.categoria.id]));

test('a versão mostrada no app é a do pacote', () => {
  const ler = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')),
    trava = ler('package-lock.json');
  assert.deepEqual([VERSAO, trava.version, trava.packages[''].version], Array(3).fill(ler('package.json').version));
});

test('estorno e Pix de mesmo valor não viram pagamento de fatura; o pagamento de verdade, sim', async () => {
  const e = await (
      await abrir({
        [B1]: banco(
          [conta('c'), cartao('k')],
          [
            tx('loja', 'k', '2026-12-01', 200, 'LOJA'),
            tx('estorno', 'k', '2026-12-10', -50, 'ESTORNO LOJA', { categoryId: '08000000' }),
            tx('pix', 'c', '2026-12-11', -50, 'PIX ENVIADO JOAO', { categoryId: '05000000' }),
            tx('pago', 'c', '2026-12-05', -300, 'DEB AUT FATURA CARTAO'),
            tx('chegou', 'k', '2026-12-06', -300, 'CREDITO'),
            tx('boleto', 'c', '2026-12-15', -70, 'BOLETO 123'),
            tx('chegou2', 'k', '2026-12-16', -70, 'PAGAMENTO RECEBIDO'),
            tx('talvez', 'c', '2026-12-20', -80, 'PIX ENVIADO', { categoryId: '05000000' }),
            tx('talvez2', 'k', '2026-12-21', -80, 'CREDITO DIVERSO'),
          ],
        ),
      })
    ).estado(),
    c = categorias(e);
  assert.deepEqual([c.estorno, c.pix], ['compras', 'transferencias']);
  assert.deepEqual([c.pago, c.chegou, c.boleto, c.chegou2], Array(4).fill('pagamento-cartao'));
  // Sem nenhuma pista, o app não decide: pergunta na Conferência.
  assert.notEqual(c.talvez, 'pagamento-cartao');
  const g = conferir(e, HOJE);
  assert.deepEqual(
    g.map((x) => [x.tipo, x.casos.map((y) => y.itens.map((i) => i.id))]),
    [['talvez', [['talvez', 'talvez2']]]],
  );
});
test('dois débitos de mesmo valor: o pagamento fica com o que diz que é fatura', async () => {
  const e = await (
      await abrir({
        [B1]: banco(
          [conta('c'), cartao('k')],
          [
            tx('pix', 'c', '2026-12-10', -90, 'PIX MARIA'),
            tx('fat', 'c', '2026-12-08', -90, 'PAGTO CARTAO CREDITO'),
            tx('cred', 'k', '2026-12-10', -90, 'PAGAMENTO RECEBIDO'),
          ],
        ),
      })
    ).estado(),
    c = categorias(e);
  assert.equal(c.fat, 'pagamento-cartao');
  assert.notEqual(c.pix, 'pagamento-cartao');
});

test('extrato: sem buraco depois de meses sem abrir, e 12 meses de novo se a primeira leitura veio pela metade', async () => {
  const lista = Array.from({ length: 30 }, (_, i) =>
      tx(`t${i}`, 'c', n.somarDias('2026-03-01', i * 10), -10 - i, `LOJA ${i}`),
    ),
    bancos = { [B1]: banco([conta('c')], lista.slice(0, 1)) },
    a = await abrir(bancos, '2026-03-02');
  assert.equal(a.desde.c, '2025-03-02');
  await a.buscar();
  assert.equal(a.desde.c, n.somarDias('2026-03-02', -120));
  a.relogio.dia = HOJE;
  bancos[B1].tx = lista;
  await a.buscar();
  assert.equal(a.desde.c, '2026-01-31');
  assert.equal((await a.estado()).transacoes.length, 30);
  const meio = { [B1]: banco([conta('c')], lista.slice(20), { status: 'UPDATING' }) },
    m = await abrir(meio);
  assert.equal((await m.estado()).transacoes.length, 10);
  Object.assign(meio[B1], {
    status: 'UPDATED',
    statusDetail: { transactions: { isUpdated: false } },
    tx: lista.slice(15),
  });
  await m.buscar();
  assert.equal(m.desde.c, '2025-12-26');
  Object.assign(meio[B1], { statusDetail: { transactions: { isUpdated: true } }, tx: lista });
  await m.buscar();
  assert.equal((await m.estado()).transacoes.length, 30);
  await m.buscar();
  assert.equal(m.desde.c, n.somarDias(HOJE, -120));
});
test('leitura vazia não apaga nada; o que some de verdade sai e, se voltar, volta com as suas edições', async () => {
  const lista = Array.from({ length: 12 }, (_, i) => tx(`t${i}`, 'c', `2026-12-${10 + i}`, -10 - i, `LOJA ${i}`)),
    bancos = { [B1]: banco([conta('c')], lista) },
    a = await abrir(bancos);
  await editar(a, 't3', { categoriaId: 'lazer', descricao: 'Meu nome', nota: 'minha nota' });
  bancos[B1].tx = [];
  await a.buscar();
  let e = await a.estado();
  assert.equal(e.transacoes.length, 12);
  assert.match(e.conexoes[0].avisos, /lista incompleta/);
  bancos[B1].tx = lista.filter((t) => t.id !== 't3');
  await a.buscar();
  e = await a.estado();
  assert.equal(e.transacoes.length, 11);
  assert.equal(e.conexoes[0].avisos, null);
  bancos[B1].tx = lista;
  await a.buscar();
  const l = await a.um('t3');
  assert.deepEqual([l.titulo, l.categoria.id, l.nota], ['Meu nome', 'lazer', 'minha nota']);
  bancos[B1].tx = lista.filter((t) => t.id !== 't3');
  await a.buscar();
  a.relogio.dia = '2027-03-01';
  await a.buscar();
  assert.ok(!a.b.um("SELECT 1 AS sim FROM transacoes WHERE id = 't3'"));
  // Lista de contas vazia ou incompleta não desativa as contas.
  bancos[B1].contas = [];
  await a.buscar();
  assert.equal((await a.estado()).contas.find((c) => c.id === 'c').ativa, 1);
});
test('pendente que é confirmado com outro código e outro valor mantém edições e conferência', async () => {
  const bancos = {
      [B1]: banco(
        [conta('c'), cartao('k')],
        [
          tx('p', 'k', '2026-12-20', 100, 'RESTAURANTE', { status: 'PENDING' }),
          tx('x1', 'k', '2026-12-20', 30, 'PASSAGEM', { status: 'PENDING' }),
          tx('x2', 'k', '2026-12-20', 30, 'PASSAGEM', { status: 'PENDING' }),
        ],
      ),
    },
    a = await abrir(bancos);
  await editar(a, 'p', { categoriaId: 'lazer', descricao: 'Jantar', nota: 'aniversário' });
  await a.pedir('POST', 'conferidos', { chave: conferir(await a.estado(), HOJE)[0].casos[0].chave });
  bancos[B1].tx = [
    tx('q', 'k', '2026-12-22', 110, 'RESTAURANTE'),
    tx('y2', 'k', '2026-12-20', 30, 'PASSAGEM'),
    tx('y1', 'k', '2026-12-20', 30, 'PASSAGEM'),
  ];
  await a.buscar();
  const e = await a.estado(),
    l = await a.um('q');
  assert.equal(e.lancamentos.length, 3);
  assert.deepEqual([l.titulo, l.valor, l.categoria.id, l.nota], ['Jantar', -11000, 'lazer', 'aniversário']);
  assert.deepEqual(conferir(e, HOJE), []);
  // Uma compra confirmada que o banco cancelou não passa as edições para outra loja, mesmo com valor igual.
  const s = { [B1]: banco([cartao('k')], [tx('s1', 'k', '2026-12-10', 50, 'LIVRARIA')]) },
    o = await abrir(s);
  await editar(o, 's1', { descricao: 'Presente' });
  s[B1].tx = [tx('s2', 'k', '2026-12-13', 50, 'FARMACIA')];
  await o.buscar();
  assert.deepEqual(
    (await o.estado()).lancamentos.map((x) => x.titulo),
    ['FARMACIA'],
  );
  // Outra loja, ou diferença grande demais, é outra compra.
  bancos[B1].tx = [tx('z', 'k', '2026-12-24', 100, 'POSTO', { status: 'PENDING' })];
  const d = await abrir(bancos);
  await editar(d, 'z', { descricao: 'Meu', categoriaId: 'lazer' });
  bancos[B1].tx = [tx('w', 'k', '2026-12-24', 180, 'POSTO')];
  await d.buscar();
  assert.equal((await d.um('w')).titulo, 'POSTO');
});

test('mesmo banco conectado de novo: avisa, junta sem perder histórico nem edições, e nada fica em dobro', async () => {
  const antigas = (s) => [
      tx(`sal${s}`, `c${s}`, '2026-12-05', 5000, 'SALARIO', { categoryId: '01010000' }),
      tx(`luz${s}`, `c${s}`, '2026-12-06', -120, 'LUZ'),
      tx(`loja${s}`, `k${s}`, '2026-12-07', 80, 'LOJA'),
    ],
    cs = (s) => [conta(`c${s}`), cartao(`k${s}`)];
  const bancos = {
    [B1]: banco(
      [...cs(1), conta('velha', 50, { number: '7777-1' })],
      [...antigas(1), tx('v', 'velha', '2026-12-01', -5, 'TARIFA'), tx('muito', 'c1', '2025-06-10', -33, 'ANTIGA')],
      {
        faturas: [
          { id: 'f1', em: 'k1', dueDate: '2025-07-10', billClosingDate: '2025-07-01', totalAmount: 90, payments: [] },
          { id: 'f2', em: 'k1', dueDate: '2026-12-28', billClosingDate: '2026-12-20', totalAmount: 80, payments: [] },
        ],
      },
    ),
  };
  const a = await abrir(bancos, '2025-07-01');
  a.relogio.dia = HOJE;
  await a.buscar();
  assert.equal((await a.estado()).transacoes.length, 5);
  await editar(a, 'luz1', { categoriaId: 'moradia', descricao: 'Minha luz', nota: 'dezembro' });
  const antes = await a.estado();
  bancos[B2] = banco(cs(2), antigas(2), {
    faturas: [
      { id: 'g2', em: 'k2', dueDate: '2026-12-28', billClosingDate: '2026-12-20', totalAmount: 80, payments: [] },
    ],
  });
  await a.pedir('POST', 'conexoes', { itemId: B2 });
  let e = await a.estado();
  assert.deepEqual(
    n.conexoesRepetidas(e).map((c) => [c.antiga.id, c.nova.id, c.pares.length]),
    [[B1, B2, 2]],
  );
  assert.ok(avisos(e).some((x) => /conectado duas vezes/.test(x)));
  await assert.rejects(a.pedir('POST', 'juntar', { antiga: B2, nova: B1 }), (x) => x.status === 409);
  await a.pedir('POST', 'juntar', { antiga: B1, nova: B2 });
  e = await a.estado();
  assert.deepEqual(
    [
      e.conexoes.map((c) => c.id),
      e.transacoes.map((t) => [t.id, t.contaId]).sort(),
      e.faturas.map((f) => [f.id, f.contaId]).sort(),
    ],
    [
      [B2],
      [
        ['loja2', 'k2'],
        ['luz2', 'c2'],
        ['muito', 'c2'],
        ['sal2', 'c2'],
        ['v', 'velha'],
      ],
      [
        ['f1', 'k2'],
        ['g2', 'k2'],
      ],
    ],
  );
  const luz = e.lancamentos.find((l) => l.id === 'luz2');
  assert.deepEqual([luz.titulo, luz.categoria.id, luz.nota], ['Minha luz', 'moradia', 'dezembro']);
  // A conta que a nova conexão não trouxe fica como histórico, sem saldo.
  assert.equal(e.contas.find((c) => c.id === 'velha').ativa, 0);
  const total = (x) => n.patrimonio(x.contas, x.investimentos, x.bens).total;
  assert.equal(total(e), total(antes) - 5000);
  assert.deepEqual(n.conexoesRepetidas(e), []);
  delete bancos[B1];
  await a.buscar();
  assert.equal((await a.estado()).transacoes.length, 5);
});
test('contas diferentes no mesmo banco não são tratadas como repetidas', async () => {
  const e = await (
    await abrir({
      [B1]: banco([conta('c1')], [tx('a', 'c1', '2026-12-01', -10, 'A')]),
      [B2]: banco([conta('c2', 10, { number: '0002-8' })], [tx('b', 'c2', '2026-12-01', -10, 'A')]),
    })
  ).estado();
  assert.deepEqual(n.conexoesRepetidas(e), []);
  const lista = (s, k) => Array.from({ length: 8 }, (_, i) => tx(`${s}${i}`, s, `2026-12-0${i + 1}`, -k - i, 'X')); // mesmo final, extratos sem nada em comum
  assert.deepEqual(
    n.conexoesRepetidas(
      await (
        await abrir({ [B1]: banco([conta('c1')], lista('c1', 10)), [B2]: banco([conta('c2')], lista('c2', 500)) })
      ).estado(),
    ),
    [],
  );
});

test('fatura vencida de cartão conectado continua aparecendo até ser paga, fechar outra, ou você dizer que pagou', async () => {
  const bancos = {
      [B1]: banco([conta('c', 2000), cartao('k', 800)], [tx('x', 'k', '2026-11-20', 800, 'LOJA')], {
        faturas: [
          { id: 'f1', em: 'k', dueDate: '2026-12-10', billClosingDate: '2026-12-01', totalAmount: 800, payments: [] },
        ],
      }),
    },
    a = await abrir(bancos);
  let e = await a.estado();
  assert.equal(n.resumoDasFaturas(e, HOJE).fechado, 80000);
  assert.deepEqual(avisos(e), ['Fatura Cartão de R$ 800.00 venceu em 2026-12-10, e ainda não achei o pagamento']);
  await a.pedir('POST', 'conferidos', { chave: 'paga:f1' });
  await a.pedir('DELETE', 'conferidos');
  e = await a.estado();
  assert.deepEqual([n.resumoDasFaturas(e, HOJE).fechado, avisos(e)], [0, []]);
  await a.b.ajustar('conferidos', '[]');
  bancos[B1].tx.push(tx('pg', 'c', '2026-12-09', -800, 'PAGTO CARTAO CREDITO'));
  await a.buscar();
  assert.deepEqual(avisos(await a.estado()), []); // o débito basta, mesmo sem o crédito no cartão
  bancos[B1].tx.pop();
  bancos[B1].faturas[0].payments = [{ paymentDate: '2026-12-09', amount: 600 }];
  await a.buscar();
  assert.deepEqual(avisos(await a.estado()), [
    'Fatura Cartão: faltam R$ 200.00 de R$ 800.00. Ela venceu em 2026-12-10, e ainda não achei o pagamento',
  ]);
  bancos[B1].faturas.push({
    id: 'f2',
    em: 'k',
    dueDate: '2027-01-10',
    billClosingDate: '2026-12-25',
    totalAmount: 900,
    payments: [],
  });
  await a.buscar();
  e = await a.estado();
  assert.deepEqual([n.resumoDasFaturas(e, HOJE).fechado, avisos(e)], [90000, []]);
});

test('fatura cadastrada à mão: paga na hora certa, volta a dever se o débito muda, e respeita o que você diz', async () => {
  const bancos = {
      [B1]: banco(
        [conta('c')],
        [
          tx('mercado', 'c', '2026-12-18', -89.9, 'COMPRA CARTAO DEBITO MERCADO', { categoryId: '10000000' }),
          tx('pix', 'c', '2026-12-19', -300, 'PIX BANCO X', { categoryId: '05000000' }),
        ],
      ),
    },
    a = await abrir(bancos);
  await a.pedir('PATCH', 'contas/c-carteira', { nome: 'Carteira', saldoInicial: 100000 });
  const nova = async (nome, total, mais = {}) => {
    await a.pedir('POST', 'cartoes', { nome, total, vencimento: '2026-12-20', paga: false, ...mais });
    const e = await a.estado();
    return e.faturas.find((f) => f.contaId === e.contas.find((c) => c.nome === nome).id);
  };
  const pago = async (f) => {
    const x = (await a.estado()).faturas.find((y) => y.id === f.id);
    return x.pago === x.total;
  };
  // Compra em loja de mesmo valor não é pagamento, e um Pix de valor redondo só conta com a sua palavra.
  assert.equal(await pago(await nova('Um', 8990)), false);
  const dois = await nova('Dois', 30000);
  assert.equal(await pago(dois), false);
  await editar(a, 'pix', { categoriaId: 'cartao-externo' });
  assert.equal(await pago(dois), true);
  await editar(a, 'pix', { categoriaId: 'lazer' });
  assert.equal(await pago(dois), false);
  await editar(a, 'pix', { categoriaId: null });
  await a.pedir('POST', 'regras', { texto: 'pix banco', categoriaId: 'cartao-externo' });
  assert.equal(await pago(dois), true);
  await a.pedir('DELETE', `regras/${(await a.estado()).regras[0].id}`);
  assert.equal(await pago(dois), false);
  assert.equal((await a.um('pix')).categoria.id, 'transferencias');
  // Lançamento digitado paga na hora; excluído, a fatura volta a dever.
  const tres = await nova('Três', 30055);
  await a.pedir('POST', 'lancamentos', {
    itens: [
      { contaId: 'c-carteira', data: '2026-12-20', descricao: 'Paguei', valor: -30055, categoriaId: 'cartao-externo' },
    ],
  });
  assert.equal(await pago(tres), true);
  const e = await a.estado();
  assert.equal(e.contas.find((c) => c.nome === 'Três').saldo, 0);
  await a.pedir('DELETE', `lancamentos/${e.lancamentos.find((l) => l.descricao === 'Paguei').id}`);
  assert.equal(await pago(tres), false);
});
test('desmarcar "Já está paga" recusa aquele débito para sempre, e excluir a fatura devolve a categoria dele', async () => {
  const bancos = {
      [B1]: banco([conta('c')], [tx('pix', 'c', '2026-12-18', -89.9, 'PIX', { categoryId: '05000000' })]),
    },
    a = await abrir(bancos);
  await a.pedir('POST', 'cartoes', { nome: 'X', vencimento: '2026-12-28', total: 8990, paga: false });
  const fatura = async () => (await a.estado()).faturas[0],
    mudar = async (mais) =>
      a.pedir('PATCH', `faturas/${(await fatura()).id}`, {
        total: 8990,
        vencimento: '2026-12-28',
        paga: false,
        ...mais,
      }),
    pix = async () => (await a.um('pix')).categoria.id;
  assert.deepEqual([(await fatura()).pago, await pix()], [8990, 'cartao-externo']);
  await mudar();
  assert.deepEqual([(await fatura()).pago, await pix()], [0, 'transferencias']);
  await a.buscar();
  assert.equal((await fatura()).pago, 0);
  await mudar({ paga: true });
  assert.equal((await fatura()).pago, 8990);
  await a.buscar();
  assert.equal((await fatura()).pago, 8990);
  await a.pedir('DELETE', `conexoes/${B1}`);
  assert.equal((await fatura()).pago, 8990); // sair o banco não faz a fatura voltar a dever
  await a.pedir('POST', 'conexoes', { itemId: B1 });
  assert.equal(await pix(), 'cartao-externo');
  await a.pedir('DELETE', `faturas/${(await fatura()).id}`);
  assert.equal(await pix(), 'transferencias');
});

test('faturas à mão ligadas pela versão anterior: a de valor redondo continua paga, e a confundida com uma compra volta a dever', async () => {
  const a = await abrir({
    [B1]: banco(
      [conta('c')],
      [
        tx('pix', 'c', '2026-12-19', -300, 'PIX BANCO X', { categoryId: '05000000' }),
        tx('mercado', 'c', '2026-12-18', -89.9, 'COMPRA CARTAO DEBITO MERCADO', { categoryId: '10000000' }),
      ],
    ),
  });
  for (const [nome, total, data] of [
    ['Um', 30000, '2026-12-19'],
    ['Dois', 8990, '2026-12-18'],
  ]) {
    // como a 1.5.2 deixava
    a.b.gravar('contas', { id: nome, origem: 'manual', tipo: 'CREDIT', nome });
    a.b.gravar('faturas', {
      id: `f${nome}`,
      contaId: nome,
      vencimento: '2026-12-20',
      total,
      pago: total,
      pagamentos: JSON.stringify([{ data, valor: total }]),
    });
  }
  a.b.executar("UPDATE transacoes SET categoriaAuto = 'cartao-externo'");
  await a.pedir('POST', 'regras', { texto: 'qualquer', categoriaId: 'lazer' }); // uma ação antes da primeira busca
  for (let i = 0; i < 2; i++) {
    await a.buscar();
    const e = await a.estado(),
      c = categorias(e);
    assert.deepEqual(
      [e.faturas.map((f) => [f.id, f.pago]).sort(), c.pix, c.mercado],
      [
        [
          ['fDois', 0],
          ['fUm', 30000],
        ],
        'cartao-externo',
        'mercado',
      ],
    );
  }
});

test('regra mais específica vence, e a mesma regra com outro acento ou caixa substitui a anterior', async () => {
  for (const ordem of [
    ['uber', 'uber eats'],
    ['uber eats', 'uber'],
  ]) {
    const a = await abrir({ [B1]: banco([conta('c')], [tx('u', 'c', '2026-12-10', -40, 'UBER EATS PEDIDO')]) }),
      alvo = { uber: 'transporte', 'uber eats': 'alimentacao' };
    for (const texto of ordem) await a.pedir('POST', 'regras', { texto, categoriaId: alvo[texto] });
    assert.equal((await a.um('u')).categoria.id, 'alimentacao');
  }
  const a = await abrir();
  await a.pedir('POST', 'regras', { texto: 'Pão', categoriaId: 'mercado' });
  await a.pedir('POST', 'regras', { texto: 'PÃO', categoriaId: 'lazer' });
  assert.deepEqual(
    (await a.estado()).regras.map((r) => r.categoriaId),
    ['lazer'],
  );
});
test('backup atrasado e valores em outra moeda são avisados; o que é futuro sai como previsto na planilha', async () => {
  const a = await abrir({
      [B1]: banco(
        [conta('c'), cartao('k')],
        [
          tx('u1', 'k', '2026-12-10', 10, 'SHOP', { currencyCode: 'USD' }),
          tx('u2', 'k', '2026-12-11', 5.5, 'SHOP', { currencyCode: 'USD' }),
        ],
      ),
    }),
    e = await a.estado();
  assert.deepEqual(n.emOutraMoeda(e.lancamentos), [{ moeda: 'USD', quantos: 2, valor: -1550 }]);
  assert.deepEqual(avisos(e), []);
  assert.deepEqual(avisos({ ...e, backupEm: null }), []);
  assert.match(avisos({ ...e, backupEm: null, historico: [1, 2] })[0], /Nenhum backup/);
  assert.deepEqual(avisos({ ...e, backupEm: '2026-12-01T12:00:00.000Z' }), []);
  assert.match(avisos({ ...e, backupEm: '2026-11-20T12:00:00.000Z' })[0], /há 36 dias/);
  await a.pedir('POST', 'lancamentos', {
    itens: [{ contaId: 'c-carteira', data: '2026-12-30', descricao: 'Aluguel', valor: -100, categoriaId: 'moradia' }],
  });
  assert.match(n.paraCsv((await a.estado()).lancamentos, HOJE), /Aluguel.*;Previsto/);
});
