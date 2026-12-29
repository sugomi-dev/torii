import type { ChatMessage, Finding, Flow, FollowUp, LogLine, NodeStatus, Pull, Run, RunStatus, Severity } from "@torii/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { LogRepository, MessageRepository, Overview, RunRepository } from "./repository.ts";
import { logs, messages, nodeStates, runs } from "./schema.ts";

const OPEN: RunStatus[] = ["running", "waiting"];
const ms = (at: Date | null) => at?.getTime() ?? null;
const toRun = ({ id, pull, flow, follow, status, createdAt, finishedAt }: typeof runs.$inferSelect): Run =>
  ({ id, pull, flow, follow, status, createdAt: createdAt.getTime(), finishedAt: ms(finishedAt) });
const toLog = ({ at, ...line }: typeof logs.$inferSelect): LogLine => ({ ...line, at: at.getTime() });

/** The run, only if it is this user's. What hangs from a run is always reached through this. */
const ownRun = (db: Db, userId: number, id: string) => db.select({ id: runs.id }).from(runs).where(and(eq(runs.id, id), eq(runs.userId, userId)));

export class DrizzleRunRepository implements RunRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }
  #at(id: string) { return and(eq(runs.id, id), eq(runs.userId, this.#userId)); }
  #ofPull(repo: string, number: number) { return and(eq(runs.userId, this.#userId), eq(runs.repo, repo), eq(runs.number, number)); }
  #nodesOf(id: string) { return inArray(nodeStates.runId, ownRun(this.#db, this.#userId, id)); }

  create(id: string, pull: Pull, flow: Flow, follow: FollowUp | null = null) {
    return this.#db.transaction(async (tx) => {
      const made = await tx.insert(runs).values({ id, userId: this.#userId, repo: pull.repo, number: pull.number, pull, flow, follow, status: "running" })
        .onConflictDoNothing().returning({ id: runs.id });
      if (!made.length) return false;
      await tx.insert(nodeStates).values(flow.nodes.map((n) => ({ runId: id, nodeId: n.id, status: "pending" as const })));
      return true;
    });
  }
  async get(id: string) {
    const [run] = await this.#db.select().from(runs).where(this.#at(id));
    return run ? toRun(run) : null;
  }
  async list() { return (await this.#db.select().from(runs).where(eq(runs.userId, this.#userId)).orderBy(desc(runs.createdAt)).limit(100)).map(toRun); }
  async open() { return (await this.#db.select().from(runs).where(and(eq(runs.userId, this.#userId), inArray(runs.status, OPEN)))).map(toRun); }
  async setStatus(id: string, status: RunStatus) {
    await this.#db.update(runs).set({ status, finishedAt: OPEN.includes(status) ? null : new Date() }).where(this.#at(id));
  }
  async setFlow(id: string, flow: Flow) { await this.#db.update(runs).set({ flow }).where(this.#at(id)); }

  rounds(repo: string, number: number) {
    return this.#db.select({ id: runs.id, status: runs.status }).from(runs).where(this.#ofPull(repo, number)).orderBy(asc(runs.createdAt));
  }
  async known(repo: string, number: number) {
    const finding = sql`jsonb_array_elements(${nodeStates.output}->'findings')`;
    const found = this.#db.select({ finding: sql<Finding>`${finding}`.as("finding") }).from(nodeStates).innerJoin(runs, eq(runs.id, nodeStates.runId))
      .where(and(this.#ofPull(repo, number), eq(runs.status, "done"), inArray(nodeStates.nodeId, ["merge", "approval"]))).as("found");
    return this.#db.selectDistinct({
      path: sql<string>`${found.finding}->>'path'`, line: sql<number | null>`(${found.finding}->>'line')::integer`, title: sql<string>`${found.finding}->>'title'`,
    }).from(found).limit(200);
  }
  async overview(ids: string[]) {
    const mine = this.#db.select({ id: runs.id }).from(runs).where(and(inArray(runs.id, ids), eq(runs.userId, this.#userId)));
    const decision = sql`FILTER (WHERE ${nodeStates.nodeId} = 'approval')`;
    const rows = await this.#db.select({
      id: nodeStates.runId,
      statuses: sql<Record<string, NodeStatus>>`jsonb_object_agg(${nodeStates.nodeId}, ${nodeStates.status})`,
      severities: sql<string | null>`max(jsonb_path_query_array(${nodeStates.output}, '$.findings[*].severity')::text) ${decision}`,
      threads: sql<number | null>`max(jsonb_array_length(${nodeStates.output}->'threads')) ${decision}`,
    }).from(nodeStates).where(inArray(nodeStates.runId, mine)).groupBy(nodeStates.runId);
    return new Map(rows.map((r): [string, Overview] => [r.id, { statuses: r.statuses, severities: JSON.parse(r.severities ?? "[]") as Severity[], threads: r.threads ?? 0 }]));
  }

  async nodes(id: string) {
    const rows = await this.#db.select().from(nodeStates).where(this.#nodesOf(id));
    return rows.map(({ runId: _, startedAt, finishedAt, ...node }) => ({ ...node, startedAt: ms(startedAt), finishedAt: ms(finishedAt) }));
  }
  async setNode(id: string, nodeId: string, status: NodeStatus, { output, error }: { output?: unknown; error?: string } = {}) {
    const now = new Date();
    const settled = status === "done" || status === "failed" || status === "skipped";
    await this.#db.update(nodeStates).set({
      // Drizzle leaves out what is undefined.
      status, error: error ?? null, output, finishedAt: settled ? now : null,
      startedAt: status === "running" ? now : status === "pending" ? null : undefined,
    }).where(and(this.#nodesOf(id), eq(nodeStates.nodeId, nodeId)));
  }
  async skipRest(id: string) {
    await this.#db.update(nodeStates).set({ status: "skipped", finishedAt: new Date() })
      .where(and(this.#nodesOf(id), inArray(nodeStates.status, ["pending", "running", "waiting"])));
  }
}

export class DrizzleLogRepository implements LogRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }

  async add(runId: string, nodeId: string, kind: LogLine["kind"], text: string) {
    const [line] = await this.#db.insert(logs).values({ runId: sql`(${ownRun(this.#db, this.#userId, runId)})`, nodeId, kind, text }).returning();
    return toLog(line!);
  }
  async of(runId: string, nodeId: string) {
    const last = await this.#db.select().from(logs).where(and(inArray(logs.runId, ownRun(this.#db, this.#userId, runId)), eq(logs.nodeId, nodeId))).orderBy(desc(logs.id)).limit(1000);
    return last.reverse().map(toLog);
  }
}

export class DrizzleMessageRepository implements MessageRepository {
  #db: Db;
  #userId: number;
  constructor(db: Db, userId: number) { this.#db = db; this.#userId = userId; }

  async add(runId: string, { role, engine, text, status }: Pick<ChatMessage, "role" | "engine" | "text" | "status">) {
    const [made] = await this.#db.insert(messages).values({ runId: sql`(${ownRun(this.#db, this.#userId, runId)})`, role, engine, text, status }).returning({ id: messages.id });
    return made!.id;
  }
  async of(runId: string) {
    const rows = await this.#db.select().from(messages).where(inArray(messages.runId, ownRun(this.#db, this.#userId, runId))).orderBy(asc(messages.id));
    return rows.map(({ runId: _, createdAt, ...m }) => ({ ...m, createdAt: createdAt.getTime() }));
  }
  async save({ id, text, status, changes }: Pick<ChatMessage, "id" | "text" | "status" | "changes">) {
    const mine = this.#db.select({ id: runs.id }).from(runs).where(eq(runs.userId, this.#userId));
    await this.#db.update(messages).set({ text, status, changes }).where(and(eq(messages.id, id), inArray(messages.runId, mine)));
  }
}
