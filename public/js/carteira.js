// Lê a posição de investimentos de um arquivo da corretora, do banco ou da B3 e a deixa pronta para conferir. Nada é gravado aqui.
import { abrirArquivo, emTabela } from './documento.js';
import { dataValida, lerValor, normalizar, soma } from './nucleo.js';
import { dataDoExcel } from './planilha.js';

/* ---------- que tipo de investimento é ---------- */
export const CLASSES_A_MAO = [['CRIPTO', 'Cripto'], ['STOCK', 'Ações'], ['REAL_ESTATE_FUND', 'Fundos imobiliários'], ['ETF', 'ETFs e BDRs'], ['TREASURY', 'Tesouro Direto'], ['CDB', 'Renda fixa bancária'], ['DEBENTURES', 'Crédito privado'], ['MUTUAL_FUND', 'Fundos'], ['RETIREMENT', 'Previdência'], ['STRUCTURED_NOTE', 'COE'], ['OUTROS', 'Outros']];
const TICKER = /\b([A-Z]{4})(\d{1,2})F?\b/, UNITS = 'TAEE SANB KLBN BPAC SAPR ENGI ALUP IGTI BRBI RNEW', ETFS = 'BOVA BOVV BOVX IVVB SPXI SPXR SMAL SMAC HASH ETHE BITH QBTC NASD GOLD DIVO PIBB XFIX IMAB IRFM B5P2 FIXA LFTS LFTB WRLD ACWI XINA EURP NDIV TECK ECOO ISUS FIND MATB GOVE BRAX BBSD';
export const tickerDe = (...textos) => { for (const t of textos) { const m = String(t ?? '').match(TICKER); if (m) return m[1] + m[2]; } return null; };
const SECOES = [ // título de um bloco do arquivo, ou nome de uma aba
  ['REAL_ESTATE_FUND', /imobiliari|\bfiis?\b/], ['ETF', /\betfs?\b|\bbdrs?\b/], ['TREASURY', /tesouro|titulos? publicos?/], ['RETIREMENT', /previdencia/], ['CRIPTO', /cripto/], ['STRUCTURED_NOTE', /\bcoes?\b|estruturad/],
  ['DEBENTURES', /debenture|credito privado|\bcri\b|\bcra\b/], ['STOCK', /\bacoes\b|renda variavel/], ['CDB', /renda fixa|emissao bancaria|\bcdbs?\b|letras? de credito/], ['MUTUAL_FUND', /\bfundos?\b/],
];
const daSecao = (s) => SECOES.find(([, re]) => re.test(normalizar(s)))?.[0] ?? null;
export function classificar(nome, codigo, ...secoes) {
  const t = normalizar(nome), ticker = tickerDe(codigo, nome), titulos = secoes.map(daSecao).filter(Boolean), secao = titulos[0];
  if (/\b(vgbl|pgbl|previdencia|prev)\b/.test(t)) return 'RETIREMENT';
  if (/\bcoe\b/.test(t)) return 'STRUCTURED_NOTE';
  if (ticker) {
    const [, raiz, n] = ticker.match(/^([A-Z]{4})(\d+)$/);
    if (/^([3-8])$/.test(n)) return 'STOCK';
    if (/^3[1-59]$/.test(n)) return 'ETF'; // BDR
    if (ETFS.includes(raiz) || /\betf\b|ishares|\bindex\b|\bindice\b/.test(t)) return 'ETF';
    if (UNITS.includes(raiz) || /\bunit\b/.test(t)) return 'STOCK';
    // Na planilha da B3, a aba "Fundo de Investimento" traz os imobiliários.
    return ['STOCK', 'ETF'].includes(secao) ? secao : 'REAL_ESTATE_FUND';
  }
  if (/\b(debenture\w*|deb|cri|cra|cdca|fidc)\b/.test(t)) return 'DEBENTURES';
  if (/\b(fi|fic|fif|fia|fim|firf|ficfi|fundos?|cic)\b/.test(t)) return /imobiliari|\bfii\b/.test(t) ? 'REAL_ESTATE_FUND' : 'MUTUAL_FUND';
  if (/\bfiis?\b/.test(t)) return 'REAL_ESTATE_FUND';
  if (/\btesouro\b|\b(lft|ltn|ntn ?-? ?[bcf]\w*)\b/.test(t)) return 'TREASURY';
  if (/\b(cdbs?|rdbs?|lcis?|lcas?|lcd|lig|lc|lf|letras?)\b|poupanca|caixinha|cofrinho|porquinho/.test(t)) return 'CDB';
  if (/\b(bitcoin|btc|ethereum|eth|usdt|usdc|solana|cripto\w*)\b/.test(t)) return 'CRIPTO';
  return secao ?? 'OUTROS';
}

