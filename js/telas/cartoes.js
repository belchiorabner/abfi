// Cartões: todas as faturas juntas, cada cartão conectado e os cadastrados à mão.
import { dataValida, diasEntre, resumoDasFaturas, resumoDoCartao, soma, somarMesesData } from '../nucleo.js';
import { dataCurta, dinheiro, html, inicial, juntar, mesLongo, paraCampo, plural } from '../tela.js';
import {
  abrir,
  campoData,
  campoMarcar,
  campoTexto,
  campoValor,
  confirmar,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
} from './dialogo.js';
import { dados, hoje, semFiltro, ui } from './estado.js';
import { pedirFatura, quantasLidas } from './leitura-fatura.js';
import { barra, cabecalho, grande } from './pecas.js';

export function tela() {
  const cartoes = dados.contas
    .filter((c) => c.ativa && c.tipo === 'CREDIT')
    .map((c) => resumoDoCartao(c, dados, hoje))
    .sort((a, b) => a.manual - b.manual);
  return {
    corpo: html`${cabecalho(
      'Cartões',
      html`<div class="dois">
        <button class="botao" data-acao="ler-fatura">Ler fatura</button>
        <button class="botao cheio" data-acao="novo-cartao">Adicionar cartão</button>
      </div>`,
    )}
    ${
      cartoes.length
        ? html`${todasAsFaturas()}${cartoes.map((r) => (r.manual ? cartaoManual(r) : cartaoConectado(r)))}`
        : html`<section class="faixa"><div class="vazio">Nenhum cartão por aqui. Os cartões chegam junto com o banco conectado. Se o seu banco não conecta, toque em Ler fatura e escolha o arquivo dela, ou em Adicionar cartão e informe só o valor.<br><a class="botao" href="#conexoes">Conectar banco</a></div></section>`
    }`,
  };
}

/* ---------- todas as faturas ---------- */
function todasAsFaturas() {
  const r = resumoDasFaturas(dados, hoje);
  return html`<section class="faixa campo heroi">
      <div>
        <h2>Todas as faturas</h2>
        ${grande(r.total)}
        <p class="suave texto">O que falta pagar das faturas fechadas, mais o que já foi comprado nas abertas. Não inclui as parcelas dos próximos meses.</p>
      </div>
      <dl class="pilha">
        <div><dt>Fechadas, a pagar</dt><dd>${dinheiro(r.fechado)}</dd></div>
        <div><dt>Em aberto, estimado</dt><dd>${dinheiro(r.emAberto)}</dd></div>
      </dl>
    </section>
    <section class="faixa duas">${porCartao(r.cartoes)}${porMes(r)}</section>`;
}
function porCartao(cartoes) {
  const semValor = cartoes.filter((c) => c.semValor).length;
  const situacao = (c) =>
    c.semValor
      ? 'O banco ainda não informou a fatura'
      : juntar(
          c.fechado > 0 &&
            `${dinheiro(c.fechado)} ${c.manual ? 'a pagar' : 'fechada'}, ${c.vencimento < hoje ? 'venceu' : 'vence'} em ${dataCurta(c.vencimento)}`,
          c.emAberto !== 0 && `${dinheiro(c.emAberto)} em aberto`,
          !c.fechado && !c.emAberto && 'nada a pagar',
          c.manual && 'cadastrado à mão',
        );
  return html`<div>
    <h2 class="topo">Por cartão</h2>
    <ul class="lista">${cartoes.map(
      (c) =>
        html`<li><div class="item">
          <span class="nome">${c.conta.nome}</span>
          <span class="valor">${c.semValor ? 'Sem valor' : dinheiro(c.total)}</span>
          <span class="sub inteira ${c.vencida && 'alerta'}">${situacao(c)}</span>
        </div></li>`,
    )}</ul>
    ${semValor > 0 && html`<p class="suave pequeno mt-12">${plural(semValor, 'cartão está', 'cartões estão')} fora do total, por falta de valor.</p>`}
  </div>`;
}
function porMes({ meses: todos, cartoes }) {
  const meses = todos.slice(0, 7),
    contas = cartoes.map((c) => c.conta),
    maior = Math.max(1, ...meses.map((m) => m.total));
  const doCartao = (mes, conta) =>
    soma(
      mes.partes.filter((p) => p.conta === conta),
      (p) => p.valor,
    );
  const tabela = () =>
    html`<details>
      <summary>Ver cada cartão em tabela</summary>
      <div class="rolar"><table>
        <thead><tr><th>Mês</th>${contas.map((c) => html`<th>${c.nome}</th>`)}<th>Total</th></tr></thead>
        <tbody>${meses.map(
          (m) =>
            html`<tr><td>${mesLongo(m.mes)}</td>${contas.map((c) => html`<td>${dinheiro(doCartao(m, c))}</td>`)}<td>${dinheiro(m.total)}</td></tr>`,
        )}</tbody>
      </table></div>
    </details>`;
  const lista = () =>
    html`<ul class="rank">${meses.map(
      (m) =>
        html`<li>
          <div class="rotulo"><span>${inicial(mesLongo(m.mes))}${m.estimada && html` <small class="suave">com estimativa</small>`}</span><span>${dinheiro(m.total)}</span></div>
          ${barra(m.total / maior)}
        </li>`,
    )}</ul>
      ${contas.length > 1 && tabela()}`;
  return html`<div>
    <h2 class="topo">Por mês de vencimento</h2>
    ${meses.length ? lista() : html`<p class="vazio">Nenhuma fatura informada ainda.</p>`}
  </div>`;
}

