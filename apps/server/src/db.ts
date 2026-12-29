import postgres from "postgres";
import type { Engine, ChatMessage, Flow, LogLine, NodeState, NodeStatus, Pull, Run, RunStatus, Severity } from "@torii/shared";

/** Applied in order, once each. Never edit one that was released: add another. */
const MIGRATIONS = [`
CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE sessions (hash text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE TABLE pulls (
  repo text NOT NULL, number integer NOT NULL, title text NOT NULL, author text NOT NULL, url text NOT NULL,
  PRIMARY KEY (repo, number)
);
CREATE TABLE runs (
  id uuid PRIMARY KEY, repo text NOT NULL, number integer NOT NULL, pull jsonb NOT NULL, flow jsonb NOT NULL,
  status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX runs_by_date ON runs (created_at DESC);
CREATE UNIQUE INDEX one_open_run_per_pull ON runs (repo, number) WHERE status IN ('running', 'waiting');
CREATE TABLE node_states (
  run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE, node_id text NOT NULL, status text NOT NULL,
  started_at timestamptz, finished_at timestamptz, output jsonb, error text, PRIMARY KEY (run_id, node_id)
);
CREATE TABLE logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE,
  node_id text NOT NULL, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, text text NOT NULL
);
CREATE INDEX logs_by_node ON logs (run_id, node_id, id);
CREATE TABLE messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run_id uuid NOT NULL REFERENCES runs ON DELETE CASCADE,
  role text NOT NULL, engine text NOT NULL, text text NOT NULL, status text NOT NULL,
  proposals jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_by_run ON messages (run_id, id);
`, `
ALTER TABLE messages DROP COLUMN proposals, ADD COLUMN changes jsonb NOT NULL DEFAULT '[]';
`];

export type InboxPull = Pick<Pull, "repo" | "number" | "title" | "author" | "url">;

type Row = Record<string, any>;
const ms = (d: Date | null) => d?.getTime() ?? null;
const toRun = (r: Row): Run => ({
  id: r.id, pull: r.pull, flow: r.flow, status: r.status, createdAt: r.created_at.getTime(), finishedAt: ms(r.finished_at),
});
const toNode = (r: Row): NodeState => ({
  nodeId: r.node_id, status: r.status, startedAt: ms(r.started_at), finishedAt: ms(r.finished_at), output: r.output, error: r.error,
});
const toMessage = (r: Row): ChatMessage => ({
  id: r.id, role: r.role, engine: r.engine, text: r.text, status: r.status, changes: r.changes, createdAt: r.created_at.getTime(),
});
const toLog = (r: Row): LogLine => ({ id: Number(r.id), runId: r.run_id, nodeId: r.node_id, at: r.at.getTime(), kind: r.kind, text: r.text });

/** Postgres refuses NUL and broken surrogates, and both can show up in what a pull request contains. */
const clean = (text: string) => text.replaceAll("\0", "").toWellFormed();
const cleanAll = (value: unknown) => JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "string" ? clean(v) : v)));

