// Lê o extrato de uma conta que não conecta e prepara os lançamentos para você conferir. Nada é gravado aqui.
import { palpite } from './categorias.js';
import { abrirArquivo, DATA, lancamentosDe } from './documento.js';
import {
  dataValida,
  diasEntre,
  dizEstorno,
  dizPagarCartao,
  lerRegras,
  lerValor,
  loja,
  normalizar,
  soma,
} from './nucleo.js';

const ultima = (itens) =>
  itens
    .map((x) => x.data)
    .sort()
    .at(-1);

/* ---------- entrou ou saiu ---------- */
const DINHEIRO =
  /(?<![\d.,])([+\-−–]\s?)?(?:R\$\s?)?([+\-−–]\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d%])(?:\s?([+\-−–]|(?:CR|DB|C|D)(?![A-Za-zÀ-ú])))?/g;
/** O último valor escrito em uma linha, com o sinal que ele traz. */
const valorDaLinha = (linha) => {
  const m = [...linha.matchAll(DINHEIRO)].at(-1);
  return m && lerValor(`${m[3]},${m[4]}`) * (/[-−–D]/.test(m[1] ?? m[2] ?? m[5] ?? '') ? -1 : 1);
};
/** O nome de uma linha de título ou de saldo: ela sem a data e sem os valores. */
const nomeDaLinha = (linha) =>
  normalizar(linha.replace(new RegExp(DATA, 'gi'), ' ').replace(DINHEIRO, ' ').replace(/r\$/gi, ' ')).replace(
    /[\s:.]+$/,
    '',
  );
const TITULO_ENTRADAS = /^(total (de |das |dos )?)?(entradas|creditos|depositos)( do (dia|periodo|mes))?$/,
  TITULO_SAIDAS = /^(total (de |das |dos )?)?(saidas|debitos|retiradas)( do (dia|periodo|mes))?$/;
const DIZ_ENTRADA =
    /\b(recebid[oa]s?|recebimento|credito|creditad[oa]|deposito|dep|salario|proventos?|rendimentos?|remuneracao|resgate|estorn\w*|devoluc\w*|reembols\w*|cashback)\b/,
  DIZ_SAIDA =
    /\b(enviad[oa]s?|envio|efetuad[oa]|realizad[oa]|pag(o|a|amento|to)?|pgto|compra|debito|deb|saque|tarifa|tar|cesta|boleto|aplicacao|fatura|iof|encargos?)\b/;

/* ---------- saldos escritos no arquivo ---------- */
const OUTRO_SALDO = /bloquead|aplica|investi|limite|especial|provis|bruto|poupanca|rendimento|medio|devedor/,
  DE_ANTES = /anterior|inicial/;
/** As linhas de saldo do extrato: o de antes do primeiro lançamento e o último, ou null. */
function saldosEscritos({ itens, linhas }) {
  const saldos = linhas
    .map((l, linha) => ({ linha, nome: nomeDaLinha(l), v: valorDaLinha(l) }))
    .filter((x) => /\bsaldo\b|\bs a l d o\b/.test(x.nome) && x.v != null && !OUTRO_SALDO.test(x.nome));
  const doFim = saldos.filter((x) => !DE_ANTES.test(x.nome)),
    // Do mais novo para o mais antigo, o último saldo é o primeiro que aparece.
    aoContrario = itens[0].data > itens.at(-1).data,
    final = doFim.find((x) => /final/.test(x.nome)) ?? doFim.at(aoContrario ? 0 : -1),
    // "Saldo em 31/10" antes da lista, e "Saldo em 30/11" depois dela.
    inicial =
      saldos.find((x) => DE_ANTES.test(x.nome)) ??
      (!aoContrario && doFim.find((x) => x !== final && x.nome === final.nome && x.linha < itens[0].linha));
  return { inicial: inicial ? inicial.v : null, final: final?.v ?? null };
}
/**
 * Alguns extratos mostram o saldo ao lado de cada lançamento. A diferença entre um saldo e o seguinte diz se o dinheiro
 * entrou ou saiu. Vale do mais antigo para o mais novo, e ao contrário.
 */
