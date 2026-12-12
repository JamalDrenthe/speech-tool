import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { UsageDB, UsageStatement } from './usageQuota.ts';

export function sqliteUsage(file: string): UsageDB {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('../db/speechos-usage/0001_usage.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      const stmt = db.prepare(sql);
      function bind(...args: Array<number | string>): UsageStatement {
        return {
          bind,
          async run() {
            return { meta: { changes: Number(stmt.run(...args).changes) } };
          },
          async first<T>() {
            return (stmt.get(...args) as T | undefined) ?? null;
          },
        };
      }
      return bind();
    },
  };
}
