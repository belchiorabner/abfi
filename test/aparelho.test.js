// O iPhone usa outro SQLite e outro cliente HTTP. Aqui os dois caminhos fazem o mesmo percurso e têm de chegar ao mesmo resultado.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, mock, test } from 'node:test';
import { PluggyClient } from 'pluggy-sdk';
import { criarApi } from '../public/js/motor/api.js';
import { criarBanco, iniciar } from '../public/js/motor/banco.js';
import { criarCliente } from '../public/js/motor/cliente.js';
import { abrir, abrirComBits, bitsDaSenha, deArquivo, derivar, fechar, paraArquivo } from '../public/js/motor/cofre.js';
import { explicarErro } from '../public/js/motor/conversao.js';
import { desembrulhar, doCofre, embrulhar } from '../public/js/motor/rosto.js';
import { abrirMotor } from '../public/js/motor/sqlite.js';
import { preparar } from '../public/js/nucleo.js';
import { abrirBanco } from '../server/banco.js';

const HOJE = '2026-12-20',
  ITEM = '8f3c1a2b-0000-4000-8000-000000000001',
  CREDENCIAIS = { clientId: 'id', clientSecret: 'certo' };
const jwt =
  [{ alg: 'none' }, { exp: 4102444800 }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') +
  '.x';
const tx = (id, amount, type, date, mais = {}) => ({
  id,
  amount,
  type,
  date,
  description: `Compra ${id}`,
  currencyCode: 'BRL',
  amountInAccountCurrency: null,
  status: 'POSTED',
  categoryId: null,
  creditCardMetadata: null,
  ...mais,
});
const extratos = {
  banco: [
    tx('a', 5000.1, 'CREDIT', '2026-12-05T03:00:00.000Z', { categoryId: '01010000' }),
    tx('b', -650.4, 'DEBIT', '2026-12-10T15:00:00.000Z', { categoryId: '05070000' }),
    tx('c', 0.07, 'DEBIT', '2026-12-12T02:30:00.000Z'),
    tx('d', 19.99, 'DEBIT', '2026-12-12T00:00:00.000Z', { description: `Ação "D'Ávila" <b>` }),
  ],
  cartao: [
    tx('e', 200, 'DEBIT', '2026-12-08T03:00:00.000Z', {
      creditCardMetadata: { installmentNumber: 3, totalInstallments: 10, purchaseDate: '2026-12-08T03:00:00.000Z' },
    }),
    tx('f', -650.4, 'CREDIT', '2026-12-11T03:00:00.000Z'),
    tx('g', 10, 'DEBIT', '2026-12-19T03:00:00.000Z', {
      currencyCode: 'USD',
      amountInAccountCurrency: 55.55,
      status: 'PENDING',
    }),
  ],
};
const pedidos = [];
let servidor,
  baseUrl,
  SQL,
  tropeco = null;
const redeOriginal = globalThis.fetch;

before(async () => {
  servidor = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'),
      q = u.searchParams;
    let corpo = '';
    for await (const p of req) corpo += p;
    pedidos.push(`${req.method} ${u.pathname}`);
    const mandar = (s, c) => {
      res.writeHead(s, { 'content-type': 'application/json' });
      res.end(JSON.stringify(c));
    };
    if (tropeco?.(u.pathname)) return mandar(429, { code: 429, message: 'Too many requests' });
    if (u.pathname === '/auth')
      return JSON.parse(corpo).clientSecret === 'certo'
        ? mandar(200, { apiKey: jwt })
        : mandar(401, { code: 401, codeDescription: 'CLIENT_KEYS_UNAUTHORIZED', message: 'client keys are invalid' });
    if (req.headers['x-api-key'] !== jwt) return mandar(403, { code: 403, message: 'x' });
    if (u.pathname.startsWith('/items/'))
      return u.pathname.endsWith(ITEM)
        ? mandar(200, {
            id: ITEM,
            status: 'UPDATED',
            connector: { name: 'Banco Teste' },
            lastUpdatedAt: '2026-12-20T09:00:00.000Z',
            consentExpiresAt: '2027-12-01T00:00:00.000Z',
          })
        : mandar(404, { code: 404, message: 'item not found' });
    if (u.pathname === '/accounts')
      return mandar(200, {
        results: [
          {
            id: 'banco',
            type: 'BANK',
            subtype: 'CHECKING_ACCOUNT',
            name: 'Conta',
            number: '0001/12345-6',
            balance: 1500.55,
            currencyCode: 'BRL',
            bankData: { automaticallyInvestedBalance: 10.1 },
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
      });
    if (u.pathname === '/v2/transactions') {
      if (q.get('dateFrom') === null) return mandar(400, { code: 400, message: 'faltou dateFrom' });
      const lista = extratos[q.get('accountId')];
      return q.get('after') === 'a+b/c='
        ? mandar(200, { results: lista.slice(2), next: null })
        : mandar(200, { results: lista.slice(0, 2), next: `?after=${encodeURIComponent('a+b/c=')}` });
    }
    if (u.pathname === '/bills')
      return mandar(200, {
        results: [
          {
            id: 'f1',
            dueDate: '2026-12-10T00:00:00.000Z',
            billClosingDate: '2026-12-03T00:00:00.000Z',
            totalAmount: 650.4,
            minimumPaymentAmount: 65.04,
            payments: [{ paymentDate: '2026-12-11T03:00:00.000Z', amount: 650.4 }],
          },
        ],
        totalPages: 1,
      });
    if (u.pathname === '/investments') {
      const p = +q.get('page');
      return mandar(200, {
        results: Array.from({ length: p === 1 ? 500 : 3 }, (_, i) => ({
          id: `i${p}-${i}`,
          name: `CDB ${p}-${i}`,
          type: 'FIXED_INCOME',
          subtype: 'CDB',
          balance: 10.5 + p * 1000 + i,
          amountOriginal: 10,
          amountProfit: 0.5,
          quantity: 1.25,
          rate: 110,
          rateType: 'CDI',
          dueDate: '2027-05-01T00:00:00.000Z',
          currencyCode: 'BRL',
          status: 'ACTIVE',
        })),
        totalPages: 2,
      });
    }
    mandar(404, {});
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${servidor.address().port}`;
  globalThis.fetch = (u, o) => redeOriginal(String(u).replace('https://api.pluggy.ai', baseUrl), o);
  const pasta = new URL('../public/sqlite/', import.meta.url),
    m = { exports: {} };
  new Function('module', 'exports', readFileSync(new URL('sql-wasm-browser.js', pasta), 'utf8'))(m, m.exports);
  SQL = await m.exports({ wasmBinary: readFileSync(new URL('sql-wasm-browser.wasm', pasta)) });
  console.error = () => {};
});
after(() => {
  globalThis.fetch = redeOriginal;
  servidor.close();
  servidor.closeAllConnections();
});

const noServidor = () => {
  const b = abrirBanco(':memory:');
  return { b, criar: (c) => new PluggyClient({ ...c, baseUrl }) };
};
const noAparelho = async () => {
  const motor = await abrirMotor(undefined, SQL);
  return { motor, b: criarBanco(motor), criar: (c) => criarCliente(c, { pausa: 1 }) };
};

/** Faz de tudo um pouco e devolve o que a tela receberia, sem os carimbos de hora. */
async function percurso({ b, criar }, noMeio = () => {}) {
  let n = 0;
  const ids = mock.method(globalThis.crypto, 'randomUUID', () => `id-${++n}`);
  try {
    iniciar(b);
    const api = criarApi({ b, criarCliente: criar, hoje: () => HOJE }),
      fotos = [];
    const recusas = [],
      tentar = (...a) =>
        api.atender(...a).then(
          () => recusas.push('passou'),
          (e) => recusas.push(`${e.status} ${e.message}`),
        );
    const foto = async () => fotos.push(await api.atender('GET', '/api/estado', {}));
    await tentar('PUT', '/api/pluggy', { clientId: 'id', clientSecret: 'errado' });
    await api.atender('PUT', '/api/pluggy', CREDENCIAIS);
    await tentar('POST', '/api/conexoes', { itemId: '8f3c1a2b-0000-4000-8000-000000000009' });
    await api.atender('POST', '/api/conexoes', { itemId: ITEM });
    await foto();
    noMeio();
    await api.atender('POST', '/api/lancamentos', {
      itens: [1, 2, 3].map((p) => ({
        contaId: 'c-carteira',
        data: `2026-12-0${p}`,
        descricao: 'Curso',
        valor: -3334,
        categoriaId: 'educacao',
        parcela: p,
        parcelas: 3,
      })),
    });
    await api.atender('PATCH', '/api/lancamentos/d', {
      categoriaId: 'lazer',
      descricao: 'Presente',
      nota: 'é "aspas"',
      ignorada: false,
    });
    await api.atender('POST', '/api/regras', { texto: 'Compra c', categoriaId: 'mercado' });
    await api.atender('PUT', '/api/orcamentos/mercado', { limite: 5000 });
    await api.atender('POST', '/api/metas', { nome: 'Reserva', alvo: 100000, prazo: '2027-12-31' });
    await api.atender('POST', '/api/investimentos', {
      nome: 'Bitcoin',
      subtipo: 'CRYPTO',
      saldo: 50000,
      aplicado: 60000,
    });
    await api.atender('POST', '/api/bens', {
      tipo: 'IMOVEL',
      nome: `Casa "D'Ávila"`,
      valor: 50000000,
      divida: 20000000,
    });
    await api.atender('POST', '/api/categorias', { nome: 'Pets', tipo: 'despesa' });
    await tentar('POST', '/api/lancamentos', {
      itens: [{ contaId: 'banco', data: HOJE, descricao: 'x', valor: 1, categoriaId: 'lazer' }],
    });
    await tentar('POST', '/api/lancamentos', {
      itens: [
        { contaId: 'c-carteira', data: HOJE, descricao: 'some', valor: 1, categoriaId: 'lazer' },
        { contaId: 'c-carteira', data: '2026-13-01', descricao: 'x', valor: 1, categoriaId: 'lazer' },
      ],
    });
    noMeio();
    await api.atender('POST', '/api/sincronizar', {});
    await foto();
    await api.atender('DELETE', `/api/conexoes/${ITEM}`, {});
    await foto();
    for (const f of fotos) for (const c of f.conexoes) c.sincronizadoEm = 'agora';
    return JSON.parse(JSON.stringify({ fotos, recusas }));
  } finally {
    ids.mock.restore();
  }
}

test('servidor e iPhone chegam exatamente ao mesmo estado', async () => {
  const s = await percurso(noServidor()),
    lado = await noAparelho();
  // No aparelho, o banco é exportado a cada gravação: aqui isso acontece no meio do percurso.
  const a = await percurso(lado, () => lado.motor.exportar());
  assert.deepEqual(a, s);
  const [um, dois, tres] = a.fotos;
  assert.equal(um.transacoes.length, 7);
  assert.equal(um.investimentos.length, 503);
  assert.equal(um.transacoes.filter((t) => t.pareada).length, 2);
  assert.equal(dois.transacoes.length, 10);
  assert.equal(dois.transacoes.find((t) => t.id === 'd').descricaoUsuario, 'Presente');
  assert.equal(dois.historico.length, 1);
  assert.equal(dois.historico[0].bens, 30000000);
  assert.equal(dois.bens[0].avaliadoEm, HOJE);
  assert.deepEqual(
    [tres.transacoes.length, tres.investimentos.length, tres.faturas.length, tres.contas.length],
    [3, 1, 0, 1],
  );
  assert.match(a.recusas[0], /recusou o acesso/);
  assert.match(a.recusas[1], /não encontrou este itemId/);
  assert.ok(!a.recusas.includes('passou'));
});

test('renomear uma parcela renomeia as outras, volta ao nome do banco e mantém o resto de cada uma', async () => {
  for (const { b } of [noServidor(), await noAparelho()]) {
    iniciar(b);
    b.gravar('contas', { id: 'k', origem: 'pluggy', tipo: 'CREDIT', nome: 'Cartão' });
    const api = criarApi({ b, criarCliente: null, hoje: () => HOJE });
    const parcela = (i) =>
      b.gravar('transacoes', {
        id: `p${i}`,
        contaId: 'k',
        origem: 'pluggy',
        data: `2026-1${i - 1}-08`,
        dataOrigem: `2026-1${i - 1}-08`,
        descricao: `LOJA ${i}/4`,
        valor: -5000,
        categoriaAuto: 'compras',
        parcela: i,
        parcelas: 4,
        dataCompra: '2026-10-08',
      });
    [1, 2].forEach(parcela);
    const nomes = () =>
        b.todos("SELECT descricaoUsuario AS d FROM transacoes WHERE contaId = 'k' ORDER BY id").map((x) => x.d),
      editar = (id, descricao, mais) =>
        api.atender('PATCH', `/api/lancamentos/${id}`, {
          categoriaId: null,
          descricao,
          nota: '',
          ignorada: false,
          ...mais,
        });
    await editar('p2', 'Sofá', { nota: 'só desta', categoriaId: 'lazer' });
    assert.deepEqual(nomes(), ['Sofá', 'Sofá']);
    assert.deepEqual(b.todos("SELECT nota, categoriaUsuario FROM transacoes WHERE id = 'p1'"), [
      { nota: null, categoriaUsuario: null },
    ]);
    parcela(3);
    const l = preparar(await api.atender('GET', '/api/estado', {})).lancamentos.find((x) => x.id === 'p3');
    assert.deepEqual([l.titulo, l.emParcelas], ['Sofá', true]);
    assert.deepEqual(nomes(), ['Sofá', 'Sofá', null]);
    await editar('p3', 'Sofá novo 3/4');
    assert.deepEqual(nomes(), ['Sofá novo 1/4', 'Sofá novo 2/4', 'Sofá novo 3/4']);
    await editar('p1', 'LOJA 1/4');
    assert.deepEqual(nomes(), [null, null, null]);
    await api.atender('POST', '/api/lancamentos', {
      itens: [1, 2].map((p) => ({
        contaId: 'c-carteira',
        data: `2026-12-0${p}`,
        descricao: 'Curso',
        valor: -100,
        categoriaId: 'educacao',
        parcela: p,
        parcelas: 2,
      })),
    });
    const [c1, c2] = b.todos("SELECT id FROM transacoes WHERE origem = 'manual' ORDER BY data");
    await editar(c1.id, 'Inglês', { categoriaId: 'educacao', data: '2026-12-01', valor: -100 });
    assert.deepEqual(b.um('SELECT descricao, data FROM transacoes WHERE id = ?', c2.id), {
      descricao: 'Inglês',
      data: '2026-12-02',
    });
  }
});

test('bens: valida, só muda a data quando o valor muda e, ao excluir, corrige o ponto do dia', async () => {
  for (const { b } of [noServidor(), await noAparelho()]) {
    let dia = '2026-12-20';
    const api = criarApi({ b, criarCliente: null, hoje: () => dia }),
      ler = () => api.atender('GET', '/api/estado', {}),
      carro = { tipo: 'VEICULO', nome: 'Carro', valor: 7000000 };
    for (const ruim of [
      { tipo: 'toString' },
      { tipo: undefined },
      { nome: ' ' },
      { valor: 0 },
      { valor: 1.5 },
      { valor: '7' },
      { divida: -1 },
    ])
      await assert.rejects(
        api.atender('POST', '/api/bens', { ...carro, ...ruim }),
        (e) => e.status === 400,
        JSON.stringify(ruim),
      );
    await api.atender('POST', '/api/bens', carro);
    let e = await ler();
    const { id } = e.bens[0];
    assert.deepEqual([e.bens.length, e.bens[0].divida, e.historico[0].bens], [1, 0, 7000000]);
    dia = '2026-12-21';
    await api.atender('PATCH', `/api/bens/${id}`, { ...carro, nome: 'Carro azul' });
    e = await ler();
    assert.deepEqual([e.bens[0].nome, e.bens[0].avaliadoEm], ['Carro azul', '2026-12-20']);
    await api.atender('PATCH', `/api/bens/${id}`, { ...carro, divida: 1000000 });
    e = await ler();
    assert.deepEqual([e.bens[0].avaliadoEm, e.historico.map((h) => h.bens)], ['2026-12-21', [7000000, 6000000]]);
    await api.atender('DELETE', `/api/bens/${id}`, {});
    e = await ler();
    assert.deepEqual([e.bens.length, e.historico.map((h) => h.bens)], [0, [7000000, 0]]);
    await assert.rejects(api.atender('PATCH', '/api/bens/nada', carro), (x) => x.status === 404);
    await assert.rejects(api.atender('DELETE', '/api/bens/nada', {}), (x) => x.status === 404);
  }
});

test('dados da versão 1.2, sem bens, abrem na nova sem perder nada', async () => {
  const motor = await abrirMotor(undefined, SQL);
  motor.exec(
    "CREATE TABLE historico (data TEXT PRIMARY KEY, contas INTEGER NOT NULL, cartoes INTEGER NOT NULL, investimentos INTEGER NOT NULL); INSERT INTO historico VALUES ('2026-12-19', 100, 20, 300)",
  );
  const novo = await abrirMotor(motor.exportar(), SQL);
  criarBanco(novo);
  const b = criarBanco(novo);
  iniciar(b); // duas vezes, como em duas aberturas
  b.gravar('bens', { id: 'b', tipo: 'OUTRO', nome: 'Joia', valor: 900, avaliadoEm: HOJE });
  assert.deepEqual((await criarApi({ b, hoje: () => HOJE }).atender('GET', '/api/estado', {})).historico, [
    { data: '2026-12-19', contas: 100, cartoes: 20, investimentos: 300, bens: 0 },
    { data: HOJE, contas: 0, cartoes: 0, investimentos: 0, bens: 900 },
  ]);
});

test('desconectar durante a leitura não traz o banco de volta', async () => {
  const { b, criar } = await noAparelho();
  iniciar(b);
  b.ajustar('pluggy', JSON.stringify(CREDENCIAIS));
  b.gravar('conexoes', { id: ITEM });
  const api = criarApi({ b, criarCliente: criar, hoje: () => HOJE }),
    lendo = api.rodarSincronia();
  await api.atender('DELETE', `/api/conexoes/${ITEM}`, {});
  await lendo;
  assert.equal(b.todos('SELECT * FROM conexoes').length, 0);
  assert.equal(b.todos("SELECT * FROM contas WHERE origem = 'pluggy'").length, 0);
});

test('cliente do navegador: insiste no 429, desiste com clareza e reaproveita a chave', async () => {
  const c = criarCliente(CREDENCIAIS, { pausa: 1 });
  let restam = 2;
  pedidos.length = 0;
  tropeco = (p) => p.startsWith('/items') && restam-- > 0;
  assert.equal((await c.fetchItem(ITEM)).id, ITEM);
  await c.fetchAccounts(ITEM);
  assert.equal(pedidos.filter((p) => p === 'POST /auth').length, 1);
  assert.equal(pedidos.filter((p) => p.startsWith('GET /items')).length, 3);
  tropeco = () => true;
  await assert.rejects(c.fetchItem(ITEM), (e) => /pediu para esperar/.test(explicarErro(e)));
  tropeco = null;
  const antes = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new TypeError('Load failed');
  };
  await assert.rejects(criarCliente(CREDENCIAIS, { pausa: 1 }).getApiKey(), (e) => /sem conexão/.test(explicarErro(e)));
  globalThis.fetch = async () => new Response('<html>', { status: 502 });
  await assert.rejects(criarCliente(CREDENCIAIS, { pausa: 1 }).getApiKey(), (e) => /erro 502/.test(explicarErro(e)));
  globalThis.fetch = antes;
});

test('cofre: só a senha certa abre, adulteração é percebida e o backup volta igual', async () => {
  const lado = await noAparelho();
  iniciar(lado.b);
  lado.b.ajustar('pluggy', JSON.stringify({ clientId: 'visivel-id', clientSecret: 'segredo-visivel' }));
  const bytes = lado.motor.exportar(),
    cofre = await fechar(await derivar('senha-çerta', undefined, 100_000), bytes);
  assert.ok(Buffer.from(bytes).includes('segredo-visivel'));
  assert.ok(!Buffer.from(cofre.dados).includes('segredo-visivel'));
  assert.equal(await abrir(cofre, 'senha-errada'), null);
  const outra = await fechar((await abrir(cofre, 'senha-çerta')).segredo, bytes);
  assert.notDeepEqual(outra.iv, cofre.iv);
  const mexido = { ...cofre, dados: cofre.dados.slice() };
  mexido.dados[100] ^= 1;
  assert.equal(await abrir(mexido, 'senha-çerta'), null);
  const volta = await abrir(deArquivo(paraArquivo(cofre)), 'senha-çerta');
  assert.deepEqual(volta.bytes, bytes);
  const antigo = paraArquivo(cofre).replace('"app":"abfi"', '"app":"razao"');
  assert.ok(antigo.includes('"razao"'));
  assert.ok(await abrir(deArquivo(antigo), 'senha-çerta'), 'backup do tempo do nome antigo');
  const b2 = criarBanco(await abrirMotor(volta.bytes, SQL));
  assert.match(b2.ajuste('pluggy'), /segredo-visivel/);
  assert.equal(b2.um('SELECT nome FROM contas').nome, 'Carteira');
  for (const ruim of ['', '{}', 'oi', '{"app":"abfi","versao":1,"voltas":1,"sal":"","iv":"","dados":""}'])
    assert.equal(deArquivo(ruim), null);
});
test('Face ID: o segredo do iPhone abre o mesmo cofre que a senha, e só ele', async () => {
  const sorteio = (n) => crypto.getRandomValues(new Uint8Array(n)),
    senha = 'senha de teste',
    cofre = await fechar(await derivar(senha, undefined, 1000), new TextEncoder().encode('dados')),
    bits = await bitsDaSenha(senha, cofre),
    segredo = sorteio(32),
    rosto = await embrulhar({ id: sorteio(32), sal: sorteio(32), segredo }, bits, cofre);
  assert.ok(doCofre(rosto, cofre));
  const r = await abrirComBits(cofre, await desembrulhar(rosto, segredo));
  assert.equal(new TextDecoder().decode(r.bytes), 'dados');
  // O que se grava com essa chave continua abrindo com a senha.
  const depois = await fechar(r.segredo, new TextEncoder().encode('novo'));
  assert.equal(new TextDecoder().decode((await abrir(depois, senha)).bytes), 'novo');
  assert.ok(doCofre(rosto, depois));
  assert.equal(await desembrulhar(rosto, sorteio(32)), null, 'outro segredo');
  assert.equal(await desembrulhar({ ...rosto, sal: sorteio(32) }, segredo), null, 'registro adulterado');
  assert.ok(!Buffer.from(rosto.dados).includes(Buffer.from(bits)), 'a chave não fica à vista');
  // Senha trocada: o cofre é outro.
  assert.ok(!doCofre(rosto, await fechar(await derivar(senha, undefined, 1000), sorteio(8))));
});