function peloSaldo(itens, inicial) {
  const saldo = (x) => x.saldo ?? (x.valores?.length > 1 ? x.valores.at(-1).v : null);
  const percorrer = (passo) => {
    const primeiro = passo === 1 ? 0 : itens.length - 1;
    let contam = 0,
      fecham = 0;
    const sinais = itens.map((x, i) => {
      const antes = i === primeiro ? inicial : saldo(itens[i - passo]);
      if (antes == null || saldo(x) == null) return 0;
      const mudou = saldo(x) - antes,
        fecha = Math.abs(mudou) === Math.abs(x.valor);
      contam++;
      if (fecha) fecham++;
      return fecha ? Math.sign(mudou) : 0;
    });
    return { sinais, fecham, vale: fecham >= 2 && fecham >= contam * 0.6, primeiro, fim: itens.length - 1 - primeiro };
  };
  const r = [percorrer(1), percorrer(-1)].sort((a, b) => b.fecham - a.fecham)[0];
  return r.vale ? { ...r, saldoNoPrimeiro: saldo(itens[r.primeiro]), saldoNoFim: saldo(itens[r.fim]) } : null;
}
/** Dá a cada lançamento o sinal certo. `duvida`: nada no arquivo diz se o dinheiro entrou ou saiu. */
function comSentido({ itens, linhas, formato, texto }, passos) {
  // Tabela só com valores positivos, sem dizer o que é débito: o sinal dela não quer dizer nada.
  const semSinal =
      !itens.some((x) => x.valor < 0) &&
      (['csv', 'planilha'].includes(formato) || (formato === 'ofx' && /<TRNTYPE>\s*(DEBIT|PAYMENT)/i.test(texto))),
    certo = (x) => x.saiu != null || (x.marcado && !semSinal),
    certos = itens.filter(certo),
    // Muitos bancos só marcam um dos lados: o que vem sem sinal é do outro.
    outroLado = !certos.length ? 0 : certos.every((x) => x.valor < 0) ? 1 : certos.every((x) => x.valor > 0) ? -1 : 0;
  // O título "Total de entradas", ou "Total de saídas", vale para o que vem abaixo dele.
  let titulo = 0;
  const secoes = linhas.map((l) => {
    const nome = nomeDaLinha(l);
    if (TITULO_ENTRADAS.test(nome)) titulo = 1;
    else if (TITULO_SAIDAS.test(nome)) titulo = -1;
    return titulo;
  });
  const peloNome = (descricao) => {
    const t = normalizar(descricao),
      [entra, sai] = [DIZ_ENTRADA.test(t), DIZ_SAIDA.test(t)];
    return entra === sai ? 0 : entra ? 1 : -1;
  };
  return itens.map((x, i) => {
    const v = Math.abs(x.valor);
    if (x.saiu != null) return { ...x, valor: x.saiu ? -v : v };
    if (certo(x)) return x;
    const sinal = passos?.sinais[i] || secoes[x.linha] || outroLado || peloNome(x.descricao);
    return { ...x, valor: v * (sinal || -1), duvida: !sinal };
  });
}

/** O saldo de antes do primeiro lançamento e o do fim do período: { inicial, final, data }, ou null se o arquivo não diz. */
function saldoDe({ itens, texto }, passos, escritos) {
  const data = ultima(itens);
  if (passos?.saldoNoFim != null) {
    const antes = passos.saldoNoPrimeiro == null ? null : passos.saldoNoPrimeiro - itens[passos.primeiro].valor;
    return { inicial: escritos.inicial ?? antes, final: passos.saldoNoFim, data };
  }
  const noOfx = texto?.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<\/STMTRS>|$)/i)?.[1];
  if (noOfx) {
    const bruto = noOfx.match(/<BALAMT>\s*([^<\s]+)/i)?.[1] ?? '',
      v = bruto.includes(',') ? lerValor(bruto) : Math.round(Number(bruto) * 100),
      dia = noOfx
        .match(/<DTASOF>\s*(\d{4})(\d{2})(\d{2})/i)
        ?.slice(1)
        .join('-');
    // Há banco que preenche o saldo com zero sem ele ser zero.
    if (Number.isSafeInteger(v) && v)
      return { inicial: null, final: v, data: dataValida(dia) && dia > data ? dia : data };
  }
  return escritos.final == null ? null : { ...escritos, data };
}

