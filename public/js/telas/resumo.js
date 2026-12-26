// Resumo: patrimônio, avisos, o mês, os gastos por categoria, as contas e os bens.
import { fixasParaAvisar, preverFimDoMes } from '../fixas.js';
import { barras, linha } from '../graficos.js';
import {
  avisos,
  despesasPorCategoria,
  diasEntre,
  lerValor,
  liquido,
  mediaPorCategoria,
  mesDe,
  patrimonio,
  resumoDoMes,
  serieMensal,
  soma,
  TIPOS_DE_BEM,
} from '../nucleo.js';
import { conferir } from '../suporte.js';
import { $, dataCurta, dinheiro, html, juntar, mesLongo, nomeDoMes, paraCampo, plural, porcento } from '../tela.js';
import {
  abrir,
  campoEscolha,
  campoTexto,
  campoValor,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
  valorOpcional,
} from './dialogo.js';
import { dados, hoje, ui } from './estado.js';
import { barra, cabecalho, grande, linhaLancamento, navMes, outrasMoedas, previsao, ressalva, trio } from './pecas.js';

const CATEGORIAS_A_VISTA = 9;

export function tela() {
  const mes = resumoDoMes(dados.lancamentos, ui.mes, hoje),
    serie = serieMensal(dados.lancamentos, ui.mes, 6, hoje);
  const historico = dados.historico.map((h) => ({
    data: h.data,
    valor: h.contas + h.investimentos + h.bens - h.cartoes,
  }));
  return {
    corpo: html`${cabecalho('Resumo', html`<button class="botao cheio" data-acao="novo-lancamento">Novo lançamento</button>`)}
      ${secaoPatrimonio(historico)}
      ${secaoAvisos()}
      <section class="faixa duas">${colunaMes(mes, serie)}${colunaCategorias()}</section>
      <section class="faixa duas">${colunaContas()}${colunaUltimos()}</section>`,
    depois() {
      if (historico.length > 1) linha($('#g-patrimonio'), historico, 'Patrimônio');
      barras($('#g-meses'), serie);
    },
  };
}

function secaoPatrimonio(historico) {
  const p = patrimonio(dados.contas, dados.investimentos, dados.bens);
  return html`<section class="faixa campo heroi">
    <div>
      <h2>Patrimônio</h2>
      ${grande(p.total)}
      ${historico.length > 1 ? html`<div class="grafico" id="g-patrimonio"></div>` : html`<p class="suave">A linha de evolução aparece a partir do segundo dia de uso.</p>`}
    </div>
    <div>
      <dl class="pilha">
        <div><dt>Contas</dt><dd>${dinheiro(p.contas)}</dd></div>
        <div><dt>Investimentos</dt><dd>${dinheiro(p.investimentos)}</dd></div>
        <div><dt>Bens</dt><dd>${dinheiro(p.bens)}</dd></div>
        <div><dt>Cartões a pagar</dt><dd>${dinheiro(-p.cartoes)}</dd></div>
      </dl>
      ${p.foraDaSoma > 0 && html`<p class="suave pequeno mt-12">${p.foraDaSoma} em outra moeda, fora da soma.</p>`}
    </div>
  </section>`;
}

function secaoAvisos() {
  const lista = avisos(dados, hoje, dinheiro, dataCurta),
    emDobro = conferir(dados, hoje).filter((g) => ['fatura', 'repetido', 'manual'].includes(g.tipo)),
    casos = soma(emDobro, (g) => g.casos.length);
  lista.push(...avisosDeFixas());
  if (casos)
    lista.push({
      critico: false,
      texto: `${plural(casos, 'possível cobrança em dobro', 'possíveis cobranças em dobro')} para conferir`,
      rota: 'suporte',
    });
  return (
    lista.length > 0 &&
    html`<section class="faixa">
    <h2 class="topo">Atenção</h2>
    <ul class="avisos">
      ${lista.map((a) => html`<li class="${a.critico && 'alerta'}"><a href="#${a.rota}">${a.texto}</a></li>`)}
    </ul>
  </section>`
  );
}

function avisosDeFixas() {
  const quando = (d) => ({ 0: 'hoje', 1: 'amanhã' })[diasEntre(hoje, d)] ?? `em ${diasEntre(hoje, d)} dias`;
  return fixasParaAvisar(dados, hoje).map(({ fixa, valor, vencimento, situacao }) => ({
    critico: true,
    texto:
      situacao === 'atrasada'
        ? `${fixa.nome} venceu em ${dataCurta(vencimento)}, e ainda não achei o pagamento`
        : `${fixa.nome}, de ${dinheiro(-valor)}, vence ${quando(vencimento)}`,
    rota: 'planejamento',
  }));
}

