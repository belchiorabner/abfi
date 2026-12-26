// Extrato: lançamentos por dia, filtros, planilha e os formulários de lançamento.
import { chamar, demo, entregar } from '../armazem.js';
import {
  dataValida,
  gerarSerie,
  lerValor,
  mesDe,
  normalizar,
  paraCsv,
  resumir,
  resumirCompras,
  semParcela,
  soma,
  somarMeses,
} from '../nucleo.js';
import { explicar } from '../suporte.js';
import {
  $,
  comSinal,
  dataCurta,
  diaSemana,
  dinheiro,
  html,
  inicial,
  juntar,
  naTela,
  nomeDoMes,
  paraCampo,
  plural,
  por,
} from '../tela.js';
import {
  abrir,
  campoData,
  campoEscolha,
  campoLista,
  campoMarcar,
  campoTexto,
  campoValor,
  confirmar,
  dialogo,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
} from './dialogo.js';
import { dados, desenhar, hoje, POR_VEZ, semFiltro, ui } from './estado.js';
import { pedirExtrato } from './leitura-extrato.js';
import {
  cabecalho,
  linhaLancamento,
  navMes,
  opcoes,
  opcoesCategoria,
  outrasMoedas,
  previsao,
  ressalva,
  trio,
} from './pecas.js';
import { editarConta } from './resumo.js';

const PERIODOS = [
  ['mes', 'Mês escolhido'],
  ['ano', 'Últimos 12 meses'],
  ['tudo', 'Tudo'],
];
const NATUREZAS = [
  ['', 'Todos'],
  ['conta', 'Entrou e saiu da conta'],
  ['cartao', 'Compras no cartão'],
  ['despesa', 'Gastos'],
  ['receita', 'Receitas'],
  ['neutro', 'Fora das somas'],
];

export function tela() {
  const f = ui.filtro;
  // Cartão cadastrado à mão só aparece no filtro depois que tem compras, lidas da fatura.
  const contas = dados.contas.filter(
    (c) => !(c.origem === 'manual' && c.tipo === 'CREDIT') || dados.transacoes.some((t) => t.contaId === c.id),
  );
  return {
    corpo: html`${cabecalho(
      'Extrato',
      navMes(),
      html`<div class="dois">
        <button class="botao" data-acao="ler-extrato">Ler extrato</button>
        <button class="botao cheio" data-acao="novo-lancamento">Novo lançamento</button>
      </div>`,
    )}
      <section class="faixa"><div class="filtros">
        <label>Buscar<input id="f-busca" type="search" value="${f.busca}" placeholder="Descrição, nota ou valor"></label>
        <label>Período<select id="f-periodo">${opcoes(PERIODOS, f.periodo)}</select></label>
        <label>Conta<select id="f-conta">${opcoes([['', 'Todas'], ...contas.map((c) => [c.id, juntar(c.nome, c.final)])], f.conta)}</select></label>
        <label>Categoria<select id="f-categoria"><option value="">Todas</option>${opcoesCategoria(f.categoria)}</select></label>
        <label>Tipo<select id="f-natureza">${opcoes(NATUREZAS, f.natureza)}</select></label>
      </div></section>
      <section class="faixa" id="extrato"></section>`,
    depois: desenharLista,
  };
}
export function aoDigitar(campo) {
  const [, qual] = campo.id.match(/^f-(\w+)$/) ?? [];
  if (!qual) return;
  ui.filtro[qual] = campo.value;
  ui.limite = POR_VEZ;
  desenharLista();
}

