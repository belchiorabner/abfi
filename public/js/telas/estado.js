// O que as telas compartilham: os dados do app, o dia de hoje e o que está escolhido em cada uma.
import { chamar } from '../armazem.js';
import { dataLocal, mesDe, preparar } from '../nucleo.js';

/** Os dados prontos para mostrar. Nulo antes da senha e com o app bloqueado. */
export let dados = null;
export let hoje = dataLocal();

/** Quantos lançamentos o Extrato mostra de cada vez. */
export const POR_VEZ = 150;
export const semFiltro = () => ({ busca: '', conta: '', categoria: '', natureza: '', periodo: 'mes' });
export const ui = { mes: mesDe(hoje), limite: POR_VEZ, filtro: semFiltro(), duvida: '', arquivo: null };

let redesenhar = () => {};
/** Quem monta a página (app.js) se apresenta aqui, para as telas poderem pedir um novo desenho. */
export const aoMudar = (f) => {
  redesenhar = f;
};
export const desenhar = () => redesenhar();

export async function carregar() {
  dados = preparar(await chamar('GET', '/api/estado'));
  desenhar();
}
export const esquecer = () => {
  dados = null;
};
/** O dia, e com ele o mês, pode virar com o app aberto. */
export function acertarDia() {
  const antes = mesDe(hoje);
  hoje = dataLocal();
  if (ui.mes === antes) ui.mes = mesDe(hoje);
}
