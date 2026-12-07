import "server-only";
import fs from "fs";
import path from "path";
import { env } from "@/lib/env";
import * as schema from "./schema";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/**
 * One database client for the whole server.
 * - DATABASE_URL set  -> real PostgreSQL (Neon, Supabase, RDS…) with a connection pool.
 * - DATABASE_URL empty -> embedded PostgreSQL (PGlite) stored in ./.data, for local development.
 * Migrations run automatically on first use.
 */
async function create(): Promise<DB> {
  if (env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.DB_POOL_MAX,              // per server; with Neon use the "-pooler" connection string at scale
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 30_000,         // no query may hang a request forever
    });
    pool.on("error", (e) => console.error("[SI db] idle client error", e.message));
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    return db as unknown as DB;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = path.join(process.cwd(), ".data");
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(path.join(dataDir, "pglite"));
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as DB;
}

// Cache on globalThis so dev hot-reloads don't open a second database.
const g = globalThis as unknown as { __siDb?: Promise<DB> };
export function getDb(): Promise<DB> {
  if (!g.__siDb) g.__siDb = create().catch((e) => { g.__siDb = undefined; throw e; });
  return g.__siDb;
}

export { schema };
