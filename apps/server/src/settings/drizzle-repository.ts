import { and, eq } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { SettingsRepository } from "./repository.ts";
import { settings } from "./schema.ts";

export class DrizzleSettingsRepository implements SettingsRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }
  #at(key: string) { return and(eq(settings.userId, this.#userId), eq(settings.key, key)); }

  async get(key: string) {
    const [row] = await this.#db.select({ value: settings.value }).from(settings).where(this.#at(key));
    return row?.value ?? null;
  }
  async set(key: string, value: string) {
    await this.#db.insert(settings).values({ userId: this.#userId, key, value })
      .onConflictDoUpdate({ target: [settings.userId, settings.key], set: { value } });
  }
  async remove(key: string) { await this.#db.delete(settings).where(this.#at(key)); }
}
