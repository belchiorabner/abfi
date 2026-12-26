// SQLite em WebAssembly com as mesmas operações do servidor. Fica só na memória; quem grava é o cofre.
let modulo;
function carregarModulo() {
  modulo ??= new Promise((ok, erro) => {
    const pasta = new URL('../../sqlite/', import.meta.url),
      s = document.createElement('script');
    s.src = new URL('sql-wasm-browser.js', pasta);
    s.onload = () => globalThis.initSqlJs({ locateFile: (f) => new URL(f, pasta).href }).then(ok, erro);
    s.onerror = () => erro(new Error('sql-wasm'));
    document.head.append(s);
  }).catch((e) => {
    modulo = null;
    throw e;
  });
  return modulo;
}

/** `SQL` é o módulo sql.js; os testes passam o deles. */
export async function abrirMotor(bytes, SQL) {
  SQL ??= await carregarModulo();
  const db = new SQL.Database(bytes);
  let cache = new Map();
  const preparar = (sql) => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
  const todos = (sql, p, um = false) => {
    const c = preparar(sql),
      linhas = [];
    try {
      c.bind(p);
      while (c.step()) {
        linhas.push(c.getAsObject());
        if (um) break;
      }
    } finally {
      c.reset();
    }
    return linhas;
  };
  return {
    exec: (sql) => {
      db.exec(sql);
    },
    todos: (sql, p) => todos(sql, p),
    um: (sql, p) => todos(sql, p, true)[0] ?? null,
    executar: (sql, p) => {
      todos(sql, p);
    },
    // Exportar descarta os comandos preparados e reabre o banco: o cache e a integridade referencial recomeçam.
    exportar() {
      const b = db.export();
      cache = new Map();
      db.exec('PRAGMA foreign_keys = ON');
      return b;
    },
    fechar() {
      cache = new Map();
      db.close();
    },
  };
}
