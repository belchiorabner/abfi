// Suporte: explica como cada lançamento conta, procura o que parece errado e responde dúvidas. Tudo calculado aqui, sem enviar nada.
import { diasEntre, lerValor, loja, mesDe, normalizar, parcelaDe, somarDias, soma } from './nucleo.js';
import { dataCurta, dinheiro, mesLongo } from './tela.js';

const daConta = (l) => l.conta?.nome ?? 'conta removida', noBanco = (l) => l.conta?.tipo === 'BANK', noCartao = (l) => l.conta?.tipo === 'CREDIT';
const perto = (a, b, dias) => Math.abs(diasEntre(a.data, b.data)) <= dias;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/* ---------- por que este lançamento conta (ou não) ---------- */
/** O outro lado do pagamento: o débito na conta ou o crédito no cartão. */
export function parDoPagamento(l, e) {
  const outro = noCartao(l) ? noBanco : noCartao;
  return e.lancamentos.filter((x) => outro(x) && x.valor === -l.valor && x.categoria.id === 'pagamento-cartao' && perto(x, l, 10))
    .sort((a, b) => Math.abs(diasEntre(a.data, l.data)) - Math.abs(diasEntre(b.data, l.data)))[0] ?? null;
}
/** `frase` resume em uma linha; `detalhes` completa. */
export function explicar(l, e, hoje) {
  const mes = mesLongo(mesDe(l.data)), id = l.categoria.id, detalhes = [];
  const r = (frase) => ({ conta: Boolean(l.contabiliza), frase, detalhes });
  if (l.status === 'PENDING') detalhes.push('Pendente: o banco ainda não confirmou. Ele pode mudar de valor ou sumir quando confirmar.');
  if (l.ignorada) return r('Fora das somas, porque está marcado como "Ignorar nas somas do mês".');
  if (l.moeda !== 'BRL') return r('Fora das somas, porque está em outra moeda.');
  if (id === 'pagamento-cartao') {
    const par = parDoPagamento(l, e);
    detalhes.unshift(par ? `O outro lado é "${par.titulo}", em ${daConta(par)}, no dia ${dataCurta(par.data)}. Também fica fora das somas.`
      : noBanco(l) ? 'Não achei o crédito de mesmo valor em nenhum cartão conectado. Se for de um cartão que não está no AbFi, mude a categoria para "Fatura de cartão não conectado", ou o gasto some das somas.'
        : 'Não achei o débito de mesmo valor em nenhuma conta conectada. Se você pagou por uma conta que não está no AbFi, está certo assim.');
    return r('Fora das somas: é pagamento de fatura, e as compras do cartão já contaram uma a uma.');
  }
  if (id === 'entre-contas') return r('Fora das somas: o dinheiro só mudou de uma conta sua para outra.');
  if (id === 'aplicacoes') return r('Fora das somas: aplicar ou resgatar não é gasto nem ganho.');
  if (!l.contabiliza) return r('Fora das somas, por causa da categoria.');
  if (id === 'cartao-externo') detalhes.unshift('É a fatura de um cartão que não está conectado. As compras dele não aparecem aqui, então o gasto conta pelo pagamento.');
  if (l.parcelas > 1) detalhes.unshift(`É a parcela ${l.parcela} de ${l.parcelas}. Cada parcela conta no mês dela.`);
  if (noCartao(l) && l.valor < 0) detalhes.push('Compra no cartão conta no mês da compra. O pagamento da fatura não conta de novo.');
  detalhes.push(l.categoriaUsuario ? 'A categoria foi escolhida por você.' : e.regras.some((x) => normalizar(l.descricao).includes(normalizar(x.texto))) ? 'A categoria veio de uma regra sua.' : 'A categoria é automática. Você pode mudar.');
  if (l.data > hoje) return r(`Previsto para ${dataCurta(l.data)}. Ainda não entrou nas somas de ${mes}.`);
  if (l.natureza === 'despesa' && l.valor > 0) return r(`Reduz o "Saiu" de ${mes}, em ${l.categoria.nome}: é dinheiro devolvido.`);
  if (l.natureza === 'receita' && l.valor < 0) return r(`Reduz o "Entrou" de ${mes}, em ${l.categoria.nome}.`);
  return r(`Conta no "${l.natureza === 'receita' ? 'Entrou' : 'Saiu'}" de ${mes}, em ${l.categoria.nome}.`);
}

