import type { Change, ChatMessage, Flow, FollowUp, LogLine, NodeStatus, Pull, RunStatus } from "@torii/shared";
import { sql } from "drizzle-orm";
import { bigint, foreignKey, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { foreignJson, foreignText } from "../platform/columns.ts";
import { users } from "../users/schema.ts";

const time = (name: string) => timestamp(name, { withTimezone: true });

export const runs = pgTable("runs", {
  id: uuid().primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  repo: text().notNull(),
  number: integer().notNull(),
  pull: foreignJson<Pull>().notNull(),
  flow: foreignJson<Flow>().notNull(),
  follow: foreignJson<FollowUp>(),
  status: text().$type<RunStatus>().notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  finishedAt: time("finished_at"),
}, (t) => [
  index("runs_by_date").on(t.userId, t.createdAt.desc().nullsFirst()),
  uniqueIndex("one_open_run_per_pull").on(t.userId, t.repo, t.number).where(sql`${t.status} IN ('running', 'waiting')`),
]);

export const nodeStates = pgTable("node_states", {
  runId: uuid("run_id").notNull(),
  nodeId: text("node_id").notNull(),
  status: text().$type<NodeStatus>().notNull(),
  startedAt: time("started_at"),
  finishedAt: time("finished_at"),
  output: foreignJson<any>(),
  error: foreignText(),
}, (t) => [
  primaryKey({ name: "node_states_pkey", columns: [t.runId, t.nodeId] }),
  foreignKey({ name: "node_states_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);

export const logs = pgTable("logs", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  runId: uuid("run_id").notNull(),
  nodeId: text("node_id").notNull(),
  at: time("at").notNull().defaultNow(),
  kind: text().$type<LogLine["kind"]>().notNull(),
  text: foreignText().notNull(),
}, (t) => [
  index("logs_by_node").on(t.runId, t.nodeId, t.id),
  foreignKey({ name: "logs_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);

export const messages = pgTable("messages", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  runId: uuid("run_id").notNull(),
  role: text().$type<ChatMessage["role"]>().notNull(),
  engine: text().$type<ChatMessage["engine"]>().notNull(),
  text: foreignText().notNull(),
  status: text().$type<ChatMessage["status"]>().notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  changes: foreignJson<Change[]>().notNull().default([]),
}, (t) => [
  index("messages_by_run").on(t.runId, t.id),
  foreignKey({ name: "messages_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);
