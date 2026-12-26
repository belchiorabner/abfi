// Planejamento: contas fixas e previsão (em fixas.js), limites por categoria e metas.
import { acompanharMeta, acompanharOrcamentos, soma } from '../nucleo.js';
import { dataCurta, dinheiro, html, mesLongo, paraCampo, porcento } from '../tela.js';
import {
  abrir,
  campoData,
  campoLista,
  campoTexto,
  campoValor,
  enviar,
  excluir,
  exigirValor,
  SEM_VOLTA,
  valorOpcional,
} from './dialogo.js';
import { dados, hoje, ui } from './estado.js';
import * as fixas from './fixas.js';
import { barra, cabecalho, navMes, opcoesCategoria } from './pecas.js';

export const tela = () => ({
  corpo: html`${cabecalho('Planejamento', navMes())}${fixas.secaoFixas()}${secaoLimites()}${secaoMetas()}`,
});

/* ---------- limites ---------- */
function secaoLimites() {
  const limites = acompanharOrcamentos(dados, ui.mes, hoje),
    gasto = soma(limites, (x) => x.gasto),
    limite = soma(limites, (x) => x.limite);
  const linhaLimite = (x) =>
    html`<li class="${x.estourou && 'estourou'}"><button class="item" data-orcamento="${x.categoria.id}">
      <span class="nome">${x.categoria.nome}</span>
      <span class="valor ${x.estourou && 'alerta'}">${x.estourou ? `${dinheiro(-x.restante)} acima` : `${dinheiro(x.restante)} livres`}</span>
      <span class="sub">${dinheiro(x.gasto)} de ${dinheiro(x.limite)}</span>
      <span class="sub">${porcento(x.fracao)}</span>
      <span class="inteira linha-medidor">${barra(x.fracao)}</span>
    </button></li>`;
  return html`<section class="faixa">
    <div class="topo"><h2>Limites do mês</h2><button class="botao" data-acao="novo-orcamento">Definir limite</button></div>
    ${
      limites.length
        ? html`<p class="suave mb-12">${dinheiro(gasto)} de ${dinheiro(limite)} nas categorias com limite. Cada compra conta no dia em que foi feita, inclusive no cartão.</p>
            <ul class="lista">${limites.map(linhaLimite)}</ul>`
        : html`<p class="vazio">Defina quanto quer gastar por mês em uma categoria. O app acompanha e avisa em vermelho se passar.</p>`
    }
  </section>`;
}
function editarLimite(id) {
  const limite = dados.orcamentos.find((x) => x.categoriaId === id),
    semLimite = (c) => c.tipo === 'despesa' && !dados.orcamentos.some((x) => x.categoriaId === c.id);
  const gravar = (categoriaId, valor, recado) =>
    enviar('PUT', `orcamentos/${encodeURIComponent(categoriaId)}`, { limite: valor }, recado);
  const campos = html`${!limite && campoLista('categoria', 'categoriaId', 'Categoria', opcoesCategoria('', semLimite))}
    ${campoValor('limite', 'Limite por mês', limite && paraCampo(limite.limite))}`;
  const titulo = limite ? dados.categoriasTodas.find((c) => c.id === id).nome : 'Definir limite';
  abrir(titulo, campos, (d) => gravar(id ?? d.categoriaId, exigirValor(d.limite, 'o limite'), 'Limite salvo'), {
    excluir: limite && ['Remover', () => gravar(id, 0, 'Limite removido')],
  });
}

/* ---------- metas ---------- */
function secaoMetas() {
  const metas = dados.metas.map((m) => acompanharMeta(m, hoje));
  const situacao = (m) => {
    if (m.falta === 0) return 'Meta alcançada.';
    if (m.atrasada) return `O prazo passou em ${dataCurta(m.prazo)} e faltam ${dinheiro(m.falta)}.`;
    return m.porMes ? `Guarde ${dinheiro(m.porMes)} por mês até ${mesLongo(m.prazo)}.` : `Faltam ${dinheiro(m.falta)}.`;
  };
  const cartaoMeta = (m) =>
    html`<li class="${m.atrasada && 'estourou'}">
      <div class="topo sem-margem"><h3>${m.nome}</h3><button class="elo" data-meta="${m.id}">Editar</button></div>
      <p class="valor">${dinheiro(m.guardado)}</p>
      ${barra(m.fracao)}
      <p class="suave pequeno">${porcento(m.fracao)} de ${dinheiro(m.alvo)}</p>
      <p class="pequeno ${m.atrasada ? 'alerta' : 'suave'}">${situacao(m)}</p>
    </li>`;
  return html`<section class="faixa">
    <div class="topo"><h2>Metas</h2><button class="botao" data-acao="nova-meta">Nova meta</button></div>
    ${metas.length ? html`<ul class="metas">${metas.map(cartaoMeta)}</ul>` : html`<p class="vazio">Uma meta tem valor e prazo. O app calcula quanto guardar por mês.</p>`}
  </section>`;
}
function editarMeta(m) {
  const campos = html`${campoTexto('nome', 'Nome', m?.nome, 60)}
    <div class="par">
      ${campoValor('alvo', 'Quanto quer juntar', m && paraCampo(m.alvo))}
      ${campoValor('guardado', 'Quanto já guardou', m && paraCampo(m.guardado))}
    </div>
    ${campoData('prazo', 'Prazo (opcional)', m?.prazo)}`;
  const salvar = (d) => {
    const corpo = {
      nome: d.nome,
      alvo: exigirValor(d.alvo, 'o valor da meta'),
      guardado: valorOpcional(d.guardado, 'o valor guardado') ?? 0,
      prazo: d.prazo || null,
    };
    return enviar(m ? 'PATCH' : 'POST', m ? `metas/${m.id}` : 'metas', corpo, 'Meta salva');
  };
  abrir(m ? 'Editar meta' : 'Nova meta', campos, salvar, {
    excluir:
      m &&
      excluir(`Excluir a meta ${m.nome}?`, SEM_VOLTA, () => enviar('DELETE', `metas/${m.id}`, {}, 'Meta excluída')),
  });
}

export const acoes = { ...fixas.acoes, 'novo-orcamento': () => editarLimite(), 'nova-meta': () => editarMeta() };
export const toques = {
  ...fixas.toques,
  orcamento: (id) => editarLimite(id),
  meta: (id) => editarMeta(dados.metas.find((m) => m.id === id)),
};