/* ---------- filtros ---------- */
const DO_TIPO = {
  conta: (l) => l.naConta,
  cartao: (l) => l.compraNoCartao,
  neutro: (l) => !l.naConta && !l.contabiliza,
  despesa: (l) => l.natureza === 'despesa',
  receita: (l) => l.natureza === 'receita',
};
function filtrados() {
  const f = ui.filtro,
    busca = normalizar(f.busca),
    valor = lerValor(f.busca),
    esteMes = mesDe(hoje),
    desde = somarMeses(esteMes, -11);
  const noPeriodo = {
    mes: (mes) => mes === ui.mes,
    ano: (mes) => mes >= desde && mes <= esteMes,
    tudo: () => true,
  }[f.periodo];
  const achou = (l) =>
    normalizar(`${l.titulo} ${l.descricao} ${l.nota ?? ''}`).includes(busca) ||
    (valor != null && Math.abs(l.valor) === Math.abs(valor));
  return dados.lancamentos.filter(
    (l) =>
      noPeriodo(mesDe(l.data)) &&
      (!f.conta || l.contaId === f.conta) &&
      (!f.categoria || l.categoria.id === f.categoria) &&
      (!f.natureza || DO_TIPO[f.natureza](l)) &&
      (!busca || achou(l)),
  );
}
/** Quem filtra por cartão, categoria ou nome quer saber quanto gastou ali: a soma passa a ser a das compras. */
function somaCompras(lista) {
  const f = ui.filtro;
  if (!lista.some((l) => l.contabiliza)) return false;
  if (f.busca || f.categoria || ['cartao', 'despesa', 'receita'].includes(f.natureza)) return true;
  return dados.contas.some((c) => c.id === f.conta && c.tipo === 'CREDIT');
}

/* ---------- lista ---------- */
const desenharLista = naTela(() => {
  const lista = filtrados();
  por(
    $('#extrato'),
    lista.length
      ? comLancamentos(lista)
      : html`<div class="vazio">Nada encontrado com esses filtros.<br><button class="botao" data-acao="limpar-filtros">Limpar filtros</button></div>`,
  );
});
function comLancamentos(lista) {
  const compras = somaCompras(lista),
    faltam = lista.length - ui.limite,
    dias = new Map();
  for (const l of lista.slice(0, ui.limite)) dias.set(l.data, [...(dias.get(l.data) ?? []), l]);
  return html`${compras ? totaisDasCompras(lista) : totaisDaConta(lista)}
    <div class="topo sem-margem">
      <span class="suave pequeno">${plural(lista.length, 'lançamento', 'lançamentos')}</span>
      ${!demo && html`<button class="elo" data-acao="exportar">Baixar planilha (CSV)</button>`}
    </div>
    ${[...dias].map(
      ([dia, doDia]) =>
        html`<h2 class="dia"><span>${inicial(diaSemana(dia))}${dia.slice(0, 4) !== hoje.slice(0, 4) && ` de ${dia.slice(0, 4)}`}</span><span>${faltam <= 0 && totalDoDia(doDia, compras)}</span></h2>
          <ul class="lista ${compras && 'pela-compra'}">${doDia.map((l) => linhaLancamento(l))}</ul>`,
    )}
    ${faltam > 0 && html`<p class="mt-20"><button class="botao" data-acao="mostrar-mais">Mostrar mais ${Math.min(POR_VEZ, faltam)}</button></p>`}`;
}
const ateHoje = (lista) => lista.filter((l) => l.data <= hoje),
  depoisDeHoje = (lista) => lista.filter((l) => l.data > hoje);
const totaisDasCompras = (lista) =>
  html`${trio(resumirCompras(ateHoje(lista)), 'Diferença', 'Receitas', 'Gastos')}
    <p class="suave pequeno abaixo">Soma dos lançamentos filtrados, no dia de cada compra, inclusive no cartão.</p>
    ${previsao(resumirCompras(depoisDeHoje(lista)), ['a receber', 'em gastos'])}
    ${outrasMoedas(ateHoje(lista))}`;
