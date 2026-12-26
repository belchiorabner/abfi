// Rotas e validação. O servidor chega aqui por HTTP; no iPhone, a própria tela chama direto.
import { CATEGORIAS } from '../categorias.js';
import { TIPOS_DE_BEM, dataValida, nomesDaCompra } from '../nucleo.js';
import { explicarErro } from './conversao.js';
import { contasComSaldo, quitarManuais, registrarDia, sincronizar } from './sincronia.js';

const randomUUID = () => globalThis.crypto.randomUUID();
export class ErroHttp extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const recusar = (msg, status = 400) => { throw new ErroHttp(status, msg); };

/* ---------- validação do que chega ---------- */
const texto = (v, nome, max = 120) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : recusar(`Preencha ${nome} (até ${max} letras).`));
const opcional = (v, nome, max) => (v == null || v === '' ? null : texto(v, nome, max));
const inteiro = (v, nome, min = -1e13, max = 1e13) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : recusar(`Confira ${nome}.`));
const dia = (v, nome) => (dataValida(v) ? v : recusar(`Confira ${nome}.`));
const diaOpcional = (v, nome) => (v == null || v === '' ? null : dia(v, nome));

export function criarApi({ b, criarCliente, ambiente = {}, hoje }) {
  let emCurso = null;
  const existe = (tabela, id, extra = '') => b.um(`SELECT * FROM ${tabela} WHERE id = ? ${extra}`, id) ?? recusar('Não encontrado.', 404);
  const categoria = (id) => (CATEGORIAS.some((c) => c.id === id) || b.um('SELECT 1 AS sim FROM categorias WHERE id = ?', id) ? id : recusar('Escolha uma categoria da lista.'));

  function credenciais() {
    if (ambiente.PLUGGY_CLIENT_ID && ambiente.PLUGGY_CLIENT_SECRET) return { clientId: ambiente.PLUGGY_CLIENT_ID, clientSecret: ambiente.PLUGGY_CLIENT_SECRET, origem: 'ambiente' };
    const salvas = b.ajuste('pluggy');
    return salvas ? { ...JSON.parse(salvas), origem: 'app' } : null;
  }
  /** Um sync por vez: quem pedir no meio espera o que já está rodando. */
  function rodarSincronia() {
    const c = credenciais();
    if (!c) return Promise.resolve(false);
    emCurso ??= sincronizar(b, criarCliente(c), hoje()).then(() => { registrarDia(b, hoje()); return true; }).finally(() => { emCurso = null; });
    return emCurso;
  }

  /** Suspeitas da tela Suporte que você já marcou como certas. */
  const conferidos = () => JSON.parse(b.ajuste('conferidos') ?? '[]');

  function estado() {
    registrarDia(b, hoje());
    const c = credenciais();
    return {
      contas: contasComSaldo(b, hoje()),
      transacoes: b.todos('SELECT id, contaId, origem, data, descricao, valor, moeda, status, categoriaAuto, pareada, parcela, parcelas, dataCompra, serie, categoriaUsuario, descricaoUsuario, nota, ignorada FROM transacoes'),
      faturas: b.todos('SELECT id, contaId, vencimento, fechamento, total, minimo, pago FROM faturas'),
      investimentos: b.todos('SELECT * FROM investimentos ORDER BY saldo DESC'),
      bens: b.todos('SELECT * FROM bens ORDER BY valor - divida DESC, nome'),
      orcamentos: b.todos('SELECT * FROM orcamentos'), metas: b.todos('SELECT * FROM metas ORDER BY prazo IS NULL, prazo, nome'),
      regras: b.todos('SELECT * FROM regras ORDER BY texto'), categorias: b.todos('SELECT * FROM categorias ORDER BY nome'),
      historico: b.todos('SELECT * FROM historico ORDER BY data'), conexoes: b.todos('SELECT * FROM conexoes ORDER BY instituicao'),
      pluggy: { configurado: Boolean(c), origem: c?.origem ?? null, final: c ? c.clientId.slice(-4) : null }, sincronizando: Boolean(emCurso), conferidos: conferidos(),
    };
  }

  const lancamento = (d) => ({
    contaId: existe('contas', d.contaId, "AND origem = 'manual' AND tipo = 'BANK'").id,
    data: dia(d.data, 'a data'), descricao: texto(d.descricao, 'a descrição'),
    valor: inteiro(d.valor, 'o valor') || recusar('O valor não pode ser zero.'),
    categoriaUsuario: categoria(d.categoriaId), nota: opcional(d.nota, 'a nota', 500),
  });
  const posicao = (d) => {
    const saldo = inteiro(d.saldo, 'o valor atual', 0), aplicado = d.aplicado == null ? null : inteiro(d.aplicado, 'o valor aplicado', 0);
    return { nome: texto(d.nome, 'o nome'), subtipo: texto(d.subtipo, 'a classe', 30), instituicao: opcional(d.instituicao, 'a instituição', 60), saldo, aplicado, resultado: aplicado == null ? null : saldo - aplicado, vencimento: diaOpcional(d.vencimento, 'o vencimento') };
  };
  const bem = (d) => ({
    tipo: Object.hasOwn(TIPOS_DE_BEM, d.tipo ?? '') ? d.tipo : recusar('Escolha imóvel, veículo ou outro.'), nome: texto(d.nome, 'o nome'),
    valor: inteiro(d.valor, 'o valor de hoje', 1), divida: inteiro(d.divida ?? 0, 'quanto falta pagar', 0),
  });
  /** Fatura digitada: uma por cartão e por mês. */
  const fatura = (d, contaId, id = null) => {
    const vencimento = dia(d.vencimento, 'o vencimento'), total = inteiro(d.total, 'o valor da fatura', 1);
    if (b.um("SELECT 1 AS sim FROM faturas WHERE contaId = ? AND substr(vencimento, 1, 7) = ? AND id IS NOT ?", contaId, vencimento.slice(0, 7), id)) recusar('Este cartão já tem uma fatura com vencimento nesse mês. Toque nela para mudar o valor.');
    return { contaId, vencimento, total, pago: d.paga ? total : 0, pagamentos: '[]' };
  };
  const meta = (d) => ({ nome: texto(d.nome, 'o nome', 60), alvo: inteiro(d.alvo, 'o valor da meta', 1), guardado: inteiro(d.guardado ?? 0, 'o valor guardado', 0), prazo: diaOpcional(d.prazo, 'o prazo') });

  const rotas = {
    'GET /api/estado': estado,
    'POST /api/sincronizar': async () => ((await rodarSincronia()) ? {} : recusar('Cole primeiro as credenciais da Pluggy.')),

    'POST /api/lancamentos': (d) => {
      if (!Array.isArray(d.itens) || !d.itens.length || d.itens.length > 120) recusar('Confira o número de repetições.');
      const serie = d.itens.length > 1 ? randomUUID() : null;
      b.transacao(() => d.itens.forEach((i) => {
        const l = lancamento(i), parcelado = i.parcelas != null;
        b.gravar('transacoes', { ...l, id: `m-${randomUUID()}`, origem: 'manual', dataOrigem: l.data, categoriaAuto: 'outros', serie, parcela: parcelado ? inteiro(i.parcela, 'a parcela', 1, 120) : null, parcelas: parcelado ? inteiro(i.parcelas, 'as parcelas', 1, 120) : null });
      }));
    },
    'PATCH /api/lancamentos/:id': (d, id) => {
      const t = existe('transacoes', id);
      const novo = { categoriaUsuario: d.categoriaId == null ? null : categoria(d.categoriaId), nota: opcional(d.nota, 'a nota', 500), ignorada: d.ignorada ? 1 : 0 };
      if (t.origem === 'manual') Object.assign(novo, lancamento({ ...d, contaId: t.contaId }), { dataOrigem: d.data });
      else { const desc = opcional(d.descricao, 'a descrição', 500); novo.descricaoUsuario = desc === t.descricao ? null : desc; }
      const cols = Object.keys(novo), manual = t.origem === 'manual';
      const irmas = nomesDaCompra(b.todos('SELECT * FROM transacoes WHERE contaId = ?', t.contaId), id, manual ? novo.descricao : novo.descricaoUsuario);
      b.transacao(() => {
        b.executar(`UPDATE transacoes SET ${cols.map((c) => `${c} = ?`)} WHERE id = ?`, ...cols.map((c) => novo[c]), id);
        for (const x of irmas) b.executar(`UPDATE transacoes SET ${manual ? 'descricao' : 'descricaoUsuario'} = ? WHERE id = ?`, !manual && x.nome === x.descricao ? null : x.nome, x.id);
      });
    },
    'DELETE /api/lancamentos/:id': (d, id) => {
      const t = existe('transacoes', id, "AND origem = 'manual'");
      if (d.proximas && t.serie) b.executar('DELETE FROM transacoes WHERE serie = ? AND data >= ?', t.serie, t.data);
      else b.executar('DELETE FROM transacoes WHERE id = ?', id);
    },

    'POST /api/contas': (d) => b.gravar('contas', { id: `c-${randomUUID()}`, origem: 'manual', tipo: 'BANK', nome: texto(d.nome, 'o nome', 60), saldo: inteiro(d.saldoInicial ?? 0, 'o saldo inicial') }),
    'PATCH /api/contas/:id': (d, id) => { existe('contas', id, "AND origem = 'manual' AND tipo = 'BANK'"); b.executar('UPDATE contas SET nome = ?, saldo = ? WHERE id = ?', texto(d.nome, 'o nome', 60), inteiro(d.saldoInicial ?? 0, 'o saldo inicial'), id); },
    'DELETE /api/contas/:id': (_, id) => { existe('contas', id, "AND origem = 'manual'"); b.executar('DELETE FROM contas WHERE id = ?', id); },

    'POST /api/cartoes': (d) => b.transacao(() => {
      const id = `k-${randomUUID()}`;
      b.gravar('contas', { id, origem: 'manual', tipo: 'CREDIT', nome: texto(d.nome, 'o nome', 60), saldo: 0 });
      b.gravar('faturas', { id: `f-${randomUUID()}`, ...fatura(d, id) }); quitarManuais(b, hoje());
    }),
    'PATCH /api/cartoes/:id': (d, id) => { existe('contas', id, "AND origem = 'manual' AND tipo = 'CREDIT'"); b.executar('UPDATE contas SET nome = ? WHERE id = ?', texto(d.nome, 'o nome', 60), id); },
    'DELETE /api/cartoes/:id': (_, id) => { existe('contas', id, "AND origem = 'manual' AND tipo = 'CREDIT'"); b.executar('DELETE FROM contas WHERE id = ?', id); },
    'POST /api/faturas': (d) => { const c = existe('contas', d.contaId, "AND origem = 'manual' AND tipo = 'CREDIT'"); b.gravar('faturas', { id: `f-${randomUUID()}`, ...fatura(d, c.id) }); quitarManuais(b, hoje()); },
    'PATCH /api/faturas/:id': (d, id) => { const f = existe('faturas', id, "AND contaId IN (SELECT id FROM contas WHERE origem = 'manual')"); b.gravar('faturas', { id, ...fatura(d, f.contaId, id) }); quitarManuais(b, hoje()); },
    'DELETE /api/faturas/:id': (_, id) => { existe('faturas', id, "AND contaId IN (SELECT id FROM contas WHERE origem = 'manual')"); b.executar('DELETE FROM faturas WHERE id = ?', id); },

    'PUT /api/orcamentos/:id': (d, id) => {
      const limite = inteiro(d.limite, 'o limite', 0);
      if (limite) b.gravar('orcamentos', { categoriaId: categoria(id), limite }, 'categoriaId'); else b.executar('DELETE FROM orcamentos WHERE categoriaId = ?', id);
    },
    'POST /api/metas': (d) => b.gravar('metas', { id: randomUUID(), ...meta(d) }),
    'PATCH /api/metas/:id': (d, id) => { existe('metas', id); b.gravar('metas', { id, ...meta(d) }); },
    'DELETE /api/metas/:id': (_, id) => b.executar('DELETE FROM metas WHERE id = ?', id),

    'POST /api/investimentos': (d) => b.gravar('investimentos', { id: `i-${randomUUID()}`, origem: 'manual', ...posicao(d) }),
    'PATCH /api/investimentos/:id': (d, id) => { existe('investimentos', id, "AND origem = 'manual'"); b.gravar('investimentos', { id, origem: 'manual', ...posicao(d) }); },
    'DELETE /api/investimentos/:id': (_, id) => { existe('investimentos', id, "AND origem = 'manual'"); b.executar('DELETE FROM investimentos WHERE id = ?', id); },

    'POST /api/bens': (d) => b.gravar('bens', { id: `b-${randomUUID()}`, ...bem(d), avaliadoEm: hoje() }),
    'PATCH /api/bens/:id': (d, id) => {
      const antes = existe('bens', id), novo = bem(d);
      b.gravar('bens', { id, ...novo, avaliadoEm: novo.valor === antes.valor && novo.divida === antes.divida ? antes.avaliadoEm : hoje() });
    },
    'DELETE /api/bens/:id': (_, id) => { existe('bens', id); b.executar('DELETE FROM bens WHERE id = ?', id); },

    'POST /api/conferidos': (d) => b.ajustar('conferidos', JSON.stringify([...new Set([...conferidos(), texto(d.chave, 'a conferência', 400)])].slice(-1000))),
    'DELETE /api/conferidos': () => b.ajustar('conferidos', '[]'),

    'POST /api/regras': (d) => {
      const t = texto(d.texto, 'o texto da regra', 80);
      if (t.length < 3) recusar('Use pelo menos 3 letras na regra.');
      b.executar('DELETE FROM regras WHERE lower(texto) = lower(?)', t);
      b.gravar('regras', { id: randomUUID(), texto: t, categoriaId: categoria(d.categoriaId) });
    },
    'DELETE /api/regras/:id': (_, id) => b.executar('DELETE FROM regras WHERE id = ?', id),

    'POST /api/categorias': (d) => b.gravar('categorias', { id: `u-${randomUUID()}`, nome: texto(d.nome, 'o nome', 40), tipo: ['despesa', 'receita'].includes(d.tipo) ? d.tipo : recusar('Escolha despesa ou receita.') }),
    'DELETE /api/categorias/:id': (_, id) => b.transacao(() => {
      b.executar('UPDATE transacoes SET categoriaUsuario = NULL WHERE categoriaUsuario = ?', id);
      b.executar('DELETE FROM regras WHERE categoriaId = ?', id); b.executar('DELETE FROM orcamentos WHERE categoriaId = ?', id); b.executar('DELETE FROM categorias WHERE id = ?', id);
    }),

    'PUT /api/pluggy': async (d) => {
      if (credenciais()?.origem === 'ambiente') recusar('As credenciais vêm do arquivo .env. Mude por lá.');
      const c = { clientId: texto(d.clientId, 'o Client ID', 200), clientSecret: texto(d.clientSecret, 'o Client Secret', 200) };
      try { await criarCliente(c).getApiKey(); } catch (e) { recusar(`Não deu para entrar: ${explicarErro(e)}.`); }
      b.ajustar('pluggy', JSON.stringify(c));
    },
    'DELETE /api/pluggy': () => b.executar("DELETE FROM ajustes WHERE chave = 'pluggy'"),
    'POST /api/conexoes': async (d) => {
      const id = texto(d.itemId, 'o itemId', 60).toLowerCase();
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) recusar('O itemId tem este formato: 8f3c1a2b-0000-4000-8000-000000000000. Copie de novo no Passport.');
      if (b.um('SELECT 1 AS sim FROM conexoes WHERE id = ?', id)) recusar('Este banco já está conectado.');
      const c = credenciais() ?? recusar('Cole primeiro as credenciais da Pluggy.');
      let item;
      try { item = await criarCliente(c).fetchItem(id); } catch (e) { recusar(`Não deu para conectar: ${explicarErro(e)}.`); }
      b.gravar('conexoes', { id, instituicao: item.connector?.name ?? null, status: item.status });
      if (emCurso) await emCurso;
      await rodarSincronia();
    },
    'DELETE /api/conexoes/:id': (_, id) => { existe('conexoes', id); b.executar('DELETE FROM conexoes WHERE id = ?', id); },
  };

  return {
    rodarSincronia,
    async atender(metodo, caminho, corpo) {
      const direta = rotas[`${metodo} ${caminho}`];
      if (direta) return (await direta(corpo)) ?? {};
      const m = caminho.match(/^(\/api\/[a-z]+)\/([^/]+)$/);
      const comId = m && rotas[`${metodo} ${m[1]}/:id`];
      if (!comId) recusar('Endereço não encontrado.', 404);
      const r = await comId(corpo, decodeURIComponent(m[2]));
      return metodo === 'GET' ? r : {};
    },
  };
}
