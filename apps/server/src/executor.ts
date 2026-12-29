import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { ENGINES, ENGINE_NAME } from "@torii/shared";
import type { ChatMessage, Engine, Finding, FlowNode, LogLine, Pull, ReviewEvent, Run } from "@torii/shared";
import type { Accounts } from "./accounts.ts";
import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { applyChanges, mergeFindings, normalize, toReview, undoChanges, withoutSource } from "./findings.ts";
import { flowWith } from "./flow.ts";
import { GitHubError } from "./github.ts";
import { CHAT_SCHEMA, REVIEW_SCHEMA, chatPrompt, reviewPrompt } from "./prompts.ts";
import { Refused, type Runners } from "./runner-client.ts";
import type { Workspaces } from "./workspace.ts";

export { Refused };

/** A null runId means the inbox changed. */
export type ExecutorEvent = { type: "change"; runId: string | null } | { type: "log"; line: LogLine };

interface Deps { config: Config; store: Store; runners: Runners; workspaces: Workspaces; accounts: Accounts }

class Slots {
  #free: number;
  #queue: (() => void)[] = [];
  constructor(n: number) { this.#free = n; }
  async use<T>(work: () => Promise<T>): Promise<T> {
    if (this.#free > 0) this.#free--;
    else await new Promise<void>((go) => this.#queue.push(go));
    try { return await work(); } finally {
      const next = this.#queue.shift();
      if (next) next(); else this.#free++;
    }
  }
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Walks each run's graph. All state is in the database, so a restart picks up where it stopped.
 * Every change to a run happens under its lock: read the state, decide, write. Slow work (git, the
 * models, GitHub) happens outside. This assumes a single server process.
 */
export class Executor extends EventEmitter<{ event: [ExecutorEvent] }> {
  #d: Deps;
  #locks = new Map<string, Promise<unknown>>();
  #aborts = new Map<string, AbortController>();
  #chats = new Map<string, AbortController>();
  #logs: Promise<unknown> = Promise.resolve();
  #slots: Slots;
  #stopped = false;

  constructor(deps: Deps) {
    super();
    this.#d = deps;
    this.#slots = new Slots(deps.config.maxReviews);
  }

  async start(pull: Pull): Promise<string> {
    const id = randomUUID();
    const { store, runners } = this.#d;
    const flow = flowWith(await store.reviewers());
    // A step whose AI is not connected goes to one that is, instead of failing.
    const ready = (await Promise.all(ENGINES.map(async (e) => ((await runners.status(e)).ready ? [e] : [])))).flat();
    const moved = flow.nodes.filter((n) => n.engine && ready.length && !ready.includes(n.engine))
      .map((n) => { const from = n.engine!; n.engine = ready[0]!; return { node: n, from }; });
    if (!(await store.createRun(id, pull, flow))) throw new Refused("This pull request already has a review in progress.");
    for (const { node, from } of moved) this.#log(id, node.id, "warn", `${ENGINE_NAME[from]} is not connected, so ${ENGINE_NAME[node.engine!]} does this step.`);
    await this.#locked(id, () => this.#tick(id));
    return id;
  }

  async resume() {
    const { store } = this.#d;
    for (const run of await store.openRuns()) {
      await this.#locked(run.id, async () => {
        for (const m of await store.messages(run.id)) {
          if (m.status === "running") await store.setMessage({ ...m, status: "failed", text: "Interrupted by a restart. Ask again." });
        }
        for (const state of await store.nodes(run.id)) {
          if (state.status !== "running") continue;
          // The review may already be on GitHub: posting it again would be worse than stopping.
          if (this.#nodeOf(run, state.nodeId).type === "publish") {
            await store.setNode(run.id, state.nodeId, "failed", { error: "Interrupted while publishing. Check the pull request before trying again." });
          } else await store.setNode(run.id, state.nodeId, "pending");
        }
        await this.#tick(run.id);
      });
    }
  }

  /** Stops everything in flight and leaves the state as it is, for `resume` to pick up. */
  stop() {
    this.#stopped = true;
    for (const c of [...this.#aborts.values(), ...this.#chats.values()]) c.abort();
  }

  cancel(runId: string) {
    return this.#locked(runId, async () => {
      const run = await this.#openRun(runId);
      const states = await this.#d.store.nodes(runId);
      if (states.some((s) => s.status === "running" && this.#nodeOf(run, s.nodeId).type === "publish")) throw new Refused("It is already being published.");
      await this.#end(runId, "cancelled");
    });
  }

  discard(runId: string) {
    return this.#locked(runId, async () => {
      const { node } = await this.#waiting(runId);
      await this.#d.store.setNode(runId, node.id, "done");
      await this.#end(runId, "discarded");
    });
  }

  approve(runId: string, decision: { event: ReviewEvent; body: string; selected: string[] }) {
    return this.#locked(runId, async () => {
      const { run, node, findings } = await this.#waiting(runId);
      if (decision.event !== "COMMENT" && (await this.isOwn(run))) throw new Refused("GitHub only allows comments on your own pull request.");
      const chosen = findings.filter((f) => decision.selected.includes(f.id));
      if (decision.event !== "APPROVE" && !chosen.length && !decision.body.trim()) throw new Refused("Write a message or select a finding.");
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");
      await this.#d.store.setNode(runId, node.id, "done", { output: { findings, decision } });
      await this.#d.store.setRun(runId, "running");
      await this.#tick(runId);
    });
  }

