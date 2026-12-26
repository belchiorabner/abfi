// Diálogos, campos de formulário e o recado que aparece no pé da tela.
import { chamar } from '../armazem.js';
import { lerValor } from '../nucleo.js';
import { $, html, por } from '../tela.js';
import { carregar } from './estado.js';

export const dialogo = $('#dialogo');
export const SEM_VOLTA = 'Não dá para desfazer.';

let sumir;
export function avisar(texto) {
  const recado = $('#recado');
  recado.textContent = texto;
  clearTimeout(sumir);
  sumir = setTimeout(() => {
    recado.textContent = '';
  }, 3500);
}
/** Grava, mostra os dados novos e avisa. */
export async function enviar(metodo, caminho, corpo, recado) {
  await chamar(metodo, `/api/${caminho}`, corpo);
  await carregar();
  avisar(recado);
}

/* ---------- diálogos ---------- */
/**
 * Abre um formulário. `salvar` recebe o que foi preenchido; se falhar, o motivo aparece no próprio diálogo.
 * `excluir`: [rótulo, ação] do botão vermelho. `longo`: lista comprida, com os botões sempre à vista.
 */
export function abrir(titulo, campos, salvar, { excluir, botao = 'Salvar', longo } = {}) {
  por(
    dialogo,
    html`<form novalidate class="${longo && 'longo'}">
      <h2 id="dialogo-titulo" ${longo && html`tabindex="-1" autofocus`}>${titulo}</h2>
      ${campos}
      <p class="erro" role="alert"></p>
      <div class="acoes">
        <button class="botao cheio" value="ok">${botao}</button>
        <button type="button" class="botao" data-fechar>Cancelar</button>
        ${excluir && html`<button type="button" class="botao perigo" data-excluir>${excluir[0]}</button>`}
      </div>
    </form>`,
  );
  const form = $('form', dialogo),
    erro = $('.erro', form),
    botoes = form.querySelectorAll('.acoes button');
  const executar = async (acao) => {
    erro.textContent = '';
    botoes.forEach((b) => (b.disabled = true));
    try {
      await acao();
      dialogo.close();
    } catch (x) {
      erro.textContent = x.message;
      erro.scrollIntoView({ block: 'nearest' });
      botoes.forEach((b) => (b.disabled = false));
    }
  };
  form.addEventListener('input', () => {
    erro.textContent = '';
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    executar(() => salvar(Object.fromEntries(new FormData(form)), form));
  });
  $('[data-excluir]', form)?.addEventListener('click', () => executar(excluir[1]));
  dialogo.showModal();
  dialogo.scrollTop = 0;
}
dialogo.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-fechar]')) dialogo.close();
});
// O evento chega depois de fechar; se outro diálogo já abriu no lugar, não mexe nele.
dialogo.addEventListener('close', () => {
  if (!dialogo.open) dialogo.replaceChildren();
});

/** Espera o diálogo atual fechar e abre o próximo. */
export const emSeguida = (abrirProximo) => {
  setTimeout(abrirProximo);
};
export const confirmar = (titulo, texto, botao, acao) => {
  const paragrafos = texto.split('\n\n').map((t) => html`<p>${t}</p>`);
  abrir(titulo, paragrafos, acao, { botao });
};
/** Nada some com um toque só: o botão Excluir leva a uma segunda pergunta. */
export const excluir = (titulo, texto, acao) => [
  'Excluir',
  async () => emSeguida(() => confirmar(titulo, texto, 'Excluir', acao)),
];

/* ---------- campos ---------- */
export const campoTexto = (nome, rotulo, valor = '', max = 120) =>
  html`<label>${rotulo}<input id="d-${nome}" name="${nome}" maxlength="${max}" autocomplete="off" value="${valor}"></label>`;
export const campoValor = (nome, rotulo, valor) =>
  html`<label>${rotulo}<input id="d-${nome}" name="${nome}" inputmode="decimal" autocomplete="off" value="${valor}" placeholder="0,00"></label>`;
export const campoData = (nome, rotulo, valor) =>
  html`<label>${rotulo}<input id="d-${nome}" type="date" name="${nome}" value="${valor}"></label>`;
export const campoSenha = (nome, rotulo, autocompletar) =>
  html`<label>${rotulo}<input id="d-${nome}" name="${nome}" type="password" autocomplete="${autocompletar}"></label>`;
/** `itens`: as marcas <option> já prontas. `id` é o que a tela usa para achar o campo. */
export const campoLista = (id, nome, rotulo, itens) =>
  html`<label>${rotulo}<select id="d-${id}" name="${nome}">${itens}</select></label>`;
export const campoMarcar = (nome, rotulo, marcado) =>
  html`<label class="marcar"><input type="checkbox" id="d-${nome}" name="${nome}" ${marcado ? html`checked` : ''}> ${rotulo}</label>`;
/** Botões em que só um fica marcado. `pares`: [valor, texto]. */
export const campoEscolha = (nome, rotulo, pares, atual) =>
  html`<div class="escolha" role="radiogroup" aria-label="${rotulo}">
    ${pares.map(
      ([valor, texto]) =>
        html`<label>${texto}<input type="radio" name="${nome}" value="${valor}" ${valor === atual && html`checked`}></label>`,
    )}
  </div>`;

/* ---------- leitura dos campos de dinheiro ---------- */
export function exigirValor(texto, nome, minimo = 1) {
  const v = lerValor(texto);
  if (v == null || v < minimo) throw new Error(`Confira ${nome}. Exemplo: 1.234,56`);
  return v;
}
export const valorOpcional = (texto, nome) => (String(texto ?? '').trim() ? exigirValor(texto, nome, 0) : null);
