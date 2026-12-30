import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { foreignText } from "../platform/columns.ts";

export const pulls = pgTable("pulls", {
  repo: text().notNull(),
  number: integer().notNull(),
  title: foreignText().notNull(),
  author: text().notNull(),
  url: text().notNull(),
}, (t) => [primaryKey({ name: "pulls_pkey", columns: [t.repo, t.number] })]);
