// Suporte: dúvidas, conferência automática e comparação com o arquivo do banco.
import { aparelho, chamar } from '../armazem.js';
import { comparar, lerDocumento } from '../documento.js';
import { composicaoDoMes, conferir, explicar, PERGUNTAS, procurar } from '../suporte.js';
import { $, comSinal, dataCurta, dinheiro, html, inicial, juntar, mesLongo, naTela, plural, por } from '../tela.js';
import { avisar, enviar } from './dialogo.js';
import { carregar, dados, desenhar, hoje, ui } from './estado.js';
import { TIPOS_DE_ARQUIVO } from './leitura.js';
import { cabecalho, linhaLancamento, opcoes } from './pecas.js';

/** Quantas perguntas, e quantos casos de cada suspeita, aparecem antes de pedir para ver todos. */
const PRIMEIROS = 5;

export const tela = () => ({
  corpo: html`${cabecalho('Suporte')}${secaoDuvida()}${secaoConferencia()}${secaoComparar()}`,
  depois: desenharRespostas,
});
export function aoDigitar(campo) {
  if (campo.id !== 's-duvida') return;
  ui.duvida = campo.value;
  desenharRespostas();
}

/* ---------- dúvidas ---------- */
const secaoDuvida = () =>
  html`<section class="faixa">
    <h2 class="topo">Tire uma dúvida</h2>
    <label class="estreito">Escreva a dúvida, um valor ou o nome de um lançamento<input id="s-duvida" type="search" value="${ui.duvida}" placeholder="Exemplo: fatura em dobro" autocomplete="off" enterkeyhint="search"></label>
    <div id="respostas"></div>
    <p class="suave pequeno texto mt-16">As respostas são prontas e usam os seus lançamentos. Nada do que você escreve ou abre aqui sai ${aparelho ? 'do aparelho' : 'do seu navegador'}.</p>
  </section>`;
const desenharRespostas = naTela(() => {
  const texto = ui.duvida.trim();
  por($('#respostas'), texto ? respostasPara(texto) : maisComuns());
});
const maisComuns = () =>
  html`<ul class="perguntas">${(ui.todas ? PERGUNTAS : PERGUNTAS.slice(0, PRIMEIROS)).map((q) => resposta(q))}</ul>
    ${!ui.todas && html`<p class="mt-14"><button class="elo" data-acao="todas-as-perguntas">Ver as ${PERGUNTAS.length} perguntas</button></p>`}`;
function respostasPara(texto) {
  const { respostas, lancamentos } = procurar(texto, dados);
  if (!respostas.length && !lancamentos.length)
    return html`<p class="vazio">Não achei resposta pronta para isso. Tente uma palavra, como fatura, parcela ou estorno, ou o valor de um lançamento.</p>`;
  const explicado = (l) => {
    const { frase, detalhes } = explicar(l, dados, hoje);
    return html`${linhaLancamento(l, true)}
      <li class="porque"><p>${frase}</p>${detalhes.map((d) => html`<p class="suave pequeno">${d}</p>`)}</li>`;
  };
  return html`${lancamentos.length > 0 && html`<ul class="lista explicados">${lancamentos.slice(0, PRIMEIROS).map(explicado)}</ul>`}
    ${lancamentos.length > PRIMEIROS && html`<p class="suave pequeno mt-12">Mostrando os 5 mais recentes de ${lancamentos.length}. Escreva o valor para achar um específico.</p>`}
    ${respostas.length > 0 && html`<ul class="perguntas">${respostas.map((q, i) => resposta(q, i === 0 && !lancamentos.length))}</ul>`}`;
}
const resposta = (pergunta, aberta) =>
  html`<li><details ${aberta && html`open`}>
    <summary>${pergunta.p}</summary>
    ${pergunta
      .r(dados, hoje)
      .filter(Boolean)
      .map((t) => html`<p>${t}</p>`)}
    ${pergunta.composicao && tabelaDoMes()}
  </details></li>`;
function tabelaDoMes() {
  const c = composicaoDoMes(dados, ui.mes, hoje);
  const fora = [
    ['Compras no cartão', c.cartao],
    ['Entre minhas contas', c.entreContas],
    ['Aplicações', c.aplicacoes],
    ['Ignorados', c.ignorados],
  ].filter(([, valor]) => valor);
  return html`<table class="conta-do-mes">
    <caption>${inicial(mesLongo(ui.mes))}</caption>
    <tbody>
      <tr><td>Gastos pela conta</td><td>${dinheiro(c.conta)}</td></tr>
      <tr><td>Faturas pagas</td><td>${dinheiro(c.faturas)}</td></tr>
      <tr class="soma"><td>Saiu</td><td>${dinheiro(c.saiu)}</td></tr>
      ${fora.map(([nome, valor]) => html`<tr class="suave"><td>${nome}, fora da soma</td><td>${dinheiro(valor)}</td></tr>`)}
    </tbody>
  </table>`;
}

