import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { type AsyncBatchRemoteCallback, type SqliteRemoteDatabase, drizzle } from "drizzle-orm/sqlite-proxy";
import { migrate } from "drizzle-orm/sqlite-proxy/migrator";

/**
 * Without `transaction`: there is one connection, so what another review writes between two steps of it would be inside too,
 * and undone with it. `batch` runs everything at once.
 */
export type Db = Omit<SqliteRemoteDatabase, "transaction">;

/** SQLITE_CONSTRAINT_UNIQUE */
const UNIQUE = 2067;
/** Whether a batch was refused because of a unique index. */
export const isTaken = (e: unknown) => (e as { errcode?: number } | null)?.errcode === UNIQUE;

/** Drizzle over the SQLite of Node. */
function connect(client: DatabaseSync) {
  const run = (sql: string, params: unknown[], method: string) => {
    const statement = client.prepare(sql);
    const values = params as SQLInputValue[];
    if (method === "run") { statement.run(...values); return { rows: [] }; }
    // Two columns can have the same name.
    statement.setReturnArrays(true);
    // Drizzle wants the row itself for `get`, and none when there is none.
    return { rows: (method === "get" ? statement.get(...values) : statement.all(...values)) as any };
  };
  const together = <T>(work: () => T): T => {
    client.exec("BEGIN IMMEDIATE");
    try { const result = work(); client.exec("COMMIT"); return result; } catch (e) { client.exec("ROLLBACK"); throw e; }
  };

  const batch: AsyncBatchRemoteCallback = async (queries) => together(() => queries.map((q) => run(q.sql, q.params, q.method)));
  const db = drizzle(async (sql, params, method) => run(sql, params, method), batch);
  return { db, together };
}

/** SQLite, in one file. Applies the migrations that are missing. */
export async function openDatabase(file: string, migrationsFolder: string) {
  // Changing a table can mean making it again, and dropping the old one would take with it all that points there.
  const client = new DatabaseSync(file, { enableForeignKeyConstraints: false });
  client.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL");
  const { db, together } = connect(client);
  await migrate(db, async (statements) => together(() => { for (const s of statements) client.exec(s); }), { migrationsFolder });
  client.exec("PRAGMA foreign_keys = ON");
  return { db: db as Db, close: async () => client.close() };
}

/** Only to look, even while Torii uses it. `problem`: what SQLite says is broken in the file. */
export function readDatabase(file: string) {
  const client = new DatabaseSync(file, { readOnly: true });
  const said = client.prepare("PRAGMA quick_check(3)").all().map((row) => String(Object.values(row)[0])).join("; ");
  return { db: connect(client).db as Db, problem: said === "ok" ? null : said, close: () => client.close() };
}
