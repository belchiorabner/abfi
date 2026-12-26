// Conexões: bancos, credenciais da Pluggy, regras, categorias, backup e acesso ao app.
import { aparelho, chamar, demo, entregar } from '../armazem.js';
import { conexoesRepetidas, dataLocal, DIAS_DE_BACKUP, diasEntre, ESTADOS_COM_ERRO } from '../nucleo.js';
import { dataCurta, dataEHora, html, inicial } from '../tela.js';
import { VERSAO } from '../versao.js';
import { abrir, avisar, campoEscolha, campoLista, campoSenha, campoTexto, confirmar, enviar } from './dialogo.js';
import { dados, desenhar, hoje } from './estado.js';
import { cabecalho, opcoesCategoria } from './pecas.js';
import * as rosto from './rosto.js';

const PASSPORT = 'https://passport.pluggy.ai';

export const tela = () => ({
  corpo: html`${cabecalho('Conexões', dados.pluggy.configurado && dados.conexoes.length > 0 && html`<button class="botao cheio" data-acao="sincronizar">Buscar dados novos</button>`)}
    ${conexoesRepetidas(dados).map(avisoRepetida)}
    ${dados.conexoes.length > 0 && secaoInstituicoes()}
    <section class="faixa">
      <h2 class="topo">${dados.conexoes.length ? 'Conectar outra instituição' : 'Conectar pelo Open Finance'}</h2>
      ${dados.pluggy.configurado ? passosDoBanco() : passosDaPluggy()}
    </section>
    <section class="faixa duas">${colunaRegras()}${colunaCategorias()}</section>
    ${aparelho && secaoBackup()}
    ${!demo && secaoAcesso()}`,
});

/* ---------- bancos ---------- */
const avisoRepetida = ({ antiga, nova }) =>
  html`<section class="faixa">
    <p class="alerta texto">${nova.instituicao} está conectado duas vezes, e os valores contam em dobro.</p>
    <p class="mt-12"><button class="botao cheio" data-juntar="${antiga.id}">Juntar as duas</button></p>
  </section>`;
const secaoInstituicoes = () =>
  html`<section class="faixa">
    <h2 class="topo">Instituições</h2>
    <ul class="lista">${dados.conexoes.map(linhaInstituicao)}</ul>
    <p class="suave pequeno texto mt-14">A Pluggy busca os dados nos bancos cerca de uma vez por dia. "Buscar dados novos" traz o que ela já recebeu; não força o banco a atualizar.</p>
  </section>`;
function linhaInstituicao(c) {
  const problema = c.erro || ESTADOS_COM_ERRO[c.status],
    leitura = c.atualizadoEm ? `Dados do banco de ${dataEHora(c.atualizadoEm)}` : 'Primeira leitura em andamento';
  return html`<li><div class="item">
    <span class="nome">${c.instituicao ?? 'Instituição'}</span>
    <button class="elo" data-desconectar="${c.id}">Remover</button>
    <span class="sub ${problema && 'alerta'}">${problema || leitura}${c.consentimentoAte && ` · autorização até ${dataCurta(c.consentimentoAte)}`}</span>
    <span></span>
    ${c.avisos && html`<span class="sub inteira alerta">${c.avisos}</span>`}
  </div></li>`;
}
const linkExterno = (endereco, texto) =>
  html`<a class="botao" href="${endereco}" target="_blank" rel="noopener noreferrer">${texto}</a>`;
const passosDaPluggy = () =>
  html`<ol class="passos">
    <li><div>
      <h3>Conecte seus bancos no Pluggy Passport</h3>
      <p>É gratuito para uso pessoal, com até 5 conexões suas. Você autoriza dentro do app do próprio banco, e o acesso é só de leitura.</p>
      ${linkExterno(`${PASSPORT}/connections`, 'Abrir a Carteira')}
    </div></li>
    <li><div>
      <h3>Crie o acesso à API</h3>
      <p>Confirme o CPF, escolha os bancos e toque em Criar acesso. O Client Secret aparece uma vez só.</p>
      ${linkExterno(`${PASSPORT}/acesso-api`, 'Abrir Acesso via API')}
    </div></li>
    <li><div>
      <h3>Cole as credenciais aqui</h3>
      <p>${aparelho ? 'Elas ficam só neste aparelho, criptografadas com a sua senha.' : 'Elas ficam guardadas só no computador onde este app roda.'}</p>
      <form data-envio="credenciais">
        <label>Client ID<input id="clientId" name="clientId" required autocomplete="off" spellcheck="false"></label>
        <label>Client Secret<input id="clientSecret" name="clientSecret" type="password" required autocomplete="off"></label>
        <p class="erro" role="alert"></p>
        <div><button class="botao cheio">Verificar e guardar</button></div>
      </form>
    </div></li>
  </ol>`;
