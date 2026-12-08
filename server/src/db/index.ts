import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from '../config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query(text, params as any[]);
  return res.rows as T[];
}

export async function one<T = any>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export async function migrate() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // schema.sql sits next to this file in src/; after build it is copied into dist/db.
  const candidates = [path.join(here, 'schema.sql'), path.resolve(here, '../../src/db/schema.sql')];
  for (const file of candidates) {
    try {
      const sql = await readFile(file, 'utf8');
      await pool.query(sql);
      return;
    } catch (e: any) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  throw new Error('schema.sql not found');
}
