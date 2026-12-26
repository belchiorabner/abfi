// Investimentos: total, classes, vencimentos e posições.
import { CLASSES_A_MAO } from '../carteira.js';
import { linha } from '../graficos.js';
import { alocacao, classeDe, descreverTaxa, patrimonio, resultadoInvestimentos } from '../nucleo.js';
import { $, comSinal, dataCurta, dinheiro, html, juntar, paraCampo, porcento } from '../tela.js';
import {
  abrir,
  campoData,
  campoLista,
  campoTexto,
  campoValor,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
  valorOpcional,
} from './dialogo.js';
import { dados, hoje } from './estado.js';
import { pedirInvestimentos } from './leitura-investimentos.js';
import { barra, cabecalho, grande, opcoes } from './pecas.js';

export function tela() {
  const historico = dados.historico.map((h) => ({ data: h.data, valor: h.investimentos })),
    temLinha = historico.filter((h) => h.valor).length > 1,
    lista = [...dados.investimentos].sort((a, b) => b.saldo - a.saldo);
  const botoes = html`<div class="dois">
    <button class="botao" data-acao="ler-investimentos">Ler documento</button>
    <button class="botao cheio" data-acao="nova-posicao">Adicionar posição</button>
  </div>`;
  return {
    corpo: html`${cabecalho('Investimentos', botoes)}
      ${
        lista.length
          ? html`${secaoTotal(temLinha)}
              <section class="faixa duas">${colunaClasses()}${colunaVencimentos()}</section>
              ${secaoPosicoes(lista)}`
          : html`<section class="faixa"><div class="vazio">Os investimentos chegam com o banco ou a corretora conectada. O que fica fora do Open Finance você adiciona à mão, ou traz de um arquivo da corretora em Ler documento. Imóveis e veículos ficam em Bens, no Resumo.<br><a class="botao" href="#conexoes">Conectar instituição</a></div></section>`
      }`,
    depois() {
      if (temLinha && lista.length) linha($('#g-investimentos'), historico, 'Investimentos');
    },
  };
}

function secaoTotal(temLinha) {
  const r = resultadoInvestimentos(dados.investimentos);
  return html`<section class="faixa campo heroi">
    <div>
      <h2>Total investido hoje</h2>
      ${grande(patrimonio([], dados.investimentos).total)}
      ${
        temLinha
          ? html`<div class="grafico" id="g-investimentos"></div>
              <p class="suave pequeno">Saldo ao longo do tempo. Aportes e resgates também movem a linha.</p>`
          : html`<p class="suave">A linha de evolução aparece a partir do segundo dia de uso.</p>`
      }
    </div>
    <dl class="pilha">
      <div>
        <dt>Resultado informado</dt>
        <dd class="${r.valor < 0 && 'alerta'}">${r.posicoes ? comSinal(r.valor) : 'Não informado'}</dd>
        ${r.posicoes > 0 && html`<dd class="extra">em ${r.posicoes} de ${r.de} posições</dd>`}
      </div>
      <div><dt>Posições</dt><dd>${dados.investimentos.length}</dd></div>
    </dl>
  </section>`;
}
function colunaClasses() {
  const classes = alocacao(dados.investimentos);
  return html`<div>
    <h2 class="topo">Por classe</h2>
    <ul class="rank">${classes.map(
      (c) =>
        html`<li>
          <div class="rotulo"><span>${c.classe}</span><span>${dinheiro(c.valor)}<em>${porcento(c.fracao)}</em></span></div>
          ${barra(c.valor / classes[0].valor)}
        </li>`,
    )}</ul>
  </div>`;
}
function colunaVencimentos() {
  const proximos = dados.investimentos
    .filter((i) => i.vencimento >= hoje)
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1))
    .slice(0, 5);
  const linhaVencimento = (i) =>
    html`<li><div class="item">
      <span class="nome">${i.nome}</span>
      <span class="valor">${dinheiro(i.saldo, i.moeda)}</span>
      <span class="sub">${descreverTaxa(i)}</span>
      <span class="sub">${dataCurta(i.vencimento)}</span>
    </div></li>`;
  return html`<div>
    <h2 class="topo">Próximos vencimentos</h2>
    ${proximos.length ? html`<ul class="lista">${proximos.map(linhaVencimento)}</ul>` : html`<p class="vazio">Nenhuma posição com vencimento.</p>`}
  </div>`;
}
function secaoPosicoes(lista) {
  const linhaPosicao = (i) => {
    const detalhe = juntar(
      classeDe(i),
      i.instituicao,
      descreverTaxa(i),
      i.vencimento && `vence em ${dataCurta(i.vencimento)}`,
    );
    const conteudo = html`<span class="nome">${i.nome}</span>
      <span class="valor">${dinheiro(i.saldo, i.moeda)}</span>
      <span class="sub">${detalhe}</span>
      <span class="sub ${i.resultado < 0 && 'alerta'}">${i.resultado != null && comSinal(i.resultado, i.moeda)}</span>`;
    return html`<li>${i.origem === 'manual' ? html`<button class="item" data-posicao="${i.id}">${conteudo}</button>` : html`<div class="item">${conteudo}</div>`}</li>`;
  };
  return html`<section class="faixa">
    <h2 class="topo">Posições</h2>
    <ul class="lista">${lista.map(linhaPosicao)}</ul>
    <p class="suave pequeno texto mt-14">Nas posições conectadas, o saldo e o resultado são os que a instituição informa, e o cálculo do resultado varia entre elas. Confira o informe oficial antes de usar em imposto.</p>
  </section>`;
}

function editarPosicao(i) {
  const campos = html`${campoTexto('nome', 'Nome', i?.nome)}
    <div class="par">
      ${campoLista('subtipo', 'subtipo', 'Classe', opcoes(CLASSES_A_MAO, i?.subtipo))}
      ${campoTexto('instituicao', 'Onde está (opcional)', i?.instituicao ?? '', 60)}
    </div>
    <div class="par">
      ${campoValor('saldo', 'Valor hoje', i && paraCampo(i.saldo))}
      ${campoValor('aplicado', 'Valor aplicado (opcional)', paraCampo(i?.aplicado))}
    </div>
    ${campoData('vencimento', 'Vencimento (opcional)', i?.vencimento)}
    <p class="suave pequeno">Posições manuais não se atualizam sozinhas: volte aqui quando o valor mudar, ou leia um arquivo novo da corretora.</p>`;
  const salvar = (d) => {
    const corpo = {
      nome: d.nome,
      subtipo: d.subtipo,
      instituicao: d.instituicao,
      saldo: exigirValor(d.saldo, 'o valor de hoje', 0),
      aplicado: valorOpcional(d.aplicado, 'o valor aplicado'),
      vencimento: d.vencimento || null,
    };
    return enviar(i ? 'PATCH' : 'POST', i ? `investimentos/${i.id}` : 'investimentos', corpo, 'Posição salva');
  };
  abrir(i ? 'Atualizar posição' : 'Adicionar posição', campos, salvar, {
    excluir:
      i &&
      excluir(`Excluir ${i.nome}?`, SEM_VOLTA, () => enviar('DELETE', `investimentos/${i.id}`, {}, 'Posição excluída')),
  });
}

export const acoes = { 'nova-posicao': () => editarPosicao(), 'ler-investimentos': pedirInvestimentos };
export const toques = { posicao: (id) => editarPosicao(dados.investimentos.find((i) => i.id === id)) };