/* ---------- de que instituição é ---------- */
const CONHECIDAS = [['XP', /\bxp (investimentos|cctvm|inc)|\bxpi\b/], ['Rico', /\brico (investimentos|corretora|com vc)/], ['Clear', /\bclear corretora/], ['BTG Pactual', /\bbtg\b/], ['Nu Invest', /\bnu ?invest\b|\beasynvest\b/], ['Nubank', /\bnubank\b/], ['Itaú', /\bitau\b/], ['Bradesco', /\bbradesco\b/], ['Ágora', /\bagora (investimentos|corretora)/],
  ['Santander', /\bsantander\b/], ['Banco do Brasil', /\bbanco do brasil\b|\bbb investimentos\b/], ['Caixa', /\bcaixa (economica|asset)/], ['Inter', /\b(banco|inter) (inter|dtvm|invest)/], ['C6 Bank', /\bc6\b/], ['Genial', /\bgenial\b/], ['Órama', /\borama\b/], ['Toro', /\btoro\b/], ['Warren', /\bwarren\b/], ['Avenue', /\bavenue\b/], ['Safra', /\bsafra\b/],
  ['Guide', /\bguide investimentos/], ['Ativa', /\bativa investimentos/], ['Terra', /\bterra investimentos/], ['Mercado Bitcoin', /\bmercado bitcoin\b/], ['Binance', /\bbinance\b/], ['PagBank', /\bpagbank\b/], ['PicPay', /\bpicpay\b/], ['Mercado Pago', /\bmercado pago\b/], ['Sofisa', /\bsofisa\b/], ['Daycoval', /\bdaycoval\b/], ['Banrisul', /\bbanrisul\b/], ['Sicredi', /\bsicredi\b/], ['Sicoob', /\bsicoob\b/]];
/** A corretora que o arquivo mais cita. Com mais de uma empatada, melhor não adivinhar. */
function citada(linhas) {
  const topo = linhas.slice(0, 40), conte = (ls) => CONHECIDAS.map(([nome, re]) => [nome, ls.filter((l) => re.test(l)).length]).filter(([, q]) => q).sort((a, b) => b[1] - a[1]);
  for (const ls of [topo, linhas]) { const c = conte(ls); if (c.length && (c.length === 1 || c[0][1] > c[1][1])) return c[0][0]; }
  return null;
}
const GENERICO = new Set('banco corretora investimentos investimento cctvm ctvm dtvm cvm s a sa ltda distribuidora titulos valores mobiliarios pagamento pagamentos instituicao de do da e brasil inc bank'.split(' ')), MESMA = { nubank: 'nu', nuinvest: 'nu', easynvest: 'nu', rico: 'xp', clear: 'xp', xpi: 'xp' };
/** "XP INVESTIMENTOS CCTVM S/A" e "XP" são a mesma casa. */
export function casa(nome) {
  const t = normalizar(nome); if (!t) return null;
  if (/banco do brasil|\bbb\b/.test(t)) return 'bb';
  const p = t.split(/[^a-z0-9]+/).filter((x) => x && !GENERICO.has(x)), um = p[0] === 'mercado' ? p.slice(0, 2).join(' ') : p[0];
  return MESMA[um] ?? um ?? t;
}

