import type { ChatMessage, Finding, Flow, FollowUp, LogLine, NodeStatus, Pull, Run, RunStatus, Severity } from "@torii/shared";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { type Db, isTaken } from "../platform/database.ts";
import type { LogRepository, MessageRepository, Overview, RunRepository } from "./repository.ts";
import { logs, messages, nodeStates, runs } from "./schema.ts";

const OPEN: RunStatus[] = ["running", "waiting"];
const ms = (at: Date | null) => at?.getTime() ?? null;
const toRun = ({ id, pull, flow, follow, status, createdAt, finishedAt }: typeof runs.$inferSelect): Run =>
  ({ id, pull, flow, follow, status, createdAt: createdAt.getTime(), finishedAt: ms(finishedAt) });
const toLog = ({ at, ...line }: typeof logs.$inferSelect): LogLine => ({ ...line, at: at.getTime() });

export class DrizzleRunRepository implements RunRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }
  #at(id: string) { return eq(runs.id, id); }
  #ofPull(repo: string, number: number) { return and(eq(runs.repo, repo), eq(runs.number, number)); }

  async create(id: string, pull: Pull, flow: Flow, follow: FollowUp | null = null) {
    try {
      await this.#db.batch([
        this.#db.insert(runs).values({ id, repo: pull.repo, number: pull.number, pull, flow, follow, status: "running" }),
        this.#db.insert(nodeStates).values(flow.nodes.map((n) => ({ runId: id, nodeId: n.id, status: "pending" as const }))),
      ]);
      return true;
    } catch (e) {
      if (isTaken(e)) return false;
      throw e;
    }
  }
  async get(id: string) {
    const [run] = await this.#db.select().from(runs).where(this.#at(id));
    return run ? toRun(run) : null;
  }
  async list() { return (await this.#db.select().from(runs).orderBy(desc(runs.createdAt)).limit(100)).map(toRun); }
  async open() { return (await this.#db.select().from(runs).where(inArray(runs.status, OPEN))).map(toRun); }
  async setStatus(id: string, status: RunStatus) {
    await this.#db.update(runs).set({ status, finishedAt: OPEN.includes(status) ? null : new Date() }).where(this.#at(id));
  }
  async setFlow(id: string, flow: Flow) { await this.#db.update(runs).set({ flow }).where(this.#at(id)); }

  rounds(repo: string, number: number) {
    return this.#db.select({ id: runs.id, status: runs.status }).from(runs).where(this.#ofPull(repo, number)).orderBy(asc(runs.createdAt));
  }
  async known(repo: string, number: number) {
    const rows = await this.#db.select({ findings: sql<string | null>`json_extract(${nodeStates.output}, '$.findings')` }).from(nodeStates).innerJoin(runs, eq(runs.id, nodeStates.runId))
      .where(and(this.#ofPull(repo, number), eq(runs.status, "done"), inArray(nodeStates.nodeId, ["merge", "approval"])));
    const found = new Map<string, Pick<Finding, "path" | "line" | "title">>();
    for (const { findings } of rows) for (const { path, line, title } of JSON.parse(findings ?? "[]") as Finding[]) found.set(JSON.stringify([path, line, title]), { path, line, title });
    return [...found.values()].slice(0, 200);
  }
  async turnedDown(repo: string, except: string) {
    const rows = await this.#db.select({ findings: sql<string | null>`json_extract(${nodeStates.output}, '$.findings')`, decision: sql<string | null>`json_extract(${nodeStates.output}, '$.decision')` })
      .from(nodeStates).innerJoin(runs, eq(runs.id, nodeStates.runId))
      .where(and(eq(runs.repo, repo), ne(runs.id, except), eq(runs.status, "done"), eq(nodeStates.nodeId, "approval"))).orderBy(desc(runs.createdAt)).limit(30);
    return rows.flatMap(({ findings, decision }) => {
      const { selected, auto }: { selected?: string[]; auto?: { decided: boolean } } = JSON.parse(decision ?? "{}");
      return !selected || auto?.decided ? [] : (JSON.parse(findings ?? "[]") as Finding[]).filter((f) => !selected.includes(f.id)).map((f) => f.title);
    }).slice(0, 50);
  }
  async overview(ids: string[]) {
    const decision = sql`FILTER (WHERE ${nodeStates.nodeId} = 'approval')`;
    const rows = await this.#db.select({
      id: nodeStates.runId,
      statuses: sql<string>`json_group_object(${nodeStates.nodeId}, ${nodeStates.status})`,
      severities: sql<string | null>`max((SELECT json_group_array(json_extract(value, '$.severity')) FROM json_each(${nodeStates.output}, '$.findings'))) ${decision}`,
      threads: sql<number | null>`max(json_array_length(${nodeStates.output}, '$.threads')) ${decision}`,
    }).from(nodeStates).where(inArray(nodeStates.runId, ids)).groupBy(nodeStates.runId);
    return new Map(rows.map((r): [string, Overview] => [r.id, {
      statuses: JSON.parse(r.statuses) as Record<string, NodeStatus>, severities: JSON.parse(r.severities ?? "[]") as Severity[], threads: r.threads ?? 0,
    }]));
  }

  async nodes(id: string) {
    const rows = await this.#db.select().from(nodeStates).where(eq(nodeStates.runId, id));
    return rows.map(({ runId: _, startedAt, finishedAt, ...node }) => ({ ...node, startedAt: ms(startedAt), finishedAt: ms(finishedAt) }));
  }
  async setNode(id: string, nodeId: string, status: NodeStatus, { output, error }: { output?: unknown; error?: string } = {}) {
    const now = new Date();
    const settled = status === "done" || status === "failed" || status === "skipped";
    await this.#db.update(nodeStates).set({
      // Drizzle leaves out what is undefined.
      status, error: error ?? null, output, finishedAt: settled ? now : null,
      startedAt: status === "running" ? now : status === "pending" ? null : undefined,
    }).where(and(eq(nodeStates.runId, id), eq(nodeStates.nodeId, nodeId)));
  }
  async skipRest(id: string) {
    await this.#db.update(nodeStates).set({ status: "skipped", finishedAt: new Date() })
      .where(and(eq(nodeStates.runId, id), inArray(nodeStates.status, ["pending", "running", "waiting"])));
  }
}

export class DrizzleLogRepository implements LogRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  async add(runId: string, nodeId: string, kind: LogLine["kind"], text: string) {
    const [line] = await this.#db.insert(logs).values({ runId, nodeId, kind, text }).returning();
    return toLog(line!);
  }
  async of(runId: string, nodeId: string) {
    const last = await this.#db.select().from(logs).where(and(eq(logs.runId, runId), eq(logs.nodeId, nodeId))).orderBy(desc(logs.id)).limit(1000);
    return last.reverse().map(toLog);
  }
}

export class DrizzleMessageRepository implements MessageRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }

  async add(runId: string, { role, engine, text, status }: Pick<ChatMessage, "role" | "engine" | "text" | "status">) {
    const [made] = await this.#db.insert(messages).values({ runId, role, engine, text, status }).returning({ id: messages.id });
    return made!.id;
  }
  async of(runId: string) {
    const rows = await this.#db.select().from(messages).where(eq(messages.runId, runId)).orderBy(asc(messages.id));
    return rows.map(({ runId: _, createdAt, ...m }) => ({ ...m, createdAt: createdAt.getTime() }));
  }
  async save({ id, text, status, changes }: Pick<ChatMessage, "id" | "text" | "status" | "changes">) {
    await this.#db.update(messages).set({ text, status, changes }).where(eq(messages.id, id));
  }
}
