// Entrar com Face ID ou Touch ID. O iPhone guarda uma chave de acesso (passkey) e, depois de reconhecer você, devolve um
// segredo que só ela sabe calcular. Esse segredo abre a chave do cofre, que fica no aparelho embrulhada com ele. A senha
// não é guardada em lugar nenhum.
const USO = new TextEncoder().encode('abfi-rosto-1'),
  PRAZO = 60_000;
const sorteio = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Este aparelho consegue? A extensão que devolve o segredo chegou com o iOS 18. */
export async function podeRosto() {
  const P = globalThis.PublicKeyCredential,
    ios = Number(navigator.userAgent.match(/iPhone OS (\d+)_/)?.[1] ?? 99);
  if (!P?.isUserVerifyingPlatformAuthenticatorAvailable || ios < 18) return false;
  try {
    const [temSensor, sabe] = await Promise.all([
      P.isUserVerifyingPlatformAuthenticatorAvailable(),
      P.getClientCapabilities?.(),
    ]);
    return temSensor && sabe?.['extension:prf'] !== false;
  } catch {
    return false;
  }
}

/** Cria a chave de acesso. Devolve { id, sal, segredo }; o segredo vem nulo se o iPhone só o entrega em um segundo pedido. */
export async function criarRosto() {
  const sal = sorteio(32);
  const c = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'AbFi' },
      user: { id: sorteio(16), name: 'AbFi', displayName: 'AbFi' },
      challenge: sorteio(32),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        requireResidentKey: true,
        userVerification: 'required',
      },
      timeout: PRAZO,
      extensions: { prf: { eval: { first: sal } } },
    },
  });
  const prf = c.getClientExtensionResults().prf,
    id = new Uint8Array(c.rawId);
  if (!prf?.enabled && !prf?.results?.first) {
    esquecerNoIphone(id);
    return null;
  }
  return { id, sal, segredo: prf.results?.first ?? null };
}
/** Pede o rosto e devolve o segredo. Tem de sair direto do toque: o Safari recusa um pedido que chega atrasado. */
export async function pedirRosto({ id, sal }) {
  const c = await navigator.credentials.get({
    publicKey: {
      challenge: sorteio(32),
      allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }],
      userVerification: 'required',
      timeout: PRAZO,
      extensions: { prf: { eval: { first: sal } } },
    },
  });
  return c.getClientExtensionResults().prf?.results?.first ?? null;
}
/** Avisa o app Senhas de que esta chave de acesso não serve mais. Nem todo iPhone entende. */
export function esquecerNoIphone(id) {
  const credentialId = btoa(String.fromCharCode(...id))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  globalThis.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId }).catch(() => {});
}

/* ---------- a chave do cofre, embrulhada com o segredo ---------- */
async function doSegredo(segredo, sal) {
  const base = await crypto.subtle.importKey('raw', segredo, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: sal, info: USO },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function embrulhar({ id, sal, segredo }, bits, cofre) {
  const iv = sorteio(12),
    chave = await doSegredo(segredo, sal);
  return {
    id,
    sal,
    iv,
    dados: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: USO }, chave, bits)),
    // A que cofre esta chave pertence: ele muda quando a senha muda ou um backup é restaurado.
    cofre: cofre.sal,
  };
}
export const doCofre = (rosto, cofre) =>
  rosto.cofre.length === cofre.sal.length && rosto.cofre.every((x, i) => x === cofre.sal[i]);
/** A chave do cofre, ou null se o segredo não é o certo. */
export async function desembrulhar(rosto, segredo) {
  try {
    const chave = await doSegredo(segredo, rosto.sal);
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rosto.iv, additionalData: USO }, chave, rosto.dados),
    );
  } catch {
    return null;
  }
}
