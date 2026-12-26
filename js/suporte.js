// Suporte: explica como cada lançamento conta, procura o que parece errado e responde dúvidas. Tudo calculado aqui, sem enviar nada.
import { preverFimDoMes } from './fixas.js';
import {
  conexoesRepetidas,
  diasEntre,
  dizEstorno,
  dizPagarCartao,
  lerValor,
  loja,
  mediaPorCategoria,
  mesDe,
  normalizar,
  parcelaDe,
  resumoDoMes,
  somarDias,
  soma,
} from './nucleo.js';
import { dataCurta, dinheiro, dinheiroAVista, mesLongo } from './tela.js';

const daConta = (l) => l.conta?.nome ?? 'conta removida',
  noBanco = (l) => l.conta?.tipo === 'BANK',
  noCartao = (l) => l.conta?.tipo === 'CREDIT';
const perto = (a, b, dias) => Math.abs(diasEntre(a.data, b.data)) <= dias;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/* ---------- por que este lançamento conta (ou não) ---------- */
/** O outro lado do pagamento: o débito na conta ou o crédito no cartão. */
export function parDoPagamento(l, e) {
  const outro = noCartao(l) ? noBanco : noCartao;
  return (
    e.lancamentos
      .filter((x) => outro(x) && x.valor === -l.valor && x.categoria.id === 'pagamento-cartao' && perto(x, l, 10))
      .sort((a, b) => Math.abs(diasEntre(a.data, l.data)) - Math.abs(diasEntre(b.data, l.data)))[0] ?? null
  );
}
/** `frase` resume em uma linha; `detalhes` completa. */
export function explicar(l, e, hoje) {
  const mes = mesLongo(mesDe(l.data)),
    id = l.categoria.id,
    detalhes = [];
  const r = (frase) => ({ conta: Boolean(l.naConta), frase, detalhes }),
    lida = l.faturaPaga;
  if (l.status === 'PENDING')
    detalhes.push('Pendente: o banco ainda não confirmou. Ele pode mudar de valor ou sumir quando confirmar.');
  if (l.ignorada) return r('Fora das somas, porque está marcado como "Ignorar nas somas do mês".');
  if (l.moeda !== 'BRL') return r('Fora das somas, porque está em outra moeda.');
  if (id === 'pagamento-cartao') {
    const par = parDoPagamento(l, e);
    detalhes.unshift(
      lida
        ? `Pagou a fatura de ${mesLongo(lida.vencimento)} de ${e.contas.find((c) => c.id === lida.contaId)?.nome}, que você leu de um arquivo.`
        : par
          ? `O outro lado é "${par.titulo}", em ${daConta(par)}, no dia ${dataCurta(par.data)}.`
          : noBanco(l)
            ? 'Não achei o crédito de mesmo valor em nenhum cartão conectado. Se for de um cartão que não está no AbFi, leia a fatura dele em Cartões, ou mude a categoria para "Fatura de cartão não conectado". Sem isso, o gasto não aparece nas categorias.'
            : 'Não achei o débito de mesmo valor em nenhuma conta conectada. Se você pagou por uma conta que não está no AbFi, esse dinheiro não aparece no "Saiu".',
    );
    if (noCartao(l))
      return r(
        'Fora das somas: é o cartão recebendo o pagamento da fatura. O que conta no "Saiu" é o débito na sua conta.',
      );
    detalhes.push(
      'As compras desta fatura aparecem uma a uma nas categorias, no dia de cada uma, e não somam de novo no "Saiu".',
    );
    return r(
      l.data > hoje
        ? `Pagamento de fatura previsto para ${dataCurta(l.data)}. Ainda não entrou no "Saiu" de ${mes}.`
        : `Conta no "Saiu" de ${mes}: é o pagamento da fatura.`,
    );
  }
  if (id === 'entre-contas') return r('Fora das somas: o dinheiro só mudou de uma conta sua para outra.');
  if (id === 'aplicacoes') return r('Fora das somas: aplicar ou resgatar não é gasto nem ganho.');
  if (!l.contabiliza) return r('Fora das somas, por causa da categoria.');
  if (id === 'cartao-externo')
    detalhes.unshift(
      'É a fatura de um cartão que não está conectado. As compras dele não aparecem aqui, então o pagamento também conta como gasto nas categorias.',
    );
  if (l.engano)
    detalhes.unshift(
      'O banco classificou como pagamento de fatura. Mas ele aumenta a fatura, em vez de diminuir: por isso o app conta como compra.',
    );
  if (l.origem === 'arquivo')
    detalhes.push(
      l.faturaId ? 'Veio do arquivo da fatura que você leu em Cartões.' : 'Veio do arquivo do extrato que você leu.',
    );
  if (l.parcelas > 1) detalhes.unshift(`É a parcela ${l.parcela} de ${l.parcelas}. Cada parcela conta no mês dela.`);
  detalhes.push(
    l.categoriaUsuario
      ? 'A categoria foi escolhida por você.'
      : l.engano
        ? 'Escolha a categoria certa, se quiser.'
        : e.regras.some((x) => normalizar(l.descricao).includes(normalizar(x.texto)))
          ? 'A categoria veio de uma regra sua.'
          : 'A categoria é automática. Você pode mudar.',
  );
  if (l.compraNoCartao) {
    if (l.data > hoje)
      return r(`Compra no cartão prevista para ${dataCurta(l.data)}. Ainda não entrou nas categorias de ${mes}.`);
    if (l.valor > 0)
      return r(
        l.natureza === 'despesa'
          ? `Reduz os gastos de ${mes}, em ${l.categoria.nome}: é dinheiro devolvido no cartão. Na conta, vira uma fatura menor.`
          : `É crédito no cartão, em ${l.categoria.nome}. Não entra no "Entrou": vira uma fatura menor.`,
      );
    return r(
      `Compra no cartão: conta nos gastos de ${mes}, em ${l.categoria.nome}. No "Saiu", entra quando a fatura é paga.`,
    );
  }
  if (l.data > hoje) return r(`Previsto para ${dataCurta(l.data)}. Ainda não entrou nas somas de ${mes}.`);
  if (l.natureza === 'despesa' && l.valor > 0)
    return r(`Reduz o "Saiu" de ${mes}, em ${l.categoria.nome}: é dinheiro devolvido.`);
  if (l.natureza === 'receita' && l.valor < 0) return r(`Reduz o "Entrou" de ${mes}, em ${l.categoria.nome}.`);
  return r(`Conta no "${l.natureza === 'receita' ? 'Entrou' : 'Saiu'}" de ${mes}, em ${l.categoria.nome}.`);
}

