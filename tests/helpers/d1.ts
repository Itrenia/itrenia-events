// Minimal D1 stand-in on node:sqlite, enough to run the real migrations and queries in tests.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

type Row = Record<string, unknown>;

// Older node:sqlite (e.g. Node 22.14) cannot bind D1-style ?1 placeholders: rewrite them to plain ? with args reordered.
function positional(sql: string, args: unknown[]): [string, unknown[]] {
  if (!/\?\d/.test(sql)) return [sql, args];
  const out: unknown[] = [];
  return [sql.replace(/\?(\d+)/g, (_, n) => { out.push(args[Number(n) - 1]); return '?'; }), out];
}

class Stmt {
  db: DatabaseSync; raw: string; sql: string; args: unknown[];
  constructor(db: DatabaseSync, sql: string, args: unknown[] = []) { this.db = db; this.raw = sql; [this.sql, this.args] = positional(sql, args); }
  bind(...args: unknown[]) { return new Stmt(this.db, this.raw, args); }
  async first<T = Row>(): Promise<T | null> { return (this.db.prepare(this.sql).get(...(this.args as never[])) as T | undefined) ?? null; }
  async all<T = Row>() { return { results: this.db.prepare(this.sql).all(...(this.args as never[])) as T[], success: true }; }
  async run() {
    const r = this.db.prepare(this.sql).run(...(this.args as never[]));
    return { success: true, meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } };
  }
}

export function makeDb(): D1Database {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../../migrations', import.meta.url)).sort()) {
    raw.exec(readFileSync(new URL(`../../migrations/${f}`, import.meta.url), 'utf8'));
  }
  return {
    prepare: (sql: string) => new Stmt(raw, sql),
    batch: async (stmts: Stmt[]) => Promise.all(stmts.map((s) => s.run())),
  } as unknown as D1Database;
}
