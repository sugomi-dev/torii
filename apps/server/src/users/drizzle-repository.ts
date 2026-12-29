import { and, asc, eq, gt, isNull, lt, not, sql } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { SessionRepository, UserRepository } from "./repository.ts";
import { sessions, users } from "./schema.ts";

const user = { id: users.id, login: users.login, isOwner: users.isOwner };

export class DrizzleUserRepository implements UserRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  async all() {
    const rows = await this.#db.select({ ...user, githubId: users.githubId, joinedAt: users.joinedAt }).from(users).orderBy(asc(users.id));
    return rows.map(({ joinedAt, githubId: _, ...u }) => ({ ...u, joined: joinedAt !== null }));
  }
  async invite(githubId: number, login: string) {
    return (await this.#db.insert(users).values({ githubId, login }).onConflictDoNothing().returning({ id: users.id })).length > 0;
  }
  enter(githubId: number, login: string, namedOwner: boolean) {
    const now = { login, joinedAt: sql`coalesce(${users.joinedAt}, now())` };
    return this.#db.transaction(async (tx) => {
      if (namedOwner) {
        const [adopted] = await tx.update(users).set({ ...now, githubId }).where(and(users.isOwner, isNull(users.githubId))).returning(user);
        if (adopted) return adopted;
      }
      const [known] = await tx.update(users).set(now).where(eq(users.githubId, githubId)).returning(user);
      if (known || !namedOwner) return known ?? null;
      const [owner] = await tx.insert(users).values({ githubId, login, isOwner: true, joinedAt: new Date() }).onConflictDoNothing().returning(user);
      return owner ?? null;
    });
  }
  async nameOwner(login: string) { await this.#db.update(users).set({ login }).where(and(users.isOwner, isNull(users.githubId))); }
  async remove(id: number) { await this.#db.delete(users).where(and(eq(users.id, id), not(users.isOwner))); }
}

export class DrizzleSessionRepository implements SessionRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  async add(hash: string, userId: number, expiresAt: Date) {
    await this.#db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    await this.#db.insert(sessions).values({ hash, userId, expiresAt });
  }
  async user(hash: string) {
    const [found] = await this.#db.select(user).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.hash, hash), gt(sessions.expiresAt, new Date())));
    return found ?? null;
  }
  async remove(hash: string) { await this.#db.delete(sessions).where(eq(sessions.hash, hash)); }
}