/** De onde vem o "Saiu" do mês, e o que saiu da conta sem ser gasto. */
export function composicaoDoMes(e, mes, hoje) {
  const l = e.lancamentos.filter((x) => mesDe(x.data) === mes && x.data <= hoje && x.moeda === 'BRL'),
    { saiu, faturas, cartao } = resumoDoMes(e.lancamentos, mes, hoje);
  const fora = (f) =>
      -soma(
        l.filter((x) => noBanco(x) && x.valor < 0 && f(x)),
        (x) => x.valor,
      ) || 0,
    cat = (id) => fora((x) => !x.ignorada && x.categoria.id === id);
  return {
    saiu,
    conta: saiu - faturas,
    faturas,
    cartao,
    entreContas: cat('entre-contas'),
    aplicacoes: cat('aplicacoes'),
    ignorados: fora((x) => x.ignorada),
  };
}

/* ---------- conferência automática ---------- */
const PAGA_FATURA = /\b(pag\w*|pgto) (de |da )?fatura\b/; // sem dizer "cartão", pode ser conta de telefone ou de luz
const parecePagarCartao = (l) =>
  dizPagarCartao(l.descricao) ||
  (PAGA_FATURA.test(normalizar(l.descricao)) && ['transferencias', 'outros'].includes(l.categoria.id));
export const MINIMO = 1000; // centavos: abaixo disso, repetições costumam ser normais (passagem, café)

