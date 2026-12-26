// Face ID ou Touch ID: o nome certo em cada aparelho, e ligar e desligar em Conexões.
import { chamar } from '../armazem.js';
import { html } from '../tela.js';
import { abrir, avisar, campoSenha, confirmar, emSeguida, enviar } from './dialogo.js';
import { carregar, dados } from './estado.js';

const iPhone = /iPhone|iPod/.test(navigator.userAgent),
  apple = iPhone || /iPad|Macintosh/.test(navigator.userAgent),
  // Só os iPhones com botão de início, de tela mais curta, usam a digital.
  comprido = Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2;
export const NOME_DO_ROSTO = iPhone ? (comprido ? 'Face ID' : 'Touch ID') : apple ? 'Face ID ou Touch ID' : 'biometria';

export const botaoDoRosto = () =>
  dados.rosto &&
  html`<button class="botao" data-acao="${dados.rosto === 'ativo' ? 'desligar-rosto' : 'ligar-rosto'}">${dados.rosto === 'ativo' ? 'Desligar' : 'Ativar'} ${NOME_DO_ROSTO}</button>`;

function ligar() {
  const campos = html`<p>O app passa a abrir com ${NOME_DO_ROSTO}, e a senha continua valendo. Não a esqueça: só ela abre os backups.</p>
    <p class="alerta">Quem sabe o código do seu aparelho também consegue entrar, porque o aparelho aceita o código quando não reconhece você.</p>
    ${campoSenha('senha', 'Senha do app', 'current-password')}`;
  const conferir = async (d) => {
    await chamar('POST', '/api/rosto', { senha: d.senha });
    emSeguida(reconhecer);
  };
  abrir(`Ativar ${NOME_DO_ROSTO}`, campos, conferir, { botao: 'Continuar' });
}
/** O pedido sai direto do toque neste segundo diálogo, porque o Safari recusa um que chegue atrasado. */
function reconhecer() {
  const campos = html`<p>O aparelho vai guardar uma chave de acesso com o nome AbFi e pedir para reconhecer você. Aceite para terminar.</p>`;
  const pedir = async () => {
    const { falta } = await chamar('PUT', '/api/rosto');
    if (falta) {
      emSeguida(confirmarChave);
      return;
    }
    await pronto();
  };
  abrir('Falta reconhecer você', campos, pedir, { botao: `Usar ${NOME_DO_ROSTO}` });
}
function confirmarChave() {
  const campos = html`<p>A chave foi criada. Confirme mais uma vez, para o app aprender a abrir com ela.</p>`;
  const pedir = async () => {
    await chamar('PUT', '/api/rosto');
    await pronto();
  };
  abrir('Só mais uma vez', campos, pedir, { botao: 'Confirmar' });
}
async function pronto() {
  await carregar();
  avisar(`${NOME_DO_ROSTO} ativado`);
}
const desligar = () =>
  confirmar(
    `Desligar ${NOME_DO_ROSTO}?`,
    'O app volta a abrir só com a senha. A chave de acesso AbFi pode continuar no app Senhas do aparelho, mas não abre mais nada: apague-a por lá, se quiser.',
    'Desligar',
    () => enviar('DELETE', 'rosto', {}, `${NOME_DO_ROSTO} desligado`),
  );

export const acoes = { 'ligar-rosto': ligar, 'desligar-rosto': desligar };