/* ---------- cartão conectado ---------- */
function cartaoConectado(r) {
  const c = r.conta,
    usado = c.limite && c.limiteDisponivel != null ? c.limite - c.limiteDisponivel : null,
    maior = Math.max(1, ...r.faturas.map((f) => f.total));
  const faturaFechada = (f) =>
    html`<li>
      <div class="rotulo"><span>${inicial(mesLongo(f.vencimento))}</span><span>${dinheiro(f.total)}</span></div>
      ${barra(f.total / maior)}
    </li>`;
  return html`<section class="faixa">
    <div class="topo"><h2>${c.nome}</h2><span class="suave">${juntar(c.instituicao, c.final && `final ${c.final}`)}</span></div>
    <dl class="trio">
      <div><dt>Fatura em aberto, estimada</dt><dd>${r.emAberto == null ? 'Sem data de fechamento' : dinheiro(r.emAberto)}</dd></div>
      ${r.vencidas.length ? faturaVencida(r.vencidas[0]) : proximaFatura(r)}
      <div><dt>Limite disponível</dt><dd class="${c.limiteDisponivel < 0 && 'alerta'}">${c.limiteDisponivel == null ? 'Não informado' : dinheiro(c.limiteDisponivel)}</dd></div>
    </dl>
    ${
      usado != null &&
      html`<div class="${usado > c.limite * 0.9 && 'estourou'}">
        ${barra(usado / c.limite)}
        <p class="suave pequeno uso-do-limite">${dinheiro(usado)} usados de ${dinheiro(c.limite)}. Inclui parcelas que ainda não venceram.</p>
      </div>`
    }
    <div class="duas">
      <div>
        <h3 class="topo">Faturas fechadas</h3>
        ${r.faturas.length ? html`<ul class="rank">${r.faturas.slice(0, 8).map(faturaFechada)}</ul>` : html`<p class="vazio">O banco ainda não informou faturas fechadas.</p>`}
      </div>
      <div>
        <h3 class="topo">Parcelas em andamento</h3>
        ${r.parcelamentos.length ? html`<ul class="lista">${r.parcelamentos.map(linhaParcela)}</ul>` : html`<p class="vazio">Nenhuma compra parcelada em aberto.</p>`}
      </div>
    </div>
  </section>`;
}
const faturaVencida = (f) =>
  html`<div>
    <dt>Fatura vencida</dt>
    <dd class="alerta">${dinheiro(f.falta)}</dd>
    <dd class="extra">${f.pago > 0 && `de ${dinheiro(f.total)}, `}venceu em ${dataCurta(f.vencimento)}</dd>
    <dd class="extra"><button class="elo" data-paguei="${f.id}">Já paguei</button></dd>
  </div>`;
function proximaFatura(r) {
  const f = r.proxima,
    perto = r.vencimento && !r.paga && diasEntre(hoje, r.vencimento) <= 7;
  const valor = f ? dinheiro(f.total) : r.vencimento ? dataCurta(r.vencimento) : 'Não informado';
  const situacao = () =>
    r.paga ? 'paga' : `vence em ${dataCurta(f.vencimento)}${f.pago > 0 ? `, faltam ${dinheiro(f.falta)}` : ''}`;
  return html`<div>
    <dt>${f ? 'Fatura fechada' : 'Próximo vencimento'}</dt>
    <dd class="${perto && 'alerta'}">${valor}</dd>
    ${f && html`<dd class="extra">${situacao()}</dd>`}
  </div>`;
}
const linhaParcela = (p) =>
  html`<li><div class="item">
    <span class="nome">${p.nome}</span>
    <span class="valor">${dinheiro(p.restante)}</span>
    <span class="sub">parcela ${p.parcela} de ${p.parcelas}, ${dinheiro(p.valor)} por mês</span>
    <span class="sub">até ${mesLongo(p.termina)}</span>
  </div></li>`;