/** De onde vem o "Saiu" do mês, e o que saiu da conta sem ser gasto. */
export function composicaoDoMes(e, mes, hoje) {
  const l = e.lancamentos.filter((x) => mesDe(x.data) === mes && x.data <= hoje && x.moeda === 'BRL'), gastos = l.filter((x) => x.contabiliza && x.natureza === 'despesa');
  const fora = (f) => -soma(l.filter((x) => noBanco(x) && x.valor < 0 && f(x)), (x) => x.valor) || 0, cat = (id) => fora((x) => !x.ignorada && x.categoria.id === id);
  const r = { conta: -soma(gastos.filter((x) => !noCartao(x)), (x) => x.valor) || 0, cartao: -soma(gastos.filter(noCartao), (x) => x.valor) || 0, faturas: cat('pagamento-cartao'), entreContas: cat('entre-contas'), aplicacoes: cat('aplicacoes'), ignorados: fora((x) => x.ignorada) };
  return { ...r, saiu: r.conta + r.cartao };
}

/* ---------- conferência automática ---------- */
const PAGA_CARTAO = /\b(pagamento|pagto|pgto|pag|debito aut\w*|deb aut\w*)\b.*\b(cartao|cartoes)\b|\bfatura\b.*\bcartao\b|\bcartao\b.*\bfatura\b/;
const PAGA_FATURA = /\b(pag\w*|pgto) (de |da )?fatura\b/; // sem dizer "cartão", pode ser conta de telefone ou de luz
const parecePagarCartao = (l) => { const t = normalizar(l.descricao); return (PAGA_CARTAO.test(t) && !/cartao (de )?deb/.test(t)) || (PAGA_FATURA.test(t) && ['transferencias', 'outros'].includes(l.categoria.id)); };
export const MINIMO = 1000; // centavos: abaixo disso, repetições costumam ser normais (passagem, café)

