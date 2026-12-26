// Ler fatura: escolher o cartão e o arquivo (ou os prints), conferir as compras e lançar.
import { dataNaFatura, depoisDoVencimento, jaConectado, lerFaturaDe, sugerir } from '../fatura.js';
import { dataValida, lerRegras, lerValor, loja, mesDe, normalizar, soma, somarMesesData } from '../nucleo.js';
import { $, dataCurta, dinheiro, html, juntar, mesLongo, paraCampo, plural, por } from '../tela.js';
import {
  abrir,
  campoData,
  campoLista,
  campoMarcar,
  campoTexto,
  campoValor,
  dialogo,
  emSeguida,
  enviar,
  exigirValor,
} from './dialogo.js';
import { dados, hoje } from './estado.js';
import { camposDoArquivo, linhaLida, marcadas, NADA_SAI } from './leitura.js';
import { opcoes, opcoesCategoria } from './pecas.js';

const DIFERENCA = 'Diferença da fatura';
const quitada = (f) => Boolean(f && f.pago >= f.total);
/** "12 lançamentos lidos", ou falso se a fatura foi só digitada. */
export function quantasLidas(faturaId) {
  const quantas = dados.transacoes.filter((t) => t.faturaId === faturaId).length;
  return quantas > 0 && plural(quantas, 'lançamento lido', 'lançamentos lidos');
}

/* ---------- escolher o arquivo ---------- */
export function pedirFatura(contaId) {
  const cartoes = dados.contas.filter((c) => c.origem === 'manual' && c.tipo === 'CREDIT'),
    temConectado = dados.contas.some((c) => c.origem !== 'manual' && c.tipo === 'CREDIT' && c.ativa);
  const lista = opcoes([...cartoes.map((c) => [c.id, c.nome]), ['', 'Outro cartão']], contaId);
  const campos = html`<p class="suave pequeno">Para cartões que não conectam. O app lê as compras, sugere a categoria de cada uma e lança depois que você conferir.${temConectado && ' As compras dos cartões conectados já chegam sozinhas: para conferir a fatura deles, use Suporte.'}</p>
    ${cartoes.length > 0 && campoLista('cartao', 'contaId', 'Cartão', lista)}
    <div id="d-qual" ${cartoes.length > 0 && html`hidden`}>${campoTexto('nome', 'Nome do cartão', '', 60)}</div>
    ${camposDoArquivo({ imagens: true })}
    <p class="suave pequeno">Sem o arquivo, escolha os prints da fatura no app do banco, todos de uma vez.</p>
    ${NADA_SAI}
    <p class="suave pequeno" id="d-andamento" role="status"></p>`;
  const ler = async (d, form) => {
    const nome = d.nome.trim();
    if (!d.contaId && !nome) throw new Error('Dê um nome ao cartão.');
    const andamento = (texto) => {
      $('#d-andamento').textContent = texto;
    };
    const arquivos = form.elements.arquivo.files;
    const lida = await lerFaturaDe(arquivos, { hoje, senha: d.senha, andamento }).finally(() => andamento(''));
    const mesmoNome = cartoes.find((c) => normalizar(c.nome) === normalizar(d.nome));
    emSeguida(() => conferirFatura({ contaId: d.contaId || mesmoNome?.id || null, nome, lida }));
  };
  abrir('Ler fatura', campos, ler, { botao: 'Ler arquivo' });
  $('#d-cartao')?.addEventListener('change', (ev) => {
    $('#d-qual').hidden = Boolean(ev.target.value);
  });
}

