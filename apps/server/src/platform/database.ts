import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { type PostgresJsDatabase, drizzle } from "drizzle-orm/postgres-js";
import { migrate as apply } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export type Db = PostgresJsDatabase;

const migrationsFolder = join(import.meta.dirname, "../../migrations");
const quiet = { onnotice: () => {} };

export function connect(url: string) {
  const sql = postgres(url, { max: 10, ...quiet });
  return { db: drizzle(sql) as Db, close: () => sql.end({ timeout: 2 }) };
}

/** Applies what is missing, all or nothing, before anything else uses the database. Two servers starting together take turns. */
export async function migrate(url: string) {
  const sql = postgres(url, { max: 1, ...quiet });
  try {
    await sql`SELECT pg_advisory_lock(727421)`;
    await adopt(sql);
    await apply(drizzle(sql), { migrationsFolder });
  } finally { await sql.end(); }
}

/** A database from before Drizzle already has what the first migration creates, so that one is only marked as applied. */
async function adopt(sql: postgres.Sql) {
  const [found] = await sql`SELECT to_regclass('public.migrations') IS NOT NULL AS old`;
  if (!found!.old) return;
  const first = readMigrationFiles({ migrationsFolder })[0]!;
  await sql.begin(async (tx) => {
    const [last] = await tx`SELECT max(version) AS version FROM public.migrations`;
    if (last!.version !== 3) throw new Error(`This database is from a version of Torii that is too old to update (${last!.version}).`);
    // The same table Drizzle makes.
    await tx`CREATE SCHEMA IF NOT EXISTS drizzle`;
    await tx`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)`;
    await tx`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${first.hash}, ${first.folderMillis})`;
    await tx`DROP TABLE public.migrations`;
  });
}
