// O cofre: o banco inteiro vira um único bloco criptografado com a senha (AES-256-GCM, chave derivada por PBKDF2).
const VOLTAS = 600_000;
// O app se chamou Razão no início. Estes dois nomes internos ficam: trocá-los deixaria para trás dados e backups daquela época.
const MARCA = new TextEncoder().encode('razao-cofre-1'),
  BANCO = 'razao';
const sorteio = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Os bytes da chave que a senha gera neste cofre. */
export async function bitsDaSenha(senha, { sal, voltas }) {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(senha.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: voltas }, base, 256);
}
const chaveDe = (bits) => crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
export const derivar = async (senha, sal = sorteio(16), voltas = VOLTAS) => ({
  chave: await chaveDe(await bitsDaSenha(senha, { sal, voltas })),
  sal,
  voltas,
});
export async function fechar({ chave, sal, voltas }, bytes) {
  const iv = sorteio(12);
  return {
    versao: 1,
    sal,
    voltas,
    iv,
    dados: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MARCA }, chave, bytes)),
  };
}
const decifrar = async (cofre, chave) =>
  new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: cofre.iv, additionalData: MARCA }, chave, cofre.dados),
  );
/** Abre de novo um cofre com a chave que já está na memória. */
export const reabrir = (cofre, segredo) => decifrar(cofre, segredo.chave);
/** Devolve a chave e os dados, ou null se estes bytes não abrem o cofre. */
export async function abrirComBits(cofre, bits) {
  const segredo = { chave: await chaveDe(bits), sal: cofre.sal, voltas: cofre.voltas };
  try {
    return { segredo, bytes: await decifrar(cofre, segredo.chave) };
  } catch {
    return null;
  }
}
export const abrir = async (cofre, senha) => abrirComBits(cofre, await bitsDaSenha(senha, cofre));

/* ---------- arquivo de backup: o mesmo cofre, em texto ---------- */
const paraTexto = (u) => {
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
};
const deTexto = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
export const paraArquivo = (c) =>
  JSON.stringify({
    app: 'abfi',
    versao: c.versao,
    voltas: c.voltas,
    sal: paraTexto(c.sal),
    iv: paraTexto(c.iv),
    dados: paraTexto(c.dados),
  });
export function deArquivo(texto) {
  try {
    const a = JSON.parse(texto);
    if (
      !['abfi', 'razao'].includes(a.app) ||
      a.versao !== 1 ||
      !Number.isInteger(a.voltas) ||
      a.voltas < 100_000 ||
      a.voltas > 10_000_000
    )
      throw 0;
    const c = { versao: 1, voltas: a.voltas, sal: deTexto(a.sal), iv: deTexto(a.iv), dados: deTexto(a.dados) };
    if (c.sal.length !== 16 || c.iv.length !== 12 || c.dados.length < 17) throw 0;
    return c;
  } catch {
    return null;
  }
}

/* ---------- onde ele fica no aparelho ---------- */
const pedido = (r) =>
  new Promise((ok, erro) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
let conexao;
async function loja(modo, f) {
  conexao ??= new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cofre');
    r.onsuccess = () => {
      r.result.onclose = () => {
        conexao = null;
      };
      ok(r.result);
    };
    r.onerror = () => {
      conexao = null;
      erro(r.error);
    };
  });
  const t = (await conexao).transaction('cofre', modo, modo === 'readwrite' ? { durability: 'strict' } : undefined);
  const pronto = new Promise((ok, erro) => {
    t.oncomplete = ok;
    t.onabort = t.onerror = () => erro(t.error);
  });
  const [valor] = await Promise.all([pedido(f(t.objectStore('cofre'))), pronto]);
  return valor;
}
export const lerCofre = () => loja('readonly', (s) => s.get('atual'));
export const guardarCofre = (c) => loja('readwrite', (s) => s.put(c, 'atual'));
/** Apaga o cofre e a chave do Face ID, que sem ele não abre nada. */
export const apagarCofre = () => loja('readwrite', (s) => s.clear());
export const lerRosto = () => loja('readonly', (s) => s.get('rosto'));
export const guardarRosto = (r) => loja('readwrite', (s) => s.put(r, 'rosto'));
export const apagarRosto = () => loja('readwrite', (s) => s.delete('rosto'));