/* ---------- conferência ---------- */
function secaoConferencia() {
  const grupos = conferir(dados, hoje),
    casos = grupos.reduce((s, g) => s + g.casos.length, 0),
    // As faturas dadas como pagas ficam na mesma lista, mas não são suspeitas revistas.
    temRevistos = dados.conferidos.some((c) => !c.startsWith('paga:'));
  return html`<section class="faixa pela-compra">
    <div class="topo">
      <h2>Conferência</h2>
      ${temRevistos && html`<button class="elo" data-acao="rever-conferidos">Rever os que marquei como certos</button>`}
    </div>
    ${
      casos
        ? html`<p class="suave texto">O app comparou os últimos 12 meses e achou ${plural(casos, 'caso', 'casos')} para você olhar. São suspeitas, não erros confirmados.</p>
            ${grupos.map(grupoSuspeito)}`
        : html`<p class="texto">Nada suspeito nos últimos 12 meses.</p>
            <p class="suave pequeno texto mt-4">O app procura pagamento de fatura somado nas categorias, cobranças iguais, lançamento digitado em dobro e transferência entre as suas contas.</p>`
    }
  </section>`;
}
function grupoSuspeito(g) {
  const todos = ui.abertos === g.tipo || g.casos.length <= PRIMEIROS;
  const caso = (c) =>
    html`<div class="caso">
      <ul class="lista">${c.itens.map((l) => linhaLancamento(l, true))}</ul>
      <p class="decidir">
        ${c.corrigir && html`<button class="elo" data-corrigir="${c.chave}">${c.corrigir.rotulo}</button>`}
        <button class="elo" data-certo="${c.chave}">Está certo assim</button>
      </p>
    </div>`;
  return html`<div class="grupo">
    <h3>${g.titulo} <span class="suave">(${g.casos.length})</span></h3>
    <p class="suave pequeno texto">${g.texto}</p>
    ${(todos ? g.casos : g.casos.slice(0, PRIMEIROS)).map(caso)}
    ${!todos && html`<button class="botao" data-abertos="${g.tipo}">Mostrar os ${g.casos.length}</button>`}
  </div>`;
}
async function corrigir(chave, botao) {
  const caso = conferir(dados, hoje)
    .flatMap((g) => g.casos)
    .find((c) => c.chave === chave);
  if (!caso) return;
  botao.disabled = true;
  try {
    for (const l of caso.itens)
      await chamar('PATCH', `/api/lancamentos/${l.id}`, {
        contaId: l.contaId,
        data: l.data,
        valor: l.valor,
        descricao: l.titulo,
        nota: l.nota ?? '',
        ignorada: Boolean(l.ignorada),
        categoriaId: caso.corrigir.categoriaId,
      });
    await carregar();
    avisar('Corrigido');
  } catch (x) {
    avisar(x.message);
    botao.disabled = false;
  }
}

/* ---------- comparação com o arquivo ---------- */
function secaoComparar() {
  const conectadas = dados.contas.filter((c) => c.origem !== 'manual' && c.ativa && c.moeda === 'BRL'),
    contas = conectadas.length ? conectadas : dados.contas.filter((c) => c.tipo === 'BANK');
  const formulario = () => {
    const lista = contas.map((c) => [c.id, juntar(c.nome, c.final && `final ${c.final}`)]);
    return html`<form data-envio="comparar" class="comparar">
      <label>Conta ou cartão<select id="a-conta" name="contaId">${opcoes(lista, ui.arquivo?.contaId)}</select></label>
      <label>Arquivo<input id="a-arquivo" name="arquivo" type="file" accept="${TIPOS_DE_ARQUIVO}"></label>
      <label>Senha do PDF (se tiver)<input id="a-senha" name="senha" type="password" autocomplete="off"></label>
      <p class="erro" role="alert"></p>
      <div><button class="botao cheio">Comparar</button></div>
    </form>`;
  };
  return html`<section class="faixa">
    <h2 class="topo">Comparar com o extrato ou a fatura</h2>
    <p class="suave texto">Baixe o arquivo no banco, em PDF, OFX, CSV ou Excel, e escolha a conta. O app mostra o que está em um e falta no outro. O arquivo não é guardado, e nada é alterado.</p>
    ${contas.length ? formulario() : html`<p class="vazio">Conecte um banco para ter com o que comparar.</p>`}
    <div id="comparacao" class="pela-compra">${ui.arquivo && resultadoDaComparacao()}</div>
  </section>`;
}
async function compararArquivo(d) {
  const conta = dados.contas.find((c) => c.id === d.contaId),
    documento = await lerDocumento(d.arquivo, { cartao: conta.tipo === 'CREDIT', hoje, senha: d.senha });
  ui.arquivo = { contaId: d.contaId, nome: d.arquivo.name, documento };
  desenhar();
  $('#comparacao').scrollIntoView({ block: 'start' });
}
const linhaDoArquivo = (x) =>
  html`<li><div class="item">
    <span class="nome">${x.descricao}</span>
    <span class="valor">${comSinal(x.valor)}</span>
    <span class="sub">${juntar(dataCurta(x.data), x.parcelas && `parcela ${x.parcela} de ${x.parcelas}`)}</span>
  </div></li>`;
