import { and, asc, desc, eq } from "drizzle-orm";
import type { InboxPull } from "../github/types.ts";
import type { Db } from "../platform/database.ts";
import type { PullRepository } from "./repository.ts";
import { pulls } from "./schema.ts";

export class DrizzlePullRepository implements PullRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  all() {
    const { repo, number, title, author, url, updatedAt } = pulls;
    return this.#db.select({ repo, number, title, author, url, updatedAt }).from(pulls).orderBy(desc(updatedAt), asc(repo), asc(number));
  }
  async save({ repo, number, title, author, url, updatedAt }: InboxPull) {
    await this.#db.insert(pulls).values({ repo, number, title, author, url, updatedAt })
      .onConflictDoUpdate({ target: [pulls.repo, pulls.number], set: { title, updatedAt } });
  }
  async remove(repo: string, number: number) {
    await this.#db.delete(pulls).where(and(eq(pulls.repo, repo), eq(pulls.number, number)));
  }
}
