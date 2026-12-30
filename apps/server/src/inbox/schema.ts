import { integer, sqliteTable, primaryKey, text } from "drizzle-orm/sqlite-core";
import { foreignText } from "../platform/columns.ts";

export const pulls = sqliteTable("pulls", {
  repo: text().notNull(),
  number: integer().notNull(),
  title: foreignText().notNull(),
  author: text().notNull(),
  url: text().notNull(),
}, (t) => [primaryKey({ name: "pulls_pkey", columns: [t.repo, t.number] })]);