/** Lançamentos iguais, na mesma conta, com até 1 dia de diferença (3 se um deles ainda está pendente). */
export function repetidos(lista) {
  const grupos = new Map();
  for (const l of lista) {
    if (l.valor >= 0 || -l.valor < MINIMO) continue;
    const p = parcelaDe(l), chave = [l.contaId, l.valor, p ? `${p.n}/${p.de}` : '', loja(l, p ?? { n: 0, de: 0 })].join('|');
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const casos = [];
  for (const g of grupos.values()) {
    let atual = [];
    for (const l of [...g.sort((a, b) => (a.data < b.data ? -1 : 1)), null]) {
      const antes = atual.at(-1);
      if (l && antes && perto(antes, l, (antes.status === 'PENDING') !== (l.status === 'PENDING') ? 3 : 1)) { atual.push(l); continue; }
      if (atual.length > 1) casos.push(atual);
      atual = [l];
    }
  }
  return casos;
}
/** Casa cada item de `a` com um de `b`, um para um, do par mais próximo ao mais distante. */
function emPares(a, b, serve) {
  const pares = a.flatMap((x) => b.filter((y) => serve(x, y)).map((y) => [x, y])).sort((p, q) => Math.abs(diasEntre(p[0].data, p[1].data)) - Math.abs(diasEntre(q[0].data, q[1].data))), usados = new Set();
  return pares.filter(([x, y]) => !usados.has(x) && !usados.has(y) && usados.add(x).add(y));
}

/** Procura, nos últimos 12 meses, o que pode estar errado nas somas. São suspeitas: quem decide é você. */
export function conferir(e, hoje) {
  const desde = somarDias(hoje, -365), l = e.lancamentos.filter((x) => x.data >= desde && x.data <= hoje && x.moeda === 'BRL' && !x.ignorada), vistos = new Set(e.conferidos ?? []);
  const cartoes = e.contas.filter((c) => c.ativa && c.tipo === 'CREDIT' && c.origem !== 'manual').map((c) => c.id), faturas = e.faturas.filter((f) => cartoes.includes(f.contaId));
  const gastosNaConta = l.filter((x) => noBanco(x) && x.valor < 0 && x.contabiliza);
  const daFatura = (x) => faturas.find((f) => f.total === -x.valor && diasEntre(f.fechamento ?? somarDias(f.vencimento, -10), x.data) >= 0 && diasEntre(f.vencimento, x.data) <= 10);
  const creditos = l.filter((x) => noCartao(x) && x.valor > 0 && x.categoria.id === 'pagamento-cartao');
  const grupos = [];
  const add = (tipo, titulo, texto, casos, corrigir) => {
    const novos = casos.map((itens) => ({ chave: `${tipo}:${itens.map((x) => x.id).sort().join(',')}`.slice(0, 400), itens, corrigir })).filter((c) => !vistos.has(c.chave));
    if (novos.length) grupos.push({ tipo, titulo, texto, casos: novos.sort((a, b) => (a.itens[0].data < b.itens[0].data ? 1 : -1)) });
  };

  const pagos = cartoes.length ? gastosNaConta.filter((x) => daFatura(x) || creditos.some((c) => c.valor === -x.valor && perto(c, x, 10) && !parDoPagamento(c, e)) || (x.categoria.id !== 'cartao-externo' && parecePagarCartao(x))) : [];
  add('fatura', 'Pagamento de fatura contado como gasto', 'Se for de um cartão conectado, as compras já contaram e este valor está em dobro.', pagos.map((x) => [x]), { rotulo: 'É pagamento de fatura', categoriaId: 'pagamento-cartao' });

  const restantes = l.filter((x) => x.contabiliza && !pagos.includes(x));
  add('repetido', 'Cobranças iguais', `Mesmo lugar, mesmo valor, em dias próximos. Pode ser cobrança em dobro ou duas compras de verdade. Se for erro, conteste com o banco e, no lançamento, marque "Ignorar nas somas do mês". Valores abaixo de ${dinheiro(MINIMO)} não aparecem aqui.`, repetidos(restantes.filter((x) => x.origem !== 'manual')));

  const manuais = restantes.filter((x) => x.origem === 'manual' && Math.abs(x.valor) >= MINIMO), doBanco = restantes.filter((x) => x.origem !== 'manual');
  const digitados = emPares(manuais, doBanco, (a, b) => a.valor === b.valor && perto(a, b, 2));
  add('manual', 'Digitado por você e também trazido pelo banco', 'Se for o mesmo gasto, abra o que você digitou e exclua.', digitados);

  const usados = new Set(digitados.flat()), livres = restantes.filter((x) => noBanco(x) && Math.abs(x.valor) >= MINIMO && !usados.has(x));
  add('entre', 'Transferência entre suas contas', 'Saiu de uma conta e entrou em outra, com o mesmo valor. Se as duas são suas, não é gasto nem ganho.', emPares(livres.filter((x) => x.valor < 0), livres.filter((x) => x.valor > 0), (a, b) => a.contaId !== b.contaId && a.valor === -b.valor && perto(a, b, 1)), { rotulo: 'As duas contas são minhas', categoriaId: 'entre-contas' });

  const primeiro = l.filter(noCartao).at(-1)?.data;
  const orfaos = primeiro ? l.filter((x) => noBanco(x) && x.valor < 0 && x.categoria.id === 'pagamento-cartao' && !x.categoriaUsuario && x.data > primeiro && !parDoPagamento(x, e) && !daFatura(x)) : [];
  add('orfao', 'Pagamento de um cartão que não achei', 'Está fora das somas, mas nenhum cartão conectado recebeu este valor. Se o cartão não está no AbFi, o gasto dele sumiu.', orfaos.map((x) => [x]), { rotulo: 'O cartão não está no AbFi', categoriaId: 'cartao-externo' });
  return grupos;
}

/* ---------- perguntas ---------- */
const conte = (grupos, ...tipos) => soma(grupos.filter((g) => tipos.includes(g.tipo)), (g) => g.casos.length);
export const PERGUNTAS = [
  { p: 'A fatura do cartão é contada duas vezes?', termos: 'dobro duplicado duplicada duas vezes 2x dupla pagamento fatura compras soma somar debito credito cobrada contada conta paga',
    r: (e, hoje) => {
      const pagos = e.lancamentos.filter((l) => noBanco(l) && l.valor < 0 && l.categoria.id === 'pagamento-cartao' && l.data <= hoje), n = conte(conferir(e, hoje), 'fatura');
      return ['Não. Contam as compras, uma a uma, no mês de cada uma. O pagamento da fatura fica em cinza e fora das somas.', !e.contas.some((c) => c.tipo === 'CREDIT' && c.ativa && c.origem !== 'manual') ? 'Nenhum cartão está conectado. Nesse caso, o pagamento da fatura conta como gasto, porque é o único registro dele.'
        : n ? `Atenção: ${plural(n, 'pagamento parece', 'pagamentos parecem')} estar contando como gasto. Veja na Conferência, nesta tela.` : pagos.length ? `Hoje há ${plural(pagos.length, 'pagamento de fatura', 'pagamentos de fatura')} fora das somas, e não achei nenhum contado como gasto.` : ''];
    } },
  { p: 'Fui cobrado duas vezes por uma compra?', termos: 'cobranca cobrado cobraram dobro duplicado duplicada duas vezes 2x dupla repetido repetida igual iguais mesma compra erro indevida',
    r: (e, hoje) => { const n = conte(conferir(e, hoje), 'repetido'); return [n ? `Achei ${plural(n, 'caso', 'casos')} de cobranças iguais em dias próximos. Veja na Conferência, nesta tela.` : 'Não achei cobranças iguais em dias próximos nos últimos 12 meses.', 'Uma autorização pendente pode aparecer junto com a compra confirmada por alguns dias e depois sumir. Se as duas foram confirmadas e a compra foi uma só, conteste com o banco. O AbFi só lê os dados e não contesta cobranças.']; } },
  { p: 'Por que o "Saiu" é diferente do que saiu da minha conta?', termos: 'saiu diferente bate bater soma total mes gasto gastos calculo calculado conta corrente saldo valor',
    r: () => ['Porque o "Saiu" conta os gastos quando eles acontecem. Uma compra no cartão entra no mês da compra, mesmo que o dinheiro só saia da conta quando você pagar a fatura.'], composicao: true },
  { p: 'Um pagamento de fatura está contando como gasto. Como corrijo?', termos: 'corrigir corrijo mudar errado pagamento fatura gasto categoria boleto pix dobro', r: () => ['No Extrato, toque no lançamento e mude a categoria para "Pagamento de fatura". Ele fica em cinza e sai das somas na hora.', 'Isso acontece mais quando a fatura é paga por boleto ou Pix, ou por uma conta que não está no AbFi.'] },
  { p: 'Tenho um cartão que não está conectado. O que muda?', termos: 'cartao nao conectado conecta externo outro manual adicionar cadastrar inter sumiu gasto fatura', r: () => ['Em Cartões, toque em "Adicionar cartão" e informe o valor e o vencimento de cada fatura. Ela entra no total das faturas e, até ser paga, diminui o seu patrimônio.', 'Como as compras dele não aparecem, o gasto conta quando a fatura é paga. O app procura na sua conta um débito de mesmo valor e o marca como "Fatura de cartão não conectado". Se não achar, mude a categoria desse pagamento à mão.', 'Se você paga por uma conta que também não está no AbFi, use Novo lançamento com essa mesma categoria.'] },
  { p: 'Por que um lançamento está em cinza?', termos: 'cinza apagado cor fora das somas ignorado nao conta', r: () => ['Cinza quer dizer fora das somas. É o caso de pagamento de fatura, transferência entre suas contas, aplicação, resgate e o que você marcou para ignorar.', 'Toque no lançamento: a explicação aparece no alto.'] },
  { p: 'O que quer dizer "pendente"?', termos: 'pendente pendencia confirmado autorizacao processando', r: () => ['O banco avisou do lançamento, mas ainda não confirmou. Ele já conta nas somas, se for gasto ou ganho. Quando o banco confirmar, o valor pode mudar um pouco, ou o lançamento pode sumir.'] },
  { p: 'Como as parcelas são contadas?', termos: 'parcela parcelas parcelado parcelada parcelamento prestacao vezes compra futura futuras', r: () => ['Cada parcela conta no mês dela. Uma compra de 10 vezes de R$ 100,00 pesa R$ 100,00 por mês, e não R$ 1.000,00 de uma vez.', 'As que faltam aparecem em Cartões, em "Parcelas em andamento".'] },
  { p: 'A fatura em aberto não bate com a do banco. Por quê?', termos: 'fatura aberto aberta bate diferente valor estimada estimativa fechamento limite cartao', r: () => ['Ela é uma estimativa: soma as compras desde o último fechamento que o banco informou. Compras recentes podem demorar a chegar, e o banco pode incluir encargos ou saldo anterior.', 'Quando a fatura fechar, compare com o arquivo dela nesta tela.'] },
  { p: 'Falta um lançamento no Extrato. O que faço?', termos: 'falta faltando compra compras sumiu nao aparece lancamento atrasado atraso saldo desatualizado atualizar demora novo', r: (e) => { const d = e.conexoes.map((c) => c.atualizadoEm).filter(Boolean).sort(); return ['Os dados chegam cerca de uma vez por dia, e uma compra pode levar alguns dias para o banco informar.', d.length ? `A leitura mais antiga entre os seus bancos é de ${dataCurta(d[0].slice(0, 10))}. Em Conexões, "Buscar dados novos" traz o que já foi recebido.` : 'Nenhum banco está conectado. Conecte em Conexões, ou use Novo lançamento.', 'Se faltar há mais de uma semana, compare com o extrato do banco nesta tela para achar o que ficou de fora.']; } },
  { p: 'Como um estorno é contado?', termos: 'estorno estornado devolucao devolvido reembolso cancelada cancelamento cashback credito', r: () => ['O estorno diminui o "Saiu" do mês em que chegou, na categoria dele. Se ficar em outra categoria, mude para a mesma da compra.'] },
  { p: 'Passei dinheiro entre as minhas contas. Conta como gasto?', termos: 'transferencia transferir pix ted minhas contas entre propria gasto receita entrou', r: (e, hoje) => { const n = conte(conferir(e, hoje), 'entre'); return ['Não deveria. O AbFi reconhece quando o banco informa que o dono das duas contas é o mesmo. Se não informar, mude a categoria dos dois lados para "Entre minhas contas".', n ? `Achei ${plural(n, 'transferência que parece ser', 'transferências que parecem ser')} entre contas suas. Veja na Conferência, nesta tela.` : '']; } },
  { p: 'Como faço o app acertar a categoria sozinho?', termos: 'categoria regra regras sempre automatica errada mudar classificar', r: () => ['Toque no lançamento, escolha a categoria e marque "Usar sempre esta categoria". Isso cria uma regra, que você pode ver e remover em Conexões.', 'Evite criar regra para nomes genéricos, como "Pagamento de boleto", porque ela pegaria outros gastos.'] },
  { p: 'Não reconheço uma cobrança. O que faço?', termos: 'reconheco desconheco estranha estranho fraude golpe clonado contestar contestacao indevida cobranca compra', r: () => ['Veja a descrição original do banco tocando no lançamento: o nome da empresa costuma ser diferente do nome da loja. Confira também se é uma assinatura ou uma parcela antiga.', 'Se ainda não reconhecer, bloqueie o cartão no app do banco e conteste a compra por lá.'] },
];

const VAZIAS = new Set('a o as os de da do das dos que e em um uma uns umas meu minha meus minhas por porque pq para pra com sem nao sim foi foram esta estao estava como qual quais quando onde se no na nos nas pelo pela eu ele ela isso esse essa este esta aquele sao ser tem ter tenho app abfi ja so mais muito quero saber pode posso voce seu sua ao aos ou me mim aqui la r'.split(' '));
const palavras = (s) => normalizar(s).split(/[^a-z0-9]+/).filter((p) => p && !VAZIAS.has(p)), raiz = (p) => (p.length > 5 ? p.slice(0, 5) : p);
const INDICE = PERGUNTAS.map((q) => new Set(palavras(`${q.p} ${q.termos}`).map(raiz))), GENERICAS = new Set(INDICE.flatMap((s) => [...s]));
/** Procura nas respostas prontas e nos seus lançamentos, por nome ou por valor. */
export function procurar(texto, e) {
  const valores = [...String(texto).matchAll(/\d[\d.]*(?:,\d{1,2})?/g)].map((m) => lerValor(m[0].replace(/\.$/, ''))).filter((v) => v >= 100).map(Math.abs);
  const termos = [...new Set(palavras(texto))].filter((p) => /[a-z]/.test(p)), frequencia = (r) => INDICE.filter((s) => s.has(r)).length;
  const respostas = PERGUNTAS.map((q, i) => ({ q, nota: soma(termos.map(raiz).filter((r) => INDICE[i].has(r)), (r) => 1 / frequencia(r)) })).filter((x) => x.nota > 0).sort((a, b) => b.nota - a.nota);
  const nomes = termos.filter((p) => p.length > 2 && !GENERICAS.has(raiz(p)));
  const achados = !valores.length && !nomes.length ? [] : e.lancamentos.map((l) => { const t = normalizar(`${l.titulo} ${l.descricao}`); return { l, nota: (valores.includes(Math.abs(l.valor)) ? 10 : 0) + nomes.filter((p) => t.includes(p)).length }; }).filter((x) => x.nota > 0);
  const melhor = Math.max(0, ...achados.map((x) => x.nota));
  return { respostas: respostas.filter((x) => x.nota >= respostas[0].nota / 3).slice(0, 3).map((x) => x.q), lancamentos: achados.filter((x) => x.nota === melhor).map((x) => x.l) };
}
