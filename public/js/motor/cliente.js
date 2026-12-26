// Pluggy direto do navegador, com os mesmos métodos do SDK oficial que o app usa.
const PLUGGY = 'https://api.pluggy.ai';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const validade = (jwt) => {
  try {
    return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000;
  } catch {
    return 0;
  }
};

export function criarCliente({ clientId, clientSecret }, { pausa = 1000 } = {}) {
  let chave = null;

  async function pedir(caminho, { corpo, ...cabecalhos } = {}) {
    for (let vez = 0; ; vez++) {
      let r, dados;
      try {
        r = await fetch(`${PLUGGY}/${caminho}`, {
          method: corpo ? 'POST' : 'GET',
          headers: { ...(corpo && { 'content-type': 'application/json' }), ...cabecalhos },
          body: corpo && JSON.stringify(corpo),
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(30_000),
        });
        dados = await r.json();
      } catch (e) {
        // Resposta que não é JSON (uma página de erro, por exemplo) conta pelo status, não como falta de internet.
        if (r && !r.ok && e instanceof SyntaxError) throw { code: r.status };
        if (vez < 2) {
          await esperar(pausa * 2 ** vez);
          continue;
        }
        throw { code: 'SEM_REDE' };
      }
      if (r.ok) return dados;
      if (r.status === 429 && vez < 2) {
        await esperar(pausa * 2 ** (vez + 1));
        continue;
      }
      throw { ...dados, code: r.status };
    }
  }

  async function getApiKey() {
    if (!chave || validade(chave) <= Date.now() + 60_000)
      chave = (await pedir('auth', { corpo: { clientId, clientSecret, nonExpiring: false } })).apiKey;
    return chave;
  }
  async function ler(caminho, parametros = {}) {
    const q = new URLSearchParams(Object.entries(parametros).filter(([, v]) => v != null));
    return pedir(`${caminho}${q.size ? `?${q}` : ''}`, { 'x-api-key': await getApiKey() });
  }
  return {
    getApiKey,
    fetchItem: (id) => ler(`items/${encodeURIComponent(id)}`),
    fetchAccounts: (itemId) => ler('accounts', { itemId }),
    fetchInvestments: (itemId, type, p) => ler('investments', { ...p, itemId, type }),
    fetchCreditCardBills: (accountId, p) => ler('bills', { ...p, accountId }),
    async fetchAllTransactions(accountId, filtros) {
      const tudo = [];
      for (let after = null; ;) {
        const r = await ler('v2/transactions', { ...filtros, accountId, after });
        tudo.push(...r.results);
        const proxima = r.next && new URL(r.next, PLUGGY).searchParams.get('after');
        if (!proxima || proxima === after) return tudo;
        after = proxima;
      }
    },
  };
}
