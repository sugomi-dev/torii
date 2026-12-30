import { integer, sqliteTable, primaryKey, text } from "drizzle-orm/sqlite-core";
import { foreignText } from "../platform/columns.ts";

export const pulls = sqliteTable("pulls", {
  repo: text().notNull(),
  number: integer().notNull(),
  title: foreignText().notNull(),
  author: text().notNull(),
  url: text().notNull(),
  /** On GitHub. Zero is one from before this was kept, until the next look. */
  updatedAt: integer("updated_at").notNull().default(0),
}, (t) => [primaryKey({ name: "pulls_pkey", columns: [t.repo, t.number] })]);