/* ---------- a tabela ---------- */
const DINHEIRO = /^[-−–]?\s?(R\$|US\$|USD|BRL)?\s?[-−–]?\s?(\d{1,3}(\.\d{3})+|\d+),\d{2}$/i;
const NOMES = [/^produto/, /^(titulo|papel|investimento)/, /^ativo/, /^(nome|fundo|descricao|aplicacao)/, /^(emissor|empresa|codigo|ticker)/];
const FORA = /preco|\bpu\b|taxa|rentab|variac|%|percentual|alocac|indexador|emissao|disponivel|bloquead|\bir\b|\biof\b|imposto|provision|resultado|lucro|carencia|liquidez|\bdata\b|aliquota|conta|cnpj|isin|tipo|motivo|escriturador|contraparte|natureza/;
const VALORES = [/liquid[oa]/, /mercado|mtm|atual(?!izado curva)|^posicao$|^saldo( total| em r\$)?$/, /curva/, /brut[oa]|financeiro|patrimonio/, /^(valor|total)( total)?( ?\(?(em )?r\$\)?)?$/];
/** O que uma coluna guarda, pelo nome dela. */
function papel(texto) {
  const t = normalizar(texto).replace(/[:*]/g, '').trim(); if (!t || t.length > 60) return null;
  if (/^[-\d.,]+ ?% ?\|/.test(t)) return null; // "36,6% | Renda Variável": título do bloco, no lugar do nome da coluna
  if (/aplicad[oa]|investid[oa]|valor de compra|aquisicao|^custo( total)?$|^(valor )?principal$|^valor original/.test(t) && !/data/.test(t)) return { tipo: 'aplicado' };
  if (/venc/.test(t)) return { tipo: 'vencimento' };
  if (/^(instituicao|corretora|custodiante)/.test(t)) return { tipo: 'instituicao' };
  if (/^(codigo de negociacao|ticker|codigo do ativo)/.test(t)) return { tipo: 'codigo' };
  if (/^(quantidade|qtde?\b|qtd|cotas)/.test(t) && !/disponivel|bloquead/.test(t)) return { tipo: 'quantidade' };
  if (/(ultim[oa]|atual|fechamento|mercado).*(preco|cotacao|cota)|(preco|cotacao|cota).*(ultim|atual|fechamento|mercado)/.test(t)) return { tipo: 'preco' };
  if (!FORA.test(t) && /valor|saldo|posicao|total|financeiro|patrimonio/.test(t)) { const grau = VALORES.findIndex((r) => r.test(t)); if (grau >= 0) return { tipo: 'valor', grau, dolar: /us\$|usd|dolar/.test(t) }; }
  const nome = NOMES.findIndex((r) => r.test(t)); if (nome >= 0) return { tipo: 'nome', grau: nome };
  return FORA.test(t) ? { tipo: 'fora' } : null;
}
const temLetras = (s) => typeof s === 'string' && /[a-zà-ú]{2}/i.test(s), ehValor = (c) => typeof c.t === 'number' || DINHEIRO.test(c.t);
function cabecalhoDe(celulas) {
  if (celulas.length < 2 || celulas.slice(1).some(ehValor) || typeof celulas[0].t === 'number') return null;
  const colunas = celulas.map((c) => ({ ...c, papel: papel(c.t) })), sabidas = colunas.filter((c) => c.papel);
  if (!sabidas.some((c) => c.papel.tipo === 'valor') || sabidas.length < 2) return null;
  // Sem uma coluna com nome conhecido, vale a primeira: há planilhas em que ela traz o título do bloco.
  if (!sabidas.some((c) => c.papel.tipo === 'nome')) { const c = colunas.find((x) => !x.papel) ?? null; if (!c) return null; c.papel = { tipo: 'nome', grau: 9 }; c.titulo = true; }
  return colunas;
}
const TITULO = /^(minhas? |meus |carteira de |posicao (em|de) |total (em|de) )?(acoes|renda (fixa|variavel)( \w+)?|tesouro direto|titulos? publicos?|fundos?( de)?( investimentos?)?( imobiliarios?)?( [a-z ]{0,25})?|fiis?|etfs?|bdrs?|previdencia( privada)?|criptoativos|criptomoedas|coes?|produtos? estruturados?|credito privado|debentures|emissao bancaria|emprestimos? de ativos|aluguel( de acoes)?)$/;
const PULAR = /\b(proventos?|dividendos?|movimentac\w*|lancamentos|negociac\w*|notas? de corretagem|distribuicoes|provisionad\w*|saldo em conta|conta corrente|rendimentos pagos)\b/, TOTAL = /^(sub ?-?total|total|soma|saldo total|patrimonio|valor total)\b/, EMPRESTIMO = /emprestimo|aluguel/;
const semNumeros = (s) => normalizar(s).replace(/^[-\d.,]+ ?% ?\|? ?/, '').replace(/(r\$ ?)?[-\d.,]+ ?%?/g, ' ').replace(/[|:()]/g, ' ').replace(/ +/g, ' ').trim();
const emCentavos = (v) => (typeof v === 'number' ? Math.round(v * 100) : DINHEIRO.test(v) || /^(R\$ ?)?-?\d[\d.]*$/.test(v) ? lerValor(String(v).replace(/US\$|USD|BRL/i, '').replace('–', '-')) : null);
const numero = (v) => (typeof v === 'number' ? v : /^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(v ?? '') ? Number(v.replaceAll('.', '').replace(',', '.')) : null);
function dataDe(v) { if (typeof v === 'number') return dataDoExcel(v); const m = String(v ?? '').match(/(\d{2})[/.-](\d{2})[/.-](20\d{2})/), d = m ? `${m[3]}-${m[2]}-${m[1]}` : String(v ?? '').slice(0, 10); return dataValida(d) ? d : null; }

