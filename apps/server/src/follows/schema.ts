import { foreignKey, integer, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { foreignJson } from "../platform/columns.ts";
import { runs } from "../reviews/schema.ts";
import { users } from "../users/schema.ts";
import type { FollowState } from "./rules.ts";

export const follows = pgTable("follows", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  repo: text().notNull(),
  number: integer().notNull(),
  runId: uuid("run_id").notNull(),
  state: foreignJson<FollowState>().notNull(),
}, (t) => [
  primaryKey({ name: "follows_pkey", columns: [t.userId, t.repo, t.number] }),
  foreignKey({ name: "follows_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);
