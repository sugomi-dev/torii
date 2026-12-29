import { integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { users } from "../users/schema.ts";

export const settings = pgTable("settings", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  key: text().notNull(),
  value: text().notNull(),
}, (t) => [primaryKey({ name: "settings_pkey", columns: [t.userId, t.key] })]);
