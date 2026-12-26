// Peças que se repetem nas telas: a marca, números, medidores, linhas de lançamento e listas de opções.
import { emOutraMoeda } from '../nucleo.js';
import { comSinal, diaMes, dinheiro, html, inicial, juntar, mesLongo, plural, valoresEscondidos } from '../tela.js';
import { dados, hoje, ui } from './estado.js';

/** O ábaco da marca, em uma cor só: dentro do app, vermelho quer dizer que algo pede atenção. */
export const MARCA = html`<svg class="simbolo" viewBox="92 98 328 308" aria-hidden="true">
    <path d="M138 98h16v282h-16zM248 98h16v282h-16zM358 98h16v282h-16z"/>
    <rect x="92" y="380" width="328" height="26" rx="13"/>
    <rect x="98" y="304" width="96" height="64" rx="32"/>
    <rect x="208" y="304" width="96" height="64" rx="32"/>
    <rect x="208" y="228" width="96" height="64" rx="32"/>
    <rect x="318" y="304" width="96" height="64" rx="32"/>
    <rect x="318" y="228" width="96" height="64" rx="32"/>
    <rect x="318" y="152" width="96" height="64" rx="32"/>
  </svg>AbFi`;

/* ---------- cabeçalhos ---------- */
const OLHO = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
/** O olho ao lado do título esconde os valores de todas as telas. */
const botaoOlho = () =>
  html`<button class="olho" data-acao="olho" aria-label="${valoresEscondidos() ? 'Mostrar valores' : 'Esconder valores'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${OLHO}${valoresEscondidos() && 'M4 20L20 4'}"/></svg></button>`;
export const cabecalho = (titulo, ...lado) =>
  html`<header><div class="titulo"><h1>${titulo}</h1>${botaoOlho()}</div>${lado}</header>`;
export const navMes = () =>
  html`<div class="mes-nav">
    <button data-mes="-1" aria-label="Mês anterior">‹</button>
    <b>${inicial(mesLongo(ui.mes))}</b>
    <button data-mes="1" aria-label="Próximo mês">›</button>
  </div>`;

/* ---------- números ---------- */
export function grande(centavos) {
  const valor = dinheiro(Math.abs(centavos)).replace(/^R\$\s/, '');
  return html`<p class="maior ${valor.length > 12 && 'longo'}">${centavos < 0 && '−'}<small>R$</small>${valor}</p>`;
}
export const trio = (r, terceiro = 'Resultado', primeiro = 'Entrou', segundo = 'Saiu') =>
  html`<dl class="trio">
    <div><dt>${primeiro}</dt><dd>${dinheiro(r.entrou)}</dd></div>
    <div><dt>${segundo}</dt><dd>${dinheiro(r.saiu)}</dd></div>
    <div><dt>${terceiro}</dt><dd class="${r.resultado < 0 && terceiro === 'Resultado' && 'alerta'}">${dinheiro(r.resultado)}</dd></div>
  </dl>`;
export const barra = (fracao) =>
  html`<div class="medidor"><i style="width:${Math.max(0, Math.min(100, fracao * 100)).toFixed(1)}%"></i></div>`;

/* ---------- o que acompanha a soma do mês ---------- */
/** O Saiu só vê a fatura quando ela é paga. Aqui aparece o que já foi comprado e se o mês fecha contando isso. */
export function ressalva(r, mes) {
  if (!r.cartao && !r.faturas) return '';
  const quando = mes ? `em ${mes}` : 'no período',
    delas = mes ? `de ${mes}` : 'do período';
  let aviso = '';
  if (r.resultado >= 0 && r.porCompra < 0)
    aviso = html`<p class="alerta pequeno texto aviso-mes">A conta está no positivo, mas você gastou ${dinheiro(-r.porCompra)} a mais do que ganhou, contando as compras no cartão.</p>`;
  else if (r.resultado < 0 && r.porCompra >= 0)
    aviso = html`<p class="suave pequeno texto aviso-mes">A conta está no negativo porque a fatura paga é maior que as compras ${delas}. Pelo que você gastou, o mês está positivo.</p>`;
  return html`<dl class="ressalva">
      <div>
        <dt>Compras no cartão ${quando}<small>Entram no "Saiu" quando você paga a fatura.</small></dt>
        <dd>${dinheiro(r.cartao)}</dd>
      </div>
      <div>
        <dt>Resultado pelo que você gastou<small>O que entrou menos o que você gastou ${quando}, na conta e no cartão.</small></dt>
        <dd class="${r.porCompra < 0 && 'alerta'}">${dinheiro(r.porCompra)}</dd>
      </div>
    </dl>
    ${aviso}`;
}
/** O que ainda vai acontecer aparece à parte: as somas vão só até hoje, no Resumo e no Extrato. */
export function previsao(r, [entra, sai] = ['a entrar', 'a sair']) {
  const partes = [
    r.entrou !== 0 && `${dinheiro(r.entrou)} ${entra}`,
    r.saiu !== 0 && `${dinheiro(r.saiu)} ${sai}`,
    r.cartao > 0 && `${dinheiro(r.cartao)} no cartão`,
  ].filter(Boolean);
  return (
    partes.length > 0 &&
    html`<p class="suave pequeno abaixo">Ainda previsto: ${partes.join(', ')}. Não está na soma.</p>`
  );
}
export function outrasMoedas(lista) {
  const somas = emOutraMoeda(lista).map(
    (x) => `${dinheiro(Math.abs(x.valor), x.moeda)} em ${plural(x.quantos, 'lançamento', 'lançamentos')}`,
  );
  return (
    somas.length > 0 && html`<p class="suave pequeno abaixo">Em outra moeda, fora das somas: ${somas.join(', ')}.</p>`
  );
}

/* ---------- linhas de lista ---------- */
export function linhaLancamento(l, comData = false) {
  const cor = l.compraNoCartao ? 'no-cartao' : !l.naConta ? 'fora' : !l.contabiliza && 'fatura-paga',
    situacao = juntar(
      l.compraNoCartao && 'no cartão',
      l.data > hoje ? 'previsto' : l.status === 'PENDING' && 'pendente',
    );
  return html`<li><button class="item ${cor}" data-lancamento="${l.id}">
    <span class="nome">${l.titulo}</span>
    <span class="valor">${comSinal(l.valor, l.moeda)}</span>
    <span class="sub">${juntar(comData && diaMes(l.data), l.categoria.nome, l.conta?.nome, l.parcelas > 1 && `parcela ${l.parcela} de ${l.parcelas}`)}</span>
    <span class="sub">${l.ignorada ? 'ignorado' : situacao}</span>
  </button></li>`;
}

/* ---------- opções ---------- */
export const opcoes = (lista, atual) =>
  lista.map(([valor, nome]) => html`<option value="${valor}" ${valor === atual && html`selected`}>${nome}</option>`);
const GRUPOS = { despesa: 'Despesas', receita: 'Receitas', misto: 'Entrada ou saída', neutro: 'Nem gasto, nem ganho' };
export const opcoesCategoria = (atual, serve = () => true) =>
  Object.entries(GRUPOS).map(([tipo, nome]) => {
    const lista = dados.categoriasTodas.filter((c) => c.tipo === tipo && serve(c));
    return (
      lista.length > 0 &&
      html`<optgroup label="${nome}">${opcoes(
        lista.map((c) => [c.id, c.nome]),
        atual,
      )}</optgroup>`
    );
  });
