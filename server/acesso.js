import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const DIAS = 30,
  COOKIE = 'abfi_sessao';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const derivar = (senha, sal) =>
  scryptSync(senha.normalize('NFKC'), sal, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export function criarAcesso(b) {
  let falhas = 0,
    bloqueadoAte = 0;
  const lerCookie = (req) =>
    (req.headers.cookie ?? '')
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
  const cookie = (req, valor, idade) =>
    `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${idade}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  return {
    temSenha: () => b.ajuste('senha') !== null,
    definirSenha(senha) {
      const sal = randomBytes(16);
      b.ajustar('senha', `${sal.toString('hex')}:${derivar(senha, sal).toString('hex')}`);
      b.executar('DELETE FROM sessoes');
    },
    /** true, false ou o número de segundos até poder tentar de novo. */
    conferir(senha) {
      const espera = Math.ceil((bloqueadoAte - Date.now()) / 1000);
      if (espera > 0) return espera;
      const [sal, guardada] = (b.ajuste('senha') ?? ':').split(':').map((h) => Buffer.from(h, 'hex'));
      const ok = guardada.length === 32 && timingSafeEqual(derivar(senha, sal), guardada);
      if (ok) falhas = 0;
      else if (++falhas >= 5) bloqueadoAte = Date.now() + Math.min(15 * 60, 30 * 2 ** (falhas - 5)) * 1000;
      return ok;
    },
    abrir(req) {
      const token = randomBytes(32).toString('base64url');
      b.executar('DELETE FROM sessoes WHERE expira < ?', Date.now());
      b.executar('INSERT INTO sessoes (hash, expira) VALUES (?, ?)', hash(token), Date.now() + DIAS * 86400000);
      return cookie(req, token, DIAS * 86400);
    },
    valida(req) {
      const token = lerCookie(req);
      return Boolean(
        token && b.um('SELECT 1 AS sim FROM sessoes WHERE hash = ? AND expira > ?', hash(token), Date.now()),
      );
    },
    encerrar(req) {
      const token = lerCookie(req);
      if (token) b.executar('DELETE FROM sessoes WHERE hash = ?', hash(token));
      return cookie(req, '', 0);
    },
  };
}