/* ---------- conferir as compras ---------- */
function conferirFatura({ contaId, nome, lida }) {
  const faturas = dados.faturas.filter((f) => contaId && f.contaId === contaId),
    doMes = (dia) => faturas.find((f) => dia && mesDe(f.vencimento) === mesDe(dia));
  const vencimento = lida.vencimento ?? vencimentoProvavel(lida.itens, contaId, faturas),
    atual = doMes(vencimento);
  const itens = sugerir(lida.itens, dados, contaId, atual?.id ?? null).sort((a, b) =>
    a.dataCompra < b.dataCompra ? 1 : a.dataCompra > b.dataCompra ? -1 : 0,
  );
  const conectada = jaConectado(itens, dados),
    jaVeio = (x) => Boolean(conectada?.quais.has(x));

  const porque = (x) => {
    if (x.pagamento) return 'pagamento de fatura, não é compra';
    if (jaVeio(x)) return `já está em ${conectada.conta.nome}`;
    if (x.noutra)
      return `já está na fatura de ${mesLongo(faturas.find((f) => f.id === x.noutra)?.vencimento ?? x.dataCompra)}`;
    if (x.futura) return 'parece ser da próxima fatura';
    if (x.semData) return 'o dia não aparece no print: este é aproximado';
    return x.valor > 0 && 'estorno ou crédito';
  };
  const linhaCompra = (x, i) =>
    linhaLida(i, {
      nome: x.descricao,
      marcado: !x.pagamento && !x.noutra && !x.futura && !jaVeio(x),
      valor: -x.valor,
      opcoes: opcoesCategoria(x.categoria),
      rotulo: 'Categoria',
      sub: juntar(dataCurta(x.dataCompra), x.parcelas > 1 && `parcela ${x.parcela} de ${x.parcelas}`),
      porque: porque(x),
    });
  const campos = html`<p class="suave pequeno">Li ${plural(itens.length, 'lançamento', 'lançamentos')}. Nada foi gravado ainda.${ressalvasDaLeitura(lida)}</p>
    ${conectada && html`<p class="alerta pequeno">Parece a fatura de ${conectada.conta.nome}, que já está conectado. ${conectada.quais.size} destas compras já estão no app e, se você lançar de novo, contam em dobro. Para comparar, use Suporte.</p>`}
    <div class="par">
      ${campoValor('total', 'Total da fatura', lida.total ? paraCampo(lida.total) : '')}
      ${campoData('vencimento', 'Vencimento', vencimento)}
    </div>
    ${campoMarcar('paga', 'Já está paga', quitada(atual))}
    <div class="soma" id="d-soma" role="status"></div>
    <label class="marcar" id="d-falta" hidden><input type="checkbox" name="diferenca" checked> <span></span></label>
    <ul class="lista">${itens.map(linhaCompra)}</ul>`;
  const lancar = async (d, form) => {
    if (!dataValida(d.vencimento)) throw new Error('Confira o vencimento.');
    const total = exigirValor(d.total, 'o total da fatura'),
      linhas = marcadas(form, itens, { estrito: true });
    if (!linhas.length) throw new Error('Marque pelo menos uma compra.');
    const compras = prepararCompras(linhas, d.vencimento),
      falta = total - somarCompras(linhas);
    if (falta > 0 && d.diferenca) compras.push(linhaDaDiferenca(falta, compras, doMes(d.vencimento)));
    const corpo = { contaId, nome, vencimento: d.vencimento, total, paga: Boolean(d.paga), itens: compras };
    await enviar(
      'POST',
      'faturalida',
      corpo,
      `Fatura salva com ${plural(compras.length, 'lançamento', 'lançamentos')}`,
    );
  };
  const cartao = contaId ? dados.contas.find((c) => c.id === contaId).nome : nome;
  abrir(`Conferir fatura, ${cartao}`, campos, lancar, { botao: 'Lançar na fatura', longo: true });
  acompanharConferencia({ itens, doMes, atual, totalLido: Boolean(lida.total) });
}
/** Arquivo sem vencimento: se as compras já estão em uma fatura do app, é ela; senão, a seguinte à última. */
function vencimentoProvavel(itens, contaId, faturas) {
  const onde = sugerir(itens, dados, contaId, null)
    .map((x) => x.noutra)
    .filter(Boolean);
  const mesma = faturas.find((f) => onde.filter((id) => id === f.id).length > itens.length / 2);
  if (mesma) return mesma.vencimento;
  const ultima = faturas
    .map((f) => f.vencimento)
    .sort()
    .at(-1);
  return ultima ? somarMesesData(ultima, 1) : '';
}
function ressalvasDaLeitura({ formato, vencimento }) {
  if (formato !== 'imagem') return !vencimento && ' O arquivo não diz o vencimento: confira a data.';
  return ` O texto veio de uma imagem: confira os valores.${vencimento ? '' : ' O vencimento não aparece nela: confira a data.'} Se a fatura ainda está aberta, leia de novo quando ela fechar.`;
}

/* ---------- gravar ---------- */
/** O pagamento da fatura anterior, se ficar marcado, não faz parte do total desta. */
const somarCompras = (linhas) =>
  soma(
    linhas.filter((l) => l.escolha !== 'pagamento-cartao'),
    (l) => l.v,
  );
