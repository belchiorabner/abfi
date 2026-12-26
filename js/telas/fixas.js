// Contas fixas e previsão: a parte do Planejamento que diz o que vence no mês e quanto deve sobrar.
import { acompanharFixas, preverFimDoMes, sugerirFixas } from '../fixas.js';
import { mesDe, soma } from '../nucleo.js';
import { $, comSinal, dataCurta, diaMes, dinheiro, html, juntar, nomeDoMes, paraCampo, plural } from '../tela.js';
import {
  abrir,
  campoEscolha,
  campoLista,
  campoMarcar,
  campoTexto,
  campoValor,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
} from './dialogo.js';
import { dados, hoje, ui } from './estado.js';
import { grande, opcoes } from './pecas.js';

/* ---------- na tela ---------- */
export function secaoFixas() {
  const lista = acompanharFixas(dados, ui.mes, hoje),
    doMesAtual = ui.mes === mesDe(hoje),
    sugestoes = sugerirFixas(dados, hoje);
  return html`${doMesAtual && lista.length > 0 && secaoPrevisao()}
    <section class="faixa">
      <div class="topo"><h2>Contas fixas</h2><button class="botao" data-acao="nova-fixa">Adicionar conta</button></div>
      ${lista.length ? html`${resumoDaLista(lista)}<ul class="lista">${lista.map(linhaFixa)}</ul>` : vazio()}
      ${sugestoes.length > 0 && listaDeSugestoes(sugestoes, !lista.length)}
    </section>`;
}
const vazio = () =>
  html`<p class="vazio">O que você paga ou recebe todo mês: aluguel, luz, internet, salário. O app acha o pagamento no extrato, avisa antes de vencer e calcula quanto deve sobrar no fim do mês.</p>`;

function secaoPrevisao() {
  const p = preverFimDoMes(dados, hoje);
  return html`<section class="faixa campo heroi previsao">
    <div>
      <h2>Deve sobrar no fim de ${nomeDoMes(p.fim)}</h2>
      ${grande(p.sobra)}
      <p class="suave texto">O saldo das suas contas em ${diaMes(p.fim)}, se só acontecer o que já se sabe. Os gastos do dia a dia até lá não entram.</p>
    </div>
    <dl class="pilha">
      <div><dt>Nas contas hoje</dt><dd>${dinheiro(p.saldo)}</dd></div>
      <div><dt>Falta entrar</dt><dd>${dinheiro(p.entradas)}</dd></div>
      <div><dt>Falta sair</dt><dd>${dinheiro(-p.saidas)}</dd></div>
      <div><dt>Faturas a pagar${p.estimada && ', com uma ainda aberta'}</dt><dd>${dinheiro(-p.faturas)}</dd></div>
    </dl>
  </section>`;
}
function resumoDaLista(lista) {
  const contas = lista.filter((x) => x.fixa.valor < 0),
    feitas = contas.filter((x) => x.situacao === 'feita'),
    total = (l) => dinheiro(-soma(l, (x) => x.valor));
  return (
    contas.length > 0 &&
    html`<p class="suave mb-12">${total(contas)} em contas a pagar em ${nomeDoMes(ui.mes)}, e ${total(feitas)} já pagos.</p>`
  );
}
function linhaFixa(x) {
  const { fixa, situacao, vencimento, lancamento } = x,
    entrada = fixa.valor > 0,
    passado = ui.mes < mesDe(hoje),
    data = diaMes(vencimento);
  const frases = {
    feita: lancamento
      ? `${entrada ? 'recebido' : 'pago'} em ${diaMes(lancamento.data)}`
      : entrada
        ? 'recebido, marcado por você'
        : 'pago, marcado por você',
    lancada: `já registrado para ${diaMes(lancamento?.data ?? vencimento)}`,
    prevista: vencimento === hoje ? (entrada ? 'cai hoje' : 'vence hoje') : `${entrada ? 'cai' : 'vence'} em ${data}`,
    atrasada: entrada ? `era para ${data}, e não achei` : `venceu em ${data}, e não achei o pagamento`,
    anterior: `era para ${data}, antes de você cadastrar`,
  };
  const pede = situacao === 'atrasada' && !entrada && !passado && !fixa.noCartao;
  return html`<li><button class="item ${situacao === 'feita' && 'fora'}" data-fixa="${fixa.id}">
    <span class="nome">${fixa.nome}</span>
    <span class="valor">${comSinal(x.valor)}</span>
    <span class="sub inteira ${pede && 'alerta'}">${juntar(frases[situacao], fixa.noCartao === 1 && 'no cartão')}</span>
  </button></li>`;
}
function listaDeSugestoes(lista, aberta) {
  const linha = (s, i) =>
    html`<li><button class="item" data-sugestao="${i}">
      <span class="nome">${s.nome}</span>
      <span class="valor">${comSinal(s.valor)}</span>
      <span class="sub">${juntar(`por volta do dia ${s.dia}`, s.noCartao === 1 && 'no cartão')}</span>
      <span class="sub">Adicionar</span>
    </button></li>`;
  return html`<details class="mt-16" ${aberta && html`open`}>
    <summary>${plural(lista.length, 'lançamento se repete', 'lançamentos se repetem')} todo mês no seu extrato</summary>
    <ul class="lista mt-10">${lista.map(linha)}</ul>
  </details>`;
}