const colunaMes = (mes, serie) =>
  html`<div>
    <div class="topo"><h2>Mês a mês</h2>${navMes()}</div>
    ${trio(mes)}
    ${previsao(mes.previsto)}
    ${outrasMoedas(dados.lancamentos.filter((l) => mesDe(l.data) === ui.mes && l.data <= hoje))}
    ${ressalva(mes, nomeDoMes(ui.mes))}
    <div class="grafico" id="g-meses"></div>
    <p class="legenda"><span class="l-entrou">Entrou</span><span>Saiu</span></p>
    <details>
      <summary>Ver em tabela</summary>
      <div class="rolar"><table>
        <thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Resultado</th><th>Compras no cartão</th><th>Pelo que gastou</th></tr></thead>
        <tbody>${serie.map(
          (s) =>
            html`<tr><td>${mesLongo(s.mes)}</td><td>${dinheiro(s.entrou)}</td><td>${dinheiro(s.saiu)}</td><td>${dinheiro(s.resultado)}</td><td>${dinheiro(s.cartao)}</td><td>${dinheiro(s.porCompra)}</td></tr>`,
        )}</tbody>
      </table></div>
    </details>
  </div>`;

function colunaCategorias() {
  const categorias = despesasPorCategoria(dados.lancamentos, ui.mes, hoje),
    total = (lista) => soma(lista, (c) => c.total),
    gasto = total(categorias),
    maior = Math.max(1, ...categorias.map((c) => c.total)),
    media = mediaPorCategoria(dados.lancamentos, ui.mes, hoje),
    demais = categorias.slice(CATEGORIAS_A_VISTA);
  const linhaCategoria = (c) =>
    html`<li>
      <div class="rotulo"><span>${c.categoria.nome}</span><span>${dinheiro(c.total)}<em>${gasto > 0 && c.total > 0 && porcento(c.total / gasto)}</em></span></div>
      ${barra(c.total / maior)}
      ${media && html`<p class="suave pequeno perto-da-media">${pelaMedia(c.total, media.de(c.categoria.id))}</p>`}
    </li>`;
  const lista = () =>
    html`<p class="suave pequeno sob-titulo">${dinheiro(gasto)} em gastos, no dia de cada compra, inclusive no cartão. Por isso pode ser diferente do "Saiu".${media && ` A média é a dos ${media.meses} meses anteriores${media.ateDia ? `, até o dia ${media.ateDia} de cada um` : ''}.`}</p>
      <ul class="rank">${categorias.slice(0, CATEGORIAS_A_VISTA).map(linhaCategoria)}</ul>
      ${
        demais.length > 0 &&
        html`<details>
        <summary>Mais ${plural(demais.length, 'categoria', 'categorias')}, ${dinheiro(total(demais))}</summary>
        <ul class="rank">${demais.map(linhaCategoria)}</ul>
      </details>`
      }`;
  return html`<div>
    <div class="topo"><h2>Para onde foi em ${nomeDoMes(ui.mes)}</h2></div>
    ${categorias.length ? lista() : html`<p class="vazio">Nenhuma despesa em ${mesLongo(ui.mes)}.</p>`}
  </div>`;
}

/** O gasto da categoria diante do costume. Diferença pequena não é notícia. */
function pelaMedia(total, media) {
  const diferenca = total - media;
  if (!media) return 'sem gasto nos meses anteriores';
  if (Math.abs(diferenca) < Math.max(1000, Math.abs(media) * 0.1)) return 'na média';
  return `${dinheiro(Math.abs(diferenca))} ${diferenca > 0 ? 'acima' : 'abaixo'} da média`;
}

function colunaContas() {
  const contas = dados.contas.filter((c) => c.ativa && c.tipo === 'BANK');
  return html`<div>
    <div class="topo"><h2>Contas</h2><button class="elo" data-acao="nova-conta">Adicionar conta manual</button></div>
    ${contas.length ? html`<ul class="lista">${contas.map(linhaConta)}</ul>` : html`<p class="vazio">Nenhuma conta ainda.</p>`}
    ${dados.fixas.length > 0 && fraseDaPrevisao()}
    <div class="topo bens"><h2>Bens</h2><button class="elo" data-acao="novo-bem">Adicionar bem</button></div>
    ${dados.bens.length ? html`<ul class="lista">${dados.bens.map(linhaBem)}</ul>` : html`<p class="vazio">Imóveis, veículos e o que mais fizer parte do seu patrimônio.</p>`}
  </div>`;
}
function fraseDaPrevisao() {
  const { fim, sobra } = preverFimDoMes(dados, hoje);
  return html`<p class="suave pequeno mt-12">No fim de ${nomeDoMes(fim)}, deve sobrar <b class="${sobra < 0 && 'alerta'}">${dinheiro(sobra)}</b>, sem contar os gastos do dia a dia. <a class="na-frase" href="#planejamento">Ver a conta</a></p>`;
}
function linhaConta(c) {
  const detalhe = juntar(
    c.instituicao ?? 'Manual',
    c.final && `final ${c.final}`,
    c.aplicacaoAutomatica > 0 && `mais ${dinheiro(c.aplicacaoAutomatica)} em aplicação automática, fora da soma`,
  );
  const conteudo = html`<span class="nome">${c.nome}</span>
    <span class="valor ${c.saldo < 0 && 'alerta'}">${dinheiro(c.saldo, c.moeda)}</span>
    <span class="sub">${detalhe}</span>`;
  return html`<li>${c.origem === 'manual' ? html`<button class="item" data-conta="${c.id}">${conteudo}</button>` : html`<div class="item">${conteudo}</div>`}</li>`;
}
function linhaBem(bem) {
  const valor = liquido(bem),
    detalhe = juntar(
      TIPOS_DE_BEM[bem.tipo],
      bem.divida > 0 && `vale ${dinheiro(bem.valor)}, falta pagar ${dinheiro(bem.divida)}`,
      `valor de ${dataCurta(bem.avaliadoEm)}`,
    );
  return html`<li><button class="item" data-bem="${bem.id}">
    <span class="nome">${bem.nome}</span>
    <span class="valor ${valor < 0 && 'alerta'}">${dinheiro(valor)}</span>
    <span class="sub inteira">${detalhe}</span>
  </button></li>`;
}