function totaisDaConta(lista) {
  const f = ui.filtro,
    inteiro = !f.busca && !f.conta && !f.categoria && !f.natureza,
    ate = resumir(ateHoje(lista));
  return html`${trio(ate)}
    ${previsao(resumir(depoisDeHoje(lista)))}
    ${outrasMoedas(ateHoje(lista))}
    ${inteiro && ressalva(ate, f.periodo === 'mes' && nomeDoMes(ui.mes))}`;
}
function totalDoDia(lista, compras) {
  const total = (campo) =>
    soma(
      lista.filter((l) => l[campo]),
      (l) => l.valor,
    );
  if (compras) return comSinal(total('contabiliza'));
  const conta = total('naConta'),
    cartao = total('compraNoCartao');
  return html`${(conta !== 0 || !cartao) && comSinal(conta)}${cartao !== 0 && html`<small>${comSinal(cartao)} no cartão</small>`}`;
}

/* ---------- formulários ---------- */
const campoDirecao = (sinal) =>
  campoEscolha(
    'sinal',
    'Direção',
    [
      ['-1', 'Saída'],
      ['1', 'Entrada'],
    ],
    sinal,
  );
const MODOS = [
  ['nao', 'Não repetir'],
  ['repetir', 'Todo mês, mesmo valor'],
  ['parcelar', 'Dividir em parcelas'],
];
function novoLancamento() {
  const contas = dados.contas.filter((c) => c.origem === 'manual' && c.tipo === 'BANK');
  if (!contas.length) return editarConta();
  const campos = html`${campoDirecao('-1')}
    ${campoValor('valor', 'Valor')}
    ${campoTexto('descricao', 'Descrição')}
    <div class="par">
      ${campoData('data', 'Data', hoje)}
      ${campoLista('conta', 'contaId', 'Conta', opcoes(contas.map((c) => [c.id, c.nome])))}
    </div>
    ${campoLista('categoria', 'categoriaId', 'Categoria', opcoesCategoria('outros'))}
    <div class="par">
      ${campoLista('modo', 'modo', 'Repetição', opcoes(MODOS))}
      <label>Quantos meses<input id="d-vezes" name="vezes" type="number" min="2" max="60" value="2" inputmode="numeric" disabled></label>
    </div>
    <p class="suave pequeno">Só para contas manuais. O extrato dos bancos conectados chega sozinho.</p>`;
  abrir('Novo lançamento', campos, async (d) => {
    const vezes = d.modo === 'nao' ? 1 : Number(d.vezes);
    if (d.modo !== 'nao' && !(Number.isInteger(vezes) && vezes >= 2 && vezes <= 60))
      throw new Error('Escolha entre 2 e 60 meses.');
    if (!dataValida(d.data)) throw new Error('Confira a data.');
    const primeiro = {
      contaId: d.contaId,
      categoriaId: d.categoriaId,
      descricao: d.descricao.trim(),
      data: d.data,
      valor: exigirValor(d.valor, 'o valor') * Number(d.sinal),
    };
    const recado = vezes > 1 ? `${vezes} lançamentos salvos` : 'Lançamento salvo';
    await enviar('POST', 'lancamentos', { itens: gerarSerie(primeiro, d.modo, vezes) }, recado);
  });
  $('#d-modo').addEventListener('change', (ev) => {
    $('#d-vezes').disabled = ev.target.value === 'nao';
  });
}

