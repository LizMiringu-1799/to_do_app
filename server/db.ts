import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import pg from 'pg';

export type QueryParam = string | number | null;

export interface DbClient {
  kind: 'sqlite' | 'postgres';
  get<T>(sql: string, params?: QueryParam[]): Promise<T | undefined>;
  all<T>(sql: string, params?: QueryParam[]): Promise<T[]>;
  run(sql: string, params?: QueryParam[]): Promise<{ changes: number }>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  initSchema(): Promise<void>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS lists (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    is_done INTEGER NOT NULL DEFAULT 0,
    due_date TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_lists_user_position ON lists(user_id, position)`,
  `CREATE INDEX IF NOT EXISTS idx_items_list_user_done_pos ON items(list_id, user_id, is_done, position)`,
];

function toPostgresPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export function createSqliteDb(databasePath: string): DbClient {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }

  const sqlite = new Database(databasePath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const client: DbClient = {
    kind: 'sqlite',
    async get<T>(sql: string, params: QueryParam[] = []): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...params) as T | undefined;
    },
    async all<T>(sql: string, params: QueryParam[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async run(sql: string, params: QueryParam[] = []): Promise<{ changes: number }> {
      const info = sqlite.prepare(sql).run(...params);
      return { changes: info.changes };
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(client);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    async initSchema(): Promise<void> {
      for (const stmt of SCHEMA_STATEMENTS) {
        sqlite.exec(stmt);
      }
    },
    async ping(): Promise<void> {
      sqlite.prepare('SELECT 1').get();
    },
    async close(): Promise<void> {
      sqlite.close();
    },
  };

  return client;
}

export function createPostgresDb(databaseUrl: string): DbClient {
  const isLocalHost =
    databaseUrl.includes('localhost') ||
    databaseUrl.includes('127.0.0.1') ||
    databaseUrl.includes('.railway.internal');
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: isLocalHost ? false : { rejectUnauthorized: false },
    max: 10,
  });

  function wrapQueryable(queryable: pg.Pool | pg.PoolClient): Omit<DbClient, 'transaction' | 'initSchema' | 'ping' | 'close'> {
    return {
      kind: 'postgres',
      async get<T>(sql: string, params: QueryParam[] = []): Promise<T | undefined> {
        const result = await queryable.query(toPostgresPlaceholders(sql), params);
        return result.rows[0] as T | undefined;
      },
      async all<T>(sql: string, params: QueryParam[] = []): Promise<T[]> {
        const result = await queryable.query(toPostgresPlaceholders(sql), params);
        return result.rows as T[];
      },
      async run(sql: string, params: QueryParam[] = []): Promise<{ changes: number }> {
        const result = await queryable.query(toPostgresPlaceholders(sql), params);
        return { changes: result.rowCount ?? 0 };
      },
    };
  }

  const base = wrapQueryable(pool);

  return {
    ...base,
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const conn = await pool.connect();
      const txWrapped = wrapQueryable(conn);
      const txClient: DbClient = {
        ...txWrapped,
        transaction: (inner) => inner(txClient),
        initSchema: async () => {},
        ping: async () => {
          await conn.query('SELECT 1');
        },
        close: async () => {},
      };

      try {
        await conn.query('BEGIN');
        const result = await fn(txClient);
        await conn.query('COMMIT');
        return result;
      } catch (err) {
        await conn.query('ROLLBACK');
        throw err;
      } finally {
        conn.release();
      }
    },
    async initSchema(): Promise<void> {
      for (const stmt of SCHEMA_STATEMENTS) {
        await pool.query(stmt);
      }
    },
    async ping(): Promise<void> {
      await pool.query('SELECT 1');
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

export function createDb(options: {
  databaseUrl?: string;
  databasePath: string;
}): DbClient {
  if (options.databaseUrl) {
    return createPostgresDb(options.databaseUrl);
  }
  return createSqliteDb(options.databasePath);
}