/** O que foi lido do arquivo vira lançamentos com sinal certo, período e saldo. */
export function interpretarExtrato(lido) {
  const escritos = saldosEscritos(lido),
    passos = peloSaldo(lido.itens, escritos.inicial),
    itens = comSentido(lido, passos);
  return {
    itens: itens.map((x) => ({
      data: x.data,
      descricao: x.descricao.slice(0, 200),
      valor: x.valor,
      duvida: Boolean(x.duvida),
    })),
    de: itens.map((x) => x.data).sort()[0],
    ate: ultima(itens),
    saldo: saldoDe({ ...lido, itens }, passos, escritos),
  };
}
export async function lerExtratoDe(arquivo, { hoje, senha }) {
  const aberto = await abrirArquivo(arquivo, senha);
  return interpretarExtrato({ ...lancamentosDe(aberto, { cartao: false, hoje }), texto: aberto.texto });
}

/* ---------- categoria ---------- */
const TRANSFERE = /\b(pix|ted|doc|tef|transf\w*|boleto|deposito|saque|pagamento|pagto|pgto)\b/,
  PAGA_FATURA = /\b(pag\w*|pgto) (de |da |do )?fatura\b/;
/** O que só faz sentido em extrato de conta. [categoria, texto, sentido em que vale (0: os dois)]. */
const PELO_TEXTO = [
  ['salario', /\b(salarios?|proventos?|folha de pagamento)\b/, 1],
  ['rendimentos', /\b(rend|rendimentos?|remuneracao|dividendos?|juros sobre capital)\b/, 1],
  ['aplicacoes', /\b(aplicacao|aplic|resgate|cdb|rdb|poupanca|caixinha|cofrinho)\b/, 0],
  ['tarifas', /\b(tarifas?|tar|cesta|pacote de servicos|iof|juros|encargos?)\b/, -1],
  ['emprestimos', /\bemprestimos?\b/, 0],
  ['moradia', /\b(conta (de )?(luz|agua|gas|energia)|energia|condominio|aluguel)\b/, -1],
  ['servicos', /\b(telefone|telefonia|celular|recarga|internet)\b/, -1],
];
// Palavras que o banco repete em qualquer lançamento: sozinhas, não dizem de quem é.
const DO_BANCO =
  /\b(pix|ted|doc|tef|qr|code|qrcode|transferencias?|transf|enviad[oa]|recebid[oa]|recebimento|efetuad[oa]|realizad[oa]|pagamento|pagto|pgto|pago|compra|no|na|de|da|do|em|a|o|para|pelo|pela|via|debito|credito|cartao|deb|cred|visa|master|mastercard|elo|boleto|conta|saque|deposito|aut|automatico|estabelecimento|ref|cp|des|rem|sispag|outros|bancos?|\d+)\b/g;
const deQuem = (l) => loja(l, { n: 0, de: 0 }).replace(DO_BANCO, ' ').replace(/\s+/g, ' ').trim();
/** O cartão desta fatura está no app? Então o pagamento não é gasto: as compras já contam. */
const pagaCartaoDoApp = (x, e) =>
  e.lancamentos.some(
    (l) =>
      l.conta?.tipo === 'CREDIT' &&
      l.valor === -x.valor &&
      l.categoria.id === 'pagamento-cartao' &&
      Math.abs(diasEntre(l.data, x.data)) <= 10,
  );