  /**
   * Runs one reviewer again, with the same AI or another. Its findings are replaced; those of the others stay as the user left them,
   * discussion included. What to keep waits in the merge node, so it survives a restart.
   */
  rerun(runId: string, nodeId: string, engine: Engine) {
    const { store } = this.#d;
    return this.#locked(runId, async () => {
      const run = await this.#openRun(runId);
      const states = await store.nodes(runId);
      const stateOf = (id: string) => states.find((s) => s.nodeId === id)!;
      const next = (id: string) => run.flow.edges.filter((e) => e.from === id).map((e) => this.#nodeOf(run, e.to));
      const node = run.flow.nodes.find((n) => n.id === nodeId);
      if (node?.type !== "review") throw new Refused("Only a reviewer can run again.");
      if (!["done", "failed"].includes(stateOf(nodeId).status)) throw new Refused("This step is not finished yet.");
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");

      for (const merge of next(nodeId)) {
        const { status, output } = stateOf(merge.id);
        if (status === "pending") {
          // Another reviewer is still working. If that is a second attempt too, remember both.
          if (output?.again) await store.setNode(runId, merge.id, "pending", { output: { ...output, again: [...new Set([...output.again, nodeId])] } });
          continue;
        }
        const approval = next(merge.id)[0]!;
        const decision = stateOf(approval.id);
        if (status !== "done" || decision.status !== "waiting") throw new Refused("This review is not waiting for you.");
        const { findings } = decision.output;
        await store.setNode(runId, merge.id, "pending", { output: { again: [nodeId], findings } });
        await store.setNode(runId, approval.id, "pending", { output: { findings } });
      }
      await store.setNode(runId, nodeId, "pending", { output: null });
      await store.setFlow(runId, { ...run.flow, nodes: run.flow.nodes.map((n) => (n.id !== nodeId || n.engine === engine ? n : { ...n, engine, model: undefined })) });
      this.#log(runId, nodeId, "info", `Running again with ${ENGINE_NAME[engine]}`);
      await store.setRun(runId, "running");
      await this.#tick(runId);
    });
  }

  /** The choice in the settings, then REVIEW_LANGUAGE. "" is the language of the pull request. */
  async language(): Promise<string> { return (await this.#d.store.setting("language")) ?? this.#d.config.language ?? ""; }

  async isOwn(run: Run) { return run.pull.author.toLowerCase() === (await this.#d.accounts.login())?.toLowerCase(); }

  chat(runId: string, engine: Engine, text: string) {
    const { store } = this.#d;
    return this.#locked(runId, async () => {
      const { run, node, findings } = await this.#waiting(runId);
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer.");
      await store.addMessage(runId, { role: "user", engine, text, status: "done" });
      const history = (await store.messages(runId)).filter((m) => m.status === "done");
      const id = await store.addMessage(runId, { role: "assistant", engine, text: "", status: "running" });
      const abort = new AbortController();
      this.#chats.set(runId, abort);
      this.emit("event", { type: "change", runId: runId });
      void this.#answer({ run, node, findings, history, engine, id, abort });
    });
  }

  async #answer(a: { run: Run; node: FlowNode; findings: Finding[]; history: ChatMessage[]; engine: Engine; id: number; abort: AbortController }) {
    const { store, runners, workspaces } = this.#d;
    const runId = a.run.id;
    let result: { output: any } | { failure: unknown };
    try {
      result = await runners.run(
        { engine: a.engine, runId, prompt: chatPrompt(a.run.pull, a.findings, a.history, await this.language()), schema: CHAT_SCHEMA },
        (kind, line) => this.#log(runId, a.node.id, kind, line), a.abort.signal);
    } catch (failure) { result = { failure }; }

    await this.#locked(runId, async () => {
      try {
        if ("failure" in result) throw result.failure;
        a.abort.signal.throwIfAborted();
        const { output } = result;
        const { node, findings } = await this.#waiting(runId);
        const used = (await store.messages(runId)).flatMap((m) => m.changes.flatMap((c) => c.before ?? c.after ?? []));
        const next = applyChanges(findings, output?.changes, `${ENGINE_NAME[a.engine]} in discussion`, await workspaces.diff(runId), used);
        if (next.changes.length) await store.setNode(runId, node.id, "waiting", { output: { findings: next.findings } });
        await store.setMessage({ id: a.id, text: String(output?.reply ?? ""), status: "done", changes: next.changes });
      } catch (e) {
        if (!this.#stopped) await store.setMessage({ id: a.id, text: a.abort.signal.aborted ? "Stopped." : messageOf(e), status: "failed", changes: [] });
      } finally { this.#chats.delete(runId); }
    }).catch((error) => console.error("Could not save an answer:", error));
    this.emit("event", { type: "change", runId });
  }

  stopChat(runId: string) { this.#chats.get(runId)?.abort(); }

  /** Undoes one change of an answer, or all of them. */
  undo(runId: string, messageId: number, changeId?: string) {
    const { store } = this.#d;
    return this.#locked(runId, async () => {
      const { node, findings } = await this.#waiting(runId);
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");
      const message = (await store.messages(runId)).find((m) => m.id === messageId);
      const changes = message?.changes.filter((c) => !c.undone && (!changeId || c.id === changeId)) ?? [];
      if (!message || !changes.length) throw new Refused("This change was already undone.");
      await store.setNode(runId, node.id, "waiting", { output: { findings: undoChanges(findings, changes) } });
      for (const c of changes) c.undone = true;
      await store.setMessage(message);
      this.emit("event", { type: "change", runId });
    });
  }

  #locked<T>(runId: string, work: () => Promise<T>): Promise<T> {
    const result = (this.#locks.get(runId) ?? Promise.resolve()).then(work);
    const tail = result.catch(() => {}).then(() => { if (this.#locks.get(runId) === tail) this.#locks.delete(runId); });
    this.#locks.set(runId, tail);
    return result;
  }

  #nodeOf(run: Run, id: string): FlowNode { return run.flow.nodes.find((n) => n.id === id)!; }

  async #openRun(runId: string): Promise<Run> {
    const run = await this.#d.store.run(runId);
    if (!run || (run.status !== "running" && run.status !== "waiting")) throw new Refused("This review is already finished.");
    return run;
  }

  async #waiting(runId: string): Promise<{ run: Run; node: FlowNode; findings: Finding[] }> {
    const run = await this.#openRun(runId);
    const state = (await this.#d.store.nodes(runId)).find((n) => n.status === "waiting");
    if (!state) throw new Refused("This review is not waiting for you.");
    return { run, node: this.#nodeOf(run, state.nodeId), findings: state.output.findings };
  }

  /** One at a time, so the lines keep their order. */
  #log(runId: string, nodeId: string, kind: LogLine["kind"], text: string) {
    this.#logs = this.#logs.then(async () => { this.emit("event", { type: "log", line: await this.#d.store.addLog(runId, nodeId, kind, text.slice(0, 4000)) }); })
      .catch((e) => console.error("Could not save a log line:", e));
  }

  async #end(runId: string, status: Run["status"]) {
    await this.#d.store.setRun(runId, status);
    await this.#d.store.skipRest(runId);
    this.#aborts.get(runId)?.abort();
    this.#aborts.delete(runId);
    this.#chats.get(runId)?.abort();
    this.emit("event", { type: "change", runId: runId });
    this.#d.workspaces.remove(runId).catch((e) => console.error(`Could not remove the workspace of ${runId}:`, e));
  }

  /** Under the lock: starts every node whose inputs are settled, and ends the run when nothing is left. */
  async #tick(runId: string) {
    const { store } = this.#d;
    const run = await this.#openRun(runId);
    const states = new Map((await store.nodes(runId)).map((s) => [s.nodeId, s.status]));
    const ready: FlowNode[] = [];
    for (let moved = true; moved;) {
      moved = false;
      for (const node of run.flow.nodes) {
        if (states.get(node.id) !== "pending") continue;
        const inputs = run.flow.edges.filter((e) => e.to === node.id).map((e) => states.get(e.from)!);
        if (inputs.some((s) => s === "pending" || s === "running" || s === "waiting")) continue;
        // One reviewer failing (say, out of quota) shouldn't throw away the others' work.
        const ok = node.type === "merge" ? inputs.includes("done") : inputs.every((s) => s === "done");
        const status = ok ? "running" : "skipped";
        await store.setNode(runId, node.id, status);
        states.set(node.id, status);
        if (ok) ready.push(node);
        moved = true;
      }
    }
    const all = [...states.values()];
    if (all.includes("waiting")) await store.setRun(runId, "waiting");
    else if (!all.includes("running")) {
      const last = run.flow.nodes.filter((n) => !run.flow.edges.some((e) => e.from === n.id));
      await this.#end(runId, last.every((n) => states.get(n.id) === "done") ? "done" : "failed");
      return;
    }
    this.emit("event", { type: "change", runId: runId });
    for (const node of ready) this.#execute(run, node).catch((e) => console.error(`Node ${node.id} of ${runId}:`, e));
  }

  async #execute(run: Run, node: FlowNode) {
    const { store } = this.#d;
    let abort = this.#aborts.get(run.id);
    if (!abort) this.#aborts.set(run.id, (abort = new AbortController()));
    const signal = abort.signal;

    let result: { output: unknown } | { failure: unknown };
    try { result = { output: await this.#work(run, node, signal) }; } catch (failure) { result = { failure }; }

    await this.#locked(run.id, async () => {
      if (signal.aborted) return;
      if ("output" in result) {
        await store.setNode(run.id, node.id, node.type === "approval" ? "waiting" : "done", { output: result.output });
      } else {
        const error = messageOf(result.failure);
        this.#log(run.id, node.id, "warn", error);
        // Refused, by GitHub or before asking it, so nothing was posted: hand it back to be fixed.
        const { failure } = result;
        if (node.type === "publish" && (failure instanceof Refused || (failure instanceof GitHubError && failure.status < 500))) {
          const approval = run.flow.edges.find((e) => e.to === node.id)!.from;
          await store.setNode(run.id, node.id, "pending", { error });
          await store.setNode(run.id, approval, "waiting", { error });
        } else await store.setNode(run.id, node.id, "failed", { error });
      }
      await this.#tick(run.id);
    });
  }

  async #work(run: Run, node: FlowNode, signal: AbortSignal): Promise<unknown> {
    const { store, workspaces, runners, config } = this.#d;
    const states = await store.nodes(run.id);
    const inputs = run.flow.edges.filter((e) => e.to === node.id)
      .map((e) => ({ node: this.#nodeOf(run, e.from), state: states.find((s) => s.nodeId === e.from)! }));
    const account = async () => {
      const a = await this.#d.accounts.get();
      if (!a) throw new Refused("GitHub is disconnected. Sign in again.");
      return a;
    };

    switch (node.type) {
      case "checkout": {
        const { github, token } = await account();
        this.#log(run.id, node.id, "info", `Fetching ${run.pull.repo}#${run.pull.number} at ${run.pull.headSha.slice(0, 7)}`);
        const stats = await workspaces.checkout(run.id, run.pull, await github.mergeBase(run.pull), config.github.webUrl, token, signal);
        this.#log(run.id, node.id, "info", `${stats.files} files, +${stats.additions} -${stats.deletions}`);
        return stats;
      }
      case "review":
        return this.#slots.use(async () => {
          signal.throwIfAborted();
          const { output, usage } = await runners.run(
            { engine: node.engine!, runId: run.id, prompt: reviewPrompt(run.pull, node.prompt!, await this.language()), schema: REVIEW_SCHEMA, model: node.model },
            (kind, text) => this.#log(run.id, node.id, kind, text), signal);
          if (!Array.isArray(output?.findings)) throw new Error("The reviewer's answer has no list of findings.");
          return { summary: String(output.summary ?? ""), findings: output.findings, usage };
        });
      case "merge": {
        const diff = await workspaces.diff(run.id);
        // On a second attempt, only the reviewers that ran again and finished have something new.
        const before: { again: string[]; findings: Finding[] } | null = states.find((s) => s.nodeId === node.id)!.output ?? null;
        const done = inputs.filter((i) => i.state.status === "done" && (!before?.again || before.again.includes(i.node.id)));
        const seen = before?.again ? before.findings : [];
        const kept = done.reduce((list, i) => list.flatMap((f) => withoutSource(f, i.node.label) ?? []), seen);
        const findings = mergeFindings(done.flatMap(({ node: from, state }) =>
          state.output.findings.map((f: unknown) => normalize(f, from.label, diff))), kept, seen);
        return { findings, missing: inputs.filter((i) => i.state.status !== "done").map((i) => i.node.label) };
      }
      case "approval":
        return { findings: inputs[0]!.state.output.findings };
      case "publish": {
        const { findings, decision } = inputs[0]!.state.output;
        const chosen = findings.filter((f: Finding) => decision.selected.includes(f.id));
        const url = await (await account()).github.submitReview(run.pull, toReview(run.pull.headSha, decision.event, decision.body, chosen));
        this.#log(run.id, node.id, "info", `Published: ${url}`);
        return { url };
      }
    }
  }
}