function linhaSoNoApp({ l, repete, naBorda }) {
  const aviso = repete
    ? html`<li class="porque"><p class="alerta pequeno">Repete outro lançamento, e no arquivo ele aparece uma vez só. Deve estar em dobro.</p></li>`
    : naBorda &&
      html`<li class="porque"><p class="suave pequeno">Está no começo ou no fim do período. Pode ser do arquivo anterior ou do próximo.</p></li>`;
  return html`${linhaLancamento(l, true)}${aviso}`;
}
/** Um quadro com até 30 linhas; do resto, só a contagem. */
function quadro(titulo, texto, itens, desenho, onde) {
  const aVista = 30,
    demais = itens.length - aVista;
  return (
    itens.length > 0 &&
    html`<div class="grupo">
      <h3>${titulo}</h3>
      <p class="suave pequeno texto">${texto}</p>
      <ul class="lista">${itens.slice(0, aVista).map(desenho)}</ul>
      ${demais > 0 && html`<p class="suave pequeno mt-10">E mais ${demais} ${onde}.</p>`}
    </div>`
  );
}
function resultadoDaComparacao() {
  const { contaId, nome, documento } = ui.arquivo;
  if (!dados.contas.some((c) => c.id === contaId)) return '';
  const r = comparar(documento, contaId, dados, hoje),
    tudoBateu = !r.estranho && !r.soNoArquivo.length && !r.soNoApp.length;
  return html`<div class="topo mt-32"><h3>${nome}</h3><button class="elo" data-acao="fechar-comparacao">Fechar</button></div>
    ${r.estranho && html`<p class="alerta texto mb-14">Quase nada bateu. Veja se a conta escolhida é a deste arquivo. Se for, o app não entendeu o formato deste banco, e o resultado abaixo não vale.</p>`}
    <dl class="trio">
      <div><dt>Nos dois</dt><dd>${r.pares.length}</dd></div>
      <div><dt>Só no arquivo</dt><dd>${r.soNoArquivo.length}</dd></div>
      <div><dt>Só no AbFi</dt><dd>${r.soNoApp.length}</dd></div>
    </dl>
    <p class="texto">Li ${r.lidos} lançamentos, de ${dataCurta(r.de)} a ${dataCurta(r.ate)}.${r.cartao && ` As compras lidas, menos os estornos, somam ${dinheiro(r.total)}.`}</p>
    ${r.cartao && somaComAFatura(r)}
    ${r.antigos > 0 && html`<p class="suave texto">${plural(r.antigos, 'lançamento é', 'lançamentos são')} de antes de ${r.inicio ? dataCurta(r.inicio) : 'qualquer registro'}, quando começam os dados desta conta no AbFi.</p>`}
    ${quadro('Só no arquivo', 'Estão no arquivo do banco, e não no AbFi. Se forem recentes, devem chegar em alguns dias.', r.soNoArquivo, linhaDoArquivo, 'no arquivo')}
    ${quadro('Só no AbFi', 'Estão no AbFi, e não no arquivo. Se for um erro, abra e marque "Ignorar nas somas do mês".', r.soNoApp, linhaSoNoApp, 'no AbFi')}
    ${quadro('Iguais dentro do próprio arquivo', 'Mesmo lugar e mesmo valor, em dias próximos. Se foi uma compra só, conteste com o banco.', r.repetidas.flat(), linhaDoArquivo, 'iguais')}
    ${tudoBateu && html`<p class="texto mt-14"><b>Tudo bateu.</b> Cada lançamento do arquivo está no AbFi, e nada sobrou.</p>`}
    <details><summary>Ver tudo o que foi lido no arquivo</summary><ul class="lista">${documento.itens.map(linhaDoArquivo)}</ul></details>`;
}
function somaComAFatura({ fatura, total }) {
  if (!fatura)
    return html`<p class="suave texto">Confira essa soma com o total impresso na fatura. Se for diferente, alguma linha pode não ter sido lida.</p>`;
  const mes = mesLongo(fatura.vencimento);
  if (fatura.total === total) return html`<p class="texto">É exatamente o total da fatura de ${mes}.</p>`;
  return html`<p class="texto suave">O banco informou ${dinheiro(fatura.total)} para a fatura de ${mes}. A diferença pode ser saldo anterior, encargos ou uma linha que o app não conseguiu ler.</p>`;
}

const avisarFalha = (x) => avisar(x.message);
export const acoes = {
  'todas-as-perguntas'() {
    ui.todas = true;
    desenharRespostas();
  },
  'fechar-comparacao'() {
    ui.arquivo = null;
    desenhar();
  },
  'rever-conferidos': () => enviar('DELETE', 'conferidos', {}, 'Conferência refeita').catch(avisarFalha),
};
export const toques = {
  abertos(tipo) {
    ui.abertos = tipo;
    desenhar();
  },
  certo: (chave) => enviar('POST', 'conferidos', { chave }, 'Marcado como certo').catch(avisarFalha),
  corrigir,
};
export const envios = { comparar: compararArquivo };