export class Store {
  #sql: postgres.Sql;
  constructor(url: string) { this.#sql = postgres(url, { max: 10, onnotice: () => {} }); }

  async migrate() {
    await this.#sql.begin(async (sql) => {
      await sql`SELECT pg_advisory_xact_lock(727421)`;
      await sql`CREATE TABLE IF NOT EXISTS migrations (version integer PRIMARY KEY)`;
      const [row] = await sql`SELECT coalesce(max(version), 0) AS version FROM migrations`;
      for (let v = row!.version; v < MIGRATIONS.length; v++) {
        await sql.unsafe(MIGRATIONS[v]!);
        await sql`INSERT INTO migrations VALUES (${v + 1})`;
      }
    });
  }
  async close() { await this.#sql.end({ timeout: 2 }); }

  async setting(key: string): Promise<string | null> { return (await this.#sql`SELECT value FROM settings WHERE key = ${key}`)[0]?.value ?? null; }
  async setSetting(key: string, value: string) {
    await this.#sql`INSERT INTO settings VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
  }

  async removeSetting(key: string) { await this.#sql`DELETE FROM settings WHERE key = ${key}`; }
  /** Keeps the value that is already there, if any. */
  async addSetting(key: string, value: string) { await this.#sql`INSERT INTO settings VALUES (${key}, ${value}) ON CONFLICT (key) DO NOTHING`; }

  async addSession(hash: string, expiresAt: Date) {
    await this.#sql`DELETE FROM sessions WHERE expires_at < now()`;
    await this.#sql`INSERT INTO sessions VALUES (${hash}, ${expiresAt})`;
  }
  async hasSession(hash: string) { return (await this.#sql`SELECT 1 FROM sessions WHERE hash = ${hash} AND expires_at > now()`).length > 0; }
  async removeSession(hash: string) { await this.#sql`DELETE FROM sessions WHERE hash = ${hash}`; }

  async pulls(): Promise<InboxPull[]> { return [...(await this.#sql<InboxPull[]>`SELECT * FROM pulls ORDER BY repo, number`)]; }
  async savePull(p: InboxPull) {
    await this.#sql`INSERT INTO pulls (repo, number, title, author, url) VALUES (${p.repo}, ${p.number}, ${clean(p.title)}, ${p.author}, ${p.url})
      ON CONFLICT (repo, number) DO UPDATE SET title = excluded.title`;
  }
  async removePull(repo: string, number: number) { await this.#sql`DELETE FROM pulls WHERE repo = ${repo} AND number = ${number}`; }

  /** False when the pull request already has an open run. */
  async createRun(id: string, pull: Pull, flow: Flow): Promise<boolean> {
    return this.#sql.begin(async (sql) => {
      const made = await sql`INSERT INTO runs (id, repo, number, pull, flow, status)
        VALUES (${id}, ${pull.repo}, ${pull.number}, ${sql.json(cleanAll(pull))}, ${sql.json(cleanAll(flow))}, 'running')
        ON CONFLICT (repo, number) WHERE status IN ('running', 'waiting') DO NOTHING RETURNING id`;
      if (!made.length) return false;
      await sql`INSERT INTO node_states ${sql(flow.nodes.map((n) => ({ run_id: id, node_id: n.id, status: "pending" })))}`;
      return true;
    });
  }
  async run(id: string): Promise<Run | null> {
    const [r] = await this.#sql`SELECT * FROM runs WHERE id = ${id}`;
    return r ? toRun(r) : null;
  }
  async runs(limit = 100): Promise<Run[]> { return (await this.#sql`SELECT * FROM runs ORDER BY created_at DESC LIMIT ${limit}`).map(toRun); }
  async openRuns(): Promise<Run[]> { return (await this.#sql`SELECT * FROM runs WHERE status IN ('running', 'waiting')`).map(toRun); }
  async setRun(id: string, status: RunStatus) {
    const ended = status !== "running" && status !== "waiting";
    await this.#sql`UPDATE runs SET status = ${status}, finished_at = ${ended ? new Date() : null} WHERE id = ${id}`;
  }

  async setFlow(id: string, flow: Flow) { await this.#sql`UPDATE runs SET flow = ${this.#sql.json(cleanAll(flow))} WHERE id = ${id}`; }

  /** Who the user chose for each reviewing step, by node id. Steps without a choice keep the flow's own. */
  async reviewers(): Promise<Record<string, Engine>> { return JSON.parse((await this.setting("reviewers")) ?? "{}"); }
  async setReviewer(nodeId: string, engine: Engine) {
    const choice = JSON.stringify({ [nodeId]: engine });
    await this.#sql`INSERT INTO settings VALUES ('reviewers', ${choice})
      ON CONFLICT (key) DO UPDATE SET value = (settings.value::jsonb || excluded.value::jsonb)::text`;
  }

  async nodes(runId: string): Promise<NodeState[]> { return (await this.#sql`SELECT * FROM node_states WHERE run_id = ${runId}`).map(toNode); }
  /** What a list of runs shows of each: the status of every step, and how serious the findings are. */
  async overview(runIds: string[]): Promise<Map<string, { statuses: Record<string, NodeStatus>; severities: Severity[] }>> {
    const rows = await this.#sql`SELECT run_id, jsonb_object_agg(node_id, status) AS statuses,
      max(jsonb_path_query_array(output, '$.findings[*].severity')::text) FILTER (WHERE output ? 'findings' AND node_id = 'approval') AS severities
      FROM node_states WHERE run_id = ANY(${runIds}::uuid[]) GROUP BY run_id`;
    return new Map(rows.map((r) => [r.run_id, { statuses: r.statuses, severities: JSON.parse(r.severities ?? "[]") }]));
  }
  async setNode(runId: string, nodeId: string, status: NodeStatus, patch: { output?: unknown; error?: string } = {}) {
    const sql = this.#sql;
    const now = new Date();
    const settled = status === "done" || status === "failed" || status === "skipped";
    await sql`UPDATE node_states SET status = ${status}, error = ${patch.error === undefined ? null : clean(patch.error)},
      finished_at = ${settled ? now : null}
      ${status === "running" ? sql`, started_at = ${now}` : status === "pending" ? sql`, started_at = NULL` : sql``}
      ${patch.output === undefined ? sql`` : sql`, output = ${sql.json(cleanAll(patch.output))}`}
      WHERE run_id = ${runId} AND node_id = ${nodeId}`;
  }
  async skipRest(runId: string) {
    await this.#sql`UPDATE node_states SET status = 'skipped', finished_at = now()
      WHERE run_id = ${runId} AND status IN ('pending', 'running', 'waiting')`;
  }

  async addLog(runId: string, nodeId: string, kind: LogLine["kind"], text: string): Promise<LogLine> {
    const [r] = await this.#sql`INSERT INTO logs (run_id, node_id, kind, text) VALUES (${runId}, ${nodeId}, ${kind}, ${clean(text)}) RETURNING *`;
    return toLog(r!);
  }
  async logs(runId: string, nodeId: string): Promise<LogLine[]> {
    return (await this.#sql`SELECT * FROM (SELECT * FROM logs WHERE run_id = ${runId} AND node_id = ${nodeId} ORDER BY id DESC LIMIT 1000) l ORDER BY id`).map(toLog);
  }

  async messages(runId: string): Promise<ChatMessage[]> { return (await this.#sql`SELECT * FROM messages WHERE run_id = ${runId} ORDER BY id`).map(toMessage); }
  async addMessage(runId: string, m: Pick<ChatMessage, "role" | "engine" | "text" | "status">): Promise<number> {
    const [r] = await this.#sql`INSERT INTO messages (run_id, role, engine, text, status)
      VALUES (${runId}, ${m.role}, ${m.engine}, ${clean(m.text)}, ${m.status}) RETURNING id`;
    return r!.id;
  }
  async setMessage(m: Pick<ChatMessage, "id" | "text" | "status" | "changes">) {
    await this.#sql`UPDATE messages SET text = ${clean(m.text)}, status = ${m.status}, changes = ${this.#sql.json(cleanAll(m.changes))} WHERE id = ${m.id}`;
  }
}
