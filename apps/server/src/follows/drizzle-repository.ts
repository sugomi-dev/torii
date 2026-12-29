import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { Follow, FollowRepository } from "./repository.ts";
import type { FollowState } from "./rules.ts";
import { follows } from "./schema.ts";

export class DrizzleFollowRepository implements FollowRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }
  #at(repo: string, number: number) { return and(eq(follows.userId, this.#userId), eq(follows.repo, repo), eq(follows.number, number)); }
  #select() { return this.#db.select({ repo: follows.repo, number: follows.number, runId: follows.runId, state: follows.state }).from(follows); }

  all() { return this.#select().where(eq(follows.userId, this.#userId)).orderBy(asc(follows.repo), asc(follows.number)); }
  async get(repo: string, number: number) { return (await this.#select().where(this.#at(repo, number)))[0] ?? null; }
  async save({ repo, number, runId, state }: Follow) {
    await this.#db.insert(follows).values({ userId: this.#userId, repo, number, runId, state })
      .onConflictDoUpdate({ target: [follows.userId, follows.repo, follows.number], set: { runId, state } });
  }
  async patch(repo: string, number: number, patch: Partial<FollowState>) {
    await this.#db.update(follows).set({ state: sql`${follows.state} || ${sql.param(patch, follows.state)}` }).where(this.#at(repo, number));
  }
  async remove(repo: string, number: number) { await this.#db.delete(follows).where(this.#at(repo, number)); }
}