/* ---------- cartão cadastrado à mão ---------- */
function cartaoManual(r) {
  const { id, nome } = r.conta;
  const linhaFatura = (f) => {
    const venceu = f.vencimento < hoje;
    return html`<li><button class="item" data-fatura="${f.id}">
      <span class="nome">${inicial(mesLongo(f.vencimento))}</span>
      <span class="valor">${dinheiro(f.total)}</span>
      <span class="sub ${!f.quitada && venceu && 'alerta'}">${f.quitada ? 'paga' : `${venceu ? 'venceu' : 'vence'} em ${dataCurta(f.vencimento)}`}</span>
      <span class="sub">${quantasLidas(f.id)}</span>
    </button></li>`;
  };
  return html`<section class="faixa">
    <div class="topo"><h2>${nome}</h2><button class="elo" data-cartao="${id}">Editar cartão</button></div>
    <p class="suave texto sob-titulo mb-16">Cadastrado à mão. Quando uma fatura fechar, leia o arquivo dela ou informe só o valor.</p>
    <ul class="lista">${r.faturas.slice(0, 12).map(linhaFatura)}</ul>
    ${
      r.parcelamentos.length > 0 &&
      html`<details>
        <summary>Parcelas em andamento (${r.parcelamentos.length})</summary>
        <ul class="lista">${r.parcelamentos.map(linhaParcela)}</ul>
      </details>`
    }
    <p class="acoes mt-16">
      <button class="botao" data-ler-fatura="${id}">Ler fatura</button>
      <button class="botao" data-nova-fatura="${id}">Informar valor</button>
      ${dados.transacoes.some((t) => t.contaId === id) && html`<button class="elo" data-compras="${id}">Ver compras no Extrato</button>`}
    </p>
  </section>`;
}

/* ---------- formulários ---------- */
const camposDaFatura = (f, vencimento) =>
  html`<div class="par">
      ${campoValor('total', 'Valor da fatura', f && paraCampo(f.total))}
      ${campoData('vencimento', 'Vencimento', f?.vencimento ?? vencimento)}
    </div>
    ${campoMarcar('paga', 'Já está paga', f && f.pago >= f.total)}`;
function lerCampos(d) {
  if (!dataValida(d.vencimento)) throw new Error('Confira o vencimento.');
  return { total: exigirValor(d.total, 'o valor da fatura'), vencimento: d.vencimento, paga: Boolean(d.paga) };
}
function novoCartao() {
  const campos = html`<p class="suave pequeno">Para cartões de bancos que não conectam. Os conectados chegam sozinhos, então não os repita aqui.</p>
    ${campoTexto('nome', 'Nome do cartão', '', 60)}
    ${camposDaFatura(null, '')}
    <p class="suave pequeno">A fatura entra no total e, até ser paga, diminui o seu patrimônio. O gasto conta quando o pagamento sair da sua conta. Se você tem o arquivo da fatura, cancele e use Ler fatura: as compras entram uma a uma, já com categoria.</p>`;
  abrir('Adicionar cartão', campos, (d) => {
    if (!d.nome.trim()) throw new Error('Dê um nome ao cartão.');
    return enviar('POST', 'cartoes', { nome: d.nome, ...lerCampos(d) }, 'Cartão adicionado');
  });
}
function editarCartao(c) {
  const salvar = (d) => enviar('PATCH', `cartoes/${c.id}`, { nome: d.nome }, 'Cartão salvo');
  abrir('Editar cartão', campoTexto('nome', 'Nome do cartão', c.nome, 60), salvar, {
    excluir: excluir(
      `Excluir ${c.nome}?`,
      `As faturas deste cartão, e as compras lidas delas, também serão excluídas. ${SEM_VOLTA}`,
      () => enviar('DELETE', `cartoes/${c.id}`, {}, 'Cartão excluído'),
    ),
  });
}
function editarFatura(f, contaId = f.contaId) {
  const ultima = dados.faturas
      .filter((x) => x.contaId === contaId)
      .map((x) => x.vencimento)
      .sort()
      .at(-1),
    cartao = dados.contas.find((c) => c.id === contaId).nome,
    lidas = f && quantasLidas(f.id);
  const salvar = (d) =>
    enviar(f ? 'PATCH' : 'POST', f ? `faturas/${f.id}` : 'faturas', { contaId, ...lerCampos(d) }, 'Fatura salva');
  abrir(
    juntar(f ? 'Editar fatura' : 'Nova fatura', cartao),
    camposDaFatura(f, ultima ? somarMesesData(ultima, 1) : ''),
    salvar,
    {
      excluir:
        f &&
        excluir(
          'Excluir esta fatura?',
          `${inicial(mesLongo(f.vencimento))}, ${dinheiro(f.total)}.${lidas ? ` Saem também: ${lidas} do arquivo dela.` : ''} ${SEM_VOLTA}`,
          () => enviar('DELETE', `faturas/${f.id}`, {}, 'Fatura excluída'),
        ),
    },
  );
}
const darComoPaga = (id) =>
  confirmar(
    'Dar esta fatura como paga?',
    'Ela sai do aviso e do total a pagar. O app não achou o pagamento nas contas conectadas; se ele aparecer depois, nada conta em dobro.',
    'Já paguei',
    () => enviar('POST', 'conferidos', { chave: `paga:${id}` }, 'Fatura marcada como paga'),
  );
function verCompras(contaId) {
  ui.filtro = { ...semFiltro(), conta: contaId, periodo: 'ano' };
  location.hash = 'extrato';
}

export const acoes = { 'novo-cartao': novoCartao, 'ler-fatura': () => pedirFatura() };
export const toques = {
  cartao: (id) => editarCartao(dados.contas.find((c) => c.id === id)),
  fatura: (id) => editarFatura(dados.faturas.find((f) => f.id === id)),
  novaFatura: (contaId) => editarFatura(null, contaId),
  lerFatura: pedirFatura,
  compras: verCompras,
  paguei: darComoPaga,
};