/* ---------- formulário ---------- */
const DIRECOES = [
  ['-1', 'Pago'],
  ['1', 'Recebo'],
];
const SITUACOES = [
  ['', 'O app procura no extrato'],
  ['paga', 'Já paguei, ou já recebi'],
  ['aberta', 'Ainda não'],
];
function editarFixa(f, sugestao) {
  const base = f ?? sugestao,
    mes = ui.mes,
    achado = f && acompanharFixas(dados, mes, hoje).find((x) => x.fixa.id === f.id).lancamento;
  const campos = html`${campoEscolha('sinal', 'Direção', DIRECOES, base?.valor > 0 ? '1' : '-1')}
    ${campoTexto('nome', 'Nome', base?.nome, 60)}
    <div class="par">
      ${campoValor('valor', 'Valor por mês', base ? paraCampo(Math.abs(base.valor)) : '')}
      <label>Dia do vencimento<input id="d-dia" name="dia" type="number" min="1" max="31" inputmode="numeric" value="${base?.dia}"></label>
    </div>
    ${campoTexto('texto', 'Como aparece no extrato (opcional)', base?.texto ?? '', 80)}
    <p class="suave pequeno">É por este texto que o app reconhece o pagamento. Sem ele, o app procura pelo nome, ou pelo mesmo valor perto do vencimento.</p>
    ${campoMarcar('noCartao', 'É cobrada no cartão de crédito', base?.noCartao)}
    ${f && campoLista('situacao', 'situacao', `Em ${nomeDoMes(mes)}`, opcoes(SITUACOES, f.meses[mes] ?? ''))}
    ${achado && html`<p class="suave pequeno">Achei "${achado.titulo}", em ${dataCurta(achado.data)}. Se não for este o pagamento, escolha "Ainda não".</p>`}`;
  const salvar = (d) => {
    const dia = Number(d.dia);
    if (!(Number.isInteger(dia) && dia >= 1 && dia <= 31)) throw new Error('O dia do vencimento vai de 1 a 31.');
    const corpo = {
      nome: d.nome,
      valor: exigirValor(d.valor, 'o valor') * Number(d.sinal),
      dia,
      texto: d.texto.trim(),
      noCartao: Boolean(d.noCartao),
      ...(f ? { mes, situacao: d.situacao } : {}),
    };
    return enviar(f ? 'PATCH' : 'POST', f ? `fixas/${f.id}` : 'fixas', corpo, 'Conta fixa salva');
  };
  abrir(f ? 'Editar conta fixa' : 'Nova conta fixa', campos, salvar, {
    excluir:
      f &&
      excluir(`Excluir ${f.nome}?`, `Os lançamentos continuam no Extrato. ${SEM_VOLTA}`, () =>
        enviar('DELETE', `fixas/${f.id}`, {}, 'Conta fixa excluída'),
      ),
  });
  if (sugestao) $('#d-valor').focus();
}

export const acoes = { 'nova-fixa': () => editarFixa() };
export const toques = {
  fixa: (id) => editarFixa(dados.fixas.find((f) => f.id === id)),
  sugestao: (i) => editarFixa(null, sugerirFixas(dados, hoje)[Number(i)]),
};
