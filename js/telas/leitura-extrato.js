// Ler extrato: escolher a conta e o arquivo, conferir os lançamentos e o saldo, e só então lançar.
import { diferencaDoSaldo, lerExtratoDe, outraConta, prepararExtrato } from '../extrato.js';
import { lerValor, normalizar, soma } from '../nucleo.js';
import { $, dataCurta, dinheiro, html, paraCampo, plural, por } from '../tela.js';
import { abrir, campoLista, campoTexto, dialogo, emSeguida, enviar } from './dialogo.js';
import { dados, hoje } from './estado.js';
import { camposDoArquivo, linhaLida, marcadas, NADA_SAI } from './leitura.js';
import { opcoes, opcoesCategoria } from './pecas.js';

/* ---------- escolher o arquivo ---------- */
export function pedirExtrato() {
  const contas = dados.contas.filter((c) => c.origem === 'manual' && c.tipo === 'BANK'),
    // A conta que recebeu o último extrato já vem escolhida.
    ultima = contas.find(
      (c) =>
        c.id === dados.lancamentos.find(({ origem, conta }) => origem === 'arquivo' && conta?.tipo === 'BANK')?.contaId,
    ),
    lista = opcoes([...contas.map((c) => [c.id, c.nome]), ['', 'Outra conta']], ultima?.id ?? '');
  const campos = html`<p class="suave pequeno">Para contas de bancos que não conectam. Baixe o extrato no site ou no app do banco, em PDF, OFX, CSV ou Excel. O extrato dos bancos conectados já chega sozinho.</p>
    ${contas.length > 0 && campoLista('conta', 'contaId', 'Conta', lista)}
    <div id="d-qual" ${ultima && html`hidden`}>${campoTexto('nome', 'Nome da conta', '', 60)}</div>
    ${camposDoArquivo()}
    ${NADA_SAI}`;
  const ler = async (d) => {
    const nome = d.nome.trim(),
      mesmoNome = contas.find((c) => normalizar(c.nome) === normalizar(nome)),
      contaId = d.contaId || mesmoNome?.id || null;
    if (!contaId && !nome) throw new Error('Dê um nome à conta.');
    const lido = await lerExtratoDe(d.arquivo, { hoje, senha: d.senha });
    emSeguida(() => conferirExtrato({ contaId, nome, lido }));
  };
  abrir('Ler extrato', campos, ler, { botao: 'Ler arquivo' });
  $('#d-conta')?.addEventListener('change', (ev) => {
    $('#d-qual').hidden = Boolean(ev.target.value);
  });
}

