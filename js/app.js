// Ponto de partida: monta a página, escolhe a tela e leva cada toque ao arquivo da tela dona dele, em telas/.
import { demo } from './armazem.js';
import { somarMeses } from './nucleo.js';
import * as acesso from './telas/acesso.js';
import * as cartoes from './telas/cartoes.js';
import * as conexoes from './telas/conexoes.js';
import { dialogo } from './telas/dialogo.js';
import { acertarDia, alternarValores, aoMudar, dados, desenhar, POR_VEZ, ui } from './telas/estado.js';
import * as extrato from './telas/extrato.js';
import * as investimentos from './telas/investimentos.js';
import { MARCA } from './telas/pecas.js';
import * as planejamento from './telas/planejamento.js';
import * as resumo from './telas/resumo.js';
import * as suporte from './telas/suporte.js';
import { $, html, naTela, por } from './tela.js';

const app = $('#app');
const TELAS = { resumo, extrato, cartoes, planejamento, investimentos, suporte, conexoes };
/** Na ordem do menu: [tela, nome, desenho do ícone]. A última fica no pé, no computador. */
const MENU = [
  ['resumo', 'Resumo', 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z'],
  ['extrato', 'Extrato', 'M4 6h16M4 12h16M4 18h10'],
  ['cartoes', 'Cartões', 'M3 5h18v14H3zM3 10h18'],
  ['planejamento', 'Planejar', 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8'],
  ['investimentos', 'Investir', 'M3 18l6-7 4 4 8-10M15 5h6v6'],
  ['suporte', 'Suporte', 'M4 4h16v12H11l-5 4v-4H4zM9.8 8.2a2.2 2.2 0 1 1 2.2 2.6v.7M12 13.4v.1'],
  ['conexoes', 'Conexões', 'M9 7V3M15 7V3M6 7h12v5a6 6 0 0 1-12 0zM12 18v3'],
];

/* ---------- desenho ---------- */
let rota = 'resumo';
function lerRota() {
  const pedida = location.hash.slice(1);
  rota = Object.hasOwn(TELAS, pedida) ? pedida : 'resumo';
}
const itemDoMenu = ([id, nome, desenho], i) =>
  html`<a href="#${id}" class="${i === MENU.length - 1 && 'rodape'}" ${id === rota && html`aria-current="page"`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${desenho}"/></svg>${nome}</a>`;
const montarTela = naTela(() => {
  acertarDia();
  const { corpo, depois } = TELAS[rota].tela(),
    rascunhos = acesso.tomarRascunhos();
  por(
    app,
    html`<div id="casca">
      <nav id="menu" aria-label="Principal"><p class="marca">${MARCA}</p>${MENU.map(itemDoMenu)}</nav>
      <main>
        ${demo && html`<p class="demo">Demonstração com dados fictícios. O que você mudar some ao recarregar.</p>`}
        ${corpo}
      </main>
    </div>`,
  );
  for (const f of rascunhos) $(`form[data-envio="${f.dataset.envio}"]`, app)?.replaceWith(f);
  depois?.();
});
aoMudar(montarTela);
addEventListener('hashchange', () => {
  if (!dados) return;
  lerRota();
  ui.limite = POR_VEZ;
  dialogo.close();
  desenhar();
  scrollTo(0, 0);
});

/* ---------- toques, formulários e campos ---------- */
const reunir = (parte) => Object.assign({}, ...[acesso, ...Object.values(TELAS)].map((t) => t[parte]));
const acoes = { ...reunir('acoes'), olho: mudarValores }, // data-acao="nome"
  envios = reunir('envios'), // <form data-envio="nome">
  toques = { ...reunir('toques'), mes: mudarMes }; // data-nome="valor", como data-conta="id"

function mudarMes(passo) {
  ui.mes = somarMeses(ui.mes, Number(passo));
  ui.filtro.periodo = 'mes';
  ui.limite = POR_VEZ;
  desenhar();
  $(`[data-mes="${passo}"]`)?.focus({ preventScroll: true });
}
function mudarValores() {
  alternarValores();
  $('.olho').focus({ preventScroll: true });
}
app.addEventListener('click', (ev) => {
  const botao = ev.target.closest('button');
  if (!botao) return;
  if (botao.dataset.acao) return acoes[botao.dataset.acao](botao);
  for (const [nome, valor] of Object.entries(botao.dataset)) if (toques[nome]) return toques[nome](valor, botao);
});
app.addEventListener('submit', async (ev) => {
  const form = ev.target,
    enviar = envios[form.dataset.envio];
  if (!enviar) return;
  ev.preventDefault();
  const botao = $('button', form),
    rotulo = botao.textContent,
    erro = $('.erro', form);
  erro.textContent = '';
  botao.disabled = true;
  botao.textContent = 'Um momento…';
  form.dataset.ocupado = 'sim';
  try {
    await enviar(Object.fromEntries(new FormData(form)));
  } catch (x) {
    erro.textContent = x.message;
    botao.disabled = false;
    botao.textContent = rotulo;
    delete form.dataset.ocupado;
  }
});
app.addEventListener('input', (ev) => {
  if (dados) TELAS[rota].aoDigitar?.(ev.target);
});

/* ---------- partida ---------- */
try {
  lerRota();
  if (!CSS.supports('color', 'light-dark(#fff, #000)'))
    throw new Error('Este app precisa de um navegador mais novo. No iPhone, atualize para o iOS 17.5 ou mais recente.');
  await acesso.comecar();
} catch (x) {
  por(app, html`<p class="abrindo alerta">${x.message}</p>`);
}
if (!demo && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
