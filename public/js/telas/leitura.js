// O que as leituras de fatura, de extrato e de investimentos têm em comum: escolher o arquivo, conferir linha a linha e só então gravar.
import { aparelho } from '../armazem.js';
import { lerValor } from '../nucleo.js';
import { html, paraCampo } from '../tela.js';

export const TIPOS_DE_ARQUIVO = [
  '.pdf,.ofx,.csv,.txt,.xlsx',
  'application/pdf,text/csv,text/plain,application/x-ofx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
].join(',');

export const camposDoArquivo = ({ imagens = false } = {}) =>
  html`<label>${imagens ? 'Arquivo ou prints' : 'Arquivo'}<input id="d-arquivo" name="arquivo" type="file" accept="${TIPOS_DE_ARQUIVO}${imagens && ',image/*'}" ${imagens && html`multiple`}></label>
    <label>Senha do PDF (se tiver)<input id="d-senha" name="senha" type="password" autocomplete="off"></label>`;
export const NADA_SAI = html`<p class="suave pequeno">O arquivo é lido aqui mesmo: não sai ${aparelho ? 'do aparelho' : 'do seu navegador'} nem fica guardado. Antes de gravar, você confere tudo.</p>`;

/** Uma linha da conferência: marcar, corrigir o valor e escolher a categoria ou a classe. No extrato, também o `sentido`. */
export const linhaLida = (i, { nome, marcado, valor, opcoes, sentido, rotulo, sub, porque }) =>
  html`<li class="lida ${sentido && 'com-sentido'}">
    <input type="checkbox" id="m-${i}" name="m-${i}" ${marcado && html`checked`} aria-label="Incluir ${nome}">
    <label class="nome" for="m-${i}">${nome}</label>
    <input class="quanto" id="v-${i}" name="v-${i}" inputmode="decimal" autocomplete="off" value="${paraCampo(valor)}" aria-label="Valor de ${nome}">
    <span class="sub">${sub}${porque && html` <span class="porque">${porque}</span>`}</span>
    <select id="c-${i}" name="c-${i}" aria-label="${rotulo} de ${nome}">${opcoes}</select>
    ${sentido && html`<select id="s-${i}" name="s-${i}" aria-label="Entrou ou saiu: ${nome}">${sentido}</select>`}
  </li>`;

/**
 * O que está marcado: [{ x: o item, v: o valor, escolha: a categoria ou a classe }]. `estrito` reclama de valor
 * ilegível; sem ele, serve para a soma que muda enquanto você digita.
 */
export function marcadas(form, itens, { estrito = false } = {}) {
  const campo = (letra, i) => form.elements[`${letra}-${i}`],
    linhas = [];
  for (const [i, x] of itens.entries()) {
    if (!campo('m', i).checked) continue;
    const v = lerValor(campo('v', i).value);
    if (estrito && !v) throw new Error(`Confira o valor de "${x.descricao ?? x.nome}".`);
    linhas.push({ x, v: v ?? 0, escolha: campo('c', i).value });
  }
  return linhas;
}
