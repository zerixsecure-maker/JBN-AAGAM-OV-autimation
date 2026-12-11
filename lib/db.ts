import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';
import { SCHEMA } from './schema.ts';
import { isDate, todayIST } from './dates.ts';

types.setTypeParser(1082, (v) => v); // keep DATE as 'YYYY-MM-DD'

const g = globalThis as unknown as { pool?: Pool; ready?: Promise<void> };

function pool(): Pool {
  if (!g.pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    g.pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  }
  return g.pool;
}

async function init(): Promise<void> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(727001)');
    await c.query(SCHEMA);
    const seeded = await c.query("SELECT 1 FROM settings WHERE key = 'seeded'");
    if (!seeded.rowCount) {
      const names = (process.env.TEAM_MEMBERS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      for (const n of names) await c.query('INSERT INTO members (name) VALUES ($1) ON CONFLICT DO NOTHING', [n]);
      const first = process.env.FIRST_MEETING_DATE;
      const defaults: Record<string, string> = {
        seeded: '1', meeting_anchor: isDate(first) ? first : todayIST(), meeting_interval: '14', vote_days: '3',
      };
      for (const [k, v] of Object.entries(defaults)) {
        await c.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT DO NOTHING', [k, v]);
      }
    }
    // Optional one-off fill of member emails: MEMBER_EMAILS="Name:email,Name:email". Never overwrites.
    for (const pair of (process.env.MEMBER_EMAILS ?? '').split(',')) {
      const [name, email] = pair.split(':').map((x) => x.trim());
      if (name && email?.includes('@')) await c.query("UPDATE members SET email = $2 WHERE lower(name) = lower($1) AND email = ''", [name, email]);
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function ready(): Promise<void> {
  g.ready ??= init().catch((e) => { g.ready = undefined; throw e; });
  return g.ready;
}

export async function q<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  return (await pool().query<T>(text, params)).rows;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  await ready();
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
