import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';

export interface AppDatabase {
  raw: DatabaseSync;
  runInTransaction<T>(fn: () => T): T;
  close(): void;
}

export function openDatabase(dbPath: string): AppDatabase {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  raw.exec(SCHEMA_SQL);

  return {
    raw,
    runInTransaction<T>(fn: () => T): T {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
    close(): void {
      raw.close();
    }
  };
}

export function normalizeRow<T>(row: unknown): T {
  return { ...(row as Record<string, unknown>) } as T;
}