/** Liga cada célula da linha à coluna do cabeçalho em que ela está. No PDF, pela posição na página. */
function porColuna(cab, celulas) {
  const r = new Map(), longe = (a, b) => Math.max(0, a.x - b.fim, b.x - a.fim), meio = (a) => (a.x + a.fim) / 2;
  for (const c of celulas) {
    const col = cab.map((k) => ({ k, d: longe(k, c), m: Math.abs(meio(k) - meio(c)) })).sort((a, b) => a.d - b.d || a.m - b.m)[0]; if (col.d > 60) continue;
    const antes = r.get(col.k); if (!antes) r.set(col.k, { t: c.t, d: col.d, m: col.m }); else if (temLetras(antes.t) && temLetras(c.t)) antes.t += ` ${c.t}`; else if (col.d < antes.d || (col.d === antes.d && col.m < antes.m)) r.set(col.k, { t: c.t, d: col.d, m: col.m });
  }
  return r;
}
/** `fileiras`: [{ aba, celulas: [{ t, x, fim }] }] → posições encontradas. */
export function lerPosicoes(fileiras, hoje) {
  const achadas = [], soltas = [], totais = []; let cab = null, secao = '', sub = '', aba = null, pular = false, extrato = false, emDolar = 0;
  for (const [i, f] of fileiras.entries()) {
    if (f.aba !== aba) { aba = f.aba; cab = null; secao = sub = ''; extrato = false; pular = PULAR.test(normalizar(aba)); }
    const celulas = f.celulas.filter((c) => c.t !== '' && !/^[-–—]$/.test(c.t)); if (!celulas.length) continue;
    // Data, histórico e valor: é uma lista de movimentações, e não a posição.
    const nomes = celulas.map((c) => normalizar(c.t)); if (nomes.some((t) => /^data( d[aeo])?( (mov\w*|lancamento|operacao|transacao|evento|liquidacao))?$/.test(t)) && nomes.some((t) => /^(valor|historico|descricao|lancamento|evento|movimentacao)/.test(t)) && !nomes.some((t) => /quantidade|qtd|vencimento|aplicado|preco|saldo atual|posicao/.test(t))) { cab = null; extrato = true; continue; }
    let novo = cabecalhoDe(celulas);
    if (novo) {
      // Cabeçalho escrito em duas linhas: "Valor" em cima, "líquido" embaixo.
      const outra = fileiras[i + 1]?.celulas ?? [];
      if (f.pdf && outra.length && outra.every((c) => temLetras(c.t) && !/\d/.test(c.t) && c.t.length < 25 && novo.some((k) => k.x < c.fim && c.x < k.fim))) novo = cabecalhoDe(celulas.map((k) => ({ ...k, t: [k.t, ...outra.filter((c) => k.x < c.fim && c.x < k.fim).map((c) => c.t)].join(' ') }))) ?? novo;
      extrato = false; cab = novo; sub = novo.find((c) => c.titulo)?.t ?? ''; continue;
    }
    const primeira = celulas[0], texto = temLetras(primeira.t) ? semNumeros(primeira.t) : '', valores = celulas.filter(ehValor);
    if (texto && TOTAL.test(texto)) { totais.push(...valores.map((c) => emCentavos(c.t)).filter((v) => v > 0)); continue; }
    if (texto && celulas.length - 1 <= valores.length + 1 && valores.length <= 2) {
      if (TITULO.test(texto)) { secao = primeira.t; pular = extrato = false; sub = ''; if (valores.length) totais.push(...valores.map((c) => emCentavos(c.t)).filter((v) => v > 0)); continue; }
      if (!valores.length && texto.length < 60 && PULAR.test(texto)) { pular = true; continue; }
    }
    if (pular || extrato) continue;
    const dolar = celulas.some((c) => typeof c.t === 'string' && /us\$|\busd\b/i.test(c.t)), emprestimo = [secao, aba, sub].some((s) => EMPRESTIMO.test(normalizar(s)));
    if (cab) {
      const m = porColuna(cab, celulas), pega = (tipo) => cab.filter((c) => c.papel?.tipo === tipo).sort((a, b) => (a.papel.grau ?? 0) - (b.papel.grau ?? 0)).filter((c) => m.has(c)).map((c) => ({ t: m.get(c).t, c }));
      const nome = pega('nome').find((x) => temLetras(x.t))?.t, codigo = pega('codigo')[0]?.t, rotulo = nome ?? codigo; if (!temLetras(rotulo)) continue;
      if (TITULO.test(semNumeros(rotulo)) || TOTAL.test(semNumeros(rotulo))) continue;
      let v = null, us = dolar; for (const x of pega('valor')) { const c = emCentavos(x.t); if (c != null) { v = c; us ||= x.c.papel.dolar; break; } }
      const qtd = numero(pega('quantidade')[0]?.t), preco = numero(typeof pega('preco')[0]?.t === 'string' ? pega('preco')[0].t.replace(/^R\$\s?/, '') : pega('preco')[0]?.t);
      if (v == null && qtd && preco) v = Math.round(qtd * preco * 100);
      if (!(v > 0)) continue;
      if (us) { emDolar++; continue; }
      achadas.push({ rotulo, codigo, valor: v, aplicado: pega('aplicado').map((x) => emCentavos(x.t)).find((x) => x > 0) ?? null, vencimento: pega('vencimento').map((x) => dataDe(x.t)).find(Boolean) ?? null, instituicao: pega('instituicao')[0]?.t ?? null, secoes: [secao, sub, aba], emprestimo });
    } else if (texto && valores.length && (daSecao(secao) || classificar(primeira.t, null) !== 'OUTROS')) {
      if (dolar) { emDolar++; continue; }
      soltas.push({ rotulo: primeira.t, celulas, valores: valores.map((c) => emCentavos(c.t)), secoes: [secao, aba], emprestimo });
    }
  }
  // Sem cabeçalho reconhecido: vale a coluna que fecha com um total escrito no arquivo; senão, quantidade × preço ou o maior valor.
  for (const q of new Set(soltas.map((s) => s.valores.length))) {
    const grupo = soltas.filter((s) => s.valores.length === q), certa = Array.from({ length: q }, (_, k) => q - 1 - k).find((k) => totais.includes(soma(grupo, (s) => s.valores[k])));
    for (const s of grupo) { const v = certa != null ? s.valores[certa] : Math.max(...s.valores); if (v > 0) achadas.push({ ...s, codigo: null, valor: v, aplicado: null, vencimento: null, instituicao: null, incerta: certa == null && q > 1 }); }
  }
  const vistas = new Set(), posicoes = achadas.map((a) => {
    const datas = a.vencimento ? [] : (a.celulas?.map((c) => c.t) ?? [a.rotulo]).map(dataDe).filter((d) => d && d > hoje), ticker = tickerDe(a.codigo, a.rotulo);
    const limpo = a.rotulo.replace(/^[-\d.,]+ ?% ?\| ?/, '').replace(/\s+/g, ' ').trim(), nome = (ticker && !limpo.toUpperCase().includes(ticker) ? `${ticker} - ${limpo}` : limpo).slice(0, 120), instituicao = a.instituicao ? CONHECIDAS.find(([, re]) => re.test(normalizar(a.instituicao)))?.[0] ?? String(a.instituicao).trim().slice(0, 60) : null;
    const vencimento = a.vencimento ?? (datas.length === 1 ? datas[0] : null), chave = [normalizar(nome), casa(instituicao), a.valor, vencimento].join('|'), repetida = vistas.has(chave); vistas.add(chave);
    return { nome, ticker, subtipo: classificar(nome, ticker, ...a.secoes), instituicao, saldo: a.valor, aplicado: a.aplicado, vencimento, emprestimo: a.emprestimo, incerta: Boolean(a.incerta), repetida };
  });
  return { posicoes, totais: [...new Set(totais)], emDolar };
}
const emX = (linhas, aba = null) => linhas.map((l) => ({ aba, celulas: l.map((t, i) => ({ t: typeof t === 'string' ? t.trim() : t, x: i, fim: i + 0.9 })) }));
export async function lerInvestimentos(arquivo, { hoje, senha }) {
  const a = await abrirArquivo(arquivo, senha);
  if (a.formato === 'ofx') throw new Error('Este arquivo é um extrato de conta, sem investimentos. Baixe a posição da carteira.');
  const fileiras = a.formato === 'pdf' ? a.celulas.map((celulas) => ({ aba: null, pdf: true, celulas })) : a.formato === 'planilha' ? a.abas.flatMap((x) => emX(x.linhas, x.nome)) : emX(emTabela(a.texto));
  const lido = lerPosicoes(fileiras, hoje), linhas = fileiras.map((f) => normalizar(f.celulas.map((c) => c.t).join(' ')));
  if (!lido.posicoes.length) throw new Error(lido.emDolar ? 'Este arquivo só tem posições em dólar, que o app não soma. Adicione à mão, pelo valor em reais.' : 'Não reconheci nenhum investimento neste arquivo. Baixe a posição da carteira, e não o extrato de movimentações. Se for ela, tente em Excel.');
  return { ...lido, instituicao: lido.posicoes.some((p) => p.instituicao) ? null : citada(linhas) };
}

