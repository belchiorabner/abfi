// Esquema e operações comuns. Quem abre o SQLite (node:sqlite no servidor, WebAssembly no iPhone) fornece só o básico.
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessoes (hash TEXT PRIMARY KEY, expira INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS conexoes (
  id TEXT PRIMARY KEY, instituicao TEXT, status TEXT, erro TEXT, avisos TEXT,
  atualizadoEm TEXT, sincronizadoEm TEXT, consentimentoAte TEXT);
CREATE TABLE IF NOT EXISTS contas (
  id TEXT PRIMARY KEY, origem TEXT NOT NULL, conexaoId TEXT REFERENCES conexoes(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL, subtipo TEXT, nome TEXT NOT NULL, final TEXT, instituicao TEXT, moeda TEXT NOT NULL DEFAULT 'BRL',
  saldo INTEGER NOT NULL DEFAULT 0, ativa INTEGER NOT NULL DEFAULT 1,
  limite INTEGER, limiteDisponivel INTEGER, fechamento TEXT, vencimento TEXT, aplicacaoAutomatica INTEGER, lidaEm TEXT);
CREATE TABLE IF NOT EXISTS transacoes (
  id TEXT PRIMARY KEY, contaId TEXT NOT NULL REFERENCES contas(id) ON DELETE CASCADE, origem TEXT NOT NULL,
  data TEXT NOT NULL, dataOrigem TEXT NOT NULL, descricao TEXT NOT NULL, valor INTEGER NOT NULL, moeda TEXT NOT NULL DEFAULT 'BRL',
  status TEXT NOT NULL DEFAULT 'POSTED', categoriaAuto TEXT, pareada INTEGER NOT NULL DEFAULT 0,
  parcela INTEGER, parcelas INTEGER, dataCompra TEXT, serie TEXT,
  categoriaUsuario TEXT, descricaoUsuario TEXT, nota TEXT, ignorada INTEGER NOT NULL DEFAULT 0, sumiuEm TEXT, faturaId TEXT REFERENCES faturas(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS transacoesPorConta ON transacoes (contaId, dataOrigem);
CREATE TABLE IF NOT EXISTS faturas (
  id TEXT PRIMARY KEY, contaId TEXT NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
  vencimento TEXT NOT NULL, fechamento TEXT, total INTEGER NOT NULL, minimo INTEGER, pago INTEGER NOT NULL DEFAULT 0, pagamentos TEXT NOT NULL DEFAULT '[]', recusado TEXT);
CREATE TABLE IF NOT EXISTS investimentos (
  id TEXT PRIMARY KEY, origem TEXT NOT NULL, conexaoId TEXT REFERENCES conexoes(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, tipo TEXT, subtipo TEXT, instituicao TEXT, moeda TEXT NOT NULL DEFAULT 'BRL',
  saldo INTEGER NOT NULL, bruto INTEGER, aplicado INTEGER, resultado INTEGER, quantidade REAL,
  taxa REAL, indexador TEXT, taxaFixa REAL, vencimento TEXT, referencia TEXT);
CREATE TABLE IF NOT EXISTS bens (
  id TEXT PRIMARY KEY, tipo TEXT NOT NULL, nome TEXT NOT NULL, valor INTEGER NOT NULL, divida INTEGER NOT NULL DEFAULT 0, avaliadoEm TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orcamentos (categoriaId TEXT PRIMARY KEY, limite INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS metas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, alvo INTEGER NOT NULL, guardado INTEGER NOT NULL DEFAULT 0, prazo TEXT);
CREATE TABLE IF NOT EXISTS fixas (
  id TEXT PRIMARY KEY, nome TEXT NOT NULL, valor INTEGER NOT NULL, dia INTEGER NOT NULL, texto TEXT,
  noCartao INTEGER NOT NULL DEFAULT 0, criadaEm TEXT NOT NULL, meses TEXT NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS regras (id TEXT PRIMARY KEY, texto TEXT NOT NULL, categoriaId TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categorias (id TEXT PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS historico (data TEXT PRIMARY KEY, contas INTEGER NOT NULL, cartoes INTEGER NOT NULL, investimentos INTEGER NOT NULL, bens INTEGER NOT NULL DEFAULT 0);
`;

/** Colunas que não existiam nas primeiras versões: bancos e backups antigos ganham a coluna ao abrir. */
const NOVAS = [
  ['historico', 'bens', 'INTEGER NOT NULL DEFAULT 0'],
  ['contas', 'lidaEm', 'TEXT'], // última leitura completa do extrato
  ['transacoes', 'sumiuEm', 'TEXT'], // o banco deixou de mandar: sai das telas, mas volta inteiro se reaparecer
  ['transacoes', 'faturaId', 'TEXT REFERENCES faturas(id) ON DELETE CASCADE'], // compra lida do arquivo desta fatura
  ['faturas', 'recusado', 'TEXT'], // débito que você disse não ser o pagamento desta fatura
];

/** `motor`: { exec(sql), todos(sql, p), um(sql, p), executar(sql, p) }. */
export function criarBanco(motor) {
  motor.exec('PRAGMA foreign_keys = ON;');
  motor.exec(ESQUEMA);
  for (const [tabela, coluna, tipo] of NOVAS)
    if (!motor.um('SELECT 1 AS sim FROM pragma_table_info(?) WHERE name = ?', [tabela, coluna]))
      motor.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${tipo}`);
  const b = {
    todos: (sql, ...p) => motor.todos(sql, p),
    um: (sql, ...p) => motor.um(sql, p),
    executar: (sql, ...p) => motor.executar(sql, p),
    /** Insere ou atualiza só as colunas informadas; as demais (como as edições suas) ficam como estão. */
    gravar(tabela, linha, chave = 'id') {
      const cols = Object.keys(linha),
        outras = cols.filter((c) => c !== chave);
      const sql = `INSERT INTO ${tabela} (${cols}) VALUES (${cols.map(() => '?')}) ON CONFLICT(${chave}) DO ${outras.length ? `UPDATE SET ${outras.map((c) => `${c}=excluded.${c}`)}` : 'NOTHING'}`;
      return b.executar(sql, ...cols.map((c) => linha[c] ?? null));
    },
    transacao(f) {
      motor.exec('BEGIN IMMEDIATE');
      try {
        const r = f();
        motor.exec('COMMIT');
        return r;
      } catch (e) {
        motor.exec('ROLLBACK');
        throw e;
      }
    },
    ajuste: (chave) => b.um('SELECT valor FROM ajustes WHERE chave = ?', chave)?.valor ?? null,
    ajustar: (chave, valor) => b.gravar('ajustes', { chave, valor }, 'chave'),
  };
  return b;
}

/** Primeiro uso: já deixa uma conta manual para o dinheiro em espécie. */
export function iniciar(b) {
  if (!b.um('SELECT 1 AS sim FROM contas LIMIT 1') && !b.ajuste('iniciado'))
    b.gravar('contas', { id: 'c-carteira', origem: 'manual', tipo: 'BANK', nome: 'Carteira' });
  b.ajustar('iniciado', '1');
}
