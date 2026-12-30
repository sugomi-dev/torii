import type { Change, ChatMessage, Flow, FollowUp, LogLine, NodeStatus, Pull, RunStatus } from "@torii/shared";
import { sql } from "drizzle-orm";
import { foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { foreignJson, foreignText } from "../platform/columns.ts";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = () => new Date();

export const runs = sqliteTable("runs", {
  id: text().primaryKey(),
  repo: text().notNull(),
  number: integer().notNull(),
  pull: foreignJson<Pull>().notNull(),
  flow: foreignJson<Flow>().notNull(),
  follow: foreignJson<FollowUp>(),
  status: text().$type<RunStatus>().notNull(),
  createdAt: time("created_at").notNull().$defaultFn(now),
  finishedAt: time("finished_at"),
}, (t) => [
  index("runs_by_date").on(t.createdAt),
  uniqueIndex("one_open_run_per_pull").on(t.repo, t.number).where(sql`${t.status} IN ('running', 'waiting')`),
]);

export const nodeStates = sqliteTable("node_states", {
  runId: text("run_id").notNull(),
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

export const logs = sqliteTable("logs", {
  id: integer().primaryKey({ autoIncrement: true }),
  runId: text("run_id").notNull(),
  nodeId: text("node_id").notNull(),
  at: time("at").notNull().$defaultFn(now),
  kind: text().$type<LogLine["kind"]>().notNull(),
  text: foreignText().notNull(),
}, (t) => [
  index("logs_by_node").on(t.runId, t.nodeId, t.id),
  foreignKey({ name: "logs_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);

export const messages = sqliteTable("messages", {
  id: integer().primaryKey({ autoIncrement: true }),
  runId: text("run_id").notNull(),
  role: text().$type<ChatMessage["role"]>().notNull(),
  engine: text().$type<ChatMessage["engine"]>().notNull(),
  text: foreignText().notNull(),
  status: text().$type<ChatMessage["status"]>().notNull(),
  createdAt: time("created_at").notNull().$defaultFn(now),
  changes: foreignJson<Change[]>().notNull().$defaultFn(() => []),
}, (t) => [
  index("messages_by_run").on(t.runId, t.id),
  foreignKey({ name: "messages_run_id_fkey", columns: [t.runId], foreignColumns: [runs.id] }).onDelete("cascade"),
]);