/* ---------- o que já está no app ---------- */
const chaveDe = (nome) => tickerDe(nome) ?? normalizar(nome).replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Diz, de cada posição lida, se ela atualiza uma que você já tem, se já vem de uma instituição conectada ou se é nova.
 * `ausentes` são as cadastradas à mão, das mesmas instituições, que não vieram no arquivo.
 */
export function cotejar(lidas, e, padrao = null) {
  const aMao = e.investimentos.filter((i) => i.origem === 'manual'), conectados = e.investimentos.filter((i) => i.origem !== 'manual'), casas = new Map(conectados.filter((i) => i.instituicao).map((i) => [casa(i.instituicao), i.instituicao])), usados = new Set();
  const itens = lidas.map((p) => ({ ...p, instituicao: p.instituicao ?? (padrao || null) })), custo = (p, i) => (p.vencimento && i.vencimento && p.vencimento !== i.vencimento ? 1e12 : 0) + (casa(i.instituicao) === casa(p.instituicao) ? 0 : 1e11) + Math.abs(p.saldo - i.saldo);
  const pares = itens.flatMap((p) => aMao.filter((i) => chaveDe(i.nome) === chaveDe(p.nome) && (!i.instituicao || !p.instituicao || casa(i.instituicao) === casa(p.instituicao))).map((i) => ({ p, i, c: custo(p, i) }))).filter((x) => x.c < 1e12).sort((a, b) => a.c - b.c), atual = new Map();
  for (const { p, i } of pares) if (!atual.has(p) && !usados.has(i)) { atual.set(p, i); usados.add(i); }
  const prontas = itens.map((p) => {
    const daCasa = casas.get(casa(p.instituicao)), igual = !p.instituicao && conectados.find((i) => chaveDe(i.nome) === chaveDe(p.nome));
    return { ...p, atual: atual.get(p) ?? null, conectada: daCasa ?? (igual ? igual.instituicao ?? 'um banco conectado' : null) };
  });
  const doArquivo = new Set(itens.map((p) => casa(p.instituicao)).filter(Boolean));
  return { itens: prontas, ausentes: aMao.filter((i) => !usados.has(i) && i.instituicao && doArquivo.has(casa(i.instituicao))) };
}
