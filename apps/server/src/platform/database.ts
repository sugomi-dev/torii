import { PGlite } from "@electric-sql/pglite";
import { type PgliteDatabase, drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

export type Db = PgliteDatabase;

/** Postgres inside this process, with its files in `folder`. Only one process may have it open. Applies the migrations that are missing. */
export async function openDatabase(folder: string, migrationsFolder: string) {
  const client = await PGlite.create(folder);
  const db: Db = drizzle(client);
  await migrate(db, { migrationsFolder });
  return { db, close: () => client.close() };
}
