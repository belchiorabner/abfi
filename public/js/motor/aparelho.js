// O app inteiro dentro do aparelho: responde às mesmas rotas do servidor, sem servidor.
import { ErroHttp, criarApi } from './api.js';
import { criarBanco, iniciar } from './banco.js';
import { criarCliente } from './cliente.js';
import {
  abrir,
  apagarCofre,
  deArquivo,
  derivar,
  fechar,
  guardarCofre,
  lerCofre,
  paraArquivo,
  reabrir,
} from './cofre.js';
import { hojeEmBrasilia } from './conversao.js';
import { abrirMotor } from './sqlite.js';

const HORA = 3600_000;
let aberto = null; // { motor, b, api, segredo } depois da senha
const recusar = (msg, status = 400) => {
  throw new ErroHttp(status, msg);
};
const conferirSenha = (s) =>
  typeof s === 'string' && s.length >= 8 && s.length <= 200 ? s : recusar('Use uma senha com pelo menos 8 caracteres.');

/** Duas abas gravando o mesmo cofre apagariam o trabalho uma da outra: só uma fica com ele. */
let minhaVez;
function garantirVez() {
  minhaVez ??= new Promise((ok, erro) => {
    if (!navigator.locks) return ok();
    navigator.locks
      .request('abfi-cofre', { signal: AbortSignal.timeout(2500) }, () => {
        ok();
        return new Promise(() => {});
      })
      .catch(() => {
        minhaVez = null;
        erro(new ErroHttp(409, 'O AbFi já está aberto em outra aba. Feche a outra e tente de novo.'));
      });
  });
  return minhaVez;
}

async function montar(segredo, bytes) {
  const motor = await abrirMotor(bytes);
  try {
    const b = criarBanco(motor);
    iniciar(b);
    return { motor, b, segredo, api: criarApi({ b, criarCliente, hoje: hojeEmBrasilia }) };
  } catch (e) {
    motor.fechar();
    throw e;
  }
}

/**
 * Uma gravação por vez, sempre com a versão mais nova do banco. Com `volta`, se a gravação falhar, a memória volta ao
 * que está guardado antes de a fila andar: "não deu para guardar" precisa querer dizer que nada mudou.
 */
let fila = Promise.resolve();
const TROCOU = 'Isto não foi guardado, porque o app foi bloqueado ou recarregado no meio. Tente de novo.';
function salvar(volta = false) {
  const quem = aberto;
  const vez = fila.then(async () => {
    if (aberto !== quem) recusar(TROCOU, 409);
    try {
      await guardarCofre(await fechar(quem.segredo, quem.motor.exportar()));
    } catch (e) {
      console.error(e);
      if (volta) await desfazer(quem);
      recusar('Não deu para guardar neste aparelho. Libere espaço e tente de novo.', 507);
    }
  });
  fila = vez.catch(() => {});
  return vez;
}

/** Fecha um banco que saiu de uso, sem atropelar uma busca que ainda esteja gravando nele. */
const aposentar = (velho) => {
  velho?.api
    .sossegar()
    .then(() => velho.motor.fechar())
    .catch(console.error);
};
async function desfazer(quem) {
  try {
    const guardado = await montar(quem.segredo, await reabrir(await lerCofre(), quem.segredo));
    if (aberto === quem) {
      aberto = guardado;
      aposentar(quem);
    } else guardado.motor.fechar();
  } catch (e) {
    console.error(e);
  }
}
/** O iPhone apaga dados de sites quando falta espaço. Este pedido o faz poupar os do app. */
const proteger = () => {
  navigator.storage?.persist?.().catch(() => {});
};

const ultimaFoto = () => JSON.stringify(aberto.b.um('SELECT * FROM historico ORDER BY data DESC LIMIT 1'));

