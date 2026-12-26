// Entrada no app: instalação no iPhone, senha, bloqueio, restauração do backup e apagar tudo.
import { aparelho, atualizarSePreciso, chamar, demo } from '../armazem.js';
import { $, html, por } from '../tela.js';
import { abrir, avisar, campoSenha, dialogo } from './dialogo.js';
import { carregar, dados, esquecer, mostrarValores } from './estado.js';
import { MARCA } from './pecas.js';
import { NOME_DO_ROSTO } from './rosto.js';

const app = $('#app'),
  FORA_DEMAIS = 5 * 60_000; // em segundo plano por mais que isto, o app se bloqueia

/* ---------- entrar ---------- */
export async function comecar() {
  // No iPhone, o Safari e o app da Tela de Início guardam dados separados: a senha criada no Safari ficaria no lugar errado.
  if (aparelho && noIphone && !instalado) telaDeInstalacao();
  else await entrar();
}
async function entrar() {
  const { dentro, temSenha, rosto } = await chamar('GET', '/api/sessao');
  if (dentro) await carregar();
  else telaDeSenha({ nova: !temSenha, rosto });
}
const moldura = (conteudo) =>
  por(app, html`<div id="acesso" class="campo"><div><p class="marca">${MARCA}</p>${conteudo}</div></div>`);
function telaDeSenha({ nova, rosto, bloqueado }) {
  const convite = nova
    ? 'Crie a senha que protege seus dados neste aparelho. Guarde-a: não há como recuperá-la.'
    : bloqueado
      ? 'O app se bloqueou depois de 5 minutos em segundo plano. Entre de novo para continuar de onde parou.'
      : 'Entre para ver suas finanças.';
  const campo = (id, nome, rotulo) =>
    html`<label>${rotulo}<input id="${id}" name="${nome}" type="password" required autocomplete="${nova ? 'new-password' : 'current-password'}"></label>`;
  moldura(
    html`<p class="suave">${convite}</p>
      <form>
        ${rosto && html`<button type="button" class="botao cheio" data-acao="entrar-com-rosto">Entrar com ${NOME_DO_ROSTO}</button>`}
        ${campo('senha', 'senha', 'Senha')}
        ${nova && campo('senha2', 'repetida', 'Repita a senha')}
        <p class="erro" role="alert"></p>
        <button class="botao ${!rosto && 'cheio'}">${nova ? 'Criar senha' : 'Entrar'}</button>
      </form>
      ${
        aparelho &&
        html`<p class="saidas">
          <button class="elo" data-acao="restaurar">Restaurar um backup</button>
          ${!nova && html`<button class="elo" data-acao="apagar-tudo">Esqueci a senha</button>`}
        </p>`
      }`,
  );
  // Com o Face ID ligado, o teclado aberto só atrapalharia.
  if (!rosto) $('#senha').focus();
  $('form', app).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.target,
      d = Object.fromEntries(new FormData(form)),
      erro = $('.erro', form),
      botao = $('button:not([type])', form);
    erro.textContent = '';
    if (nova && d.senha !== d.repetida) {
      erro.textContent = 'As duas senhas estão diferentes.';
      return;
    }
    botao.disabled = true;
    try {
      await chamar('POST', nova ? '/api/primeiro-acesso' : '/api/entrar', { senha: d.senha });
      await continuar();
    } catch (x) {
      erro.textContent = x.message;
      botao.disabled = false;
    }
  });
}
async function continuar() {
  await carregar();
  retomar();
  buscarNovidades();
}
async function entrarComRosto() {
  const erro = $('#acesso .erro'),
    botao = $('[data-acao="entrar-com-rosto"]', app);
  erro.textContent = '';
  botao.disabled = true;
  try {
    await chamar('POST', '/api/entrar-com-rosto');
    await continuar();
  } catch (x) {
    erro.textContent = x.message;
    // Uma chave que não serve mais já foi apagada: insistir não adianta.
    if (x.status === 409) botao.remove();
    botao.disabled = false;
  }
}
const noIphone =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  instalado = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const telaDeInstalacao = () =>
  moldura(
    html`<p class="suave">Instale o app no seu iPhone em três passos.</p>
      <ol class="passos">
        <li><div><h3>Toque em Compartilhar</h3><p>É o quadrado com a seta para cima. Se não aparecer, toque antes no botão com três pontos.</p></div></li>
        <li><div><h3>Escolha Adicionar à Tela de Início</h3><p>Role a lista se precisar. Deixe ligada a opção de abrir como app, se ela aparecer.</p></div></li>
        <li><div><h3>Abra o AbFi pelo ícone</h3><p>Crie sua senha lá, e não aqui no navegador.</p></div></li>
      </ol>
      <p class="saidas">
        <a class="elo" href="?demo">Ver com dados fictícios</a>
        <button class="elo" data-acao="usar-navegador">Usar no navegador mesmo assim</button>
      </p>`,
  );

