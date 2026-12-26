import { readFile } from 'node:fs/promises';
import { existsSync, renameSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarAcesso } from './acesso.js';
import { criarApi, ErroHttp } from '../public/js/motor/api.js';
import { iniciar } from '../public/js/motor/banco.js';
import { hojeEmBrasilia } from '../public/js/motor/conversao.js';
import { abrirBanco } from './banco.js';
import { criarCliente as clientePluggy } from './pluggy.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)),
  PUBLICO = join(RAIZ, 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
};
const SEGURANCA = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

async function lerCorpo(req) {
  const partes = [];
  let n = 0;
  for await (const p of req) {
    if ((n += p.length) > 512 * 1024) throw new ErroHttp(413, 'Pedido grande demais.');
    partes.push(p);
  }
  if (!n) return {};
  try {
    const d = JSON.parse(Buffer.concat(partes).toString('utf8'));
    if (d && typeof d === 'object') return d;
  } catch {
    /* cai no erro abaixo */
  }
  throw new ErroHttp(400, 'Pedido inválido.');
}

export function criarServidor({ b, criarCliente = clientePluggy, ambiente = {}, hoje = hojeEmBrasilia }) {
  const acesso = criarAcesso(b),
    api = criarApi({ b, criarCliente, ambiente, hoje });
  const senhaValida = (s) => {
    if (typeof s !== 'string' || s.length < 8 || s.length > 200)
      throw new ErroHttp(400, 'Use uma senha com pelo menos 8 caracteres.');
    return s;
  };
  const exigirSenha = (s) => {
    const r = acesso.conferir(typeof s === 'string' ? s : '');
    if (typeof r === 'number') throw new ErroHttp(429, `Muitas tentativas. Espere ${r} segundos.`);
    if (!r) throw new ErroHttp(401, 'Senha incorreta.');
  };

  async function atenderApi(req, caminho, cabecalhos) {
    // Cabeçalho próprio: outro site não consegue enviá-lo sem permissão, e este servidor nunca a dá.
    if (req.method !== 'GET' && req.headers['x-abfi'] !== '1') throw new ErroHttp(403, 'Pedido recusado.');
    const corpo = req.method === 'GET' ? {} : await lerCorpo(req);
    switch (`${req.method} ${caminho}`) {
      case 'GET /api/sessao':
        return { temSenha: acesso.temSenha(), dentro: acesso.valida(req) };
      case 'POST /api/primeiro-acesso':
        if (acesso.temSenha()) throw new ErroHttp(409, 'A senha já foi criada.');
        acesso.definirSenha(senhaValida(corpo.senha));
        cabecalhos['Set-Cookie'] = acesso.abrir(req);
        return {};
      case 'POST /api/entrar':
        exigirSenha(corpo.senha);
        cabecalhos['Set-Cookie'] = acesso.abrir(req);
        return {};
      case 'POST /api/sair':
        cabecalhos['Set-Cookie'] = acesso.encerrar(req);
        return {};
    }
    if (!acesso.valida(req)) throw new ErroHttp(401, 'Entre com a sua senha.');
    if (req.method === 'PUT' && caminho === '/api/senha') {
      exigirSenha(corpo.atual);
      acesso.definirSenha(senhaValida(corpo.nova));
      cabecalhos['Set-Cookie'] = acesso.abrir(req);
      return {};
    }
    return api.atender(req.method, caminho, corpo);
  }

  const servidor = createServer(async (req, res) => {
    const cabecalhos = { ...SEGURANCA, 'Cache-Control': 'no-store' };
    const responder = (status, corpo) => {
      res.writeHead(status, cabecalhos);
      res.end(req.method === 'HEAD' ? undefined : corpo);
    };
    try {
      const caminho = new URL(req.url, 'http://x').pathname;
      if (caminho.startsWith('/api/')) {
        const r = await atenderApi(req, caminho, cabecalhos);
        cabecalhos['Content-Type'] = 'application/json; charset=utf-8';
        return responder(200, JSON.stringify(r));
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new ErroHttp(405, 'Método não aceito.');
      const arquivo = normalize(join(PUBLICO, caminho === '/' ? 'index.html' : decodeURIComponent(caminho)));
      if (!arquivo.startsWith(PUBLICO + sep) || !TIPOS[extname(arquivo)]) throw new ErroHttp(404, 'Não encontrado.');
      const dados = await readFile(arquivo).catch(() => {
        throw new ErroHttp(404, 'Não encontrado.');
      });
      cabecalhos['Content-Type'] = TIPOS[extname(arquivo)];
      cabecalhos['Cache-Control'] = 'no-cache';
      responder(200, dados);
    } catch (e) {
      const conhecido = e instanceof ErroHttp || e instanceof URIError;
      if (!conhecido) console.error(e);
      cabecalhos['Content-Type'] = 'application/json; charset=utf-8';
      responder(
        conhecido ? (e.status ?? 400) : 500,
        JSON.stringify({ erro: conhecido && e.status ? e.message : 'Algo falhou no servidor. Tente de novo.' }),
      );
    }
  });
  return { servidor, api };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const env = join(RAIZ, '.env');
  if (existsSync(env)) process.loadEnvFile(env);
  const banco = join(RAIZ, 'data', 'abfi.db'),
    antigo = join(RAIZ, 'data', 'razao.db');
  // O app se chamou Razão no início: quem já tinha dados continua com eles.
  if (!existsSync(banco) && existsSync(antigo))
    for (const f of ['-wal', '-shm', '']) if (existsSync(antigo + f)) renameSync(antigo + f, banco + f);
  const b = abrirBanco(banco);
  iniciar(b);
  const { servidor, api } = criarServidor({ b, ambiente: process.env });
  const porta = Number(process.env.PORT) || 3000,
    host = process.env.HOST || '127.0.0.1';
  servidor.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso. Mude PORT no arquivo .env.` : e);
    process.exit(1);
  });
  servidor.listen(porta, host, () =>
    console.log(`AbFi aberto em http://${host === '0.0.0.0' ? 'localhost' : host}:${porta}`),
  );
  // A Pluggy atualiza os bancos cerca de uma vez por dia; ler a cada 6 horas basta para acompanhar.
  const ler = () => api.rodarSincronia().catch((e) => console.error('Sincronização:', e));
  ler();
  setInterval(ler, 6 * 3600 * 1000).unref();
  for (const sinal of ['SIGINT', 'SIGTERM'])
    process.on(sinal, () => {
      servidor.close(() => {
        b.fechar();
        process.exit(0);
      });
      servidor.closeIdleConnections();
      setTimeout(() => process.exit(0), 3000).unref();
    });
}