const passosDoBanco = () =>
  html`<ol class="passos">
      <li><div>
        <h3>Copie o itemId no Passport</h3>
        <p>Em Conexões na API, espere o banco aparecer como "Disponível na API" e copie o itemId abaixo dele. Os IDs da Carteira e do MCP não funcionam aqui.</p>
        ${linkExterno(`${PASSPORT}/acesso-api`, 'Abrir Acesso via API')}
      </div></li>
      <li><div>
        <h3>Cole aqui</h3>
        <p>A primeira leitura traz até 12 meses e pode levar um minuto.</p>
        <form data-envio="conectar">
          <label>itemId do banco<input id="itemId" name="itemId" required autocomplete="off" spellcheck="false" placeholder="8f3c1a2b-0000-4000-8000-000000000000"></label>
          <p class="erro" role="alert"></p>
          <div><button class="botao cheio">Conectar</button></div>
        </form>
      </div></li>
    </ol>
    <p class="suave pequeno">Credencial com final ${dados.pluggy.final}. ${dados.pluggy.origem === 'app' ? html`<button class="elo" data-acao="trocar-credenciais">Remover credenciais</button>` : 'Definida no arquivo .env.'}</p>`;

const guardarCredenciais = (d) =>
  enviar(
    'PUT',
    'pluggy',
    { clientId: d.clientId.trim(), clientSecret: d.clientSecret.trim() },
    'Credenciais verificadas',
  );
async function conectar(d) {
  const itemId = d.itemId.trim();
  await enviar('POST', 'conexoes', { itemId }, 'Instituição conectada');
  const repetida = conexoesRepetidas(dados).find((c) => c.nova.id === itemId.toLowerCase());
  if (repetida) juntarBancos(repetida);
}
async function sincronizar(botao) {
  botao.disabled = true;
  botao.textContent = 'Buscando…';
  try {
    await enviar('POST', 'sincronizar', {}, 'Dados atualizados');
  } catch (x) {
    avisar(x.message);
    desenhar();
  }
}
const juntarBancos = ({ antiga, nova }) =>
  confirmar(
    `${nova.instituicao} já estava conectado`,
    'As duas conexões trazem a mesma conta, e os valores contam em dobro. Ao juntar, a mais nova fica com todo o histórico, os nomes, as categorias e as notas, e a antiga sai do app.',
    'Juntar as duas',
    () => enviar('POST', 'juntar', { antiga: antiga.id, nova: nova.id }, 'Conexões juntadas'),
  );
const desconectar = (id) =>
  confirmar(
    'Remover esta instituição?',
    'Contas, extrato, cartões e investimentos dela saem do app, com as suas edições. Um banco conectado de novo só traz os últimos 12 meses.\n\nSe a ideia é trocar a conexão, conecte a nova antes: o app oferece juntar as duas, sem perder nada.\n\nA autorização no Passport continua até você revogar por lá.',
    'Remover',
    () => enviar('DELETE', `conexoes/${id}`, {}, 'Instituição removida'),
  );
const tirarCredenciais = () =>
  confirmar(
    'Remover as credenciais?',
    'O app para de buscar dados novos. O que já foi trazido continua aqui. Para revogar o acesso de vez, use também a página Acesso via API do Passport.',
    'Remover',
    () => enviar('DELETE', 'pluggy', {}, 'Credenciais removidas'),
  );

/* ---------- regras e categorias ---------- */
const linhaComRemover = (nome, detalhe, caminho) =>
  html`<li><div class="item">
    <span class="nome">${nome}</span>
    <button class="elo" data-tirar="${caminho}">Remover</button>
    <span class="sub">${detalhe}</span>
  </div></li>`;