function colunaUltimos() {
  const ultimos = dados.lancamentos.filter((l) => l.data <= hoje).slice(0, 7);
  return html`<div>
    <div class="topo"><h2>Últimos lançamentos</h2><a class="elo" href="#extrato">Ver extrato</a></div>
    ${
      dados.lancamentos.length
        ? html`<ul class="lista">${ultimos.map((l) => linhaLancamento(l, true))}</ul>`
        : html`<div class="vazio">Conecte um banco para trazer o extrato, ou registre o primeiro lançamento à mão.<br><a class="botao" href="#conexoes">Conectar banco</a></div>`
    }
  </div>`;
}

/* ---------- formulários ---------- */
export function editarConta(c) {
  const campos = html`${campoTexto('nome', 'Nome', c?.nome, 60)}
    ${campoValor('saldo', 'Saldo inicial', c && paraCampo(c.saldoInicial))}
    <p class="suave pequeno">Para dinheiro em espécie ou contas fora do Open Finance. O saldo de hoje é o inicial mais os lançamentos.</p>`;
  const salvar = (d) => {
    const saldoInicial = d.saldo.trim() ? lerValor(d.saldo) : 0;
    if (saldoInicial == null) throw new Error('Confira o saldo inicial. Exemplo: 1.234,56');
    return enviar(c ? 'PATCH' : 'POST', c ? `contas/${c.id}` : 'contas', { nome: d.nome, saldoInicial }, 'Conta salva');
  };
  abrir(c ? 'Editar conta' : 'Nova conta manual', campos, salvar, {
    excluir:
      c &&
      excluir(`Excluir ${c.nome}?`, `Os lançamentos desta conta também serão excluídos. ${SEM_VOLTA}`, () =>
        enviar('DELETE', `contas/${c.id}`, {}, 'Conta excluída'),
      ),
  });
}
function editarBem(bem) {
  const campos = html`${campoEscolha('tipo', 'Tipo', Object.entries(TIPOS_DE_BEM), bem?.tipo ?? 'IMOVEL')}
    ${campoTexto('nome', 'Nome', bem?.nome)}
    <div class="par">
      ${campoValor('valor', 'Valor hoje', bem && paraCampo(bem.valor))}
      ${campoValor('divida', 'Falta pagar (opcional)', bem?.divida ? paraCampo(bem.divida) : '')}
    </div>
    <p class="suave pequeno">Se for financiado, informe quanto falta pagar: só a diferença entra no patrimônio. O valor não se atualiza sozinho, então volte aqui quando ele mudar.</p>`;
  const salvar = (d) => {
    const corpo = {
      tipo: d.tipo,
      nome: d.nome,
      valor: exigirValor(d.valor, 'o valor de hoje'),
      divida: valorOpcional(d.divida, 'quanto falta pagar') ?? 0,
    };
    return enviar(bem ? 'PATCH' : 'POST', bem ? `bens/${bem.id}` : 'bens', corpo, 'Bem salvo');
  };
  abrir(bem ? 'Atualizar bem' : 'Adicionar bem', campos, salvar, {
    excluir:
      bem && excluir(`Excluir ${bem.nome}?`, SEM_VOLTA, () => enviar('DELETE', `bens/${bem.id}`, {}, 'Bem excluído')),
  });
}

export const acoes = { 'nova-conta': () => editarConta(), 'novo-bem': () => editarBem() };
export const toques = {
  conta: (id) => editarConta(dados.contas.find((c) => c.id === id)),
  bem: (id) => editarBem(dados.bens.find((x) => x.id === id)),
};
