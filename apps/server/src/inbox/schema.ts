import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { foreignText } from "../platform/columns.ts";
import { users } from "../users/schema.ts";

export const pulls = pgTable("pulls", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  repo: text().notNull(),
  number: integer().notNull(),
  title: foreignText().notNull(),
  author: text().notNull(),
  url: text().notNull(),
}, (t) => [primaryKey({ name: "pulls_pkey", columns: [t.userId, t.repo, t.number] })]);