/** Lançamentos iguais, na mesma conta, com até 1 dia de diferença (3 se um deles ainda está pendente). */
export function repetidos(lista) {
  const grupos = new Map();
  for (const l of lista) {
    if (l.valor >= 0 || -l.valor < MINIMO) continue;
    const p = parcelaDe(l),
      chave = [l.contaId, l.valor, p ? `${p.n}/${p.de}` : '', loja(l, p ?? { n: 0, de: 0 })].join('|');
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const casos = [];
  for (const g of grupos.values()) {
    let atual = [];
    for (const l of [...g.sort((a, b) => (a.data < b.data ? -1 : 1)), null]) {
      const antes = atual.at(-1);
      if (l && antes && perto(antes, l, (antes.status === 'PENDING') !== (l.status === 'PENDING') ? 3 : 1)) {
        atual.push(l);
        continue;
      }
      if (atual.length > 1) casos.push(atual);
      atual = [l];
    }
  }
  return casos;
}
/** Casa cada item de `a` com um de `b`, um para um, do par mais próximo ao mais distante. */
function emPares(a, b, serve) {
  const pares = a
      .flatMap((x) => b.filter((y) => serve(x, y)).map((y) => [x, y]))
      .sort((p, q) => Math.abs(diasEntre(p[0].data, p[1].data)) - Math.abs(diasEntre(q[0].data, q[1].data))),
    usados = new Set();
  return pares.filter(([x, y]) => !usados.has(x) && !usados.has(y) && usados.add(x).add(y));
}

/** Procura, nos últimos 12 meses, o que pode estar errado nas somas. São suspeitas: quem decide é você. */
export function conferir(e, hoje) {
  const desde = somarDias(hoje, -365),
    l = e.lancamentos.filter((x) => x.data >= desde && x.data <= hoje && x.moeda === 'BRL' && !x.ignorada),
    vistos = new Set(e.conferidos ?? []);
  const cartoes = e.contas.filter((c) => c.ativa && c.tipo === 'CREDIT' && c.origem !== 'manual').map((c) => c.id),
    faturas = e.faturas.filter((f) => cartoes.includes(f.contaId));
  const gastosNaConta = l.filter((x) => noBanco(x) && x.valor < 0 && x.contabiliza);
  const daFatura = (x) =>
    faturas.find(
      (f) =>
        f.total === -x.valor &&
        diasEntre(f.fechamento ?? somarDias(f.vencimento, -10), x.data) >= 0 &&
        diasEntre(f.vencimento, x.data) <= 10,
    );
  const conectado = (x) => noCartao(x) && x.conta.origem !== 'manual',
    creditos = l.filter((x) => conectado(x) && x.valor > 0 && x.categoria.id === 'pagamento-cartao');
  // Fatura lida de um arquivo e ainda sem o débito que a pagou: um pagamento de cartão perto do vencimento pode ser o dela, com outro valor.
  const comCompras = new Set(e.transacoes.map((t) => t.faturaId).filter(Boolean)),
    semPar = e.faturas.filter((f) => comCompras.has(f.id) && !f.pagaPor),
    ligados = new Set(e.faturas.map((f) => f.pagaPor).filter(Boolean));
  const daLida = (x) =>
    x.categoria.id === 'cartao-externo' &&
    !ligados.has(x.id) &&
    semPar.some((f) => {
      const dias = diasEntre(f.vencimento, x.data);
      return dias >= -10 && dias <= 20 && -x.valor <= f.total * 1.1 && -x.valor >= f.total * 0.1;
    });
  const grupos = [];
  const add = (tipo, titulo, texto, casos, corrigir) => {
    const novos = casos
      .map((itens) => ({
        chave: `${tipo}:${itens
          .map((x) => x.id)
          .sort()
          .join(',')}`.slice(0, 400),
        itens,
        corrigir,
      }))
      .filter((c) => !vistos.has(c.chave));
    if (novos.length)
      grupos.push({ tipo, titulo, texto, casos: novos.sort((a, b) => (a.itens[0].data < b.itens[0].data ? 1 : -1)) });
  };

  const pagos = gastosNaConta.filter(
    (x) =>
      daLida(x) ||
      (cartoes.length &&
        (daFatura(x) ||
          creditos.some((c) => c.valor === -x.valor && perto(c, x, 10) && !parDoPagamento(c, e)) ||
          (x.categoria.id !== 'cartao-externo' && parecePagarCartao(x)))),
  );
  add(
    'fatura',
    'Pagamento de fatura somado nas categorias',
    'O "Saiu" está certo. Mas, se for de um cartão conectado, ou de uma fatura que você leu, as compras já estão nas categorias, e este valor está em dobro lá e nos limites.',
    pagos.map((x) => [x]),
    { rotulo: 'É pagamento de fatura', categoriaId: 'pagamento-cartao' },
  );

  // Mesmo valor nos dois lados, sem nada dizer que é fatura. Se a loja já aparece no cartão, é estorno.
  const semNome = (x) => !x.categoriaUsuario && ['outros', 'transferencias'].includes(x.categoria.id),
    nomeDaLoja = (x) => loja(x, { n: 0, de: 0 });
  const entradas = l.filter(
    (x) =>
      conectado(x) &&
      x.valor > 0 &&
      semNome(x) &&
      !dizEstorno(x.descricao) &&
      !l.some((y) => y.contaId === x.contaId && y.valor < 0 && nomeDaLoja(y) === nomeDaLoja(x)),
  );
  add(
    'talvez',
    'Pode ser pagamento de fatura',
    'O mesmo valor saiu da conta e entrou no cartão em dias próximos, mas o banco não disse que é a fatura. Se for, marque, para ele não somar nas categorias junto com as compras.',
    emPares(
      gastosNaConta.filter((x) => semNome(x) && !pagos.includes(x)),
      entradas,
      (a, c) => a.valor === -c.valor && perto(a, c, 3),
    ),
    { rotulo: 'É pagamento de fatura', categoriaId: 'pagamento-cartao' },
  );

  const escondidos = l.filter(
    (x) =>
      noBanco(x) &&
      x.valor < 0 &&
      ['entre-contas', 'aplicacoes'].includes(x.categoria.id) &&
      (daFatura(x) || parecePagarCartao(x)),
  );
  add(
    'fora',
    'Pagamento de fatura fora do "Saiu"',
    'Parece o pagamento de um cartão, mas a categoria tira este valor do "Saiu".',
    escondidos.map((x) => [x]),
    { rotulo: 'É pagamento de fatura', categoriaId: 'pagamento-cartao' },
  );

  const restantes = l.filter((x) => x.contabiliza && !pagos.includes(x));
  add(
    'repetido',
    'Cobranças iguais',
    `Mesmo lugar, mesmo valor, em dias próximos. Pode ser cobrança em dobro ou duas compras de verdade. Se for erro, conteste com o banco e, no lançamento, marque "Ignorar nas somas do mês". Valores abaixo de ${dinheiroAVista(MINIMO)} não aparecem aqui.`,
    repetidos(restantes.filter((x) => x.origem !== 'manual')),
  );

  const manuais = restantes.filter((x) => x.origem === 'manual' && Math.abs(x.valor) >= MINIMO),
    doBanco = restantes.filter((x) => x.origem !== 'manual');
  const digitados = emPares(manuais, doBanco, (a, b) => a.valor === b.valor && perto(a, b, 2));
  add(
    'manual',
    'Digitado por você e também trazido pelo banco ou pela fatura',
    'Se for o mesmo gasto, abra o que você digitou e exclua.',
    digitados,
  );

  const usados = new Set(digitados.flat()),
    livres = restantes.filter((x) => noBanco(x) && Math.abs(x.valor) >= MINIMO && !usados.has(x));
  add(
    'entre',
    'Transferência entre suas contas',
    'Saiu de uma conta e entrou em outra, com o mesmo valor. Se as duas são suas, não é gasto nem ganho.',
    emPares(
      livres.filter((x) => x.valor < 0),
      livres.filter((x) => x.valor > 0),
      (a, b) => a.contaId !== b.contaId && a.valor === -b.valor && perto(a, b, 1),
    ),
    { rotulo: 'As duas contas são minhas', categoriaId: 'entre-contas' },
  );

  const primeiro = l.filter(conectado).at(-1)?.data;
  const orfaos = primeiro
    ? l.filter(
        (x) =>
          noBanco(x) &&
          x.valor < 0 &&
          x.categoria.id === 'pagamento-cartao' &&
          !x.categoriaUsuario &&
          !x.faturaPaga &&
          x.data > primeiro &&
          !parDoPagamento(x, e) &&
          !daFatura(x),
      )
    : [];
  add(
    'orfao',
    'Pagamento de um cartão que não achei',
    'Conta no "Saiu", mas nenhum cartão conectado recebeu este valor. Se o cartão não está no AbFi, o gasto dele não aparece nas categorias. Você também pode ler a fatura dele, em Cartões.',
    orfaos.map((x) => [x]),
    { rotulo: 'O cartão não está no AbFi', categoriaId: 'cartao-externo' },
  );
  return grupos;
}

/* ---------- perguntas ---------- */
const conte = (grupos, ...tipos) =>
  soma(
    grupos.filter((g) => tipos.includes(g.tipo)),
    (g) => g.casos.length,
  );
export const PERGUNTAS = [
  {
    p: 'A fatura do cartão é contada duas vezes?',
    termos:
      'dobro duplicado duplicada duas vezes 2x dupla pagamento fatura compras soma somar debito credito cobrada contada conta paga',
    r: (e, hoje) => {
      const pagos = e.lancamentos.filter(
          (l) => noBanco(l) && l.valor < 0 && l.categoria.id === 'pagamento-cartao' && l.data <= hoje,
        ),
        n = conte(conferir(e, hoje), 'fatura');
      return [
        'Não. No "Saiu", conta só o pagamento da fatura, no dia em que o dinheiro sai da conta. Nas categorias e nos limites, contam só as compras, no dia de cada uma. As duas medidas nunca são somadas.',
        !e.contas.some((c) => c.tipo === 'CREDIT' && c.ativa && c.origem !== 'manual')
          ? 'Nenhum cartão está conectado. Nesse caso, o pagamento da fatura também aparece nas categorias, porque é o único registro do gasto. Se você ler a fatura, em Cartões, as compras entram no lugar dele.'
          : n
            ? `Atenção: ${plural(n, 'pagamento parece', 'pagamentos parecem')} estar somando também nas categorias, junto com as compras. Veja na Conferência, nesta tela.`
            : pagos.length
              ? `Hoje há ${plural(pagos.length, 'pagamento', 'pagamentos')} de fatura no "Saiu", e não achei nenhum somando também nas categorias.`
              : '',
      ];
    },
  },
  {
    p: 'Fui cobrado duas vezes por uma compra?',
    termos:
      'cobranca cobrado cobraram dobro duplicado duplicada duas vezes 2x dupla repetido repetida igual iguais mesma compra erro indevida',
    r: (e, hoje) => {
      const n = conte(conferir(e, hoje), 'repetido');
      return [
        n
          ? `Achei ${plural(n, 'caso', 'casos')} de cobranças iguais em dias próximos. Veja na Conferência, nesta tela.`
          : 'Não achei cobranças iguais em dias próximos nos últimos 12 meses.',
        'Uma autorização pendente pode aparecer junto com a compra confirmada por alguns dias e depois sumir. Se as duas foram confirmadas e a compra foi uma só, conteste com o banco. O AbFi só lê os dados e não contesta cobranças.',
      ];
    },
  },
  {
    p: 'Gastei mais do que ganhei neste mês?',
    termos: 'negativo positivo vermelho verde resultado gastei ganhei sobrou faltou mes fechou distorcao',
    r: (e, hoje) => {
      const m = resumoDoMes(e.lancamentos, mesDe(hoje), hoje);
      return [
        `Em ${mesLongo(mesDe(hoje))}, até hoje: na conta, entrou menos saiu dá ${dinheiro(m.resultado)}.${m.cartao || m.faturas ? ` Pelo que você gastou, na conta e no cartão, dá ${dinheiro(m.porCompra)}.` : ''}`,
        'O primeiro mostra o dinheiro que se moveu na conta. O segundo mostra se você viveu dentro do que ganhou: é ele que revela uma fatura alta antes de ela vencer. A fatura paga não entra nele, porque as compras dela já contaram.',
      ];
    },
  },
  {
    p: 'Por que o "Saiu" é diferente dos meus gastos por categoria?',
    termos: 'saiu diferente bate bater soma total mes gasto gastos calculo calculado conta corrente saldo valor',
    r: () => [
      'Porque são medidas diferentes. O "Saiu" é o dinheiro que saiu das suas contas, inclusive a fatura, no dia do pagamento. As categorias mostram o que você comprou, no dia da compra, inclusive no cartão.',
      'Transferência entre as suas contas e aplicação não entram em nenhuma das duas.',
    ],
    composicao: true,
  },
  {
    p: 'Um pagamento de fatura está somando nas categorias. Como corrijo?',
    termos: 'corrigir corrijo mudar errado pagamento fatura gasto categoria boleto pix dobro',
    r: () => [
      'No Extrato, toque no lançamento e mude a categoria para "Pagamento de fatura". Ele continua no "Saiu" e deixa de somar nas categorias, onde as compras já estão.',
      'Isso acontece mais quando a fatura é paga por boleto ou Pix, porque o banco nem sempre informa que é pagamento de cartão.',
    ],
  },
  {
    p: 'Tenho um cartão que não está conectado. O que muda?',
    termos: 'cartao nao conectado conecta externo outro manual adicionar cadastrar inter sumiu gasto fatura',
    r: () => [
      'O melhor é ler a fatura dele: em Cartões, toque em "Ler fatura". As compras entram uma a uma, com categoria.',
      'Sem o arquivo, toque em "Adicionar cartão" e informe o valor e o vencimento de cada fatura. Ela entra no total das faturas e, até ser paga, diminui o seu patrimônio.',
      'Quando você só informa o valor, as compras não aparecem, e o gasto conta quando a fatura é paga, também nas categorias. O app procura na sua conta um Pix, boleto ou débito de cartão de mesmo valor, marca como "Fatura de cartão não conectado" e dá a fatura como paga. Se não achar, mude a categoria desse pagamento à mão, e a fatura fica paga na hora.',
      'Se o app escolher o pagamento errado, abra a fatura e desmarque "Já está paga".',
      'Se você paga por uma conta que também não está no AbFi, use Novo lançamento com essa mesma categoria.',
    ],
  },
  {
    p: 'Como leio a fatura de um cartão que não conecta?',
    termos:
      'ler leitor leitura fatura arquivo pdf csv ofx excel print prints foto imagem jpeg jpg png captura tela importar lancar categorizar compras manual cartao nao conecta conectado',
    r: () => [
      'Baixe a fatura no app do cartão, em PDF, Excel, CSV ou OFX. Em Cartões, toque em "Ler fatura" e escolha o arquivo. O app mostra cada compra com uma categoria sugerida, e você corrige o que quiser antes de lançar.',
      'Sem o arquivo, use prints da fatura no app do banco: role a lista até o fim, com a data e o valor aparecendo, e escolha todos os prints de uma vez. O que se repete entre eles entra uma vez só. Na primeira vez, o app baixa o leitor de imagens, de 5 MB. O arquivo do banco é mais seguro, porque o texto de uma imagem pode ser lido errado.',
      'Se a fatura do print ainda está aberta, leia de novo quando ela fechar: as compras são trocadas.',
      'A soma das compras é comparada com o total da fatura. Se faltar algo, dá para lançar a diferença sem categoria, para nada ficar de fora.',
      'As compras contam nas categorias e nos limites no dia de cada uma. Quando a fatura é paga, o pagamento entra no "Saiu" e deixa de contar nas categorias, para não somar em dobro. Se você pagar um valor diferente do total, a Conferência avisa.',
      'Pode ler a mesma fatura de novo: as compras são trocadas, e não repetidas. Para tirar uma compra, abra o lançamento no Extrato e toque em Excluir.',
      'Cartão conectado não precisa disso, porque as compras já chegam sozinhas. Se um cartão cadastrado à mão passar a conectar, exclua o cadastrado, para as compras não contarem duas vezes.',
    ],
  },
  {
    p: 'Como leio o extrato de um banco que não conecta?',
    termos:
      'ler leitor leitura extrato conta corrente banco nao conecta conectado arquivo pdf csv ofx excel importar lancar saldo entrou saiu desfazer',
    r: () => [
      'Baixe o extrato no site ou no app do banco, em PDF, OFX, CSV ou Excel. No Extrato, toque em "Ler extrato", dê um nome à conta e escolha o arquivo. Prints não servem aqui, porque a imagem costuma perder o sinal que separa o que entrou do que saiu.',
      'O app mostra cada lançamento com "Entrou" ou "Saiu" e uma categoria, e avisa quando o arquivo não deixa claro. Quando o extrato traz os saldos, ele confere se a soma fecha. Nada é gravado antes de você tocar em "Lançar na conta".',
      'Com o saldo do extrato preenchido, o saldo da conta no app fica igual ao do banco naquele dia.',
      'Pode ler um período que se repete: o que já está na conta vem desmarcado. Se leu o arquivo errado, abra um dos lançamentos no Extrato e toque em "Desfazer a leitura": saem todos os que vieram com ele.',
      'O pagamento da fatura de um cartão conectado vem como "Pagamento de fatura", para não somar em dobro nas categorias. O de um cartão que não está no app vem como "Fatura de cartão não conectado".',
      'Conta conectada não precisa disso. Se um banco lido por arquivo passar a conectar, exclua a conta criada à mão, no Resumo, para nada contar duas vezes.',
    ],
  },
  {
    p: 'Quanto deve sobrar no fim do mês?',
    termos: 'previsao prever sobra sobrar sobrando final fim mes conta contas fixa fixas aluguel vencer falta pagar',
    r: (e, hoje) => {
      const p = e.fixas.length ? preverFimDoMes(e, hoje) : null;
      return [
        p
          ? `Pela previsão, ${dinheiro(p.sobra)} em ${dataCurta(p.fim)}: ${dinheiro(p.saldo)} nas contas hoje, mais ${dinheiro(p.entradas)} que faltam entrar, menos ${dinheiro(p.saidas)} que faltam sair e ${dinheiro(p.faturas)} em faturas.`
          : 'Para o app calcular, cadastre em Planejamento as suas contas fixas: o que você paga ou recebe todo mês. Ele sugere as que já se repetem no seu extrato.',
        'A previsão usa o saldo de hoje, as contas fixas que ainda não aconteceram, os lançamentos com data futura e as faturas que vencem até o fim do mês. Uma fatura ainda aberta entra pelo que já foi comprado.',
        'O gasto do dia a dia até lá não entra, porque ninguém sabe quanto vai ser. Conta fixa cobrada no cartão também não, porque já vem na fatura.',
      ];
    },
  },
  {
    p: 'O app não achou o pagamento de uma conta fixa. O que faço?',
    termos: 'conta fixa fixas paga paguei pagamento nao achei venceu aviso aluguel luz errado reconhecer salario',
    r: () => [
      'Em Planejamento, toque na conta e preencha "Como aparece no extrato" com uma parte do texto do banco, como o nome da empresa. A partir daí o app acha sozinho, também nos outros meses.',
      'Se você pagou em dinheiro, ou por uma conta que não está no app, escolha "Já paguei" para aquele mês. Se ele achou o lançamento errado, escolha "Ainda não".',
      'Sem o texto, o app procura pelo nome da conta, ou pelo mesmo valor até 5 dias antes ou depois do vencimento.',
    ],
  },
  {
    p: 'Como é calculada a média das categorias?',
    termos: 'media medio acima abaixo comparar comparacao categoria categorias costume anterior meses gasto normal',
    r: (e, hoje) => {
      const m = mediaPorCategoria(e.lancamentos, mesDe(hoje), hoje);
      return [
        m
          ? `Ela aparece no Resumo, embaixo de cada categoria. Hoje usa os ${m.meses} meses anteriores${m.ateDia ? `, sempre do dia 1 ao dia ${m.ateDia}, para comparar o mesmo pedaço de cada mês` : ''}.`
          : 'Ela aparece no Resumo, embaixo de cada categoria, quando houver pelo menos dois meses completos de lançamentos.',
        'São usados até 6 meses. Mês sem gasto na categoria conta como zero. Diferença menor que R$ 10,00, ou que 10%, aparece como "na média".',
      ];
    },
  },
  {
    p: 'Como adiciono investimentos de uma corretora que não conecta?',
    termos:
      'investimento investimentos corretora banco nao conecta conectada arquivo documento ler leitor pdf excel planilha b3 area investidor posicao carteira importar acoes cdb tesouro fundo fundos atualizar',
    r: () => [
      'Baixe a posição da carteira no site da corretora, em PDF, Excel ou CSV. Em Investimentos, toque em "Ler documento" e escolha o arquivo. O app reconhece cada investimento e a classe dele, e você confere antes de salvar. Se o arquivo traz o valor bruto e o líquido, o app usa o líquido.',
      'Se você usa mais de uma corretora, a Área do Investidor da B3 junta tudo em um arquivo só: abra Extratos, depois Posição, e baixe em Excel.',
      'O que já vem de uma instituição conectada aparece desmarcado, para não contar em dobro.',
      'Esses valores não mudam sozinhos. Para atualizar, leia um arquivo novo: o app muda o valor do que você já tinha e mostra o que não veio mais, caso você tenha vendido.',
    ],
  },
  {
    p: 'O que acontece com os arquivos que eu leio no app?',
    termos:
      'arquivo arquivos pdf fatura extrato documento privacidade seguro seguranca guardado guarda envia enviado internet senha',
    r: () => [
      'Eles são lidos no próprio aparelho, inclusive os prints. O arquivo e a senha dele não são enviados nem guardados. Ficam no app só os lançamentos, as compras e os investimentos que você marcou.',
    ],
  },
  {
    p: 'Por que um lançamento está em cinza?',
    termos: 'cinza apagado cor fora das somas ignorado nao conta',
    r: () => [
      'Cinza quer dizer fora das somas. É o caso de transferência entre suas contas, aplicação, resgate, o crédito do pagamento dentro do cartão e o que você marcou para ignorar.',
      'Na compra no cartão, só o valor fica em cinza: ela já conta nas categorias, e entra no "Saiu" quando a fatura é paga.',
      'Toque no lançamento: a explicação aparece no alto.',
    ],
  },
  {
    p: 'O que quer dizer "pendente"?',
    termos: 'pendente pendencia confirmado autorizacao processando',
    r: () => [
      'O banco avisou do lançamento, mas ainda não confirmou. Quando confirmar, o valor pode mudar um pouco, ou o lançamento pode sumir. O nome, a categoria e a nota que você deu passam para o confirmado.',
      'Mesmo pendente, ele já conta. Um gasto ou ganho na conta entra no "Saiu" ou no "Entrou". Uma compra no cartão entra nas categorias, e no "Saiu" só quando a fatura é paga.',
    ],
  },
  {
    p: 'O que quer dizer "previsto"?',
    termos: 'previsto prevista futuro futura ainda vai acontecer agendado proximo dia',
    r: () => [
      'É um lançamento com data depois de hoje, como uma conta que você já registrou ou uma parcela que ainda vai cair.',
      'Ele não entra nas somas até o dia chegar. O Resumo e o Extrato mostram o total previsto à parte, logo abaixo de "Entrou" e "Saiu".',
    ],
  },
  {
    p: 'Como as parcelas são contadas?',
    termos: 'parcela parcelas parcelado parcelada parcelamento prestacao vezes compra futura futuras',
    r: () => [
      'Nas categorias, cada parcela conta no mês dela. Uma compra de 10 vezes de R$ 100,00 pesa R$ 100,00 por mês, e não R$ 1.000,00 de uma vez. No "Saiu", a parcela entra dentro da fatura paga.',
      'As que faltam aparecem em Cartões, em "Parcelas em andamento".',
    ],
  },
  {
    p: 'A fatura em aberto não bate com a do banco. Por quê?',
    termos: 'fatura aberto aberta bate diferente valor estimada estimativa fechamento limite cartao',
    r: () => [
      'Ela é uma estimativa: soma as compras desde o último fechamento que o banco informou. Compras recentes podem demorar a chegar, e o banco pode incluir encargos ou saldo anterior.',
      'Quando a fatura fechar, compare com o arquivo dela nesta tela.',
    ],
  },
  {
    p: 'O app diz que a fatura venceu, mas eu já paguei. O que faço?',
    termos: 'vencida venceu vencimento atrasada atraso paga paguei pagamento nao achei fatura aviso',
    r: () => [
      'O pagamento pode levar alguns dias para chegar do banco. Quando chega, o aviso some sozinho.',
      'Se você pagou por uma conta que não está no AbFi, toque em "Já paguei" no cartão, em Cartões. Quando a fatura seguinte fecha, a anterior também sai do aviso, porque o que faltou já vem dentro da nova.',
    ],
  },
  {
    p: 'Falta um lançamento no Extrato. O que faço?',
    termos:
      'falta faltando compra compras sumiu nao aparece lancamento atrasado atraso saldo desatualizado atualizar demora novo',
    r: (e) => {
      const d = e.conexoes
        .map((c) => c.atualizadoEm)
        .filter(Boolean)
        .sort();
      return [
        'Os dados chegam cerca de uma vez por dia, e uma compra pode levar alguns dias para o banco informar.',
        d.length
          ? `A leitura mais antiga entre os seus bancos é de ${dataCurta(d[0].slice(0, 10))}. Em Conexões, "Buscar dados novos" traz o que já foi recebido.`
          : 'Nenhum banco está conectado. Conecte em Conexões, leia o arquivo do banco em "Ler extrato" ou use Novo lançamento.',
        'Se faltar há mais de uma semana, compare com o extrato do banco nesta tela para achar o que ficou de fora.',
      ];
    },
  },
  {
    p: 'Preciso conectar um banco de novo. Perco o histórico?',
    termos:
      'conectar reconectar conexao banco autorizacao vencida venceu renovar trocar historico perder perco antigo duas dobro juntar',
    r: (e) => [
      conexoesRepetidas(e).length
        ? 'Atenção: há um banco conectado duas vezes, e os valores estão em dobro. Em Conexões, toque em "Juntar as duas".'
        : '',
      'Não, se você conectar a nova antes de remover a antiga. O app percebe que é a mesma conta e oferece juntar as duas: a nova fica com todo o histórico, os nomes, as categorias e as notas.',
      'Se remover a antiga primeiro, suas edições se perdem, e o banco só traz de volta os últimos 12 meses.',
    ],
  },
  {
    p: 'Comprei em dólar. Por que não soma?',
    termos: 'dolar euro moeda estrangeira internacional exterior viagem conversao cambio soma',
    r: () => [
      'Quando o banco informa o valor em reais, a compra soma normalmente. Quando informa só na moeda original, ela fica fora das somas, para não misturar moedas, e o Resumo mostra o total à parte.',
      'O valor em reais entra no "Saiu" dentro da fatura paga.',
    ],
  },
  {
    p: 'Como um estorno é contado?',
    termos: 'estorno estornado devolucao devolvido reembolso cancelada cancelamento cashback credito',
    r: () => [
      'O estorno diminui os gastos do mês em que chegou, na categoria dele. No cartão, ele aparece no "Saiu" como uma fatura menor. Se ficar em outra categoria, mude para a mesma da compra.',
    ],
  },
  {
    p: 'Passei dinheiro entre as minhas contas. Conta como gasto?',
    termos: 'transferencia transferir pix ted minhas contas entre propria gasto receita entrou',
    r: (e, hoje) => {
      const n = conte(conferir(e, hoje), 'entre');
      return [
        'Não deveria. O AbFi reconhece quando o banco informa que o dono das duas contas é o mesmo. Se não informar, mude a categoria dos dois lados para "Entre minhas contas".',
        n
          ? `Achei ${plural(n, 'transferência que parece ser', 'transferências que parecem ser')} entre contas suas. Veja na Conferência, nesta tela.`
          : '',
      ];
    },
  },
  {
    p: 'Como faço o app acertar a categoria sozinho?',
    termos: 'categoria regra regras sempre automatica errada mudar classificar',
    r: () => [
      'Toque no lançamento, escolha a categoria e marque "Usar sempre esta categoria". Isso cria uma regra, que você pode ver e remover em Conexões. Se duas regras servirem, vale a de texto mais longo: "Uber Eats" ganha de "Uber".',
      'Evite criar regra para nomes genéricos, como "Pagamento de boleto", porque ela pegaria outros gastos.',
    ],
  },
  {
    p: 'Por que o app pede a senha de novo?',
    termos: 'senha bloqueio bloqueou bloqueado bloquear pede pedir entrar seguranca minutos',
    r: () => [
      'No iPhone, o AbFi se bloqueia depois de 5 minutos em segundo plano, para ninguém ver seus dados se pegar o aparelho desbloqueado. O que você estava preenchendo volta depois da senha.',
      'Para não digitar toda vez, ative o Face ID em Conexões, "Acesso ao app".',
    ],
  },
  {
    p: 'Dá para entrar com Face ID?',
    termos:
      'face id faceid touch digital rosto biometria reconhecimento passkey chave acesso senha entrar desligar ativar codigo',
    r: () => [
      'Na versão do iPhone, sim, com iOS 18 ou mais novo e o app Senhas ligado ao iCloud. Em Conexões, "Acesso ao app", toque em "Ativar Face ID" e confirme a sua senha. Nos iPhones com botão de início, é o Touch ID.',
      'A senha não é guardada. O iPhone cria uma chave de acesso com o nome AbFi, e é ela que abre os seus dados neste aparelho. Os dados continuam criptografados.',
      'Dois cuidados. Quem sabe o código do seu iPhone também consegue entrar, porque o iPhone aceita o código quando não reconhece o rosto. E a senha continua necessária para abrir um backup, então não a esqueça.',
      'Trocar a senha ou restaurar um backup desliga o Face ID. Basta ativar de novo.',
    ],
  },
  {
    p: 'Como escondo os valores para usar o app perto de outras pessoas?',
    termos:
      'esconder escondo ocultar oculto valores valor saldo olho publico privacidade pontinhos mostrar tela bolinhas',
    r: () => [
      'Toque no olho ao lado do título, em qualquer tela. Os valores viram pontos, e a escolha continua valendo quando você abre o app de novo. Toque outra vez para mostrar.',
      'Nomes, datas e porcentagens continuam aparecendo, e os gráficos mantêm o desenho, sem os números. Ao abrir um lançamento, o valor dele aparece, porque você pode querer corrigir.',
      'Isso só muda o que aparece na tela. Quem protege os dados é a senha.',
    ],
  },
  {
    p: 'Não reconheço uma cobrança. O que faço?',
    termos:
      'reconheco desconheco estranha estranho fraude golpe clonado contestar contestacao indevida cobranca compra',
    r: () => [
      'Veja a descrição original do banco tocando no lançamento: o nome da empresa costuma ser diferente do nome da loja. Confira também se é uma assinatura ou uma parcela antiga.',
      'Se ainda não reconhecer, bloqueie o cartão no app do banco e conteste a compra por lá.',
    ],
  },
];

const VAZIAS = new Set(
  'a o as os de da do das dos que e em um uma uns umas meu minha meus minhas por porque pq para pra com sem nao sim foi foram esta estao estava como qual quais quando onde se no na nos nas pelo pela eu ele ela isso esse essa este esta aquele sao ser tem ter tenho app abfi ja so mais muito quero saber pode posso voce seu sua ao aos ou me mim aqui la r'.split(
    ' ',
  ),
);
const palavras = (s) =>
    normalizar(s)
      .split(/[^a-z0-9]+/)
      .filter((p) => p && !VAZIAS.has(p)),
  raiz = (p) => (p.length > 5 ? p.slice(0, 5) : p);
const INDICE = PERGUNTAS.map((q) => new Set(palavras(`${q.p} ${q.termos}`).map(raiz))),
  GENERICAS = new Set(INDICE.flatMap((s) => [...s]));
/** Procura nas respostas prontas e nos seus lançamentos, por nome ou por valor. */
export function procurar(texto, e) {
  const valores = [...String(texto).matchAll(/\d[\d.]*(?:,\d{1,2})?/g)]
    .map((m) => lerValor(m[0].replace(/\.$/, '')))
    .filter((v) => v >= 100)
    .map(Math.abs);
  const termos = [...new Set(palavras(texto))].filter((p) => /[a-z]/.test(p)),
    frequencia = (r) => INDICE.filter((s) => s.has(r)).length;
  const respostas = PERGUNTAS.map((q, i) => ({
    q,
    nota: soma(
      termos.map(raiz).filter((r) => INDICE[i].has(r)),
      (r) => 1 / frequencia(r),
    ),
  }))
    .filter((x) => x.nota > 0)
    .sort((a, b) => b.nota - a.nota);
  const nomes = termos.filter((p) => p.length > 2 && !GENERICAS.has(raiz(p)));
  const achados =
    !valores.length && !nomes.length
      ? []
      : e.lancamentos
          .map((l) => {
            const t = normalizar(`${l.titulo} ${l.descricao}`);
            return {
              l,
              nota: (valores.includes(Math.abs(l.valor)) ? 10 : 0) + nomes.filter((p) => t.includes(p)).length,
            };
          })
          .filter((x) => x.nota > 0);
  const melhor = Math.max(0, ...achados.map((x) => x.nota));
  return {
    respostas: respostas
      .filter((x) => x.nota >= respostas[0].nota / 3)
      .slice(0, 3)
      .map((x) => x.q),
    lancamentos: achados.filter((x) => x.nota === melhor).map((x) => x.l),
  };
}
