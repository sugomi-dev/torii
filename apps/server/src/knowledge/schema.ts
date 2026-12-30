import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { NoteSource } from "@torii/shared";
import { foreignText } from "../platform/columns.ts";

/** The repositories whose code was studied. */
export const studies = sqliteTable("studies", {
  repo: text().primaryKey(),
  studiedAt: integer("studied_at", { mode: "timestamp_ms" }).notNull(),
});

export const notes = sqliteTable("notes", {
  id: integer().primaryKey({ autoIncrement: true }),
  repo: text().notNull(),
  text: foreignText().notNull(),
  source: text().$type<NoteSource>().notNull(),
  /** The review it came from. */
  runId: text("run_id"),
  number: integer(),
  at: integer({ mode: "timestamp_ms" }).notNull(),
  /** By the user. It stays, so that it is not learned again. */
  removed: integer({ mode: "boolean" }).notNull(),
}, (t) => [index("notes_by_repo").on(t.repo)]);