const rotas = {
  'GET /api/sessao': async () => ({ temSenha: Boolean(aberto || (await lerCofre())), dentro: Boolean(aberto) }),
  async 'POST /api/primeiro-acesso'({ senha }) {
    conferirSenha(senha);
    await garantirVez();
    if (await lerCofre()) recusar('A senha já foi criada.', 409);
    aberto = await montar(await derivar(senha));
    try {
      await salvar();
    } catch (e) {
      aberto = null;
      throw e;
    }
    proteger();
  },
  async 'POST /api/entrar'({ senha }) {
    await garantirVez();
    const r = await abrir((await lerCofre()) ?? recusar('Crie uma senha primeiro.', 409), String(senha ?? ''));
    aberto = await montar((r ?? recusar('Senha incorreta.', 401)).segredo, r.bytes);
    proteger();
  },
  /** Solta a chave e fecha o banco aberto na memória. */
  'POST /api/sair': async () => {
    await fila;
    const quem = aberto;
    aberto = null;
    aposentar(quem);
  },
  async 'PUT /api/senha'({ atual, nova }) {
    conferirSenha(nova);
    await fila;
    if (!(await abrir(await lerCofre(), String(atual ?? '')))) recusar('Senha incorreta.', 401);
    const quem = aberto,
      antigo = quem.segredo;
    quem.segredo = await derivar(nova);
    // Se não der para gravar, a senha que vale continua sendo a que está no cofre.
    try {
      await salvar();
    } catch (e) {
      quem.segredo = antigo;
      throw e;
    }
  },
  'POST /api/backup-feito': async () => {
    aberto.b.ajustar('backupEm', new Date().toISOString());
    await salvar(true);
  },
  async 'GET /api/backup'() {
    await salvar();
    return { nome: `abfi-backup-${hojeEmBrasilia()}.json`, conteudo: paraArquivo(await lerCofre()) };
  },
  async 'POST /api/restaurar'({ arquivo, senha }) {
    const cofre = deArquivo(arquivo) ?? recusar('Este arquivo não é um backup do AbFi.');
    await garantirVez();
    const r =
      (await abrir(cofre, String(senha ?? ''))) ??
      recusar('A senha não abre este backup. Use a que valia quando ele foi feito.', 401);
    let novo;
    try {
      novo = await montar(r.segredo, r.bytes);
    } catch {
      recusar('Este backup está danificado.');
    }
    await fila;
    const antes = aberto;
    aberto = novo;
    try {
      await salvar();
    } catch (e) {
      aberto = antes;
      novo.motor.fechar();
      throw e;
    }
    aposentar(antes);
    proteger();
  },
  async 'POST /api/apagar-tudo'() {
    await garantirVez();
    await fila;
    aberto = null;
    await apagarCofre();
  },
};
const SEM_SENHA = new Set([
  'GET /api/sessao',
  'POST /api/primeiro-acesso',
  'POST /api/entrar',
  'POST /api/restaurar',
  'POST /api/apagar-tudo',
]);

export async function chamar(metodo, caminho, corpo = {}) {
  const rota = `${metodo} ${caminho}`,
    quem = aberto;
  try {
    if (!aberto && !SEM_SENHA.has(rota)) recusar('Entre com a sua senha.', 401);
    if (rotas[rota]) return (await rotas[rota](corpo)) ?? {};
    const antes = metodo === 'GET' ? ultimaFoto() : null;
    const r = await quem.api.atender(metodo, caminho, corpo);
    if (aberto !== quem) recusar(TROCOU, 409);
    // Sem espaço para a foto do dia, o app ainda precisa abrir e mostrar os dados.
    if (antes === null) await salvar(true);
    else if (antes !== ultimaFoto()) await salvar().catch(() => {});
    return metodo === 'GET' ? { ...r, backupEm: aberto.b.ajuste('backupEm') } : r;
  } catch (e) {
    if (e instanceof ErroHttp) throw e;
    console.error(e);
    throw new Error('Algo falhou neste aparelho. Feche o app, abra de novo e tente outra vez.');
  }
}

/** Ao abrir o app: busca se a última leitura tem mais de 6 horas, ou mais de 10 minutos quando falhou. */
export async function atualizarSePreciso() {
  if (!aberto) return false;
  const quem = aberto,
    agora = Date.now();
  const velha = quem.b
    .todos('SELECT erro, sincronizadoEm FROM conexoes')
    .some((c) => agora - Date.parse(c.sincronizadoEm ?? 0) > (c.erro ? HORA / 6 : 6 * HORA));
  if (!velha || !(await quem.api.rodarSincronia()) || aberto !== quem) return false;
  await salvar().catch(() => {}); // sem espaço, mostra os dados novos mesmo assim e busca de novo na próxima vez
  return true;
}
