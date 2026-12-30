import { foreignKey, integer, sqliteTable, primaryKey, text } from "drizzle-orm/sqlite-core";
import { foreignJson } from "../platform/columns.ts";
import { runs } from "../reviews/schema.ts";
import type { FollowState } from "./rules.ts";

export const follows = sqliteTable("follows", {
  repo: text().notNull(),
  number: integer().notNull(),
  runId: text("run_id").notNull(),
  state: foreignJson<FollowState>().notNull(),
}, (t) => [
  primaryKey({ name: "follows_pkey", columns: [t.repo, t.number] }),
  foreignKey({ name: "follows_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);