function sugerida(x, e, daqui) {
  const t = normalizar(x.descricao),
    sinal = Math.sign(x.valor);
  if (sinal < 0 && (dizPagarCartao(t) || PAGA_FATURA.test(t)))
    return pagaCartaoDoApp(x, e) ? 'pagamento-cartao' : 'cartao-externo';
  const entreContas = e.lancamentos.some(
    (l) =>
      l.valor === -x.valor &&
      l.conta?.tipo === 'BANK' &&
      l.categoria.id === 'entre-contas' &&
      Math.abs(diasEntre(l.data, x.data)) <= 1,
  );
  if (entreContas) return 'entre-contas';
  const quem = deQuem(x);
  return (
    (quem.length >= 3 && daqui.get(`${sinal}|${quem}`)) ||
    PELO_TEXTO.find(([, re, lado]) => re.test(t) && (!lado || lado === sinal))?.[0] ||
    ((sinal < 0 || dizEstorno(t)) && palpite(t)) ||
    (TRANSFERE.test(t) ? 'transferencias' : 'outros')
  );
}
/** Quais destes lançamentos já estão em uma lista do app, um para um: Map(lido → o do app). */
function jaEstao(itens, lancamentos) {
  const comNome = (lista) => lista.map((l) => ({ l, nome: loja(l, { n: 0, de: 0 }) })),
    doApp = comNome(lancamentos),
    pares = [];
  for (const { l: x, nome } of comNome(itens))
    for (const { l, nome: outro } of doApp) {
      if (l.valor !== x.valor) continue;
      const dias = Math.abs(diasEntre(l.data, x.data)),
        mesmoNome = nome === outro;
      // O que você digitou pode ter o dia e o nome um pouco diferentes; o que veio do banco, não.
      if (dias > (l.origem === 'manual' ? 3 : mesmoNome ? 1 : 0)) continue;
      pares.push({ x, l, custo: dias + (mesmoNome ? 0 : 2) });
    }
  const achados = new Map(),
    usados = new Set();
  for (const { x, l } of pares.sort((a, b) => a.custo - b.custo))
    if (!achados.has(x) && !usados.has(l)) {
      achados.set(x, l);
      usados.add(l);
    }
  return achados;
}
/** Categoria de cada lançamento e o par dele no app, se já estiver na conta. `auto` é o palpite; `categoria`, o que vale. */
export function prepararExtrato(itens, e, contaId) {
  const pelaRegra = lerRegras(e.regras),
    daqui = new Map(),
    naConta = jaEstao(
      itens,
      e.lancamentos.filter((l) => contaId && l.contaId === contaId),
    );
  // Do mais antigo ao mais novo, para valer a escolha mais recente.
  for (const l of [...e.lancamentos].reverse())
    if (l.conta?.tipo === 'BANK' && !['outros', 'transferencias', 'cartao-externo'].includes(l.categoria.id))
      daqui.set(`${Math.sign(l.valor)}|${deQuem(l)}`, l.categoria.id);
  return itens.map((x) => {
    const auto = sugerida(x, e, daqui);
    return { ...x, auto, categoria: pelaRegra(x.descricao) ?? auto, noApp: naConta.get(x) ?? null };
  });
}
/** O arquivo é de outra conta que já está no app? Lançar aqui contaria em dobro. */
export function outraConta(itens, e, contaId) {
  let melhor = null;
  for (const conta of e.contas.filter((c) => c.tipo === 'BANK' && c.id !== contaId)) {
    const quais = jaEstao(
      itens,
      e.lancamentos.filter((l) => l.contaId === conta.id),
    );
    if (quais.size >= 3 && quais.size >= itens.length / 2 && quais.size > (melhor?.quais.size ?? 0))
      melhor = { conta, quais };
  }
  return melhor;
}
/** Quanto falta para os lançamentos levarem do saldo inicial ao final do extrato. Null se o arquivo não traz os dois. */
export const diferencaDoSaldo = (valores, saldo) =>
  saldo?.inicial == null ? null : saldo.final - saldo.inicial - soma(valores, (v) => v);
