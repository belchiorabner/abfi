import { chmodSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarBanco } from '../public/js/motor/banco.js';

export function abrirBanco(caminho) {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(caminho);
  if (caminho !== ':memory:') chmodSync(caminho, 0o600);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  const cache = new Map();
  const preparar = (sql) => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
  const b = criarBanco({
    exec: (sql) => db.exec(sql),
    todos: (sql, p) =>
      preparar(sql)
        .all(...p)
        .map((l) => ({ ...l })),
    um: (sql, p) => {
      const l = preparar(sql).get(...p);
      return l ? { ...l } : null;
    },
    executar: (sql, p) => preparar(sql).run(...p),
  });
  return { ...b, fechar: () => db.close() };
}