function editarLancamento(id) {
  const l = dados.lancamentos.find((x) => x.id === id),
    manual = l.origem === 'manual',
    lido = l.origem === 'arquivo',
    temProximos = manual && l.serie && dados.lancamentos.some((x) => x.serie === l.serie && x.data > l.data);
  const original = l.descricaoUsuario && `${l.faturaId ? 'na fatura' : 'no banco'}: ${l.descricao}`,
    leitura = lido && l.serie ? dados.transacoes.filter((t) => t.serie === l.serie).length : 0;
  const campos = html`${
    manual
      ? html`${campoDirecao(l.valor < 0 ? '-1' : '1')}
          ${campoValor('valor', 'Valor', paraCampo(Math.abs(l.valor)))}
          ${campoData('data', 'Data', l.data)}`
      : html`<p class="suave">${juntar(dataCurta(l.data), l.conta?.nome, original)}</p>`
  }
    <p class="explica">${explicar(l, dados, hoje).frase}</p>
    ${campoTexto('descricao', 'Descrição', l.titulo)}
    ${l.emParcelas && html`<p class="suave pequeno">O nome vale para todas as parcelas desta compra.</p>`}
    ${campoLista('categoria', 'categoriaId', 'Categoria', opcoesCategoria(l.categoria.id))}
    ${!manual && campoMarcar('sempre', `Usar sempre esta categoria para "${semParcela(l.descricao)}"`)}
    ${campoTexto('nota', 'Nota', l.nota ?? '', 500)}
    ${campoMarcar('ignorada', 'Ignorar nas somas do mês', l.ignorada)}`;
  const salvar = async (d) => {
    const corpo = {
      categoriaId: d.categoriaId,
      descricao: d.descricao.trim(),
      nota: d.nota.trim(),
      ignorada: Boolean(d.ignorada),
    };
    if (manual) {
      if (!dataValida(d.data)) throw new Error('Confira a data.');
      Object.assign(corpo, { data: d.data, valor: exigirValor(d.valor, 'o valor') * Number(d.sinal) });
    }
    if (d.sempre) {
      // A regra passa a decidir, então a escolha deste lançamento sai.
      corpo.categoriaId = null;
      await chamar('POST', '/api/regras', { texto: semParcela(l.descricao).slice(0, 80), categoriaId: d.categoriaId });
    } else if (d.categoriaId === l.categoria.id) {
      // Sem mudança, continua valendo a automática (ou a regra), que pode melhorar numa próxima leitura.
      corpo.categoriaId = l.categoriaUsuario ?? (manual ? d.categoriaId : null);
    }
    await enviar('PATCH', `lancamentos/${id}`, corpo, 'Lançamento salvo');
  };
  abrir(manual ? 'Editar lançamento' : comSinal(l.valor, l.moeda), campos, salvar, {
    excluir:
      (manual || lido) &&
      excluir('Excluir este lançamento?', `${l.titulo}, ${dinheiro(l.valor)}. ${SEM_VOLTA}`, () =>
        enviar('DELETE', `lancamentos/${id}`, { proximas: false }, 'Lançamento excluído'),
      ),
  });
  if (temProximos)
    oferecerExcluir('Excluir este e os próximos', () =>
      confirmar(
        'Excluir a série?',
        'Este lançamento e todos os seguintes da mesma série serão excluídos.',
        'Excluir',
        () => enviar('DELETE', `lancamentos/${id}`, { proximas: true }, 'Série excluída'),
      ),
    );
  if (leitura > 1)
    oferecerExcluir(`Desfazer a leitura (${leitura})`, () =>
      confirmar(
        'Desfazer a leitura deste extrato?',
        `Saem os ${leitura} lançamentos que vieram junto com este, do mesmo arquivo. O saldo de hoje da conta continua o mesmo.`,
        'Desfazer',
        () => enviar('DELETE', `lancamentos/${id}`, { leitura: true }, 'Leitura desfeita'),
      ),
    );
}
/** Mais um botão vermelho no diálogo aberto, para o que alcança outros lançamentos. */
function oferecerExcluir(rotulo, perguntar) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'botao perigo';
  botao.textContent = rotulo;
  botao.addEventListener('click', () => {
    dialogo.close();
    perguntar();
  });
  $('.acoes', dialogo).append(botao);
}

export const acoes = {
  'novo-lancamento': novoLancamento,
  'ler-extrato': pedirExtrato,
  'mostrar-mais'() {
    ui.limite += POR_VEZ;
    desenharLista();
  },
  'limpar-filtros'() {
    ui.filtro = semFiltro();
    desenhar();
  },
  exportar: () =>
    entregar(`abfi-${ui.filtro.periodo === 'mes' ? ui.mes : hoje}.csv`, paraCsv(filtrados(), hoje), 'text/csv'),
};
export const toques = { lancamento: editarLancamento };
