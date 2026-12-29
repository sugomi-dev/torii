import { sql } from "drizzle-orm";
import { bigint, boolean, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  /** Null only for an owner from before there were users, until they sign in again. */
  githubId: bigint("github_id", { mode: "number" }).unique("users_github_id_key"),
  login: text().notNull(),
  isOwner: boolean("is_owner").notNull().default(false),
  /** The first sign-in. */
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("one_owner").on(t.isOwner).where(sql`${t.isOwner}`)]);

export const sessions = pgTable("sessions", {
  hash: text().primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