/* ---------- conferir ---------- */
const SENTIDOS = [
  ['-1', 'Saiu'],
  ['1', 'Entrou'],
];
const ordem = (a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
function conferirExtrato({ contaId, nome, lido }) {
  const conta = dados.contas.find((c) => c.id === contaId) ?? null,
    itens = prepararExtrato(lido.itens, dados, contaId).sort(ordem),
    outra = outraConta(itens, dados, contaId),
    noOutro = (x) => Boolean(outra?.quais.has(x)),
    ate = lido.saldo?.data ?? lido.ate;
  const porque = (x) => {
    if (x.noApp)
      return x.noApp.origem === 'manual' ? `parece "${x.noApp.titulo}", que já está na conta` : 'já está na conta';
    if (noOutro(x)) return `já está em ${outra.conta.nome}`;
    if (x.data > hoje) return 'ainda não aconteceu';
    return x.duvida && 'o arquivo não diz se entrou ou saiu';
  };
  const linha = (x, i) =>
    linhaLida(i, {
      nome: x.descricao,
      marcado: !x.noApp && !noOutro(x) && x.data <= hoje,
      valor: Math.abs(x.valor),
      sentido: opcoes(SENTIDOS, x.valor < 0 ? '-1' : '1'),
      opcoes: opcoesCategoria(x.categoria),
      rotulo: 'Categoria',
      sub: dataCurta(x.data),
      porque: porque(x),
    });
  const campos = html`<p class="suave pequeno">Li ${plural(itens.length, 'lançamento', 'lançamentos')}, de ${dataCurta(lido.de)} a ${dataCurta(lido.ate)}. Nada foi gravado ainda.</p>
    ${outra && html`<p class="alerta pequeno">Parece o extrato de ${outra.conta.nome}, que já está no app. ${outra.quais.size} destes lançamentos já estão lá e, se você lançar de novo, contam em dobro.</p>`}
    ${campoTexto('saldo', `Saldo da conta em ${dataCurta(ate)} (opcional)`, lido.saldo ? paraCampo(lido.saldo.final) : '', 20)}
    <p class="suave pequeno">${lido.saldo ? 'Lido no arquivo: confira.' : 'Está no extrato.'} Com ele, o saldo no app fica igual ao do banco. Se for negativo, comece com o sinal de menos.</p>
    <div class="soma" id="d-soma" role="status"></div>
    <ul class="lista">${itens.map(linha)}</ul>`;
  const lancar = async (d, form) => {
    const linhas = comSentido(form, itens, { estrito: true }),
      saldo = lerSaldo(d.saldo);
    if (!linhas.length && saldo == null) throw new Error('Marque pelo menos um lançamento.');
    const corpo = {
      contaId,
      nome,
      saldo: saldo == null ? null : { valor: saldo, data: ate },
      itens: linhas.map(({ x, v, escolha }) => ({
        data: x.data,
        descricao: x.descricao,
        valor: v,
        auto: x.auto,
        // Categoria igual à sugerida continua automática, e pode melhorar depois.
        categoriaId: escolha === x.categoria ? null : escolha,
      })),
    };
    await enviar(
      'POST',
      'extratolido',
      corpo,
      linhas.length ? `${plural(linhas.length, 'lançamento salvo', 'lançamentos salvos')}` : 'Saldo acertado',
    );
  };
  abrir(`Conferir extrato, ${conta?.nome ?? nome}`, campos, lancar, { botao: 'Lançar na conta', longo: true });
  const form = $('form', dialogo),
    refazer = () => por($('#d-soma'), resumoDaConferencia({ form, itens, lido, conta, ate }));
  form.addEventListener('input', refazer);
  refazer();
}
const comSentido = (form, itens, op) =>
  marcadas(form, itens, op).map((l) => ({ ...l, v: l.v * Number(form.elements[`s-${itens.indexOf(l.x)}`].value) }));
/** O saldo digitado, ou nulo se o campo está vazio. */
function lerSaldo(texto) {
  if (!texto.trim()) return null;
  return lerValor(texto) ?? recusarSaldo();
}
const recusarSaldo = () => {
  throw new Error('Confira o saldo da conta. Exemplo: 1.234,56');
};
/** O que muda enquanto você confere: a soma do que está marcado, se ela fecha com o extrato e o saldo que a conta vai ter. */
function resumoDaConferencia({ form, itens, lido, conta, ate }) {
  const linhas = comSentido(form, itens),
    somaDe = (serve) =>
      soma(
        linhas.filter((l) => serve(l.v)),
        (l) => l.v,
      ),
    digitado = lerValor(form.elements.saldo.value),
    depois = conta
      ? soma(
          dados.lancamentos.filter((l) => l.contaId === conta.id && l.data > ate && l.data <= hoje),
          (l) => l.valor,
        )
      : 0,
    lancado = soma(
      linhas.filter((l) => l.x.data <= hoje),
      (l) => l.v,
    ),
    hojeFica = digitado == null ? (conta?.saldo ?? 0) + lancado : digitado + depois;
  // Para saber se o arquivo foi lido por inteiro, contam todos: também os que já estavam no app.
  const todos = itens.map(
      (_, i) => (lerValor(form.elements[`v-${i}`].value) ?? 0) * Number(form.elements[`s-${i}`].value),
    ),
    falta = diferencaDoSaldo(todos, lido.saldo);
  return html`<p>${linhas.length} de ${itens.length} marcados: entram <b>${dinheiro(somaDe((v) => v > 0))}</b> e saem <b>${dinheiro(-somaDe((v) => v < 0))}</b>.</p>
    ${falta === 0 && html`<p class="suave">Os lançamentos lidos fecham com o saldo do extrato.</p>`}
    ${falta != null && falta !== 0 && html`<p class="alerta">Os lançamentos lidos não fecham com o saldo do extrato: a diferença é de ${dinheiro(Math.abs(falta))}. Veja se falta algum, ou se algum "Entrou" devia ser "Saiu".</p>`}
    <p>O saldo de hoje nesta conta fica em <b>${dinheiro(hojeFica)}</b>.${digitado == null && ' Sem o saldo do extrato, ele pode ficar diferente do banco.'}</p>`;
}
