import "server-only";
import { Pool, types, type PoolClient } from "pg";

// BIGINT / COUNT(*) come back as strings by default; all ids and epoch-ms values fit safely in a JS number.
types.setTypeParser(20, (v) => Number(v));

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Db = {
  q<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: unknown[]): Promise<T | undefined>;
  exec(sql: string, params?: unknown[]): Promise<number>;
};

/** Accepts `?` placeholders and rewrites them to Postgres `$n`. */
function pg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export function connectionConfig(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.DATABASE_URL || env.POSTGRES_URL || env.POSTGRES_URL_NON_POOLING;
  if (!raw) {
    throw new Error("No database configured: set POSTGRES_URL (Supabase via Vercel) or DATABASE_URL (local Postgres).");
  }
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  // pg would turn sslmode=require into strict verification; Supabase pooler chains are not in Node's CA store.
  url.searchParams.delete("sslmode");
  url.searchParams.delete("supa");
  const ssl = env.DATABASE_SSL === "disable" || local ? false : { rejectUnauthorized: false };
  return { connectionString: url.toString(), ssl };
}

type G = typeof globalThis & { __shopPool?: Pool };

function pool(): Pool {
  const g = globalThis as G;
  if (!g.__shopPool) {
    const { connectionString, ssl } = connectionConfig();
    g.__shopPool = new Pool({
      connectionString,
      ssl,
      max: Number(process.env.DATABASE_POOL_MAX ?? 3),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    g.__shopPool.on("error", () => {
      /* idle client errors must not crash the process */
    });
  }
  return g.__shopPool;
}

function wrap(run: (text: string, params: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }>): Db {
  return {
    async q<T = Row>(sql: string, params: unknown[] = []) {
      return (await run(pg(sql), params)).rows as T[];
    },
    async one<T = Row>(sql: string, params: unknown[] = []) {
      return (await run(pg(sql), params)).rows[0] as T | undefined;
    },
    async exec(sql: string, params: unknown[] = []) {
      return (await run(pg(sql), params)).rowCount ?? 0;
    },
  };
}

export const db: Db = wrap((text, params) => pool().query(text, params as unknown[]));

export async function tx<T>(fn: (t: Db) => Promise<T>): Promise<T> {
  const client: PoolClient = await pool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(wrap((text, params) => client.query(text, params as unknown[])));
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function audit(
  userId: number | null,
  action: string,
  entity: string,
  entityId: string | number,
  detail = "",
  d: Db = db,
) {
  await d.exec(
    "INSERT INTO audit_log (user_id, action, entity, entity_id, detail, at) VALUES (?,?,?,?,?,?)",
    [userId, action, entity, String(entityId), detail.slice(0, 500), Date.now()],
  );
}
