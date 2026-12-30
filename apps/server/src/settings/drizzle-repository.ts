import { eq } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { SettingsRepository } from "./repository.ts";
import { settings } from "./schema.ts";

export class DrizzleSettingsRepository implements SettingsRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }
  #at(key: string) { return eq(settings.key, key); }

  async get(key: string) {
    const [row] = await this.#db.select({ value: settings.value }).from(settings).where(this.#at(key));
    return row?.value ?? null;
  }
  async set(key: string, value: string) {
    await this.#db.insert(settings).values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } });
  }
  async remove(key: string) { await this.#db.delete(settings).where(this.#at(key)); }
}
