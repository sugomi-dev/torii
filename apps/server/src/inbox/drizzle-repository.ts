import { and, asc, eq } from "drizzle-orm";
import type { InboxPull } from "../github/types.ts";
import type { Db } from "../platform/database.ts";
import type { PullRepository } from "./repository.ts";
import { pulls } from "./schema.ts";

export class DrizzlePullRepository implements PullRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }

  all() {
    const { repo, number, title, author, url } = pulls;
    return this.#db.select({ repo, number, title, author, url }).from(pulls).where(eq(pulls.userId, this.#userId)).orderBy(asc(repo), asc(number));
  }
  async save({ repo, number, title, author, url }: InboxPull) {
    await this.#db.insert(pulls).values({ userId: this.#userId, repo, number, title, author, url })
      .onConflictDoUpdate({ target: [pulls.userId, pulls.repo, pulls.number], set: { title } });
  }
  async remove(repo: string, number: number) {
    await this.#db.delete(pulls).where(and(eq(pulls.userId, this.#userId), eq(pulls.repo, repo), eq(pulls.number, number)));
  }
}