function colunaRegras() {
  const nomeDe = (id) => dados.categoriasTodas.find((c) => c.id === id)?.nome,
    linhas = dados.regras.map((r) => linhaComRemover(`Contém "${r.texto}"`, nomeDe(r.categoriaId), `regras/${r.id}`));
  return html`<div>
    <div class="topo"><h2>Regras de categoria</h2><button class="elo" data-acao="nova-regra">Nova regra</button></div>
    ${linhas.length ? html`<ul class="lista">${linhas}</ul>` : html`<p class="vazio">Ao mudar a categoria de um lançamento, marque "usar sempre" para criar uma regra.</p>`}
  </div>`;
}
function colunaCategorias() {
  const linhas = dados.categorias.map((c) => linhaComRemover(c.nome, inicial(c.tipo), `categorias/${c.id}`));
  return html`<div>
    <div class="topo"><h2>Minhas categorias</h2><button class="elo" data-acao="nova-categoria">Nova categoria</button></div>
    ${linhas.length ? html`<ul class="lista">${linhas}</ul>` : html`<p class="vazio">O app já vem com 28 categorias. Crie as que faltarem para você.</p>`}
  </div>`;
}
function novaRegra() {
  const campos = html`${campoTexto('texto', 'Quando a descrição contiver', '', 80)}
    ${campoLista('categoria', 'categoriaId', 'Usar a categoria', opcoesCategoria(''))}`;
  abrir('Nova regra', campos, (d) =>
    enviar('POST', 'regras', { texto: d.texto.trim(), categoriaId: d.categoriaId }, 'Regra salva'),
  );
}
function novaCategoria() {
  const tipos = [
    ['despesa', 'Despesa'],
    ['receita', 'Receita'],
  ];
  const campos = html`${campoTexto('nome', 'Nome', '', 40)}${campoEscolha('tipo', 'Tipo', tipos, 'despesa')}`;
  abrir('Nova categoria', campos, (d) =>
    enviar('POST', 'categorias', { nome: d.nome.trim(), tipo: d.tipo }, 'Categoria criada'),
  );
}
const tirar = (caminho) =>
  confirmar(
    'Remover?',
    `Os lançamentos voltam para a categoria automática.${caminho.startsWith('categorias') ? ' Regras e limites desta categoria também saem.' : ''}`,
    'Remover',
    () => enviar('DELETE', caminho, {}, 'Removido'),
  );

/* ---------- backup e acesso ---------- */
function secaoBackup() {
  const feito = dados.backupEm,
    atrasado = !feito || diasEntre(dataLocal(new Date(feito)), hoje) >= DIAS_DE_BACKUP;
  return html`<section class="faixa">
    <h2 class="topo">Backup</h2>
    <p class="texto">Seus dados existem só neste aparelho, e apagar o app da Tela de Início apaga tudo. Guarde uma cópia no app Arquivos ou no iCloud Drive. Ela é criptografada com a sua senha.</p>
    <p class="pequeno ultimo-backup ${atrasado ? 'alerta' : 'suave'}">${feito ? `Último backup em ${dataEHora(feito)}` : 'Nenhum backup feito ainda'}</p>
    <div class="acoes">
      <button class="botao cheio" data-acao="fazer-backup">Fazer backup</button>
      <button class="botao" data-acao="restaurar">Restaurar</button>
    </div>
  </section>`;
}
async function fazerBackup() {
  try {
    const { nome, conteudo } = await chamar('GET', '/api/backup');
    if (await entregar(nome, conteudo, 'application/json')) await enviar('POST', 'backup-feito', {}, 'Backup feito');
  } catch (x) {
    avisar(x.message);
  }
}
const secaoAcesso = () =>
  html`<section class="faixa">
    <h2 class="topo">Acesso ao app</h2>
    <div class="acoes">
      ${aparelho && rosto.botaoDoRosto()}
      <button class="botao" data-acao="trocar-senha">Trocar senha</button>
      <button class="botao" data-acao="sair">${aparelho ? 'Bloquear' : 'Sair'}</button>
      ${aparelho && html`<button class="botao perigo" data-acao="apagar-tudo">Apagar tudo</button>`}
    </div>
    <p class="suave pequeno mt-16">${aparelho && 'O app se bloqueia depois de 5 minutos em segundo plano. '}Versão ${VERSAO}.${aparelho && ' Quando houver uma nova, ela entra ao fechar o app e abrir de novo.'}</p>
  </section>`;
function trocarSenha() {
  const campos = html`${campoSenha('atual', 'Senha atual', 'current-password')}
    ${campoSenha('nova', 'Senha nova', 'new-password')}
    <p class="suave pequeno">${aparelho ? 'Backups antigos continuam abrindo só com a senha antiga. Faça um novo depois de trocar.' : 'Os outros aparelhos vão precisar entrar de novo.'}${dados.rosto === 'ativo' && ` O ${rosto.NOME_DO_ROSTO} desliga, e você pode ativar de novo em seguida.`}</p>`;
  abrir('Trocar senha', campos, (d) => enviar('PUT', 'senha', d, 'Senha trocada'));
}

export const acoes = {
  ...rosto.acoes,
  sincronizar,
  'trocar-credenciais': tirarCredenciais,
  'nova-regra': novaRegra,
  'nova-categoria': novaCategoria,
  'fazer-backup': fazerBackup,
  'trocar-senha': trocarSenha,
};
export const toques = {
  juntar: (id) => juntarBancos(conexoesRepetidas(dados).find((c) => c.antiga.id === id)),
  desconectar,
  tirar,
};
export const envios = { credenciais: guardarCredenciais, conectar };