function prepararCompras(linhas, vencimento) {
  const tarde = depoisDoVencimento(
    linhas.map((l) => l.x),
    vencimento,
  );
  if (tarde)
    throw new Error(
      `"${tarde.descricao}" é de ${dataCurta(tarde.dataCompra)}, depois do vencimento. Confira a data, ou desmarque a compra.`,
    );
  const pelaRegra = lerRegras(dados.regras);
  return linhas.map(({ x, v, escolha }) => ({
    data: dataNaFatura(x, vencimento),
    dataCompra: x.dataCompra,
    descricao: x.descricao,
    valor: -v,
    parcela: x.parcela,
    parcelas: x.parcelas,
    auto: x.auto,
    // Categoria igual à sugerida continua automática, e pode melhorar depois.
    categoriaId: escolha === (pelaRegra(x.descricao) ?? x.auto) ? null : escolha,
  }));
}
function linhaDaDiferenca(falta, compras, fatura) {
  const anterior = dados.transacoes.find((t) => t.faturaId === fatura?.id && t.descricao === DIFERENCA);
  return {
    data: compras
      .map((x) => x.data)
      .sort()
      .at(-1),
    dataCompra: null,
    descricao: DIFERENCA,
    valor: -falta,
    auto: 'outros',
    categoriaId: anterior?.categoriaUsuario ?? null,
  };
}

/* ---------- a soma que muda enquanto você confere ---------- */
function acompanharConferencia({ itens, doMes, atual, totalLido }) {
  const form = $('form', dialogo),
    campos = form.elements;
  // O que você mexeu não é mais trocado pelo app.
  let totalSeu = totalLido,
    pagaSua = false,
    faturaAntes = atual?.id;
  const mexidas = new Set(),
    lojas = itens.map((x) => loja(x, { n: x.parcela ?? 0, de: x.parcelas ?? 0 }));

  /** A categoria escolhida vale também para as outras compras da mesma loja, menos as que você já mudou. */
  const repetirNaLoja = (i, categoria) => {
    mexidas.add(i);
    const gasto = (x) => x.valor < 0;
    lojas.forEach((nome, k) => {
      if (nome && nome === lojas[i] && !mexidas.has(k) && gasto(itens[k]) === gasto(itens[i]))
        campos[`c-${k}`].value = categoria;
    });
  };
  const refazer = () => {
    const linhas = marcadas(form, itens),
      somadas = somarCompras(linhas);
    if (!totalSeu) campos.total.value = somadas > 0 ? paraCampo(somadas) : '';
    const total = lerValor(campos.total.value),
      falta = total ? total - somadas : 0,
      fatura = doMes(campos.vencimento.value);
    // Mudou o mês: "Já está paga" passa a mostrar como está a fatura daquele mês, se você não mexeu.
    if (fatura?.id !== faturaAntes) {
      faturaAntes = fatura?.id;
      if (!pagaSua) campos.paga.checked = quitada(fatura);
    }
    const semNome = linhas.filter((l) => l.escolha === 'outros').length,
      lidas = fatura && quantasLidas(fatura.id);
    let fecha = '.';
    if (total && totalSeu)
      fecha =
        falta === 0
          ? ', igual ao total da fatura.'
          : falta < 0
            ? `, ${dinheiro(-falta)} a mais que o total. Veja se algum não é desta fatura.`
            : `. Faltam ${dinheiro(falta)} para o total.`;
    por(
      $('#d-soma'),
      html`<p class="${falta < 0 && 'alerta'}">${linhas.length} de ${itens.length} marcados, somando <b>${dinheiro(somadas)}</b>${fecha}</p>
        ${semNome > 0 && html`<p class="suave">${semNome} sem categoria. Você pode escolher agora ou depois, no Extrato.</p>`}
        ${lidas && html`<p class="suave">A fatura de ${mesLongo(fatura.vencimento)} já tem ${lidas}. Eles serão trocados por estes, e os nomes e as notas que você deu continuam.</p>`}`,
    );
    $('#d-falta').hidden = !(falta > 0 && totalSeu);
    $('#d-falta span').textContent =
      `Lançar também os ${dinheiro(Math.max(0, falta))} que faltam, sem categoria. Se for saldo de uma fatura anterior, desmarque: ele já foi contado.`;
  };
  form.addEventListener('input', ({ target }) => {
    if (target.name === 'total') totalSeu = true;
    if (target.name === 'paga') pagaSua = true;
    const compra = target.name?.match(/^c-(\d+)$/);
    if (compra) repetirNaLoja(Number(compra[1]), target.value);
    refazer();
  });
  refazer();
}
