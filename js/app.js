import { aparelho, atualizarSePreciso, chamar, demo, entregar } from './armazem.js';
import { CLASSES_A_MAO, cotejar, lerInvestimentos } from './carteira.js';
import { comparar, lerDocumento } from './documento.js';
import { dataNaFatura, depoisDoVencimento, jaConectado, lerFaturaDe, sugerir } from './fatura.js';
import { barras, linha } from './graficos.js';
import * as n from './nucleo.js';
import { composicaoDoMes, conferir, explicar, PERGUNTAS, procurar } from './suporte.js';
import { comSinal, dataCurta, diaMes, diaSemana, dinheiro, html, inicial, mesLongo, nomeDoMes, paraCampo, por, porcento } from './tela.js';
import { VERSAO } from './versao.js';

const $ = (s, em = document) => em.querySelector(s);
const app = $('#app'), dialogo = $('#dialogo');
const MENU = [
  ['resumo', 'Resumo', 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z'], ['extrato', 'Extrato', 'M4 6h16M4 12h16M4 18h10'],
  ['cartoes', 'Cartões', 'M3 5h18v14H3zM3 10h18'], ['planejamento', 'Planejar', 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8'],
  ['investimentos', 'Investir', 'M3 18l6-7 4 4 8-10M15 5h6v6'], ['suporte', 'Suporte', 'M4 4h16v12H11l-5 4v-4H4zM9.8 8.2a2.2 2.2 0 1 1 2.2 2.6v.7M12 13.4v.1'], ['conexoes', 'Conexões', 'M9 7V3M15 7V3M6 7h12v5a6 6 0 0 1-12 0zM12 18v3'],
];
let e = null, hoje = n.dataLocal(), rota = 'resumo';
const ui = { mes: n.mesDe(hoje), limite: 150, filtro: { busca: '', conta: '', categoria: '', natureza: '', periodo: 'mes' }, duvida: '', arquivo: null };

/* ---------- peças ---------- */
// O ábaco da marca. Aqui ele é de uma cor só: dentro do app, vermelho quer dizer que algo pede atenção.
const MARCA = html`<svg class="simbolo" viewBox="92 98 328 308" aria-hidden="true"><path d="M138 98h16v282h-16zM248 98h16v282h-16zM358 98h16v282h-16z"/><rect x="92" y="380" width="328" height="26" rx="13"/><rect x="98" y="304" width="96" height="64" rx="32"/><rect x="208" y="304" width="96" height="64" rx="32"/><rect x="208" y="228" width="96" height="64" rx="32"/><rect x="318" y="304" width="96" height="64" rx="32"/><rect x="318" y="228" width="96" height="64" rx="32"/><rect x="318" y="152" width="96" height="64" rx="32"/></svg>AbFi`;
const grande = (c) => { const v = dinheiro(Math.abs(c)).replace(/^R\$\s/, ''); return html`<p class="maior ${v.length > 12 ? 'longo' : ''}">${c < 0 ? '−' : ''}<small>R$</small>${v}</p>`; };
const trio = (r, terceiro = 'Resultado', primeiro = 'Entrou', segundo = 'Saiu') => html`<dl class="trio"><div><dt>${primeiro}</dt><dd>${dinheiro(r.entrou)}</dd></div><div><dt>${segundo}</dt><dd>${dinheiro(r.saiu)}</dd></div><div><dt>${terceiro}</dt><dd class="${r.resultado < 0 && terceiro === 'Resultado' ? 'alerta' : ''}">${dinheiro(r.resultado)}</dd></div></dl>`;
/** O Saiu só vê a fatura quando ela é paga. Aqui aparece o que já foi comprado e se o mês fecha contando isso. */
function ressalva(r, mes) {
  if (!r.cartao && !r.faturas) return '';
  const quando = mes ? `em ${mes}` : 'no período', delas = mes ? `de ${mes}` : 'do período';
  return html`<dl class="ressalva"><div><dt>Compras no cartão ${quando}<small>Entram no "Saiu" quando você paga a fatura.</small></dt><dd>${dinheiro(r.cartao)}</dd></div>
    <div><dt>Resultado pelo que você gastou<small>O que entrou menos o que você gastou ${quando}, na conta e no cartão.</small></dt><dd class="${r.porCompra < 0 ? 'alerta' : ''}">${dinheiro(r.porCompra)}</dd></div></dl>
    ${r.resultado >= 0 && r.porCompra < 0 ? html`<p class="alerta pequeno texto aviso-mes">A conta está no positivo, mas você gastou ${dinheiro(-r.porCompra)} a mais do que ganhou, contando as compras no cartão.</p>` : r.resultado < 0 && r.porCompra >= 0 && html`<p class="suave pequeno texto aviso-mes">A conta está no negativo porque a fatura paga é maior que as compras ${delas}. Pelo que você gastou, o mês está positivo.</p>`}`;
}
/** O que ainda vai acontecer aparece à parte: as somas vão só até hoje, no Resumo e no Extrato. */
function previsao(r, [entra, sai] = ['a entrar', 'a sair']) {
  const p = [r.entrou !== 0 && `${dinheiro(r.entrou)} ${entra}`, r.saiu !== 0 && `${dinheiro(r.saiu)} ${sai}`, r.cartao > 0 && `${dinheiro(r.cartao)} no cartão`].filter(Boolean).join(', ');
  return p && html`<p class="suave pequeno abaixo">Ainda previsto: ${p}. Não está na soma.</p>`;
}
function outrasMoedas(lista) {
  const f = n.emOutraMoeda(lista).map((x) => `${dinheiro(Math.abs(x.valor), x.moeda)} em ${x.quantos} ${x.quantos === 1 ? 'lançamento' : 'lançamentos'}`).join(', ');
  return f && html`<p class="suave pequeno abaixo">Em outra moeda, fora das somas: ${f}.</p>`;
}
const barra = (f) => html`<div class="medidor"><i style="width:${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%"></i></div>`;
const navMes = () => html`<div class="mes-nav"><button data-mes="-1" aria-label="Mês anterior">‹</button><b>${inicial(mesLongo(ui.mes))}</b><button data-mes="1" aria-label="Próximo mês">›</button></div>`;
const cabecalho = (titulo, ...lado) => html`<header><h1>${titulo}</h1>${lado}</header>`;
const juntar = (...p) => p.filter(Boolean).join(' · ');
function linhaLancamento(l, comData = false) {
  return html`<li><button class="item ${l.compraNoCartao ? 'no-cartao' : !l.naConta ? 'fora' : l.contabiliza ? '' : 'fatura-paga'}" data-lancamento="${l.id}"><span class="nome">${l.titulo}</span><span class="valor">${comSinal(l.valor, l.moeda)}</span>
    <span class="sub">${juntar(comData && diaMes(l.data), l.categoria.nome, l.conta?.nome, l.parcelas > 1 && `parcela ${l.parcela} de ${l.parcelas}`)}</span><span class="sub">${l.ignorada ? 'ignorado' : juntar(l.compraNoCartao && 'no cartão', l.data > hoje ? 'previsto' : l.status === 'PENDING' && 'pendente')}</span></button></li>`;
}
function linhaConta(c) {
  const conteudo = html`<span class="nome">${c.nome}</span><span class="valor ${c.saldo < 0 ? 'alerta' : ''}">${dinheiro(c.saldo, c.moeda)}</span><span class="sub">${juntar(c.instituicao ?? 'Manual', c.final && `final ${c.final}`, c.aplicacaoAutomatica > 0 && `mais ${dinheiro(c.aplicacaoAutomatica)} em aplicação automática, fora da soma`)}</span>`;
  return html`<li>${c.origem === 'manual' ? html`<button class="item" data-conta="${c.id}">${conteudo}</button>` : html`<div class="item">${conteudo}</div>`}</li>`;
}
function linhaBem(x) {
  const v = n.liquido(x);
  return html`<li><button class="item" data-bem="${x.id}"><span class="nome">${x.nome}</span><span class="valor ${v < 0 ? 'alerta' : ''}">${dinheiro(v)}</span><span class="sub" style="grid-column:1/-1">${juntar(n.TIPOS_DE_BEM[x.tipo], x.divida > 0 && `vale ${dinheiro(x.valor)}, falta pagar ${dinheiro(x.divida)}`, `valor de ${dataCurta(x.avaliadoEm)}`)}</span></button></li>`;
}
const opcoes = (lista, atual) => lista.map(([v, nome]) => html`<option value="${v}" ${v === atual ? html`selected` : ''}>${nome}</option>`);
function opcoesCategoria(atual, filtro = () => true) {
  const grupos = { despesa: 'Despesas', receita: 'Receitas', misto: 'Entrada ou saída', neutro: 'Nem gasto, nem ganho' };
  return Object.entries(grupos).map(([tipo, nome]) => { const l = e.categoriasTodas.filter((c) => c.tipo === tipo && filtro(c)); return l.length > 0 && html`<optgroup label="${nome}">${opcoes(l.map((c) => [c.id, c.nome]), atual)}</optgroup>`; });
}

/* ---------- telas ---------- */
const telas = {
  resumo() {
    const p = n.patrimonio(e.contas, e.investimentos, e.bens), mes = n.resumoDoMes(e.lancamentos, ui.mes, hoje), serie = n.serieMensal(e.lancamentos, ui.mes, 6, hoje);
    const categorias = n.despesasPorCategoria(e.lancamentos, ui.mes, hoje), maior = Math.max(1, ...categorias.map((c) => c.total)), gasto = categorias.reduce((s, c) => s + c.total, 0), avisos = n.avisos(e, hoje, dinheiro, dataCurta);
    const dobro = conferir(e, hoje).filter((g) => ['fatura', 'repetido', 'manual'].includes(g.tipo)).reduce((s, g) => s + g.casos.length, 0);
    if (dobro) avisos.push({ critico: false, texto: `${dobro} ${dobro === 1 ? 'possível cobrança em dobro' : 'possíveis cobranças em dobro'} para conferir`, rota: 'suporte' });
    const historico = e.historico.map((h) => ({ data: h.data, valor: h.contas + h.investimentos + h.bens - h.cartoes })), contas = e.contas.filter((c) => c.ativa && c.tipo === 'BANK');
    const linhaCategoria = (c) => html`<li><div class="rotulo"><span>${c.categoria.nome}</span><span>${dinheiro(c.total)}<em>${gasto > 0 && c.total > 0 ? porcento(c.total / gasto) : ''}</em></span></div>${barra(c.total / maior)}</li>`, demais = categorias.slice(9);
    return {
      corpo: html`${cabecalho('Resumo', html`<button class="botao cheio" data-acao="novo-lancamento">Novo lançamento</button>`)}
      <section class="faixa campo heroi"><div><h2>Patrimônio</h2>${grande(p.total)}${historico.length > 1 ? html`<div class="grafico" id="g-patrimonio"></div>` : html`<p class="suave">A linha de evolução aparece a partir do segundo dia de uso.</p>`}</div>
        <div><dl class="pilha"><div><dt>Contas</dt><dd>${dinheiro(p.contas)}</dd></div><div><dt>Investimentos</dt><dd>${dinheiro(p.investimentos)}</dd></div><div><dt>Bens</dt><dd>${dinheiro(p.bens)}</dd></div><div><dt>Cartões a pagar</dt><dd>${dinheiro(-p.cartoes)}</dd></div></dl>${p.foraDaSoma > 0 && html`<p class="suave pequeno" style="margin-top:12px">${p.foraDaSoma} em outra moeda, fora da soma.</p>`}</div></section>
      ${avisos.length > 0 && html`<section class="faixa"><h2 class="topo">Atenção</h2><ul class="avisos">${avisos.map((a) => html`<li class="${a.critico ? 'alerta' : ''}"><a href="#${a.rota}">${a.texto}</a></li>`)}</ul></section>`}
      <section class="faixa duas"><div><div class="topo"><h2>Mês a mês</h2>${navMes()}</div>${trio(mes)}${previsao(mes.previsto)}${outrasMoedas(e.lancamentos.filter((l) => n.mesDe(l.data) === ui.mes && l.data <= hoje))}${ressalva(mes, nomeDoMes(ui.mes))}
          <div class="grafico" id="g-meses"></div><p class="legenda"><span class="l-entrou">Entrou</span><span>Saiu</span></p>
          <details><summary>Ver em tabela</summary><div class="rolar"><table><thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Resultado</th><th>Compras no cartão</th><th>Pelo que gastou</th></tr></thead><tbody>${serie.map((s) => html`<tr><td>${mesLongo(s.mes)}</td><td>${dinheiro(s.entrou)}</td><td>${dinheiro(s.saiu)}</td><td>${dinheiro(s.resultado)}</td><td>${dinheiro(s.cartao)}</td><td>${dinheiro(s.porCompra)}</td></tr>`)}</tbody></table></div></details></div>
        <div><div class="topo"><h2>Para onde foi em ${nomeDoMes(ui.mes)}</h2></div>${categorias.length ? html`<p class="suave pequeno" style="margin:-8px 0 18px">${dinheiro(gasto)} em gastos, no dia de cada compra, inclusive no cartão. Por isso pode ser diferente do "Saiu".</p><ul class="rank">${categorias.slice(0, 9).map(linhaCategoria)}</ul>${demais.length > 0 && html`<details><summary>Mais ${demais.length} ${demais.length === 1 ? 'categoria' : 'categorias'}, ${dinheiro(demais.reduce((s, c) => s + c.total, 0))}</summary><ul class="rank">${demais.map(linhaCategoria)}</ul></details>`}` : html`<p class="vazio">Nenhuma despesa em ${mesLongo(ui.mes)}.</p>`}</div></section>
      <section class="faixa duas"><div><div class="topo"><h2>Contas</h2><button class="elo" data-acao="nova-conta">Adicionar conta manual</button></div>${contas.length ? html`<ul class="lista">${contas.map(linhaConta)}</ul>` : html`<p class="vazio">Nenhuma conta ainda.</p>`}
          <div class="topo bens"><h2>Bens</h2><button class="elo" data-acao="novo-bem">Adicionar bem</button></div>${e.bens.length ? html`<ul class="lista">${e.bens.map(linhaBem)}</ul>` : html`<p class="vazio">Imóveis, veículos e o que mais fizer parte do seu patrimônio.</p>`}</div>
        <div><div class="topo"><h2>Últimos lançamentos</h2><a class="elo" href="#extrato">Ver extrato</a></div>${e.lancamentos.length ? html`<ul class="lista">${e.lancamentos.filter((l) => l.data <= hoje).slice(0, 7).map((l) => linhaLancamento(l, true))}</ul>` : html`<div class="vazio">Conecte um banco para trazer o extrato, ou registre o primeiro lançamento à mão.<br><a class="botao" href="#conexoes">Conectar banco</a></div>`}</div></section>`,
      depois() { if (historico.length > 1) linha($('#g-patrimonio'), historico, 'Patrimônio'); barras($('#g-meses'), serie); },
    };
  },

  extrato() {
    const f = ui.filtro;
    return {
      corpo: html`${cabecalho('Extrato', navMes(), html`<button class="botao cheio" data-acao="novo-lancamento">Novo lançamento</button>`)}
      <section class="faixa"><div class="filtros"><label>Buscar<input id="f-busca" type="search" value="${f.busca}" placeholder="Descrição, nota ou valor"></label>
        <label>Período<select id="f-periodo">${opcoes([['mes', 'Mês escolhido'], ['ano', 'Últimos 12 meses'], ['tudo', 'Tudo']], f.periodo)}</select></label>
        <label>Conta<select id="f-conta">${opcoes([['', 'Todas'], ...e.contas.filter((c) => !(c.origem === 'manual' && c.tipo === 'CREDIT') || e.transacoes.some((t) => t.contaId === c.id)).map((c) => [c.id, juntar(c.nome, c.final)])], f.conta)}</select></label>
        <label>Categoria<select id="f-categoria"><option value="">Todas</option>${opcoesCategoria(f.categoria)}</select></label>
        <label>Tipo<select id="f-natureza">${opcoes([['', 'Todos'], ['conta', 'Entrou e saiu da conta'], ['cartao', 'Compras no cartão'], ['despesa', 'Gastos'], ['receita', 'Receitas'], ['neutro', 'Fora das somas']], f.natureza)}</select></label></div></section>
      <section class="faixa" id="extrato"></section>`,
      depois: desenharExtrato,
    };
  },

  cartoes() {
    const cartoes = e.contas.filter((c) => c.ativa && c.tipo === 'CREDIT').map((c) => n.resumoDoCartao(c, e, hoje)).sort((a, b) => a.manual - b.manual);
    return { corpo: html`${cabecalho('Cartões', html`<div class="dois"><button class="botao" data-acao="ler-fatura">Ler fatura</button><button class="botao cheio" data-acao="novo-cartao">Adicionar cartão</button></div>`)}${cartoes.length ? html`${todasAsFaturas()}${cartoes.map((r) => {
      if (r.manual) return cartaoManual(r);
      const v = r.vencidas[0], c = r.conta, usado = c.limite && c.limiteDisponivel != null ? c.limite - c.limiteDisponivel : null, maior = Math.max(1, ...r.faturas.map((f) => f.total)), perto = r.vencimento && !r.paga && n.diasEntre(hoje, r.vencimento) <= 7;
      return html`<section class="faixa"><div class="topo"><h2>${c.nome}</h2><span class="suave">${juntar(c.instituicao, c.final && `final ${c.final}`)}</span></div>
        <dl class="trio"><div><dt>Fatura em aberto, estimada</dt><dd>${r.emAberto == null ? 'Sem data de fechamento' : dinheiro(r.emAberto)}</dd></div>
          ${v ? html`<div><dt>Fatura vencida</dt><dd class="alerta">${dinheiro(v.falta)}</dd><dd class="extra">${v.pago > 0 && `de ${dinheiro(v.total)}, `}venceu em ${dataCurta(v.vencimento)}</dd><dd class="extra"><button class="elo" data-paguei="${v.id}">Já paguei</button></dd></div>` : html`<div><dt>${r.proxima ? 'Fatura fechada' : 'Próximo vencimento'}</dt><dd class="${perto ? 'alerta' : ''}">${r.proxima ? dinheiro(r.proxima.total) : r.vencimento ? dataCurta(r.vencimento) : 'Não informado'}</dd>${r.proxima && html`<dd class="extra">${r.paga ? 'paga' : `vence em ${dataCurta(r.proxima.vencimento)}${r.proxima.pago > 0 ? `, faltam ${dinheiro(r.proxima.falta)}` : ''}`}</dd>`}</div>`}
          <div><dt>Limite disponível</dt><dd class="${c.limiteDisponivel < 0 ? 'alerta' : ''}">${c.limiteDisponivel == null ? 'Não informado' : dinheiro(c.limiteDisponivel)}</dd></div></dl>
        ${usado != null && html`<div class="${usado > c.limite * 0.9 ? 'estourou' : ''}">${barra(usado / c.limite)}<p class="suave pequeno" style="margin:8px 0 30px">${dinheiro(usado)} usados de ${dinheiro(c.limite)}. Inclui parcelas que ainda não venceram.</p></div>`}
        <div class="duas"><div><h3 class="topo">Faturas fechadas</h3>${r.faturas.length ? html`<ul class="rank">${r.faturas.slice(0, 8).map((f) => html`<li><div class="rotulo"><span>${inicial(mesLongo(f.vencimento))}</span><span>${dinheiro(f.total)}</span></div>${barra(f.total / maior)}</li>`)}</ul>` : html`<p class="vazio">O banco ainda não informou faturas fechadas.</p>`}</div>
          <div><h3 class="topo">Parcelas em andamento</h3>${r.parcelamentos.length ? html`<ul class="lista">${r.parcelamentos.map(linhaParcela)}</ul>` : html`<p class="vazio">Nenhuma compra parcelada em aberto.</p>`}</div></div></section>`;
    })}` : html`<section class="faixa"><div class="vazio">Nenhum cartão por aqui. Os cartões chegam junto com o banco conectado. Se o seu banco não conecta, toque em Ler fatura e escolha o arquivo dela, ou em Adicionar cartão e informe só o valor.<br><a class="botao" href="#conexoes">Conectar banco</a></div></section>`}` };
  },

  planejamento() {
    const o = n.acompanharOrcamentos(e, ui.mes, hoje), total = o.reduce((s, x) => ({ limite: s.limite + x.limite, gasto: s.gasto + x.gasto }), { limite: 0, gasto: 0 }), metas = e.metas.map((m) => n.acompanharMeta(m, hoje));
    return { corpo: html`${cabecalho('Planejamento', navMes())}
      <section class="faixa"><div class="topo"><h2>Limites do mês</h2><button class="botao" data-acao="novo-orcamento">Definir limite</button></div>
        ${o.length ? html`<p class="suave" style="margin-bottom:12px">${dinheiro(total.gasto)} de ${dinheiro(total.limite)} nas categorias com limite. Cada compra conta no dia em que foi feita, inclusive no cartão.</p><ul class="lista">${o.map((x) => html`<li class="${x.estourou ? 'estourou' : ''}"><button class="item" data-orcamento="${x.categoria.id}"><span class="nome">${x.categoria.nome}</span><span class="valor ${x.estourou ? 'alerta' : ''}">${x.estourou ? `${dinheiro(-x.restante)} acima` : `${dinheiro(x.restante)} livres`}</span><span class="sub">${dinheiro(x.gasto)} de ${dinheiro(x.limite)}</span><span class="sub">${porcento(x.fracao)}</span><span style="grid-column:1/-1;margin-top:7px">${barra(x.fracao)}</span></button></li>`)}</ul>` : html`<p class="vazio">Defina quanto quer gastar por mês em uma categoria. O app acompanha e avisa em vermelho se passar.</p>`}</section>
      <section class="faixa"><div class="topo"><h2>Metas</h2><button class="botao" data-acao="nova-meta">Nova meta</button></div>
        ${metas.length ? html`<ul class="metas">${metas.map((m) => html`<li class="${m.atrasada ? 'estourou' : ''}"><div class="topo" style="margin:0"><h3>${m.nome}</h3><button class="elo" data-meta="${m.id}">Editar</button></div><p class="valor">${dinheiro(m.guardado)}</p>${barra(m.fracao)}<p class="suave pequeno">${porcento(m.fracao)} de ${dinheiro(m.alvo)}</p>
          <p class="pequeno ${m.atrasada ? 'alerta' : 'suave'}">${m.falta === 0 ? 'Meta alcançada.' : m.atrasada ? `O prazo passou em ${dataCurta(m.prazo)} e faltam ${dinheiro(m.falta)}.` : m.porMes ? `Guarde ${dinheiro(m.porMes)} por mês até ${mesLongo(m.prazo)}.` : `Faltam ${dinheiro(m.falta)}.`}</p></li>`)}</ul>` : html`<p class="vazio">Uma meta tem valor e prazo. O app calcula quanto guardar por mês.</p>`}</section>` };
  },

  investimentos() {
    const p = n.patrimonio([], e.investimentos), classes = n.alocacao(e.investimentos), r = n.resultadoInvestimentos(e.investimentos), historico = e.historico.map((h) => ({ data: h.data, valor: h.investimentos })), temHistorico = historico.filter((h) => h.valor).length > 1;
    const lista = [...e.investimentos].sort((a, b) => b.saldo - a.saldo), vencem = e.investimentos.filter((i) => i.vencimento >= hoje).sort((a, b) => (a.vencimento < b.vencimento ? -1 : 1)).slice(0, 5);
    return {
      corpo: html`${cabecalho('Investimentos', html`<div class="dois"><button class="botao" data-acao="ler-investimentos">Ler documento</button><button class="botao cheio" data-acao="nova-posicao">Adicionar posição</button></div>`)}
      ${lista.length ? html`<section class="faixa campo heroi"><div><h2>Total investido hoje</h2>${grande(p.total)}${temHistorico ? html`<div class="grafico" id="g-investimentos"></div><p class="suave pequeno">Saldo ao longo do tempo. Aportes e resgates também movem a linha.</p>` : html`<p class="suave">A linha de evolução aparece a partir do segundo dia de uso.</p>`}</div>
        <dl class="pilha"><div><dt>Resultado informado</dt><dd class="${r.valor < 0 ? 'alerta' : ''}">${r.posicoes ? comSinal(r.valor) : 'Não informado'}</dd>${r.posicoes > 0 && html`<dd class="extra">em ${r.posicoes} de ${r.de} posições</dd>`}</div><div><dt>Posições</dt><dd>${lista.length}</dd></div></dl></section>
      <section class="faixa duas"><div><h2 class="topo">Por classe</h2><ul class="rank">${classes.map((c) => html`<li><div class="rotulo"><span>${c.classe}</span><span>${dinheiro(c.valor)}<em>${porcento(c.fracao)}</em></span></div>${barra(c.valor / classes[0].valor)}</li>`)}</ul></div>
        <div><h2 class="topo">Próximos vencimentos</h2>${vencem.length ? html`<ul class="lista">${vencem.map((i) => html`<li><div class="item"><span class="nome">${i.nome}</span><span class="valor">${dinheiro(i.saldo, i.moeda)}</span><span class="sub">${n.descreverTaxa(i)}</span><span class="sub">${dataCurta(i.vencimento)}</span></div></li>`)}</ul>` : html`<p class="vazio">Nenhuma posição com vencimento.</p>`}</div></section>
      <section class="faixa"><h2 class="topo">Posições</h2><ul class="lista">${lista.map((i) => { const c = html`<span class="nome">${i.nome}</span><span class="valor">${dinheiro(i.saldo, i.moeda)}</span><span class="sub">${juntar(n.classeDe(i), i.instituicao, n.descreverTaxa(i), i.vencimento && `vence em ${dataCurta(i.vencimento)}`)}</span><span class="sub ${i.resultado < 0 ? 'alerta' : ''}">${i.resultado != null ? comSinal(i.resultado, i.moeda) : ''}</span>`; return html`<li>${i.origem === 'manual' ? html`<button class="item" data-posicao="${i.id}">${c}</button>` : html`<div class="item">${c}</div>`}</li>`; })}</ul>
        <p class="suave pequeno" style="margin-top:14px;max-width:72ch">Nas posições conectadas, o saldo e o resultado são os que a instituição informa, e o cálculo do resultado varia entre elas. Confira o informe oficial antes de usar em imposto.</p></section>`
      : html`<section class="faixa"><div class="vazio">Os investimentos chegam com o banco ou a corretora conectada. O que fica fora do Open Finance você adiciona à mão, ou traz de um arquivo da corretora em Ler documento. Imóveis e veículos ficam em Bens, no Resumo.<br><a class="botao" href="#conexoes">Conectar instituição</a></div></section>`}`,
      depois() { if (temHistorico && lista.length) linha($('#g-investimentos'), historico, 'Investimentos'); },
    };
  },

  suporte() {
    const grupos = conferir(e, hoje), casos = grupos.reduce((s, g) => s + g.casos.length, 0), contas = e.contas.filter((c) => c.origem !== 'manual' && c.ativa && c.moeda === 'BRL'), comparaveis = contas.length ? contas : e.contas.filter((c) => c.tipo === 'BANK');
    return {
      corpo: html`${cabecalho('Suporte')}
      <section class="faixa"><h2 class="topo">Tire uma dúvida</h2><label class="estreito">Escreva a dúvida, um valor ou o nome de um lançamento<input id="s-duvida" type="search" value="${ui.duvida}" placeholder="Exemplo: fatura em dobro" autocomplete="off" enterkeyhint="search"></label><div id="respostas"></div>
        <p class="suave pequeno texto" style="margin-top:16px">As respostas são prontas e usam os seus lançamentos. Nada do que você escreve ou abre aqui sai ${aparelho ? 'do aparelho' : 'do seu navegador'}.</p></section>
      <section class="faixa pela-compra"><div class="topo"><h2>Conferência</h2>${e.conferidos.some((c) => !c.startsWith('paga:')) && html`<button class="elo" data-acao="rever-conferidos">Rever os que marquei como certos</button>`}</div>
        ${casos ? html`<p class="suave texto">O app comparou os últimos 12 meses e achou ${casos} ${casos === 1 ? 'caso' : 'casos'} para você olhar. São suspeitas, não erros confirmados.</p>${grupos.map((g) => html`<div class="grupo"><h3>${g.titulo} <span class="suave">(${g.casos.length})</span></h3><p class="suave pequeno texto">${g.texto}</p>${g.casos.slice(0, ui.abertos === g.tipo ? 999 : 5).map((c) => html`<div class="caso"><ul class="lista">${c.itens.map((l) => linhaLancamento(l, true))}</ul><p class="decidir">${c.corrigir && html`<button class="elo" data-corrigir="${c.chave}">${c.corrigir.rotulo}</button>`}<button class="elo" data-certo="${c.chave}">Está certo assim</button></p></div>`)}${g.casos.length > 5 && ui.abertos !== g.tipo && html`<button class="botao" data-abertos="${g.tipo}">Mostrar os ${g.casos.length}</button>`}</div>`)}`
        : html`<p class="texto">Nada suspeito nos últimos 12 meses.</p><p class="suave pequeno texto" style="margin-top:4px">O app procura pagamento de fatura somado nas categorias, cobranças iguais, lançamento digitado em dobro e transferência entre as suas contas.</p>`}</section>
      <section class="faixa"><h2 class="topo">Comparar com o extrato ou a fatura</h2><p class="suave texto">Baixe o arquivo no banco, em PDF, OFX, CSV ou Excel, e escolha a conta. O app mostra o que está em um e falta no outro. O arquivo não é guardado, e nada é alterado.</p>
        ${comparaveis.length ? html`<form data-envio="comparar" class="comparar"><label>Conta ou cartão<select id="a-conta" name="contaId">${opcoes(comparaveis.map((c) => [c.id, juntar(c.nome, c.final && `final ${c.final}`)]), ui.arquivo?.contaId)}</select></label><label>Arquivo<input id="a-arquivo" name="arquivo" type="file" accept="${TIPOS_DE_ARQUIVO}"></label><label>Senha do PDF (se tiver)<input id="a-senha" name="senha" type="password" autocomplete="off"></label><p class="erro" role="alert"></p><div><button class="botao cheio">Comparar</button></div></form>` : html`<p class="vazio">Conecte um banco para ter com o que comparar.</p>`}
        <div id="comparacao" class="pela-compra">${ui.arquivo && resultadoDaComparacao()}</div></section>`,
      depois: desenharRespostas,
    };
  },

  conexoes() {
    const px = 'https://passport.pluggy.ai', externo = (href, t) => html`<a class="botao" href="${href}" target="_blank" rel="noopener noreferrer">${t}</a>`;
    const formItem = html`<form data-envio="conectar"><label>itemId do banco<input id="itemId" name="itemId" required autocomplete="off" spellcheck="false" placeholder="8f3c1a2b-0000-4000-8000-000000000000"></label><p class="erro" role="alert"></p><div><button class="botao cheio">Conectar</button></div></form>`;
    const repetidas = n.conexoesRepetidas(e), semBackup = !e.backupEm || n.diasEntre(n.dataLocal(new Date(e.backupEm)), hoje) >= n.DIAS_DE_BACKUP;
    return { corpo: html`${cabecalho('Conexões', e.pluggy.configurado && e.conexoes.length > 0 && html`<button class="botao cheio" data-acao="sincronizar">Buscar dados novos</button>`)}
      ${repetidas.map(({ antiga, nova }) => html`<section class="faixa"><p class="alerta texto">${nova.instituicao} está conectado duas vezes, e os valores contam em dobro.</p><p style="margin-top:12px"><button class="botao cheio" data-juntar="${antiga.id}">Juntar as duas</button></p></section>`)}
      ${e.conexoes.length > 0 && html`<section class="faixa"><h2 class="topo">Instituições</h2><ul class="lista">${e.conexoes.map((c) => { const ruim = c.erro || n.ESTADOS_COM_ERRO[c.status]; return html`<li><div class="item"><span class="nome">${c.instituicao ?? 'Instituição'}</span><button class="elo" data-desconectar="${c.id}">Remover</button>
        <span class="sub ${ruim ? 'alerta' : ''}">${ruim || (c.atualizadoEm ? `Dados do banco de ${new Date(c.atualizadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Primeira leitura em andamento')}${c.consentimentoAte && ` · autorização até ${dataCurta(c.consentimentoAte)}`}</span><span></span>${c.avisos && html`<span class="sub alerta" style="grid-column:1/-1">${c.avisos}</span>`}</div></li>`; })}</ul>
        <p class="suave pequeno" style="margin-top:14px;max-width:72ch">A Pluggy busca os dados nos bancos cerca de uma vez por dia. "Buscar dados novos" traz o que ela já recebeu; não força o banco a atualizar.</p></section>`}
      <section class="faixa"><h2 class="topo">${e.conexoes.length ? 'Conectar outra instituição' : 'Conectar pelo Open Finance'}</h2>
        ${!e.pluggy.configurado ? html`<ol class="passos">
          <li><div><h3>Conecte seus bancos no Pluggy Passport</h3><p>É gratuito para uso pessoal, com até 5 conexões suas. Você autoriza dentro do app do próprio banco, e o acesso é só de leitura.</p>${externo(`${px}/connections`, 'Abrir a Carteira')}</div></li>
          <li><div><h3>Crie o acesso à API</h3><p>Confirme o CPF, escolha os bancos e toque em Criar acesso. O Client Secret aparece uma vez só.</p>${externo(`${px}/acesso-api`, 'Abrir Acesso via API')}</div></li>
          <li><div><h3>Cole as credenciais aqui</h3><p>${aparelho ? 'Elas ficam só neste aparelho, criptografadas com a sua senha.' : 'Elas ficam guardadas só no computador onde este app roda.'}</p><form data-envio="credenciais"><label>Client ID<input id="clientId" name="clientId" required autocomplete="off" spellcheck="false"></label><label>Client Secret<input id="clientSecret" name="clientSecret" type="password" required autocomplete="off"></label><p class="erro" role="alert"></p><div><button class="botao cheio">Verificar e guardar</button></div></form></div></li></ol>`
        : html`<ol class="passos"><li><div><h3>Copie o itemId no Passport</h3><p>Em Conexões na API, espere o banco aparecer como "Disponível na API" e copie o itemId abaixo dele. Os IDs da Carteira e do MCP não funcionam aqui.</p>${externo(`${px}/acesso-api`, 'Abrir Acesso via API')}</div></li><li><div><h3>Cole aqui</h3><p>A primeira leitura traz até 12 meses e pode levar um minuto.</p>${formItem}</div></li></ol>
          <p class="suave pequeno">Credencial com final ${e.pluggy.final}. ${e.pluggy.origem === 'app' ? html`<button class="elo" data-acao="trocar-credenciais">Remover credenciais</button>` : 'Definida no arquivo .env.'}</p>`}</section>
      <section class="faixa duas"><div><div class="topo"><h2>Regras de categoria</h2><button class="elo" data-acao="nova-regra">Nova regra</button></div>${e.regras.length ? html`<ul class="lista">${e.regras.map((r) => html`<li><div class="item"><span class="nome">Contém "${r.texto}"</span><button class="elo" data-tirar="regras/${r.id}">Remover</button><span class="sub">${e.categoriasTodas.find((c) => c.id === r.categoriaId)?.nome}</span></div></li>`)}</ul>` : html`<p class="vazio">Ao mudar a categoria de um lançamento, marque "usar sempre" para criar uma regra.</p>`}</div>
        <div><div class="topo"><h2>Minhas categorias</h2><button class="elo" data-acao="nova-categoria">Nova categoria</button></div>${e.categorias.length ? html`<ul class="lista">${e.categorias.map((c) => html`<li><div class="item"><span class="nome">${c.nome}</span><button class="elo" data-tirar="categorias/${c.id}">Remover</button><span class="sub">${inicial(c.tipo)}</span></div></li>`)}</ul>` : html`<p class="vazio">O app já vem com 28 categorias. Crie as que faltarem para você.</p>`}</div></section>
      ${aparelho && html`<section class="faixa"><h2 class="topo">Backup</h2><p class="texto">Seus dados existem só neste aparelho, e apagar o app da Tela de Início apaga tudo. Guarde uma cópia no app Arquivos ou no iCloud Drive. Ela é criptografada com a sua senha.</p>
        <p class="pequeno ${semBackup ? 'alerta' : 'suave'}" style="margin:10px 0 16px">${e.backupEm ? `Último backup em ${new Date(e.backupEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Nenhum backup feito ainda'}</p>
        <div class="acoes"><button class="botao cheio" data-acao="fazer-backup">Fazer backup</button><button class="botao" data-acao="restaurar">Restaurar</button></div></section>`}
      ${!demo && html`<section class="faixa"><h2 class="topo">Acesso ao app</h2><div class="acoes"><button class="botao" data-acao="trocar-senha">Trocar senha</button><button class="botao" data-acao="sair">${aparelho ? 'Bloquear' : 'Sair'}</button>${aparelho && html`<button class="botao perigo" data-acao="apagar-tudo">Apagar tudo</button>`}</div><p class="suave pequeno" style="margin-top:16px">${aparelho && 'O app se bloqueia depois de 5 minutos em segundo plano. '}Versão ${VERSAO}.${aparelho && ' Quando houver uma nova, ela entra ao fechar o app e abrir de novo.'}</p></section>`}` };
  },
};

const TIPOS = { conta: (l) => l.naConta, cartao: (l) => l.compraNoCartao, neutro: (l) => !l.naConta && !l.contabiliza };
function filtrados() {
  const f = ui.filtro, busca = n.normalizar(f.busca), valor = n.lerValor(f.busca), desde = n.somarMeses(n.mesDe(hoje), -11);
  return e.lancamentos.filter((l) => (f.periodo === 'mes' ? n.mesDe(l.data) === ui.mes : f.periodo === 'ano' ? n.mesDe(l.data) >= desde && n.mesDe(l.data) <= n.mesDe(hoje) : true)
    && (!f.conta || l.contaId === f.conta) && (!f.categoria || l.categoria.id === f.categoria) && (!f.natureza || (TIPOS[f.natureza] ? TIPOS[f.natureza](l) : l.natureza === f.natureza))
    && (!busca || n.normalizar(`${l.titulo} ${l.descricao} ${l.nota ?? ''}`).includes(busca) || (valor != null && Math.abs(l.valor) === Math.abs(valor))));
}
function desenharExtrato() {
  const lista = filtrados(), dias = new Map(), f = ui.filtro, inteiro = !f.busca && !f.conta && !f.categoria && !f.natureza;
  // Quem filtra por cartão, categoria ou nome quer saber quanto gastou ali: a soma passa a ser a das compras.
  const compras = lista.some((l) => l.contabiliza) && Boolean(f.busca || f.categoria || ['cartao', 'despesa', 'receita'].includes(f.natureza) || e.contas.some((c) => c.id === f.conta && c.tipo === 'CREDIT'));
  const total = (ls, campo) => ls.filter((l) => l[campo]).reduce((s, l) => s + l.valor, 0);
  const doDia = (ls) => { if (compras) return comSinal(total(ls, 'contabiliza')); const conta = total(ls, 'naConta'), cartao = total(ls, 'compraNoCartao'); return html`${(conta !== 0 || !cartao) && comSinal(conta)}${cartao !== 0 && html`<small>${comSinal(cartao)} no cartão</small>`}`; };
  const ate = lista.filter((l) => l.data <= hoje), depois = lista.filter((l) => l.data > hoje);
  for (const l of lista.slice(0, ui.limite)) dias.set(l.data, [...(dias.get(l.data) ?? []), l]);
  por($('#extrato'), lista.length ? html`${compras ? html`${trio(n.resumirCompras(ate), 'Diferença', 'Receitas', 'Gastos')}<p class="suave pequeno abaixo">Soma dos lançamentos filtrados, no dia de cada compra, inclusive no cartão.</p>${previsao(n.resumirCompras(depois), ['a receber', 'em gastos'])}` : html`${trio(n.resumir(ate))}${previsao(n.resumir(depois))}`}${outrasMoedas(ate)}${inteiro && ressalva(n.resumir(ate), f.periodo === 'mes' && nomeDoMes(ui.mes))}<div class="topo" style="margin:0"><span class="suave pequeno">${lista.length} ${lista.length === 1 ? 'lançamento' : 'lançamentos'}</span>${!demo && html`<button class="elo" data-acao="exportar">Baixar planilha (CSV)</button>`}</div>
    ${[...dias].map(([d, ls]) => html`<h2 class="dia"><span>${inicial(diaSemana(d))}${d.slice(0, 4) !== hoje.slice(0, 4) && ` de ${d.slice(0, 4)}`}</span><span>${lista.length <= ui.limite && doDia(ls)}</span></h2><ul class="lista ${compras ? 'pela-compra' : ''}">${ls.map((l) => linhaLancamento(l))}</ul>`)}
    ${lista.length > ui.limite && html`<p style="margin-top:20px"><button class="botao" data-acao="mostrar-mais">Mostrar mais ${Math.min(150, lista.length - ui.limite)}</button></p>`}`
    : html`<div class="vazio">Nada encontrado com esses filtros.<br><button class="botao" data-acao="limpar-filtros">Limpar filtros</button></div>`);
}

/* ---------- cartões ---------- */
function todasAsFaturas() {
  const r = n.resumoDasFaturas(e, hoje), semValor = r.cartoes.filter((c) => c.semValor).length, meses = r.meses.slice(0, 7), maior = Math.max(1, ...meses.map((m) => m.total)), colunas = r.cartoes.map((c) => c.conta);
  return html`<section class="faixa campo heroi"><div><h2>Todas as faturas</h2>${grande(r.total)}<p class="suave texto">O que falta pagar das faturas fechadas, mais o que já foi comprado nas abertas. Não inclui as parcelas dos próximos meses.</p></div>
      <dl class="pilha"><div><dt>Fechadas, a pagar</dt><dd>${dinheiro(r.fechado)}</dd></div><div><dt>Em aberto, estimado</dt><dd>${dinheiro(r.emAberto)}</dd></div></dl></section>
    <section class="faixa duas"><div><h2 class="topo">Por cartão</h2><ul class="lista">${r.cartoes.map((c) => html`<li><div class="item"><span class="nome">${c.conta.nome}</span><span class="valor">${c.semValor ? 'Sem valor' : dinheiro(c.total)}</span><span class="sub ${c.vencida ? 'alerta' : ''}" style="grid-column:1/-1">${c.semValor ? 'O banco ainda não informou a fatura' : juntar(c.fechado > 0 && `${dinheiro(c.fechado)} ${c.manual ? 'a pagar' : 'fechada'}, ${c.vencimento < hoje ? 'venceu' : 'vence'} em ${dataCurta(c.vencimento)}`, c.emAberto !== 0 && `${dinheiro(c.emAberto)} em aberto`, !c.fechado && !c.emAberto && 'nada a pagar', c.manual && 'cadastrado à mão')}</span></div></li>`)}</ul>${semValor > 0 && html`<p class="suave pequeno" style="margin-top:12px">${semValor} ${semValor === 1 ? 'cartão está' : 'cartões estão'} fora do total, por falta de valor.</p>`}</div>
      <div><h2 class="topo">Por mês de vencimento</h2>${meses.length ? html`<ul class="rank">${meses.map((m) => html`<li><div class="rotulo"><span>${inicial(mesLongo(m.mes))}${m.estimada && html` <small class="suave">com estimativa</small>`}</span><span>${dinheiro(m.total)}</span></div>${barra(m.total / maior)}</li>`)}</ul>
        ${colunas.length > 1 && html`<details><summary>Ver cada cartão em tabela</summary><div class="rolar"><table><thead><tr><th>Mês</th>${colunas.map((c) => html`<th>${c.nome}</th>`)}<th>Total</th></tr></thead><tbody>${meses.map((m) => html`<tr><td>${mesLongo(m.mes)}</td>${colunas.map((c) => html`<td>${dinheiro(m.partes.filter((p) => p.conta === c).reduce((s, p) => s + p.valor, 0))}</td>`)}<td>${dinheiro(m.total)}</td></tr>`)}</tbody></table></div></details>`}` : html`<p class="vazio">Nenhuma fatura informada ainda.</p>`}</div></section>`;
}
const quantasLidas = (id) => { const q = e.transacoes.filter((t) => t.faturaId === id).length; return q > 0 && `${q} ${q === 1 ? 'lançamento lido' : 'lançamentos lidos'}`; };
const linhaParcela = (p) => html`<li><div class="item"><span class="nome">${p.nome}</span><span class="valor">${dinheiro(p.restante)}</span><span class="sub">parcela ${p.parcela} de ${p.parcelas}, ${dinheiro(p.valor)} por mês</span><span class="sub">até ${mesLongo(p.termina)}</span></div></li>`;
const cartaoManual = (r) => html`<section class="faixa"><div class="topo"><h2>${r.conta.nome}</h2><button class="elo" data-cartao="${r.conta.id}">Editar cartão</button></div><p class="suave texto" style="margin:-8px 0 16px">Cadastrado à mão. Quando uma fatura fechar, leia o arquivo dela ou informe só o valor.</p>
  <ul class="lista">${r.faturas.slice(0, 12).map((f) => html`<li><button class="item" data-fatura="${f.id}"><span class="nome">${inicial(mesLongo(f.vencimento))}</span><span class="valor">${dinheiro(f.total)}</span><span class="sub ${!f.quitada && f.vencimento < hoje ? 'alerta' : ''}">${f.quitada ? 'paga' : `${f.vencimento < hoje ? 'venceu' : 'vence'} em ${dataCurta(f.vencimento)}`}</span><span class="sub">${quantasLidas(f.id)}</span></button></li>`)}</ul>
  ${r.parcelamentos.length > 0 && html`<details><summary>Parcelas em andamento (${r.parcelamentos.length})</summary><ul class="lista">${r.parcelamentos.map(linhaParcela)}</ul></details>`}
  <p class="acoes" style="margin-top:16px"><button class="botao" data-ler-fatura="${r.conta.id}">Ler fatura</button><button class="botao" data-nova-fatura="${r.conta.id}">Informar valor</button>${e.transacoes.some((t) => t.contaId === r.conta.id) && html`<button class="elo" data-compras="${r.conta.id}">Ver compras no Extrato</button>`}</p></section>`;
const camposDaFatura = (f, vencimento) => html`<div class="par">${campoValor('total', 'Valor da fatura', f ? paraCampo(f.total) : '')}<label>Vencimento<input id="d-vencimento" type="date" name="vencimento" value="${f?.vencimento ?? vencimento}"></label></div><label class="marcar"><input type="checkbox" id="d-paga" name="paga" ${f && f.pago >= f.total ? html`checked` : ''}> Já está paga</label>`;
const lerFatura = (d) => { if (!n.dataValida(d.vencimento)) throw new Error('Confira o vencimento.'); return { total: exigirValor(d.total, 'o valor da fatura'), vencimento: d.vencimento, paga: Boolean(d.paga) }; };
const novoCartao = () => abrir('Adicionar cartão', html`<p class="suave pequeno">Para cartões de bancos que não conectam. Os conectados chegam sozinhos, então não os repita aqui.</p>${campoTexto('nome', 'Nome do cartão', '', 60)}${camposDaFatura(null, '')}<p class="suave pequeno">A fatura entra no total e, até ser paga, diminui o seu patrimônio. O gasto conta quando o pagamento sair da sua conta. Se você tem o arquivo da fatura, cancele e use Ler fatura: as compras entram uma a uma, já com categoria.</p>`, (d) => { if (!d.nome.trim()) throw new Error('Dê um nome ao cartão.'); return enviar('POST', 'cartoes', { nome: d.nome, ...lerFatura(d) }, 'Cartão adicionado'); });
const editarCartao = (c) => abrir('Editar cartão', campoTexto('nome', 'Nome do cartão', c.nome, 60), (d) => enviar('PATCH', `cartoes/${c.id}`, { nome: d.nome }, 'Cartão salvo'), { excluir: excluir(`Excluir ${c.nome}?`, `As faturas deste cartão, e as compras lidas delas, também serão excluídas. ${SEM_VOLTA}`, () => enviar('DELETE', `cartoes/${c.id}`, {}, 'Cartão excluído')) });
function editarFatura(f, contaId = f.contaId) {
  const ultima = e.faturas.filter((x) => x.contaId === contaId).map((x) => x.vencimento).sort().at(-1);
  abrir(juntar(f ? 'Editar fatura' : 'Nova fatura', e.contas.find((c) => c.id === contaId).nome), camposDaFatura(f, ultima ? n.somarMesesData(ultima, 1) : ''), (d) => enviar(f ? 'PATCH' : 'POST', f ? `faturas/${f.id}` : 'faturas', { contaId, ...lerFatura(d) }, 'Fatura salva'), { excluir: f && excluir('Excluir esta fatura?', `${inicial(mesLongo(f.vencimento))}, ${dinheiro(f.total)}.${quantasLidas(f.id) ? ` Saem também: ${quantasLidas(f.id)} do arquivo dela.` : ''} ${SEM_VOLTA}`, () => enviar('DELETE', `faturas/${f.id}`, {}, 'Fatura excluída')) });
}

/* ---------- suporte ---------- */
const tabelaDoMes = () => { const c = composicaoDoMes(e, ui.mes, hoje); return html`<table class="conta-do-mes"><caption>${inicial(mesLongo(ui.mes))}</caption><tbody><tr><td>Gastos pela conta</td><td>${dinheiro(c.conta)}</td></tr><tr><td>Faturas pagas</td><td>${dinheiro(c.faturas)}</td></tr><tr class="soma"><td>Saiu</td><td>${dinheiro(c.saiu)}</td></tr>${[['Compras no cartão', c.cartao], ['Entre minhas contas', c.entreContas], ['Aplicações', c.aplicacoes], ['Ignorados', c.ignorados]].filter(([, v]) => v).map(([t, v]) => html`<tr class="suave"><td>${t}, fora da soma</td><td>${dinheiro(v)}</td></tr>`)}</tbody></table>`; };
const resposta = (q, aberta) => html`<li><details ${aberta ? html`open` : ''}><summary>${q.p}</summary>${q.r(e, hoje).filter(Boolean).map((t) => html`<p>${t}</p>`)}${q.composicao && tabelaDoMes()}</details></li>`;
function desenharRespostas() {
  const texto = ui.duvida.trim();
  if (!texto) return por($('#respostas'), html`<ul class="perguntas">${(ui.todas ? PERGUNTAS : PERGUNTAS.slice(0, 5)).map((q) => resposta(q))}</ul>${!ui.todas && html`<p style="margin-top:14px"><button class="elo" data-acao="todas-as-perguntas">Ver as ${PERGUNTAS.length} perguntas</button></p>`}`);
  const { respostas, lancamentos: ls } = procurar(texto, e);
  por($('#respostas'), respostas.length || ls.length ? html`${ls.length > 0 && html`<ul class="lista explicados">${ls.slice(0, 5).map((l) => { const x = explicar(l, e, hoje); return html`${linhaLancamento(l, true)}<li class="porque"><p>${x.frase}</p>${x.detalhes.map((d) => html`<p class="suave pequeno">${d}</p>`)}</li>`; })}</ul>${ls.length > 5 && html`<p class="suave pequeno" style="margin-top:12px">Mostrando os 5 mais recentes de ${ls.length}. Escreva o valor para achar um específico.</p>`}`}${respostas.length > 0 && html`<ul class="perguntas">${respostas.map((q, i) => resposta(q, i === 0 && !ls.length))}</ul>`}`
    : html`<p class="vazio">Não achei resposta pronta para isso. Tente uma palavra, como fatura, parcela ou estorno, ou o valor de um lançamento.</p>`);
}
const linhaDoArquivo = (x) => html`<li><div class="item"><span class="nome">${x.descricao}</span><span class="valor">${comSinal(x.valor)}</span><span class="sub">${juntar(dataCurta(x.data), x.parcelas && `parcela ${x.parcela} de ${x.parcelas}`)}</span></div></li>`;
function resultadoDaComparacao() {
  const a = ui.arquivo, conta = e.contas.find((c) => c.id === a.contaId); if (!conta) return '';
  const r = comparar(a.documento, a.contaId, e, hoje), n1 = r.soNoArquivo.length, n2 = r.soNoApp.length, lista = (l, f, nome) => html`<ul class="lista">${l.slice(0, 30).map(f)}</ul>${l.length > 30 && html`<p class="suave pequeno" style="margin-top:10px">E mais ${l.length - 30} ${nome}.</p>`}`;
  return html`<div class="topo" style="margin-top:32px"><h3>${a.nome}</h3><button class="elo" data-acao="fechar-comparacao">Fechar</button></div>
    ${r.estranho && html`<p class="alerta texto" style="margin-bottom:14px">Quase nada bateu. Veja se a conta escolhida é a deste arquivo. Se for, o app não entendeu o formato deste banco, e o resultado abaixo não vale.</p>`}
    <dl class="trio"><div><dt>Nos dois</dt><dd>${r.pares.length}</dd></div><div><dt>Só no arquivo</dt><dd>${n1}</dd></div><div><dt>Só no AbFi</dt><dd>${n2}</dd></div></dl>
    <p class="texto">Li ${r.lidos} lançamentos, de ${dataCurta(r.de)} a ${dataCurta(r.ate)}.${r.cartao && ` As compras lidas, menos os estornos, somam ${dinheiro(r.total)}.`}</p>
    ${r.cartao && r.fatura && html`<p class="texto ${r.fatura.total === r.total ? '' : 'suave'}">${r.fatura.total === r.total ? `É exatamente o total da fatura de ${mesLongo(r.fatura.vencimento)}.` : `O banco informou ${dinheiro(r.fatura.total)} para a fatura de ${mesLongo(r.fatura.vencimento)}. A diferença pode ser saldo anterior, encargos ou uma linha que o app não conseguiu ler.`}</p>`}
    ${r.cartao && !r.fatura && html`<p class="suave texto">Confira essa soma com o total impresso na fatura. Se for diferente, alguma linha pode não ter sido lida.</p>`}
    ${r.antigos > 0 && html`<p class="suave texto">${r.antigos} ${r.antigos === 1 ? 'lançamento é' : 'lançamentos são'} de antes de ${r.inicio ? dataCurta(r.inicio) : 'qualquer registro'}, quando começam os dados desta conta no AbFi.</p>`}
    ${n1 > 0 && html`<div class="grupo"><h3>Só no arquivo</h3><p class="suave pequeno texto">Estão no arquivo do banco, e não no AbFi. Se forem recentes, devem chegar em alguns dias.</p>${lista(r.soNoArquivo, linhaDoArquivo, 'no arquivo')}</div>`}
    ${n2 > 0 && html`<div class="grupo"><h3>Só no AbFi</h3><p class="suave pequeno texto">Estão no AbFi, e não no arquivo. Se for um erro, abra e marque "Ignorar nas somas do mês".</p>${lista(r.soNoApp, ({ l, repete, naBorda }) => html`${linhaLancamento(l, true)}${repete ? html`<li class="porque"><p class="alerta pequeno">Repete outro lançamento, e no arquivo ele aparece uma vez só. Deve estar em dobro.</p></li>` : naBorda && html`<li class="porque"><p class="suave pequeno">Está no começo ou no fim do período. Pode ser do arquivo anterior ou do próximo.</p></li>`}`, 'no AbFi')}</div>`}
    ${r.repetidas.length > 0 && html`<div class="grupo"><h3>Iguais dentro do próprio arquivo</h3><p class="suave pequeno texto">Mesmo lugar e mesmo valor, em dias próximos. Se foi uma compra só, conteste com o banco.</p>${lista(r.repetidas.flat(), linhaDoArquivo, 'iguais')}</div>`}
    ${!r.estranho && !n1 && !n2 && html`<p class="texto" style="margin-top:14px"><b>Tudo bateu.</b> Cada lançamento do arquivo está no AbFi, e nada sobrou.</p>`}
    <details><summary>Ver tudo o que foi lido no arquivo</summary><ul class="lista">${a.documento.itens.map(linhaDoArquivo)}</ul></details>`;
}

/* ---------- diálogos ---------- */
function abrir(titulo, campos, salvar, { excluir, botao = 'Salvar', longo } = {}) {
  por(dialogo, html`<form novalidate class="${longo && 'longo'}"><h2 id="dialogo-titulo" ${longo && html`tabindex="-1" autofocus`}>${titulo}</h2>${campos}<p class="erro" role="alert"></p><div class="acoes"><button class="botao cheio" value="ok">${botao}</button><button type="button" class="botao" data-fechar>Cancelar</button>${excluir && html`<button type="button" class="botao perigo" data-excluir>${excluir[0]}</button>`}</div></form>`);
  const form = $('form', dialogo);
  form.addEventListener('input', () => { $('.erro', form).textContent = ''; });
  const executar = async (f) => {
    const botoes = form.querySelectorAll('.acoes button'); $('.erro', form).textContent = ''; botoes.forEach((b) => { b.disabled = true; });
    try { await f(); dialogo.close(); } catch (erro) { $('.erro', form).textContent = erro.message; $('.erro', form).scrollIntoView({ block: 'nearest' }); botoes.forEach((b) => { b.disabled = false; }); }
  };
  form.addEventListener('submit', (ev) => { ev.preventDefault(); executar(() => salvar(Object.fromEntries(new FormData(form)), form)); });
  $('[data-excluir]', form)?.addEventListener('click', () => executar(excluir[1]));
  dialogo.showModal(); dialogo.scrollTop = 0;
}
const confirmar = (titulo, texto, botao, f) => abrir(titulo, texto.split('\n\n').map((t) => html`<p>${t}</p>`), f, { botao });
/** Nada some com um toque só. O segundo diálogo abre depois que o primeiro fecha. */
const excluir = (titulo, texto, f) => ['Excluir', async () => { setTimeout(() => confirmar(titulo, texto, 'Excluir', f)); }];
const SEM_VOLTA = 'Não dá para desfazer.';
const exigirValor = (s, nome, min = 1) => { const v = n.lerValor(s); if (v == null || v < min) throw new Error(`Confira ${nome}. Exemplo: 1.234,56`); return v; };
const valorOpcional = (s, nome) => (String(s ?? '').trim() ? exigirValor(s, nome, 0) : null);
const campoValor = (nome, rotulo, v, dica = '0,00') => html`<label>${rotulo}<input id="d-${nome}" name="${nome}" inputmode="decimal" autocomplete="off" value="${v}" placeholder="${dica}"></label>`;
const campoTexto = (nome, rotulo, v = '', max = 120) => html`<label>${rotulo}<input id="d-${nome}" name="${nome}" maxlength="${max}" autocomplete="off" value="${v}"></label>`;
async function enviar(metodo, caminho, corpo, recado) { await chamar(metodo, `/api/${caminho}`, corpo); await carregar(); avisar(recado); }

const direcao = (v) => html`<div class="escolha" role="radiogroup" aria-label="Direção">${[['-1', 'Saída'], ['1', 'Entrada']].map(([x, t]) => html`<label>${t}<input type="radio" name="sinal" value="${x}" ${String(v) === x ? html`checked` : ''}></label>`)}</div>`;
function novoLancamento() {
  const contas = e.contas.filter((c) => c.origem === 'manual' && c.tipo === 'BANK');
  if (!contas.length) return novaConta();
  abrir('Novo lançamento', html`${direcao(-1)}${campoValor('valor', 'Valor')}${campoTexto('descricao', 'Descrição')}
    <div class="par"><label>Data<input id="d-data" type="date" name="data" value="${hoje}"></label><label>Conta<select id="d-conta" name="contaId">${opcoes(contas.map((c) => [c.id, c.nome]))}</select></label></div>
    <label>Categoria<select id="d-categoria" name="categoriaId">${opcoesCategoria('outros')}</select></label>
    <div class="par"><label>Repetição<select id="d-modo" name="modo">${opcoes([['nao', 'Não repetir'], ['repetir', 'Todo mês, mesmo valor'], ['parcelar', 'Dividir em parcelas']])}</select></label><label>Quantos meses<input id="d-vezes" name="vezes" type="number" min="2" max="60" value="2" inputmode="numeric" disabled></label></div>
    <p class="suave pequeno">Só para contas manuais. O extrato dos bancos conectados chega sozinho.</p>`, async (d) => {
    const vezes = d.modo === 'nao' ? 1 : Number(d.vezes);
    if (d.modo !== 'nao' && !(Number.isInteger(vezes) && vezes >= 2 && vezes <= 60)) throw new Error('Escolha entre 2 e 60 meses.');
    if (!n.dataValida(d.data)) throw new Error('Confira a data.');
    await enviar('POST', 'lancamentos', { itens: n.gerarSerie({ contaId: d.contaId, categoriaId: d.categoriaId, descricao: d.descricao.trim(), data: d.data, valor: exigirValor(d.valor, 'o valor') * Number(d.sinal) }, d.modo, vezes) }, vezes > 1 ? `${vezes} lançamentos salvos` : 'Lançamento salvo');
  });
  $('#d-modo').addEventListener('change', (ev) => { $('#d-vezes').disabled = ev.target.value === 'nao'; });
}
function editarLancamento(id) {
  const l = e.lancamentos.find((x) => x.id === id), manual = l.origem === 'manual', lido = l.origem === 'arquivo', serie = manual && l.serie && e.lancamentos.some((x) => x.serie === l.serie && x.data > l.data);
  abrir(manual ? 'Editar lançamento' : comSinal(l.valor, l.moeda), html`${manual ? html`${direcao(l.valor < 0 ? -1 : 1)}${campoValor('valor', 'Valor', paraCampo(Math.abs(l.valor)))}<label>Data<input id="d-data" type="date" name="data" value="${l.data}"></label>` : html`<p class="suave">${juntar(dataCurta(l.data), l.conta?.nome, l.descricaoUsuario && `${lido ? 'na fatura' : 'no banco'}: ${l.descricao}`)}</p>`}
    <p class="explica">${explicar(l, e, hoje).frase}</p>${campoTexto('descricao', 'Descrição', l.titulo)}${l.emParcelas && html`<p class="suave pequeno">O nome vale para todas as parcelas desta compra.</p>`}<label>Categoria<select id="d-categoria" name="categoriaId">${opcoesCategoria(l.categoria.id)}</select></label>
    ${!manual && html`<label class="marcar"><input type="checkbox" id="d-sempre" name="sempre"> Usar sempre esta categoria para "${n.semParcela(l.descricao)}"</label>`}
    ${campoTexto('nota', 'Nota', l.nota ?? '', 500)}<label class="marcar"><input type="checkbox" id="d-ignorada" name="ignorada" ${l.ignorada ? html`checked` : ''}> Ignorar nas somas do mês</label>`, async (d) => {
    const corpo = { categoriaId: d.categoriaId, descricao: d.descricao.trim(), nota: d.nota.trim(), ignorada: Boolean(d.ignorada) };
    if (manual) { if (!n.dataValida(d.data)) throw new Error('Confira a data.'); Object.assign(corpo, { data: d.data, valor: exigirValor(d.valor, 'o valor') * Number(d.sinal) }); }
    // Sem mudança de categoria, continua valendo a automática (ou a regra), que pode melhorar numa próxima leitura.
    else if (d.sempre) corpo.categoriaId = null;
    if (!d.sempre && d.categoriaId === l.categoria.id) corpo.categoriaId = l.categoriaUsuario ?? (manual ? d.categoriaId : null);
    if (d.sempre) await chamar('POST', '/api/regras', { texto: n.semParcela(l.descricao).slice(0, 80), categoriaId: d.categoriaId });
    await enviar('PATCH', `lancamentos/${id}`, corpo, 'Lançamento salvo');
  }, { excluir: (manual || lido) && excluir('Excluir este lançamento?', `${l.titulo}, ${dinheiro(l.valor)}. ${SEM_VOLTA}`, () => enviar('DELETE', `lancamentos/${id}`, { proximas: false }, 'Lançamento excluído')) });
  if (serie) { const b = document.createElement('button'); b.type = 'button'; b.className = 'botao perigo'; b.textContent = 'Excluir este e os próximos'; b.addEventListener('click', () => { dialogo.close(); confirmar('Excluir a série?', 'Este lançamento e todos os seguintes da mesma série serão excluídos.', 'Excluir', () => enviar('DELETE', `lancamentos/${id}`, { proximas: true }, 'Série excluída')); }); $('.acoes', dialogo).append(b); }
}
function novaConta(c) {
  abrir(c ? 'Editar conta' : 'Nova conta manual', html`${campoTexto('nome', 'Nome', c?.nome, 60)}${campoValor('saldo', 'Saldo inicial', c ? paraCampo(c.saldoInicial) : '')}<p class="suave pequeno">Para dinheiro em espécie ou contas fora do Open Finance. O saldo de hoje é o inicial mais os lançamentos.</p>`, (d) => {
    const s = d.saldo.trim() ? n.lerValor(d.saldo) : 0; if (s == null) throw new Error('Confira o saldo inicial. Exemplo: 1.234,56');
    return enviar(c ? 'PATCH' : 'POST', c ? `contas/${c.id}` : 'contas', { nome: d.nome, saldoInicial: s }, 'Conta salva');
  }, { excluir: c && excluir(`Excluir ${c.nome}?`, `Os lançamentos desta conta também serão excluídos. ${SEM_VOLTA}`, () => enviar('DELETE', `contas/${c.id}`, {}, 'Conta excluída')) });
}
function editarOrcamento(id) {
  const o = e.orcamentos.find((x) => x.categoriaId === id), livres = (c) => c.tipo === 'despesa' && !e.orcamentos.some((x) => x.categoriaId === c.id);
  abrir(o ? e.categoriasTodas.find((c) => c.id === id).nome : 'Definir limite', html`${o ? '' : html`<label>Categoria<select id="d-categoria" name="categoriaId">${opcoesCategoria('', livres)}</select></label>`}${campoValor('limite', 'Limite por mês', o ? paraCampo(o.limite) : '')}`,
    (d) => enviar('PUT', `orcamentos/${encodeURIComponent(id ?? d.categoriaId)}`, { limite: exigirValor(d.limite, 'o limite') }, 'Limite salvo'), { excluir: o && ['Remover', () => enviar('PUT', `orcamentos/${encodeURIComponent(id)}`, { limite: 0 }, 'Limite removido')] });
}
function editarMeta(m) {
  abrir(m ? 'Editar meta' : 'Nova meta', html`${campoTexto('nome', 'Nome', m?.nome, 60)}<div class="par">${campoValor('alvo', 'Quanto quer juntar', m ? paraCampo(m.alvo) : '')}${campoValor('guardado', 'Quanto já guardou', m ? paraCampo(m.guardado) : '')}</div><label>Prazo (opcional)<input id="d-prazo" type="date" name="prazo" value="${m?.prazo}"></label>`,
    (d) => enviar(m ? 'PATCH' : 'POST', m ? `metas/${m.id}` : 'metas', { nome: d.nome, alvo: exigirValor(d.alvo, 'o valor da meta'), guardado: valorOpcional(d.guardado, 'o valor guardado') ?? 0, prazo: d.prazo || null }, 'Meta salva'), { excluir: m && excluir(`Excluir a meta ${m.nome}?`, SEM_VOLTA, () => enviar('DELETE', `metas/${m.id}`, {}, 'Meta excluída')) });
}
function editarPosicao(i) {
  abrir(i ? 'Atualizar posição' : 'Adicionar posição', html`${campoTexto('nome', 'Nome', i?.nome)}<div class="par"><label>Classe<select id="d-subtipo" name="subtipo">${opcoes(CLASSES_A_MAO, i?.subtipo)}</select></label>${campoTexto('instituicao', 'Onde está (opcional)', i?.instituicao ?? '', 60)}</div><div class="par">${campoValor('saldo', 'Valor hoje', i ? paraCampo(i.saldo) : '')}${campoValor('aplicado', 'Valor aplicado (opcional)', paraCampo(i?.aplicado))}</div><label>Vencimento (opcional)<input id="d-vencimento" type="date" name="vencimento" value="${i?.vencimento}"></label><p class="suave pequeno">Posições manuais não se atualizam sozinhas: volte aqui quando o valor mudar, ou leia um arquivo novo da corretora.</p>`,
    (d) => enviar(i ? 'PATCH' : 'POST', i ? `investimentos/${i.id}` : 'investimentos', { nome: d.nome, subtipo: d.subtipo, instituicao: d.instituicao, saldo: exigirValor(d.saldo, 'o valor de hoje', 0), aplicado: valorOpcional(d.aplicado, 'o valor aplicado'), vencimento: d.vencimento || null }, 'Posição salva'), { excluir: i && excluir(`Excluir ${i.nome}?`, SEM_VOLTA, () => enviar('DELETE', `investimentos/${i.id}`, {}, 'Posição excluída')) });
}
function editarBem(x) {
  abrir(x ? 'Atualizar bem' : 'Adicionar bem', html`<div class="escolha" role="radiogroup" aria-label="Tipo">${Object.entries(n.TIPOS_DE_BEM).map(([v, t]) => html`<label>${t}<input type="radio" name="tipo" value="${v}" ${(x?.tipo ?? 'IMOVEL') === v ? html`checked` : ''}></label>`)}</div>${campoTexto('nome', 'Nome', x?.nome)}
    <div class="par">${campoValor('valor', 'Valor hoje', x ? paraCampo(x.valor) : '')}${campoValor('divida', 'Falta pagar (opcional)', x?.divida ? paraCampo(x.divida) : '')}</div><p class="suave pequeno">Se for financiado, informe quanto falta pagar: só a diferença entra no patrimônio. O valor não se atualiza sozinho, então volte aqui quando ele mudar.</p>`,
    (d) => enviar(x ? 'PATCH' : 'POST', x ? `bens/${x.id}` : 'bens', { tipo: d.tipo, nome: d.nome, valor: exigirValor(d.valor, 'o valor de hoje'), divida: valorOpcional(d.divida, 'quanto falta pagar') ?? 0 }, 'Bem salvo'), { excluir: x && excluir(`Excluir ${x.nome}?`, SEM_VOLTA, () => enviar('DELETE', `bens/${x.id}`, {}, 'Bem excluído')) });
}

/* ---------- leitura de arquivos: escolher, conferir e só então gravar ---------- */
const TIPOS_DE_ARQUIVO = '.pdf,.ofx,.csv,.txt,.xlsx,application/pdf,text/csv,text/plain,application/x-ofx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const camposDoArquivo = (imagens) => html`<label>${imagens ? 'Arquivo ou prints' : 'Arquivo'}<input id="d-arquivo" name="arquivo" type="file" accept="${TIPOS_DE_ARQUIVO}${imagens && ',image/*'}" ${imagens && html`multiple`}></label><label>Senha do PDF (se tiver)<input id="d-senha" name="senha" type="password" autocomplete="off"></label>`;
const NADA_SAI = html`<p class="suave pequeno">O arquivo é lido aqui mesmo: não sai ${aparelho ? 'do aparelho' : 'do seu navegador'} nem fica guardado. Antes de gravar, você confere tudo.</p>`;
/** Uma linha da conferência: marcar, corrigir o valor e escolher a categoria ou a classe. */
const linhaLida = (i, { nome, marcado, valor, opcoes: lista, rotulo, sub, porque }) => html`<li class="lida"><input type="checkbox" id="m-${i}" name="m-${i}" ${marcado && html`checked`} aria-label="Incluir ${nome}"><label class="nome" for="m-${i}">${nome}</label><input class="quanto" id="v-${i}" name="v-${i}" inputmode="decimal" autocomplete="off" value="${paraCampo(valor)}" aria-label="Valor de ${nome}">
  <span class="sub">${sub}${porque && html` <span class="porque">${porque}</span>`}</span><select id="c-${i}" name="c-${i}" aria-label="${rotulo} de ${nome}">${lista}</select></li>`;
/** Lê o que está marcado na tela. `estrito` reclama de valor ilegível; sem ele, serve para a soma que muda enquanto você digita. */
const marcadas = (form, itens, estrito) => itens.map((x, i) => ({ x, i })).filter(({ i }) => form.elements[`m-${i}`].checked).map(({ x, i }) => {
  const v = n.lerValor(form.elements[`v-${i}`].value); if (estrito && !v) throw new Error(`Confira o valor de "${x.descricao ?? x.nome}".`);
  return { x, v: v ?? 0, escolha: form.elements[`c-${i}`].value };
});

function pedirFatura(contaId) {
  const cartoes = e.contas.filter((c) => c.origem === 'manual' && c.tipo === 'CREDIT'), conectados = e.contas.some((c) => c.origem !== 'manual' && c.tipo === 'CREDIT' && c.ativa);
  abrir('Ler fatura', html`<p class="suave pequeno">Para cartões que não conectam. O app lê as compras, sugere a categoria de cada uma e lança depois que você conferir.${conectados && ' As compras dos cartões conectados já chegam sozinhas: para conferir a fatura deles, use Suporte.'}</p>
    ${cartoes.length > 0 && html`<label>Cartão<select id="d-cartao" name="contaId">${opcoes([...cartoes.map((c) => [c.id, c.nome]), ['', 'Outro cartão']], contaId)}</select></label>`}<div id="d-qual" ${cartoes.length > 0 && html`hidden`}>${campoTexto('nome', 'Nome do cartão', '', 60)}</div>${camposDoArquivo(true)}<p class="suave pequeno">Sem o arquivo, escolha os prints da fatura no app do banco, todos de uma vez.</p>${NADA_SAI}<p class="suave pequeno" id="d-andamento" role="status"></p>`, async (d, form) => {
    if (!d.contaId && !d.nome.trim()) throw new Error('Dê um nome ao cartão.');
    const andamento = (t) => { $('#d-andamento').textContent = t; }, lida = await lerFaturaDe(form.elements.arquivo.files, { hoje, senha: d.senha, andamento }).finally(() => andamento('')), mesmo = cartoes.find((c) => n.normalizar(c.nome) === n.normalizar(d.nome));
    setTimeout(() => conferirFatura({ contaId: d.contaId || mesmo?.id || null, nome: d.nome.trim(), lida }));
  }, { botao: 'Ler arquivo' });
  $('#d-cartao')?.addEventListener('change', (ev) => { $('#d-qual').hidden = Boolean(ev.target.value); });
}
function conferirFatura({ contaId, nome, lida }) {
  const cartao = contaId ? e.contas.find((c) => c.id === contaId).nome : nome, dele = e.faturas.filter((f) => contaId && f.contaId === contaId), doMes = (v) => dele.find((f) => v && n.mesDe(f.vencimento) === n.mesDe(v));
  // Arquivo sem vencimento: se as compras já estão em uma fatura do app, é ela; senão, a seguinte à última.
  const onde = sugerir(lida.itens, e, contaId, null).map((x) => x.noutra).filter(Boolean), mesma = dele.find((f) => onde.filter((id) => id === f.id).length > lida.itens.length / 2), ultima = dele.map((f) => f.vencimento).sort().at(-1);
  const vencimento = lida.vencimento ?? mesma?.vencimento ?? (ultima ? n.somarMesesData(ultima, 1) : ''), atual = doMes(vencimento), regra = n.lerRegras(e.regras);
  const itens = sugerir(lida.itens, e, contaId, atual?.id ?? null).sort((a, b) => (a.dataCompra < b.dataCompra ? 1 : a.dataCompra > b.dataCompra ? -1 : 0)), lojas = itens.map((x) => n.loja(x, { n: x.parcela ?? 0, de: x.parcelas ?? 0 }));
  const outra = jaConectado(itens, e), porque = (x) => (x.pagamento ? 'pagamento de fatura, não é compra' : outra?.quais.has(x) ? `já está em ${outra.conta.nome}` : x.noutra ? `já está na fatura de ${mesLongo(dele.find((f) => f.id === x.noutra)?.vencimento ?? x.dataCompra)}` : x.futura ? 'parece ser da próxima fatura' : x.semData ? 'o dia não aparece no print: este é aproximado' : x.valor > 0 && 'estorno ou crédito');
  abrir(`Conferir fatura, ${cartao}`, html`<p class="suave pequeno">Li ${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}. Nada foi gravado ainda.${lida.formato === 'imagem' ? ` O texto veio de uma imagem: confira os valores.${lida.vencimento ? '' : ' O vencimento não aparece nela: confira a data.'} Se a fatura ainda está aberta, leia de novo quando ela fechar.` : !lida.vencimento && ' O arquivo não diz o vencimento: confira a data.'}</p>${outra && html`<p class="alerta pequeno">Parece a fatura de ${outra.conta.nome}, que já está conectado. ${outra.quais.size} destas compras já estão no app e, se você lançar de novo, contam em dobro. Para comparar, use Suporte.</p>`}
    <div class="par">${campoValor('total', 'Total da fatura', lida.total ? paraCampo(lida.total) : '')}<label>Vencimento<input id="d-vencimento" type="date" name="vencimento" value="${vencimento}"></label></div>
    <label class="marcar"><input type="checkbox" id="d-paga" name="paga" ${atual && atual.pago >= atual.total && html`checked`}> Já está paga</label>
    <div class="soma" id="d-soma" role="status"></div><label class="marcar" id="d-falta" hidden><input type="checkbox" name="diferenca" checked> <span></span></label>
    <ul class="lista">${itens.map((x, i) => linhaLida(i, { nome: x.descricao, marcado: !x.pagamento && !x.noutra && !x.futura && !outra?.quais.has(x), valor: -x.valor, opcoes: opcoesCategoria(x.categoria), rotulo: 'Categoria', sub: juntar(dataCurta(x.dataCompra), x.parcelas > 1 && `parcela ${x.parcela} de ${x.parcelas}`), porque: porque(x) }))}</ul>`, async (d, form) => {
    if (!n.dataValida(d.vencimento)) throw new Error('Confira o vencimento.');
    const total = exigirValor(d.total, 'o total da fatura'), linhas = marcadas(form, itens, true); if (!linhas.length) throw new Error('Marque pelo menos uma compra.');
    const tarde = depoisDoVencimento(linhas.map((l) => l.x), d.vencimento); if (tarde) throw new Error(`"${tarde.descricao}" é de ${dataCurta(tarde.dataCompra)}, depois do vencimento. Confira a data, ou desmarque a compra.`);
    const enviadas = linhas.map(({ x, v, escolha }) => ({ data: dataNaFatura(x, d.vencimento), dataCompra: x.dataCompra, descricao: x.descricao, valor: -v, parcela: x.parcela, parcelas: x.parcelas, auto: x.auto, categoriaId: escolha === (regra(x.descricao) ?? x.auto) ? null : escolha })), falta = total - somar(linhas);
    if (falta > 0 && d.diferenca) enviadas.push({ data: enviadas.map((x) => x.data).sort().at(-1), dataCompra: null, descricao: DIFERENCA, valor: -falta, auto: 'outros', categoriaId: e.transacoes.find((t) => t.faturaId === doMes(d.vencimento)?.id && t.descricao === DIFERENCA)?.categoriaUsuario ?? null });
    await enviar('POST', 'faturalida', { contaId, nome, vencimento: d.vencimento, total, paga: Boolean(d.paga), itens: enviadas }, `Fatura salva com ${enviadas.length} ${enviadas.length === 1 ? 'lançamento' : 'lançamentos'}`);
  }, { botao: 'Lançar na fatura', longo: true });
  const form = $('form', dialogo), DIFERENCA = 'Diferença da fatura', somar = (linhas) => n.soma(linhas.filter((l) => l.escolha !== 'pagamento-cartao'), (l) => l.v), mexidas = new Set(); let totalSeu = Boolean(lida.total), pagaSua = false, antes = atual?.id;
  const refazer = () => {
    const linhas = marcadas(form, itens), s = somar(linhas); if (!totalSeu) form.elements.total.value = s > 0 ? paraCampo(s) : '';
    const total = n.lerValor(form.elements.total.value), falta = total ? total - s : 0, troca = doMes(form.elements.vencimento.value), lidas = troca && quantasLidas(troca.id), semNome = linhas.filter((l) => l.escolha === 'outros').length;
    // Mudou o mês: "Já está paga" passa a mostrar como está a fatura daquele mês, se você não mexeu.
    if (troca?.id !== antes) { antes = troca?.id; if (!pagaSua) form.elements.paga.checked = Boolean(troca && troca.pago >= troca.total); }
    por($('#d-soma'), html`<p class="${falta < 0 && 'alerta'}">${linhas.length} de ${itens.length} marcados, somando <b>${dinheiro(s)}</b>${!total || !totalSeu ? '.' : falta === 0 ? ', igual ao total da fatura.' : falta < 0 ? `, ${dinheiro(-falta)} a mais que o total. Veja se algum não é desta fatura.` : `. Faltam ${dinheiro(falta)} para o total.`}</p>${semNome > 0 && html`<p class="suave">${semNome} sem categoria. Você pode escolher agora ou depois, no Extrato.</p>`}${lidas && html`<p class="suave">A fatura de ${mesLongo(troca.vencimento)} já tem ${lidas}. Eles serão trocados por estes, e os nomes e as notas que você deu continuam.</p>`}`);
    $('#d-falta').hidden = !(falta > 0 && totalSeu); $('#d-falta span').textContent = `Lançar também os ${dinheiro(Math.max(0, falta))} que faltam, sem categoria. Se for saldo de uma fatura anterior, desmarque: ele já foi contado.`;
  };
  form.addEventListener('input', (ev) => {
    if (ev.target.name === 'total') totalSeu = true; if (ev.target.name === 'paga') pagaSua = true;
    const m = ev.target.name?.match(/^c-(\d+)$/);
    // A categoria escolhida vale também para as outras compras da mesma loja, menos as que você já mudou.
    if (m) { mexidas.add(m[1]); lojas.forEach((l, i) => { if (l && l === lojas[m[1]] && !mexidas.has(String(i)) && itens[i].valor < 0 === itens[m[1]].valor < 0) form.elements[`c-${i}`].value = ev.target.value; }); }
    refazer();
  });
  refazer();
}

const pedirInvestimentos = () => abrir('Ler documento', html`<p class="suave pequeno">Para investimentos em bancos e corretoras que não conectam. Use o arquivo com a posição da carteira, em PDF, Excel ou CSV. O app reconhece cada investimento e a classe dele.</p>
    <p class="suave pequeno">Tem mais de uma corretora? A Área do Investidor da B3 junta todas em um arquivo só: abra Extratos, depois Posição, e baixe em Excel.</p>${camposDoArquivo(false)}${campoTexto('instituicao', 'Onde está (se o arquivo não disser)', '', 60)}${NADA_SAI}`, async (d) => {
  const lido = await lerInvestimentos(d.arquivo, { hoje, senha: d.senha });
  setTimeout(() => conferirInvestimentos(lido, d.instituicao.trim() || lido.instituicao));
}, { botao: 'Ler arquivo' });
function conferirInvestimentos(lido, onde) {
  const { itens, ausentes } = cotejar(lido.posicoes, e, onde), tudo = n.soma(itens, (p) => p.saldo), bruto = n.soma(itens, (p) => p.bruto), maior = Math.max(0, ...lido.totais);
  const porque = (p) => (p.conectada ? `já vem de ${p.conectada}, que está conectado` : p.repetida ? 'aparece duas vezes no arquivo' : p.emprestimo ? 'é empréstimo de ativos: veja se já não está na lista' : p.incerta && 'confira o valor: a linha tem mais de um');
  abrir('Conferir investimentos', html`<p class="suave pequeno">Achei ${itens.length} ${itens.length === 1 ? 'investimento' : 'investimentos'}${onde && `, em ${onde}`}. Nada foi gravado ainda.</p>
    <div class="soma" id="d-soma" role="status"></div>${lido.totais.includes(tudo) ? html`<p class="suave pequeno">Tudo o que foi lido soma ${dinheiro(tudo)}, igual a um total escrito no arquivo.</p>` : lido.totais.includes(bruto) ? html`<p class="suave pequeno">O valor bruto do que foi lido soma ${dinheiro(bruto)}, igual a um total escrito no arquivo. O app usa o valor líquido, que soma ${dinheiro(tudo)}.</p>` : maior > Math.max(tudo, bruto) && html`<p class="alerta pequeno">O arquivo traz um total de ${dinheiro(maior)}, e o que li soma ${dinheiro(tudo)}. Veja se falta algum.</p>`}
    ${lido.emDolar > 0 && html`<p class="suave pequeno">${lido.emDolar} em dólar ${lido.emDolar === 1 ? 'ficou' : 'ficaram'} de fora. Se quiser, adicione à mão pelo valor em reais.</p>`}
    <ul class="lista">${itens.map((p, i) => linhaLida(i, { nome: p.atual?.nome ?? p.nome, marcado: !p.conectada && !p.repetida && !p.emprestimo, valor: p.saldo, opcoes: opcoes(CLASSES_A_MAO, CLASSES_A_MAO.some(([id]) => id === p.atual?.subtipo) ? p.atual.subtipo : p.subtipo), rotulo: 'Classe', sub: juntar(p.atual ? `atualiza, era ${dinheiro(p.atual.saldo)}` : 'novo', p.instituicao, p.vencimento && `vence em ${dataCurta(p.vencimento)}`), porque: porque(p) }))}</ul>
    ${ausentes.length > 0 && html`<h3>Não vieram neste arquivo</h3><p class="suave pequeno">Estão no app, na mesma instituição. Se você vendeu ou resgatou, marque para excluir.</p><div>${ausentes.map((i, k) => html`<label class="marcar"><input type="checkbox" name="x-${k}"> <span>Excluir ${i.nome}, ${dinheiro(i.saldo)}</span></label>`)}</div>`}`, async (d, form) => {
    const linhas = marcadas(form, itens, true), sair = ausentes.filter((_, k) => d[`x-${k}`]).map((i) => i.id); if (!linhas.length && !sair.length) throw new Error('Marque pelo menos um investimento.');
    if (linhas.some((l) => l.v < 0)) throw new Error('O valor de um investimento não pode ser negativo.');
    await enviar('POST', 'posicoes', { excluir: sair, itens: linhas.map(({ x, v, escolha }) => ({ id: x.atual?.id, nome: x.atual?.nome ?? x.nome, subtipo: escolha, instituicao: x.atual?.instituicao ?? x.instituicao, saldo: v, aplicado: x.aplicado ?? x.atual?.aplicado ?? null, vencimento: x.vencimento ?? x.atual?.vencimento ?? null })) }, 'Investimentos atualizados');
  }, { botao: 'Salvar investimentos', longo: true });
  const form = $('form', dialogo), refazer = () => { const l = marcadas(form, itens), novas = l.filter((x) => !x.x.atual).length; por($('#d-soma'), html`<p>${l.length} de ${itens.length} marcados, somando <b>${dinheiro(n.soma(l, (x) => x.v))}</b>${l.length > 0 && `: ${juntar(novas > 0 && `${novas} ${novas === 1 ? 'novo' : 'novos'}`, l.length > novas && `${l.length - novas} ${l.length - novas === 1 ? 'atualizado' : 'atualizados'}`)}`}.</p>`); };
  form.addEventListener('input', refazer); refazer();
}

/* ---------- ações ---------- */
const acoes = {
  'todas-as-perguntas': () => { ui.todas = true; desenharRespostas(); },
  'fechar-comparacao': () => { ui.arquivo = null; desenhar(); }, 'rever-conferidos': () => enviar('DELETE', 'conferidos', {}, 'Conferência refeita').catch((x) => avisar(x.message)),
  'novo-lancamento': novoLancamento, 'nova-conta': () => novaConta(), 'novo-orcamento': () => editarOrcamento(), 'nova-meta': () => editarMeta(), 'nova-posicao': () => editarPosicao(), 'novo-bem': () => editarBem(), 'novo-cartao': novoCartao, 'ler-fatura': () => pedirFatura(), 'ler-investimentos': pedirInvestimentos,
  'nova-regra': () => abrir('Nova regra', html`${campoTexto('texto', 'Quando a descrição contiver', '', 80)}<label>Usar a categoria<select id="d-categoria" name="categoriaId">${opcoesCategoria('')}</select></label>`, (d) => enviar('POST', 'regras', { texto: d.texto.trim(), categoriaId: d.categoriaId }, 'Regra salva')),
  'nova-categoria': () => abrir('Nova categoria', html`${campoTexto('nome', 'Nome', '', 40)}<div class="escolha" role="radiogroup" aria-label="Tipo"><label>Despesa<input type="radio" name="tipo" value="despesa" checked></label><label>Receita<input type="radio" name="tipo" value="receita"></label></div>`, (d) => enviar('POST', 'categorias', { nome: d.nome.trim(), tipo: d.tipo }, 'Categoria criada')),
  'mostrar-mais': () => { ui.limite += 150; desenharExtrato(); },
  'limpar-filtros': () => { ui.filtro = { busca: '', conta: '', categoria: '', natureza: '', periodo: 'mes' }; desenhar(); },
  exportar: () => entregar(`abfi-${ui.filtro.periodo === 'mes' ? ui.mes : hoje}.csv`, n.paraCsv(filtrados(), hoje), 'text/csv'),
  async 'fazer-backup'() {
    try {
      const { nome, conteudo } = await chamar('GET', '/api/backup');
      if (await entregar(nome, conteudo, 'application/json')) await enviar('POST', 'backup-feito', {}, 'Backup feito');
    } catch (erro) { avisar(erro.message); }
  },
  restaurar: () => abrir('Restaurar backup', html`${e && html`<p>O que está no app agora será substituído pelo backup.</p>`}<label>Arquivo do backup<input id="d-arquivo" name="arquivo" type="file" accept=".json,application/json"></label><label>Senha do backup<input id="d-senha" name="senha" type="password" autocomplete="current-password"></label><p class="suave pequeno">É a senha que valia quando ele foi feito. Ela passa a ser a senha do app.</p>`, async (d) => {
    if (!d.arquivo?.size) throw new Error('Escolha o arquivo do backup.');
    await chamar('POST', '/api/restaurar', { arquivo: await d.arquivo.text(), senha: d.senha }); emEspera = null; await carregar(); avisar('Backup restaurado');
  }, { botao: 'Restaurar' }),
  'apagar-tudo': () => abrir(e ? 'Apagar tudo?' : 'Esqueceu a senha?', html`<p>${e ? '' : 'Não há como recuperar a senha, porque é ela que abre os seus dados. Se você tem um backup, cancele e restaure. '}Apagar remove deste aparelho os lançamentos, as metas, os limites e as conexões. Os bancos voltam ao conectar de novo; o que você digitou à mão, só com um backup.</p><label>Para confirmar, digite APAGAR<input id="d-confirma" name="confirma" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`, async (d) => {
    if (d.confirma.trim().toUpperCase() !== 'APAGAR') throw new Error('Digite APAGAR para confirmar.');
    await chamar('POST', '/api/apagar-tudo'); location.reload();
  }, { botao: 'Apagar tudo' }),
  async sincronizar(b) { b.disabled = true; b.textContent = 'Buscando…'; try { await enviar('POST', 'sincronizar', {}, 'Dados atualizados'); } catch (erro) { avisar(erro.message); desenhar(); } },
  'trocar-credenciais': () => confirmar('Remover as credenciais?', 'O app para de buscar dados novos. O que já foi trazido continua aqui. Para revogar o acesso de vez, use também a página Acesso via API do Passport.', 'Remover', () => enviar('DELETE', 'pluggy', {}, 'Credenciais removidas')),
  'trocar-senha': () => abrir('Trocar senha', html`<label>Senha atual<input id="d-atual" name="atual" type="password" autocomplete="current-password"></label><label>Senha nova<input id="d-nova" name="nova" type="password" autocomplete="new-password"></label><p class="suave pequeno">${aparelho ? 'Backups antigos continuam abrindo só com a senha antiga. Faça um novo depois de trocar.' : 'Os outros aparelhos vão precisar entrar de novo.'}</p>`, (d) => enviar('PUT', 'senha', d, 'Senha trocada')),
  'usar-navegador': comecar,
  sair: async () => { await chamar('POST', '/api/sair'); location.reload(); },
};
const envios = {
  async comparar(d) {
    const conta = e.contas.find((c) => c.id === d.contaId), documento = await lerDocumento(d.arquivo, { cartao: conta.tipo === 'CREDIT', hoje, senha: d.senha });
    ui.arquivo = { contaId: d.contaId, nome: d.arquivo.name, documento }; desenhar(); $('#comparacao').scrollIntoView({ block: 'start' });
  },
  credenciais: (d) => enviar('PUT', 'pluggy', { clientId: d.clientId.trim(), clientSecret: d.clientSecret.trim() }, 'Credenciais verificadas'),
  async conectar(d) {
    await enviar('POST', 'conexoes', { itemId: d.itemId.trim() }, 'Instituição conectada');
    const caso = n.conexoesRepetidas(e).find((c) => c.nova.id === d.itemId.trim().toLowerCase()); if (caso) juntarBancos(caso);
  },
};
const juntarBancos = ({ antiga, nova }) => confirmar(`${nova.instituicao} já estava conectado`, 'As duas conexões trazem a mesma conta, e os valores contam em dobro. Ao juntar, a mais nova fica com todo o histórico, os nomes, as categorias e as notas, e a antiga sai do app.', 'Juntar as duas', () => enviar('POST', 'juntar', { antiga: antiga.id, nova: nova.id }, 'Conexões juntadas'));
app.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.acao) acoes[d.acao](b);
  else if (d.mes) { ui.mes = n.somarMeses(ui.mes, Number(d.mes)); if (ui.filtro.periodo !== 'mes') ui.filtro.periodo = 'mes'; ui.limite = 150; desenhar(); $(`[data-mes="${d.mes}"]`)?.focus({ preventScroll: true }); }
  else if (d.lancamento) editarLancamento(d.lancamento);
  else if (d.conta) novaConta(e.contas.find((c) => c.id === d.conta));
  else if (d.orcamento) editarOrcamento(d.orcamento);
  else if (d.meta) editarMeta(e.metas.find((m) => m.id === d.meta));
  else if (d.posicao) editarPosicao(e.investimentos.find((i) => i.id === d.posicao));
  else if (d.bem) editarBem(e.bens.find((x) => x.id === d.bem));
  else if (d.cartao) editarCartao(e.contas.find((c) => c.id === d.cartao));
  else if (d.fatura) editarFatura(e.faturas.find((f) => f.id === d.fatura));
  else if (d.novaFatura) editarFatura(null, d.novaFatura);
  else if (d.lerFatura) pedirFatura(d.lerFatura);
  else if (d.compras) { ui.filtro = { busca: '', conta: d.compras, categoria: '', natureza: '', periodo: 'ano' }; location.hash = 'extrato'; }
  else if (d.abertos) { ui.abertos = d.abertos; desenhar(); }
  else if (d.certo) enviar('POST', 'conferidos', { chave: d.certo }, 'Marcado como certo').catch((x) => avisar(x.message));
  else if (d.paguei) confirmar('Dar esta fatura como paga?', 'Ela sai do aviso e do total a pagar. O app não achou o pagamento nas contas conectadas; se ele aparecer depois, nada conta em dobro.', 'Já paguei', () => enviar('POST', 'conferidos', { chave: `paga:${d.paguei}` }, 'Fatura marcada como paga'));
  else if (d.juntar) juntarBancos(n.conexoesRepetidas(e).find((c) => c.antiga.id === d.juntar));
  else if (d.corrigir) corrigir(d.corrigir, b);
  else if (d.tirar) confirmar('Remover?', d.tirar.startsWith('categorias') ? 'Os lançamentos voltam para a categoria automática. Regras e limites desta categoria também saem.' : 'Os lançamentos voltam para a categoria automática.', 'Remover', () => enviar('DELETE', d.tirar, {}, 'Removido'));
  else if (d.desconectar) confirmar('Remover esta instituição?', 'Contas, extrato, cartões e investimentos dela saem do app, com as suas edições. Um banco conectado de novo só traz os últimos 12 meses.\n\nSe a ideia é trocar a conexão, conecte a nova antes: o app oferece juntar as duas, sem perder nada.\n\nA autorização no Passport continua até você revogar por lá.', 'Remover', () => enviar('DELETE', `conexoes/${d.desconectar}`, {}, 'Instituição removida'));
});
app.addEventListener('submit', async (ev) => {
  const f = envios[ev.target.dataset.envio]; if (!f) return; ev.preventDefault();
  const form = ev.target, b = $('button', form), rotulo = b.textContent, erro = $('.erro', form); erro.textContent = ''; b.disabled = true; b.textContent = 'Um momento…'; form.dataset.ocupado = 'sim';
  try { await f(Object.fromEntries(new FormData(form))); } catch (x) { erro.textContent = x.message; b.disabled = false; b.textContent = rotulo; delete form.dataset.ocupado; }
});
async function corrigir(chave, b) {
  const c = conferir(e, hoje).flatMap((g) => g.casos).find((x) => x.chave === chave); if (!c) return;
  b.disabled = true;
  try { for (const l of c.itens) await chamar('PATCH', `/api/lancamentos/${l.id}`, { contaId: l.contaId, data: l.data, valor: l.valor, descricao: l.titulo, nota: l.nota ?? '', ignorada: Boolean(l.ignorada), categoriaId: c.corrigir.categoriaId }); await carregar(); avisar('Corrigido'); } catch (x) { avisar(x.message); b.disabled = false; }
}
app.addEventListener('input', (ev) => { if (ev.target.id === 's-duvida') { ui.duvida = ev.target.value; return desenharRespostas(); } const m = ev.target.id?.match(/^f-(\w+)$/); if (m) { ui.filtro[m[1]] = ev.target.value; ui.limite = 150; desenharExtrato(); } });
dialogo.addEventListener('click', (ev) => { if (ev.target.closest('[data-fechar]')) dialogo.close(); });
// O evento chega depois de fechar; se outro diálogo já abriu no lugar, não mexe nele.
dialogo.addEventListener('close', () => { if (!dialogo.open) dialogo.replaceChildren(); });

let sumir;
function avisar(texto) { const r = $('#recado'); r.textContent = texto; clearTimeout(sumir); sumir = setTimeout(() => { r.textContent = ''; }, 3500); }

/* ---------- partida ---------- */
/** Formulários da tela com algo digitado ou escolhido. Redesenhar não pode apagar o que ainda não foi enviado. */
const rascunhos = () => [...app.querySelectorAll('form[data-envio]:not([data-ocupado])')].filter((f) => [...f.querySelectorAll('input')].some((x) => (x.type === 'file' ? x.files.length : x.value)));
let guardados = [];
function desenhar() {
  const antes = n.mesDe(hoje); hoje = n.dataLocal();
  if (ui.mes === antes) ui.mes = n.mesDe(hoje); // o mês virou com o app aberto
  const t = telas[rota](), abertos = [...guardados, ...rascunhos()]; guardados = [];
  por(app, html`<div id="casca"><nav id="menu" aria-label="Principal"><p class="marca">${MARCA}</p>${MENU.map(([id, nome, d], i) => html`<a href="#${id}" class="${i === MENU.length - 1 ? 'rodape' : ''}" ${id === rota ? html`aria-current="page"` : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${nome}</a>`)}</nav><main>${demo && html`<p class="demo">Demonstração com dados fictícios. O que você mudar some ao recarregar.</p>`}${t.corpo}</main></div>`);
  for (const f of abertos) $(`form[data-envio="${f.dataset.envio}"]`, app)?.replaceWith(f);
  t.depois?.();
}
async function carregar() { e = n.preparar(await chamar('GET', '/api/estado')); desenhar(); }
function telaDeAcesso(nova, bloqueado = false) {
  por(app, html`<div id="acesso" class="campo"><div><p class="marca">${MARCA}</p><p class="suave">${nova ? 'Crie a senha que protege seus dados neste aparelho. Guarde-a: não há como recuperá-la.' : bloqueado ? 'O app se bloqueou depois de 5 minutos em segundo plano. Entre de novo para continuar de onde parou.' : 'Entre para ver suas finanças.'}</p>
    <form><label>Senha<input id="senha" name="senha" type="password" required autocomplete="${nova ? 'new-password' : 'current-password'}"></label>${nova && html`<label>Repita a senha<input id="senha2" name="repetida" type="password" required autocomplete="new-password"></label>`}<p class="erro" role="alert"></p><button class="botao cheio">${nova ? 'Criar senha' : 'Entrar'}</button></form>
    ${aparelho && html`<p class="saidas"><button class="elo" data-acao="restaurar">Restaurar um backup</button>${!nova && html`<button class="elo" data-acao="apagar-tudo">Esqueci a senha</button>`}</p>`}</div></div>`);
  $('#senha').focus();
  $('form', app).addEventListener('submit', async (ev) => {
    ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target)), erro = $('.erro', ev.target), b = $('button', ev.target); erro.textContent = '';
    if (nova && d.senha !== d.repetida) { erro.textContent = 'As duas senhas estão diferentes.'; return; }
    b.disabled = true;
    try { await chamar('POST', nova ? '/api/primeiro-acesso' : '/api/entrar', { senha: d.senha }); await carregar(); retomar(); buscarNovidades(); } catch (x) { erro.textContent = x.message; b.disabled = false; }
  });
}
// No iPhone, o Safari e o app da Tela de Início guardam dados separados: criar a senha no Safari deixaria tudo no lugar errado.
const noIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function telaDeInstalacao() {
  por(app, html`<div id="acesso" class="campo"><div><p class="marca">${MARCA}</p><p class="suave">Instale o app no seu iPhone em três passos.</p>
    <ol class="passos"><li><div><h3>Toque em Compartilhar</h3><p>É o quadrado com a seta para cima. Se não aparecer, toque antes no botão com três pontos.</p></div></li>
      <li><div><h3>Escolha Adicionar à Tela de Início</h3><p>Role a lista se precisar. Deixe ligada a opção de abrir como app, se ela aparecer.</p></div></li>
      <li><div><h3>Abra o AbFi pelo ícone</h3><p>Crie sua senha lá, e não aqui no navegador.</p></div></li></ol>
    <p class="saidas"><a class="elo" href="?demo">Ver com dados fictícios</a><button class="elo" data-acao="usar-navegador">Usar no navegador mesmo assim</button></p></div></div>`);
}
function lerRota() { const r = location.hash.slice(1); rota = Object.hasOwn(telas, r) ? r : 'resumo'; }
addEventListener('hashchange', () => { if (!e) return; lerRota(); ui.limite = 150; dialogo.close(); desenhar(); scrollTo(0, 0); });
/* No iPhone, o app se bloqueia depois de um tempo em segundo plano. O que estava sendo preenchido volta depois da senha. */
const FORA = 5 * 60_000; let saiuEm = 0, emEspera = null;
async function bloquear() {
  guardados = rascunhos(); emEspera = dialogo.open ? [...dialogo.childNodes] : null;
  e = null; dialogo.close(); por(app, html`<p class="abrindo">Bloqueando…</p>`);
  await chamar('POST', '/api/sair'); telaDeAcesso(false, true);
}
function retomar() { if (emEspera) { dialogo.replaceChildren(...emEspera); dialogo.showModal(); } emEspera = null; }
// Ao voltar para o app, busca o que mudou, sem interromper quem está no meio de um formulário.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { saiuEm = Date.now(); return; }
  const fora = saiuEm ? Date.now() - saiuEm : 0; saiuEm = 0;
  if (!e || demo) return;
  if (aparelho && fora >= FORA) return bloquear();
  if (livre()) carregar().then(buscarNovidades, (x) => { if (x.status === 401) location.reload(); });
});
const livre = () => !dialogo.open && !$('form[data-ocupado]', app) && !/INPUT|SELECT/.test(document.activeElement?.tagName);
async function buscarNovidades() { if ((await atualizarSePreciso().catch(() => false)) && livre()) { await carregar(); avisar('Dados atualizados'); } }
async function comecar() {
  const s = await chamar('GET', '/api/sessao');
  if (s.dentro) await carregar(); else telaDeAcesso(!s.temSenha);
}
try {
  lerRota();
  if (!CSS.supports('color', 'light-dark(#fff, #000)')) throw new Error('Este app precisa de um navegador mais novo. No iPhone, atualize para o iOS 17.5 ou mais recente.');
  if (aparelho && noIphone && !instalado) telaDeInstalacao(); else await comecar();
} catch (x) { por(app, html`<p class="abrindo alerta">${x.message}</p>`); }
if (!demo && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
