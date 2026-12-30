import { foreignKey, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { NoteMessage, NoteSource } from "@torii/shared";
import { foreignJson, foreignText } from "../platform/columns.ts";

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

export const noteMessages = sqliteTable("note_messages", {
  id: integer().primaryKey({ autoIncrement: true }),
  noteId: integer("note_id").notNull(),
  role: text().$type<NoteMessage["role"]>().notNull(),
  engine: text().$type<NoteMessage["engine"]>().notNull(),
  text: foreignText().notNull(),
  status: text().$type<NoteMessage["status"]>().notNull(),
  change: foreignJson<NonNullable<NoteMessage["change"]>>(),
}, (t) => [
  index("messages_by_note").on(t.noteId),
  foreignKey({ name: "note_messages_note_id_fkey", columns: [t.noteId], foreignColumns: [notes.id] }).onDelete("cascade"),
]);