/* ---------- bloquear e voltar ---------- */
// O que estava sendo preenchido volta depois da senha.
let guardados = [],
  emEspera = null;
/** Formulários da tela com algo digitado ou escolhido. Redesenhar não pode apagar o que ainda não foi enviado. */
const comAlgoEscrito = () =>
  [...app.querySelectorAll('form[data-envio]:not([data-ocupado])')].filter((f) =>
    [...f.querySelectorAll('input')].some((x) => (x.type === 'file' ? x.files.length : x.value)),
  );
export function tomarRascunhos() {
  const todos = [...guardados, ...comAlgoEscrito()];
  guardados = [];
  return todos;
}
async function bloquear() {
  guardados = comAlgoEscrito();
  emEspera = dialogo.open ? [...dialogo.childNodes] : null;
  esquecer();
  dialogo.close();
  por(app, html`<p class="abrindo">Bloqueando…</p>`);
  await chamar('POST', '/api/sair');
  const { rosto } = await chamar('GET', '/api/sessao');
  telaDeSenha({ rosto, bloqueado: true });
}
function retomar() {
  if (emEspera) {
    dialogo.replaceChildren(...emEspera);
    dialogo.showModal();
  }
  emEspera = null;
}

/* ---------- dados novos ---------- */
/** Ninguém está no meio de um formulário? */
const livre = () =>
  !dialogo.open && !$('form[data-ocupado]', app) && !/INPUT|SELECT/.test(document.activeElement?.tagName);
async function buscarNovidades() {
  const mudou = await atualizarSePreciso().catch(() => false);
  if (!mudou || !livre()) return;
  await carregar();
  avisar('Dados atualizados');
}
let saiuEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saiuEm = Date.now();
    return;
  }
  const fora = saiuEm ? Date.now() - saiuEm : 0;
  saiuEm = 0;
  if (!dados || demo) return;
  if (aparelho && fora >= FORA_DEMAIS) return bloquear();
  if (livre())
    carregar().then(buscarNovidades, (x) => {
      if (x.status === 401) location.reload();
    });
});

/* ---------- restaurar e apagar ---------- */
function restaurar() {
  const campos = html`${dados && html`<p>O que está no app agora será substituído pelo backup.</p>`}
    <label>Arquivo do backup<input id="d-arquivo" name="arquivo" type="file" accept=".json,application/json"></label>
    ${campoSenha('senha', 'Senha do backup', 'current-password')}
    <p class="suave pequeno">É a senha que valia quando ele foi feito. Ela passa a ser a senha do app.</p>`;
  const trazer = async (d) => {
    if (!d.arquivo?.size) throw new Error('Escolha o arquivo do backup.');
    await chamar('POST', '/api/restaurar', { arquivo: await d.arquivo.text(), senha: d.senha });
    emEspera = null;
    await carregar();
    avisar('Backup restaurado');
  };
  abrir('Restaurar backup', campos, trazer, { botao: 'Restaurar' });
}
function apagarTudo() {
  const semVolta =
    'Não há como recuperar a senha, porque é ela que abre os seus dados. Se você tem um backup, cancele e restaure. ';
  const campos = html`<p>${!dados && semVolta}Apagar remove deste aparelho os lançamentos, as metas, os limites e as conexões. Os bancos voltam ao conectar de novo; o que você digitou à mão, só com um backup.</p>
    <label>Para confirmar, digite APAGAR<input id="d-confirma" name="confirma" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`;
  const apagar = async (d) => {
    if (d.confirma.trim().toUpperCase() !== 'APAGAR') throw new Error('Digite APAGAR para confirmar.');
    await chamar('POST', '/api/apagar-tudo');
    mostrarValores();
    location.reload();
  };
  abrir(dados ? 'Apagar tudo?' : 'Esqueceu a senha?', campos, apagar, { botao: 'Apagar tudo' });
}
async function sair() {
  await chamar('POST', '/api/sair');
  location.reload();
}

export const acoes = {
  restaurar,
  'apagar-tudo': apagarTudo,
  'usar-navegador': entrar,
  'entrar-com-rosto': entrarComRosto,
  sair,
};
