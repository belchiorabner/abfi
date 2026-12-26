// De onde vêm os dados: do servidor, do próprio aparelho ou, na demonstração, da memória da página.
const marcado = (nome) => document.querySelector(`meta[name="abfi-${nome}"]`) !== null;
export const demo = marcado('demo') || new URLSearchParams(location.search).has('demo');
export const aparelho = !demo && marcado('aparelho');

async function pelaRede(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: metodo === 'GET' ? {} : { 'x-abfi': '1', 'content-type': 'application/json' },
      body: metodo === 'GET' ? undefined : JSON.stringify(corpo ?? {}),
    });
  } catch {
    throw new Error('Sem contato com o servidor do app. Ele está ligado?');
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(dados.erro ?? 'Algo falhou. Tente de novo.'), { status: r.status });
  return dados;
}
const local = aparelho ? await import('./motor/aparelho.js') : null;
export const chamar = demo ? (await import('./demo.js')).chamar : (local?.chamar ?? pelaRede);
/** No aparelho não há servidor buscando dados de tempos em tempos: a busca acontece quando o app abre. */
export const atualizarSePreciso = local?.atualizarSePreciso ?? (async () => false);

/** Entrega um arquivo. No iPhone, pela folha de compartilhar (Salvar em Arquivos); no computador, por download. */
export async function entregar(nome, conteudo, tipo) {
  const arquivo = new File([conteudo], nome, { type: tipo });
  if (navigator.maxTouchPoints > 1 && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(arquivo);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
