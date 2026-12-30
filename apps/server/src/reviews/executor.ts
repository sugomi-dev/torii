import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { ENGINE_NAME } from "@torii/shared";
import type { ChatMessage, Engine, Finding, FlowNode, FollowUp, LogLine, Pull, PullEnd, ReviewEvent, RuledOut, Run, Thread } from "@torii/shared";
import { type FlowKind, flowOf, isReviewer, ruledOut } from "@torii/shared/flow";
import { type Engines, type Job, LimitReached } from "../engines/engines.ts";
import type { Flows } from "../flows/flows.ts";
import { withEngine } from "../flows/steps.ts";
import type { FollowRepository } from "../follows/repository.ts";
import { type Decision, afterReview, applyThreadChanges, autoDecision, markSeen, news, openThreads, undoThreadChanges, withVerdicts } from "../follows/rules.ts";
import type { Account } from "../github/account.ts";
import type { Knowledge } from "../knowledge/knowledge.ts";
import { decidedIn, lessonsOf, studied } from "../knowledge/rules.ts";
import { type GitHub, GitHubError } from "../github/client.ts";
import { Refused } from "../platform/refused.ts";
import type { Preferences } from "../settings/preferences.ts";
import { applyChanges, bySeverity, checkFindings, mergeFindings, normalize, toReview, undoChanges, withoutSource } from "./findings.ts";
import { CHAT_SCHEMA, LEARN_SCHEMA, MESSAGE_SCHEMA, RECHECK_SCHEMA, REVIEW_SCHEMA, STUDY_SCHEMA, VERIFY_SCHEMA, chatPrompt, learnPrompt, messagePrompt, recheckPrompt, reviewPrompt, studyPrompt, verifyPrompt } from "./prompts.ts";
import type { LogRepository, MessageRepository, RunRepository } from "./repository.ts";
import type { Workspaces } from "./workspaces.ts";

/** Something the user should know even if they are not looking. */
export type Notice = { kind: "waiting" | "failed"; id: string; repo: string; number: number; title: string; points: number };
/** A null runId means the inbox changed. */
export type ExecutorEvent = { type: "change"; runId: string | null } | { type: "log"; line: LogLine } | { type: "notice"; notice: Notice };

interface Deps {
  runs: RunRepository; logs: LogRepository; messages: MessageRepository; follows: FollowRepository; knowledge: Knowledge;
  preferences: Preferences; flows: Flows; account: Account; engines: Engines; workspaces: Workspaces;
  /** Where git downloads from. */
  webUrl: string;
  /** Waits for a turn to use an AI. */
  slot: <T>(work: () => Promise<T>) => Promise<T>;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Walks the graph of each run. All state is in the database, so a restart picks up where it stopped.
 * Every change to a run happens under its lock: read the state, decide, write. Slow work (git, the
 * models, GitHub) happens outside. This assumes a single server process.
 */
export class Executor extends EventEmitter<{ event: [ExecutorEvent] }> {
  #d: Deps;
  #locks = new Map<string, Promise<unknown>>();
  #aborts = new Map<string, AbortController>();
  #chats = new Map<string, AbortController>();
  /** Stops what is being learned when Torii stops. */
  #learning = new AbortController();
  #logs: Promise<unknown> = Promise.resolve();
  #stopped = false;

  constructor(deps: Deps) {
    super();
    this.#d = deps;
  }

  /** What the next round of a pull request that is being followed starts from. */
  async #followUp(pull: Pull): Promise<{ follow: FollowUp; seen: () => Promise<void> } | null> {
    const known = await this.#d.follows.get(pull.repo, pull.number);
    if (!known) return null;
    const talk = await (await this.#account()).github.conversation(pull.repo, pull.number);
    const threads = openThreads(talk, known.state);
    return {
      follow: { sha: known.state.reviewedSha, threads, comments: talk.comments.filter((c) => c.author === talk.author && c.author !== talk.viewer).map(({ author, text }) => ({ author, text })) },
      seen: () => this.#d.follows.patch(pull.repo, pull.number, markSeen(talk, known.state, threads, pull.headSha)),
    };
  }

  /** The AIs that can work now: connected and with usage left. If all ran out, the connected ones: it may be back. */
  async #able(): Promise<Engine[]> {
    const { engines } = this.#d;
    const ready = await engines.ready();
    const free = ready.filter((e) => !engines.limited(e));
    return free.length ? free : ready;
  }

  /** Asks an AI, and another one if this one runs out of usage. `moving` is called before that. */
  async #ask(job: Job, log: (kind: LogLine["kind"], text: string) => void, signal: AbortSignal, moving: (to: Engine) => Promise<void>) {
    const { engines } = this.#d;
    try { return await engines.run(job, log, signal); } catch (e) {
      if (!(e instanceof LimitReached)) throw e;
      this.emit("event", { type: "change", runId: null });
      const other = (await this.#able()).find((x) => x !== job.engine && !engines.limited(x));
      if (!other || signal.aborted) throw e;
      log("warn", e.message);
      log("warn", `${ENGINE_NAME[job.engine]} has no usage left, so ${ENGINE_NAME[other]} does this step.`);
      await moving(other);
      // A model belongs to one AI.
      return engines.run({ ...job, engine: other, model: undefined }, log, signal);
    }
  }

  /** `#ask` for a step of the flow, which then shows who really did it. */
  #askFor(run: Run, node: FlowNode, prompt: string, schema: unknown, signal: AbortSignal, dir = this.#d.workspaces.view(run.id)) {
    return this.#ask({ engine: node.engine!, dir, prompt, schema, model: node.model }, (kind, text) => this.#log(run.id, node.id, kind, text), signal,
      (engine) => this.#locked(run.id, async () => {
        // Read again: another step may have moved meanwhile.
        const { flow } = await this.#openRun(run.id);
        await this.#d.runs.setFlow(run.id, withEngine(flow, node.id, engine));
        this.emit("event", { type: "change", runId: run.id });
      }));
  }

  async #account() {
    const a = await this.#d.account.get();
    if (!a) throw new Refused("gh is not signed in. Run: gh auth login");
    return a;
  }

  /** A first review, or another round if the last one left something open. */
  async start(pull: Pull): Promise<string> {
    const id = randomUUID();
    const { engines } = this.#d;
    const again = await this.#followUp(pull);
    const kind: FlowKind = again ? "follow" : "review";
    const able = await this.#able();
    const study = kind === "review" && (await this.#d.knowledge.due(pull.repo)) ? able[0] ?? "claude" : undefined;
    const flow = flowOf(kind, await this.#d.flows.steps(kind), study);
    // A step whose AI is not connected or has no usage left goes to one that can do it, instead of failing.
    const moved = flow.nodes.filter((n) => n.engine && able.length && !able.includes(n.engine))
      .map((n) => { const from = n.engine!; n.engine = able[0]!; return { node: n, from }; });
    if (!(await this.#d.runs.create(id, pull, flow, again?.follow))) throw new Refused("This pull request already has a review in progress.");
    await again?.seen();
    for (const { node, from } of moved) this.#log(id, node.id, "warn", `${ENGINE_NAME[from]} ${engines.limited(from) ? "has no usage left" : "is not connected"}, so ${ENGINE_NAME[node.engine!]} does this step.`);
    await this.#locked(id, () => this.#tick(id));
    return id;
  }

  async resume() {
    const open = await this.#d.runs.open();
    // They can be big, and nothing here waits for it.
    this.#d.workspaces.keepOnly(open.map((r) => r.id)).catch((e) => console.error("Could not remove the folders of old reviews:", e));
    for (const run of open) {
      await this.#locked(run.id, async () => {
        for (const m of await this.#d.messages.of(run.id)) {
          if (m.status === "running") await this.#d.messages.save({ ...m, status: "failed", text: "Interrupted by a restart. Ask again." });
        }
        for (const state of await this.#d.runs.nodes(run.id)) {
          if (state.status !== "running") continue;
          // The review may already be on GitHub: posting it again would be worse than stopping.
          if (this.#nodeOf(run, state.nodeId).type === "publish") {
            await this.#d.runs.setNode(run.id, state.nodeId, "failed", { error: "Interrupted while publishing. Check the pull request before trying again." });
          } else await this.#d.runs.setNode(run.id, state.nodeId, "pending");
        }
        await this.#tick(run.id);
      });
    }
  }

  /** Stops everything in flight and leaves the state as it is, for `resume` to pick up. */
  stop() {
    this.#stopped = true;
    this.#learning.abort();
    for (const c of [...this.#aborts.values(), ...this.#chats.values()]) c.abort();
  }

  /** Because the user wants, or because the pull request ended. What was found stays, for whoever wants to read it. */
  cancel(runId: string, status: "cancelled" | PullEnd = "cancelled") {
    return this.#locked(runId, async () => {
      const run = await this.#openRun(runId);
      const states = await this.#d.runs.nodes(runId);
      if (states.some((s) => s.status === "running" && this.#nodeOf(run, s.nodeId).type === "publish")) throw new Refused("It is already being published.");
      const waiting = status !== "cancelled" && states.find((s) => s.status === "waiting");
      if (waiting) await this.#d.runs.setNode(runId, waiting.nodeId, "done");
      await this.#end(runId, status);
    });
  }

  discard(runId: string) {
    return this.#locked(runId, async () => {
      const { node } = await this.#waiting(runId);
      await this.#d.runs.setNode(runId, node.id, "done");
      await this.#end(runId, "discarded");
    });
  }

  /** The author pushed or answered after this round started, so its conclusions may be old. */
  async stale(run: Run): Promise<boolean> {
    const { repo, number, headSha } = run.pull;
    const talk = await (await this.#account()).github.conversation(repo, number);
    const known = run.follow && (await this.#d.follows.get(repo, number));
    return known ? news(talk, known.state, openThreads(talk, known.state)) !== null : talk.head !== headSha;
  }

  /** Writes the text that opens the review, from what is about to be published. Changes nothing. */
  async writeMessage(runId: string, decision: Decision): Promise<string> {
    const { run, node, findings, threads } = await this.#waiting(runId);
    const [engine] = await this.#able();
    if (!engine) throw new Refused("No AI is connected.");
    const decided = threads.map((t) => ({ ...t, close: false, reply: "", ...decision.threads.find((d) => d.id === t.id) }));
    const prompt = messagePrompt(run.pull, decision.event, findings.filter((f) => decision.selected.includes(f.id)), decided, decision.body.trim(), await this.#d.preferences.language());
    const { output } = await this.#ask({ engine, dir: this.#d.workspaces.view(runId), prompt, schema: MESSAGE_SCHEMA }, (kind, text) => this.#log(runId, node.id, kind, text), AbortSignal.timeout(3 * 60_000), async () => {})
      .catch((e) => { throw new Refused(messageOf(e)); });
    const message = typeof output?.message === "string" ? output.message.trim() : "";
    if (!message) throw new Refused("The AI did not write a message. Try again.");
    return message;
  }

  /** Drops a round for a new one that starts from how the pull request is now. */
  async refresh(runId: string): Promise<string> {
    const run = await this.#openRun(runId);
    const pull = await (await this.#account()).github.pull(run.pull.repo, run.pull.number);
    await this.discard(runId);
    return this.start(pull);
  }

  /** After the first review, decides the rounds the user left to it. Whatever goes wrong leaves the round waiting for the user. */
  async #autopilot(runId: string) {
    try {
      const run = await this.#openRun(runId);
      const state = run.follow && (await this.#d.follows.get(run.pull.repo, run.pull.number))?.state;
      if (!state?.auto) return;
      const { node, findings, threads } = await this.#waiting(runId);
      const merge = run.flow.nodes.find((n) => n.type === "merge")!.id;
      const missing = (await this.#d.runs.nodes(runId)).find((n) => n.nodeId === merge)!.output.missing;
      const next = autoDecision({ threads, findings, missing, own: await this.isOwn(run), rounds: state.autoRounds ?? 0 });
      if (next && typeof next === "object") {
        // Not worth stopping for.
        next.body = await this.writeMessage(runId, next).catch((e) => { this.#log(runId, node.id, "warn", messageOf(e)); return ""; });
      }
      // The last thing before publishing, because what comes before takes a while.
      if (await this.stale(run)) {
        this.#log(runId, node.id, "info", "Something new happened meanwhile. Another round will check it.");
        return await this.discard(runId);
      }
      if (typeof next === "string") {
        await this.#locked(runId, async () => {
          const now = await this.#waiting(runId);
          await this.#d.runs.setNode(runId, node.id, "waiting", { output: { findings: now.findings, threads: now.threads, autopilot: next } });
          this.emit("event", { type: "change", runId });
        });
      } else if (next) await this.approve(runId, next, { on: true, decided: true });
      else {
        this.#log(runId, node.id, "info", "Nothing to answer in this round.");
        await this.discard(runId);
      }
    } catch (e) {
      if (!(e instanceof Refused)) console.error(`The autopilot stopped at ${runId}:`, e);
    }
  }

  approve(runId: string, decision: Decision, auto = { on: false, decided: false }) {
    return this.#locked(runId, async () => {
      const { run, node, findings, threads: open } = await this.#waiting(runId);
      if (decision.event !== "COMMENT" && (await this.isOwn(run))) throw new Refused("GitHub only allows comments on your own pull request.");
      const chosen = findings.filter((f) => decision.selected.includes(f.id));
      const threads = open.map((t) => { const d = decision.threads.find((x) => x.id === t.id); return d ? { ...t, reply: d.reply.trim(), close: d.close } : { ...t, reply: "", close: false }; });
      // Answers alone are enough to publish, but GitHub wants a reason to ask for changes.
      const answers = decision.event === "COMMENT" && threads.some((t) => t.reply || t.close);
      if (decision.event !== "APPROVE" && !chosen.length && !decision.body.trim() && !answers) throw new Refused("Write a message or select a finding.");
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");
      await this.#d.runs.setNode(runId, node.id, "done", { output: { findings, threads, decision: { event: decision.event, body: decision.body, selected: decision.selected, auto } } });
      await this.#d.runs.setStatus(runId, "running");
      await this.#tick(runId);
    });
  }

  /**
   * Runs one reviewer again, with the same AI or another. Its findings are replaced; those of the others stay as the user left them,
   * discussion included. What to keep waits in the merge node, so it survives a restart.
   * The check of the findings can run again too, over all of them. After a reviewer, it only checks what is new.
   */
  rerun(runId: string, nodeId: string, engine: Engine) {
    return this.#locked(runId, async () => {
      const run = await this.#openRun(runId);
      const states = await this.#d.runs.nodes(runId);
      const stateOf = (id: string) => states.find((s) => s.nodeId === id)!;
      const node = run.flow.nodes.find((n) => n.id === nodeId);
      if (!node || (!isReviewer(node) && node.type !== "verify")) throw new Refused("Only a reviewer can run again.");
      if (!["done", "failed"].includes(stateOf(nodeId).status)) throw new Refused("This step is not finished yet.");
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");

      const { merge, verify, approval } = Object.fromEntries(run.flow.nodes.map((n) => [n.type, n.id]));
      const { status, output } = stateOf(merge!);
      let input: unknown = null;
      if (status === "pending") {
        // Another reviewer is still working. If that is a second attempt too, remember both.
        if (output?.again) await this.#d.runs.setNode(runId, merge!, "pending", { output: { ...output, again: [...new Set([...output.again, nodeId])] } });
      } else {
        const decision = stateOf(approval!);
        if (status !== "done" || decision.status !== "waiting") throw new Refused("This review is not waiting for you.");
        const { findings, threads }: { findings: Finding[]; threads: Thread[] } = decision.output;
        const out = ruledOut(run.flow, states);
        if (node.type === "verify") input = { again: true, findings, ruledOut: out };
        else {
          // If the check failed, what it never saw still has to be checked.
          const ids = verify && stateOf(verify).output?.findings ? findings.map((f) => f.id) : output.checked?.ids ?? [];
          await this.#d.runs.setNode(runId, merge!, "pending", { output: { again: [nodeId], findings, threads, ...(verify ? { checked: { ids, ruledOut: out } } : {}) } });
          if (verify) await this.#d.runs.setNode(runId, verify, "pending", { output: null });
        }
        await this.#d.runs.setNode(runId, approval!, "pending", { output: { findings, threads } });
      }
      await this.#d.runs.setNode(runId, nodeId, "pending", { output: input });
      await this.#d.runs.setFlow(runId, withEngine(run.flow, nodeId, engine));
      this.#log(runId, nodeId, "info", `Running again with ${ENGINE_NAME[engine]}`);
      await this.#d.runs.setStatus(runId, "running");
      await this.#tick(runId);
    });
  }

  /** Puts back in the list a finding that the check ruled out. */
  restore(runId: string, findingId: string) {
    return this.#locked(runId, async () => {
      const { run, node, findings, threads } = await this.#waiting(runId);
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");
      const found = ruledOut(run.flow, await this.#d.runs.nodes(runId)).find((f) => f.id === findingId);
      if (!found) throw new Refused("This finding is already in the list.");
      const { reason: _, ...finding } = found;
      await this.#d.runs.setNode(runId, node.id, "waiting", { output: { findings: bySeverity([...findings, finding]), threads } });
      this.emit("event", { type: "change", runId });
    });
  }

  async isOwn(run: Run) { return run.pull.author.toLowerCase() === (await this.#d.account.login())?.toLowerCase(); }

  chat(runId: string, engine: Engine, text: string) {
    return this.#locked(runId, async () => {
      const { run, node, findings, threads } = await this.#waiting(runId);
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer.");
      await this.#d.messages.add(runId, { role: "user", engine, text, status: "done" });
      const history = (await this.#d.messages.of(runId)).filter((m) => m.status === "done");
      const id = await this.#d.messages.add(runId, { role: "assistant", engine, text: "", status: "running" });
      const abort = new AbortController();
      this.#chats.set(runId, abort);
      this.emit("event", { type: "change", runId: runId });
      void this.#answer({ run, node, findings, threads, history, engine, id, abort });
    });
  }

  async #answer(a: { run: Run; node: FlowNode; findings: Finding[]; threads: Thread[]; history: ChatMessage[]; engine: Engine; id: number; abort: AbortController }) {
    const { engines, workspaces } = this.#d;
    const runId = a.run.id;
    let result: { output: any } | { failure: unknown };
    try {
      result = await engines.run(
        { engine: a.engine, dir: workspaces.view(runId), prompt: chatPrompt(a.run.pull, await this.#d.knowledge.notes(a.run.pull.repo), a.findings, a.threads, a.history, await this.#d.preferences.language(), !!a.run.follow), schema: CHAT_SCHEMA },
        (kind, line) => this.#log(runId, a.node.id, kind, line), a.abort.signal);
    } catch (failure) {
      result = { failure };
      if (failure instanceof LimitReached) this.emit("event", { type: "change", runId: null });
    }

    await this.#locked(runId, async () => {
      try {
        if ("failure" in result) throw result.failure;
        a.abort.signal.throwIfAborted();
        const { output } = result;
        const { run, node, findings, threads } = await this.#waiting(runId);
        const out = ruledOut(run.flow, await this.#d.runs.nodes(runId));
        const used = (await this.#d.messages.of(runId)).flatMap((m) => m.changes.flatMap((c) => (c.action === "thread" ? [] : c.before ?? c.after ?? [])));
        const next = applyChanges(findings, output?.changes, `${ENGINE_NAME[a.engine]} in discussion`, await workspaces.diff(runId), [...used, ...out]);
        const decided = applyThreadChanges(threads, output?.threads);
        const changes = [...next.changes, ...decided.changes];
        if (changes.length) await this.#d.runs.setNode(runId, node.id, "waiting", { output: { findings: next.findings, threads: decided.threads } });
        await this.#d.messages.save({ id: a.id, text: String(output?.reply ?? ""), status: "done", changes });
      } catch (e) {
        if (!this.#stopped) await this.#d.messages.save({ id: a.id, text: a.abort.signal.aborted ? "Stopped." : messageOf(e), status: "failed", changes: [] });
      } finally { this.#chats.delete(runId); }
    }).catch((error) => console.error("Could not save an answer:", error));
    this.emit("event", { type: "change", runId });
  }

  stopChat(runId: string) { this.#chats.get(runId)?.abort(); }

  /** Undoes one change of an answer, or all of them. */
  undo(runId: string, messageId: number, changeId?: string) {
    return this.#locked(runId, async () => {
      const { node, findings, threads } = await this.#waiting(runId);
      if (this.#chats.has(runId)) throw new Refused("Wait for the current answer in the discussion.");
      const message = (await this.#d.messages.of(runId)).find((m) => m.id === messageId);
      const changes = message?.changes.filter((c) => !c.undone && (!changeId || c.id === changeId)) ?? [];
      if (!message || !changes.length) throw new Refused("This change was already undone.");
      await this.#d.runs.setNode(runId, node.id, "waiting", { output: { findings: undoChanges(findings, changes), threads: undoThreadChanges(threads, changes) } });
      for (const c of changes) c.undone = true;
      await this.#d.messages.save(message);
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
    const run = await this.#d.runs.get(runId);
    if (!run || (run.status !== "running" && run.status !== "waiting")) throw new Refused("This review is already finished.");
    return run;
  }

  async #waiting(runId: string): Promise<{ run: Run; node: FlowNode; findings: Finding[]; threads: Thread[] }> {
    const run = await this.#openRun(runId);
    const state = (await this.#d.runs.nodes(runId)).find((n) => n.status === "waiting");
    if (!state) throw new Refused("This review is not waiting for you.");
    return { run, node: this.#nodeOf(run, state.nodeId), findings: state.output.findings, threads: state.output.threads ?? [] };
  }

  /** One at a time, so the lines keep their order. */
  #log(runId: string, nodeId: string, kind: LogLine["kind"], text: string) {
    this.#logs = this.#logs.then(async () => { this.emit("event", { type: "log", line: await this.#d.logs.add(runId, nodeId, kind, text.slice(0, 4000)) }); })
      .catch((e) => console.error("Could not save a log line:", e));
  }

  /** Calls the user if the review is waiting for them, and not for the autopilot. */
  async #call(runId: string) {
    const run = await this.#d.runs.get(runId);
    if (run?.status !== "waiting") return;
    const { findings, threads } = await this.#waiting(runId);
    this.#tell("waiting", run, findings.length + threads.length);
  }
  #tell(kind: Notice["kind"], { id, pull: { repo, number, title } }: Run, points = 0) { this.emit("event", { type: "notice", notice: { kind, id, repo, number, title, points } }); }

  async #end(runId: string, status: Run["status"]) {
    await this.#d.runs.setStatus(runId, status);
    await this.#d.runs.skipRest(runId);
    this.#aborts.get(runId)?.abort();
    this.#aborts.delete(runId);
    this.#chats.get(runId)?.abort();
    this.emit("event", { type: "change", runId: runId });
    this.#d.workspaces.remove(runId).catch((e) => console.error(`Could not remove the workspace of ${runId}:`, e));
  }

  /** Under the lock: starts every node whose inputs are settled, and ends the run when nothing is left. */
  async #tick(runId: string) {
    const run = await this.#openRun(runId);
    const states = new Map((await this.#d.runs.nodes(runId)).map((s) => [s.nodeId, s.status]));
    const ready: FlowNode[] = [];
    for (let moved = true; moved;) {
      moved = false;
      for (const node of run.flow.nodes) {
        if (states.get(node.id) !== "pending") continue;
        const inputs = run.flow.edges.filter((e) => e.to === node.id).map((e) => states.get(e.from)!);
        if (inputs.some((s) => s === "pending" || s === "running" || s === "waiting")) continue;
        // One reviewer failing (say, out of quota) shouldn't throw away the others' work.
        const failed = (type: FlowNode["type"]) => run.flow.nodes.some((n) => n.type === type && states.get(n.id) === "failed");
        const ok = node.type === "merge" ? inputs.includes("done") : inputs.every((s) => s === "done")
          // The repository can be studied in another review.
          || (isReviewer(node) && failed("study"))
          // Without the check, the user still gets every finding.
          || (node.type === "approval" && failed("verify"));
        const status = ok ? "running" : "skipped";
        await this.#d.runs.setNode(runId, node.id, status);
        states.set(node.id, status);
        if (ok) ready.push(node);
        moved = true;
      }
    }
    const all = [...states.values()];
    if (all.includes("waiting")) await this.#d.runs.setStatus(runId, "waiting");
    else if (!all.includes("running")) {
      const last = run.flow.nodes.filter((n) => !run.flow.edges.some((e) => e.from === n.id));
      const done = last.every((n) => states.get(n.id) === "done");
      await this.#end(runId, done ? "done" : "failed");
      if (!done) this.#tell("failed", run);
      return;
    }
    this.emit("event", { type: "change", runId: runId });
    for (const node of ready) this.#execute(run, node).catch((e) => console.error(`Node ${node.id} of ${runId}:`, e));
  }

  async #execute(run: Run, node: FlowNode) {
    let abort = this.#aborts.get(run.id);
    if (!abort) this.#aborts.set(run.id, (abort = new AbortController()));
    const signal = abort.signal;

    let result: { output: unknown } | { failure: unknown };
    try { result = { output: await this.#work(run, node, signal) }; } catch (failure) { result = { failure }; }

    await this.#locked(run.id, async () => {
      if (signal.aborted) return;
      if ("output" in result) {
        await this.#d.runs.setNode(run.id, node.id, node.type === "approval" ? "waiting" : "done", { output: result.output });
      } else {
        const error = messageOf(result.failure);
        this.#log(run.id, node.id, "warn", error);
        // Refused, by GitHub or before asking it, so nothing was posted: hand it back to be fixed.
        const { failure } = result;
        if (node.type === "publish" && (failure instanceof Refused || (failure instanceof GitHubError && failure.status < 500))) {
          const approval = run.flow.edges.find((e) => e.to === node.id)!.from;
          await this.#d.runs.setNode(run.id, node.id, "pending", { error });
          await this.#d.runs.setNode(run.id, approval, "waiting", { error });
        } else await this.#d.runs.setNode(run.id, node.id, "failed", { error });
      }
      await this.#tick(run.id);
    });
    // The run is over by now, and nobody waits for this.
    if ("output" in result && node.type === "publish") await this.#learn(run, node);
    if (signal.aborted) return;
    if ("output" in result && node.type === "approval") {
      await this.#autopilot(run.id);
      await this.#call(run.id);
    }
    // Refused by GitHub. Without the autopilot, the user is looking at it.
    if ("failure" in result && node.type === "publish" && (await this.#d.follows.get(run.pull.repo, run.pull.number))?.state.auto) await this.#call(run.id);
  }

  /** Takes what the user decided in a review into the notes about the repository. What the autopilot decided teaches nothing. */
  async #learn(run: Run, node: FlowNode) {
    const { runs, knowledge, workspaces } = this.#d;
    const { repo, number } = run.pull;
    const signal = this.#learning.signal;
    try {
      const states = await runs.nodes(run.id);
      const outputOf = (type: FlowNode["type"]) => states.find((s) => s.nodeId === run.flow.nodes.find((n) => n.type === type)?.id)?.output;
      const { findings, decision }: { findings: Finding[]; decision: { selected: string[]; auto?: { decided: boolean } } } = outputOf("approval");
      const decided = decision.auto?.decided ? null : decidedIn(findings, decision.selected, outputOf("verify")?.ruledOut ?? [], (await this.#d.messages.of(run.id)).filter((m) => m.status === "done"));
      if (!decided) return;
      await knowledge.turn(repo, () => this.#d.slot(() => workspaces.withNothing(async (dir) => {
        signal.throwIfAborted();
        const [engine] = await this.#able();
        if (!engine) throw new Error("No AI is connected.");
        this.#log(run.id, node.id, "info", "Learning from what you decided");
        const [notes, removed] = [await knowledge.notes(repo), await knowledge.removed(repo)];
        const prompt = learnPrompt(repo, notes, removed, decided, await runs.turnedDown(repo, run.id), await this.#d.preferences.language());
        const { output } = await this.#ask({ engine, dir, prompt, schema: LEARN_SCHEMA }, (kind, text) => this.#log(run.id, node.id, kind, text), signal, async () => {});
        const lessons = lessonsOf(output?.changes, notes, removed);
        await knowledge.saveLessons(repo, lessons, { id: run.id, number });
        for (const text of lessons.add) this.#log(run.id, node.id, "info", `Learned: ${text}`);
        for (const { text } of lessons.update) this.#log(run.id, node.id, "info", `Corrected: ${text}`);
        for (const { text } of lessons.remove) this.#log(run.id, node.id, "info", `Forgot: ${text}`);
        if (!lessons.add.length && !lessons.update.length && !lessons.remove.length) this.#log(run.id, node.id, "info", "Nothing new to learn from this review.");
      })));
      this.emit("event", { type: "change", runId: null });
    } catch (e) {
      if (!this.#stopped) this.#log(run.id, node.id, "warn", `Could not learn from this review: ${messageOf(e)}`);
    }
  }

  async #work(run: Run, node: FlowNode, signal: AbortSignal): Promise<unknown> {
    const { workspaces } = this.#d;
    const states = await this.#d.runs.nodes(run.id);
    const inputs = run.flow.edges.filter((e) => e.to === node.id)
      .map((e) => ({ node: this.#nodeOf(run, e.from), state: states.find((s) => s.nodeId === e.from)! }));

    switch (node.type) {
      case "checkout": {
        const { github, token } = await this.#account();
        this.#log(run.id, node.id, "info", `Fetching ${run.pull.repo}#${run.pull.number} at ${run.pull.headSha.slice(0, 7)}`);
        const stats = await workspaces.checkout(run.id, run.pull, await github.mergeBase(run.pull), this.#d.webUrl, token, signal, run.follow?.sha);
        if (run.follow && !stats.compared) this.#log(run.id, node.id, "warn", "The last reviewed commit is gone, so the whole pull request counts as changed.");
        this.#log(run.id, node.id, "info", `${stats.files} files, +${stats.additions} -${stats.deletions}`);
        return stats;
      }
      case "study": {
        const { knowledge } = this.#d;
        const { repo, number } = run.pull;
        return knowledge.turn(repo, async () => {
          signal.throwIfAborted();
          // Another review did it meanwhile.
          if (!(await knowledge.due(repo))) return { notes: (await knowledge.notes(repo)).filter((n) => n.source === "study").map((n) => n.text) };
          return this.#d.slot(() => workspaces.withBase(run.id, inputs[0]!.state.output.base, signal, async (dir) => {
            const [notes, removed] = [await knowledge.notes(repo), await knowledge.removed(repo)];
            const { output, usage } = await this.#askFor(run, node, studyPrompt(repo, notes, removed, await this.#d.preferences.language()), STUDY_SCHEMA, signal, dir);
            const found = studied(output?.notes, notes, removed);
            await knowledge.saveStudy(repo, found, { id: run.id, number });
            return { notes: found, usage };
          }));
        });
      }
      case "recheck": {
        const follow = run.follow!;
        if (!follow.threads.length) return { threads: [] };
        return this.#d.slot(async () => {
          signal.throwIfAborted();
          const { output, usage } = await this.#askFor(run, node, recheckPrompt(run.pull, await this.#d.knowledge.notes(run.pull.repo), follow, await this.#d.preferences.language()), RECHECK_SCHEMA, signal);
          return { threads: withVerdicts(follow.threads, output?.threads), usage };
        });
      }
      case "review":
        if (run.follow?.sha === run.pull.headSha) return { summary: "The code did not change since the last review.", findings: [] };
        return this.#d.slot(async () => {
          signal.throwIfAborted();
          const known = [...(await this.#d.runs.known(run.pull.repo, run.pull.number)), ...(run.follow?.threads ?? []).map(({ path, line, title }) => ({ path, line, title }))];
          const { output, usage } = await this.#askFor(run, node, reviewPrompt(run.pull, await this.#d.knowledge.notes(run.pull.repo), node.prompt!, await this.#d.preferences.language(), !!run.follow, known), REVIEW_SCHEMA, signal);
          if (!Array.isArray(output?.findings)) throw new Error("The reviewer's answer has no list of findings.");
          return { summary: String(output.summary ?? ""), findings: output.findings, usage };
        });
      case "merge": {
        const diff = await workspaces.diff(run.id);
        // On a second attempt, only the reviewers that ran again and finished have something new.
        const before: { again: string[]; findings: Finding[]; threads: Thread[]; checked?: { ids: string[]; ruledOut: RuledOut[] } } | null = states.find((s) => s.nodeId === node.id)!.output ?? null;
        const recheck = inputs.find((i) => i.node.type === "recheck");
        // Failed: they still have to be decided, just without a conclusion.
        const threads: Thread[] = recheck?.state.status === "done" && (!before?.again || before.again.includes(recheck.node.id)) ? recheck.state.output.threads
          : before?.again ? before.threads : run.follow?.threads ?? [];
        const done = inputs.filter((i) => i.node.type === "review" && i.state.status === "done" && (!before?.again || before.again.includes(i.node.id)));
        const seen = before?.again ? before.findings : [];
        const others = <F extends Finding>(list: F[]) => done.reduce((left, i) => left.flatMap((f) => { const rest = withoutSource(f, i.node.label); return rest ? [{ ...f, ...rest }] : []; }), list);
        const checked = before?.again ? before.checked : undefined;
        const kept = others(seen);
        const findings = mergeFindings(done.flatMap(({ node: from, state }) =>
          state.output.findings.map((f: unknown) => normalize(f, from.label, diff))), kept, [...seen, ...(checked?.ruledOut ?? [])]);
        return {
          findings, threads, missing: inputs.filter((i) => i.state.status !== "done").map((i) => i.node.label),
          ...(checked ? { checked: { ids: checked.ids, ruledOut: others(checked.ruledOut) } } : {}),
        };
      }
      case "verify": {
        const merged: { findings: Finding[]; checked?: { ids: string[]; ruledOut: RuledOut[] } } = inputs[0]!.state.output;
        const mine: { again?: boolean; findings: Finding[]; ruledOut: RuledOut[] } | null = states.find((s) => s.nodeId === node.id)!.output ?? null;
        const again = mine?.again ? mine : null;
        const all = again ? [...again.findings, ...again.ruledOut.map(({ reason: _, ...f }) => f)] : merged.findings;
        const settled = new Set(again ? [] : merged.checked?.ids);
        const before = again ? [] : merged.checked?.ruledOut ?? [];
        const fresh = all.filter((f) => !settled.has(f.id));
        if (!fresh.length) return { findings: all, ruledOut: before };
        return this.#d.slot(async () => {
          signal.throwIfAborted();
          const { output, usage } = await this.#askFor(run, node, verifyPrompt(run.pull, await this.#d.knowledge.notes(run.pull.repo), fresh, await this.#d.preferences.language()), VERIFY_SCHEMA, signal);
          const result = checkFindings(fresh, output?.findings);
          return { findings: bySeverity([...all.filter((f) => settled.has(f.id)), ...result.findings]), ruledOut: [...before, ...result.ruledOut], usage };
        });
      }
      case "approval": {
        const { findings, threads } = states.find((s) => this.#nodeOf(run, s.nodeId).type === "merge")!.output;
        // What a failed check had concluded before still counts.
        const checked: Finding[] | undefined = inputs[0]!.node.type === "verify" ? inputs[0]!.state.output?.findings : undefined;
        return { findings: checked ?? findings, threads };
      }
      case "publish": {
        const { findings, threads = [], decision }: { findings: Finding[]; threads?: Thread[]; decision: { event: ReviewEvent; body: string; selected: string[]; auto?: { on: boolean; decided: boolean } } } = inputs[0]!.state.output;
        const chosen = findings.filter((f) => decision.selected.includes(f.id));
        const { github } = await this.#account();
        // The review goes first: it is what GitHub may refuse, and then nothing was posted yet.
        const loose = threads.filter((t) => !t.node && t.reply).map((t) => `**${t.title}**\n\n${t.reply}`);
        const body = [decision.body.trim(), ...loose].filter(Boolean).join("\n\n");
        const url = chosen.length || body || decision.event !== "COMMENT"
          ? await github.submitReview(run.pull, toReview(run.pull.headSha, decision.event, body, chosen)) : null;
        if (url) this.#log(run.id, node.id, "info", `Published: ${url}`);
        const problems = await this.#answerThreads(run, node, github, threads);

        const before = await this.#d.follows.get(run.pull.repo, run.pull.number);
        const state = decision.event === "APPROVE" ? null : afterReview(before?.state ?? null, { headSha: run.pull.headSha, startedAt: run.createdAt }, chosen, threads, decision.auto ?? { on: false, decided: false });
        if (state) await this.#d.follows.save({ repo: run.pull.repo, number: run.pull.number, runId: run.id, state });
        else await this.#d.follows.remove(run.pull.repo, run.pull.number);
        return { url: url ?? run.pull.url, problems };
      }
    }
  }

  /** Something may already be posted, so what fails here is reported instead of failing the step. */
  async #answerThreads(run: Run, node: FlowNode, github: GitHub, threads: Thread[]) {
    const problems: { kind: "reply" | "close"; title: string; url: string | null; error: string }[] = [];
    for (const t of threads) {
      if (!t.node) continue;
      const attempt = async (kind: "reply" | "close", work: Promise<void>) => {
        try { await work; return true; } catch (e) {
          problems.push({ kind, title: t.title, url: t.url, error: messageOf(e) });
          this.#log(run.id, node.id, "warn", `${t.title}: ${messageOf(e)}`);
          return false;
        }
      };
      if (t.reply && !(await attempt("reply", github.replyTo(t.node, t.reply)))) continue;
      if (t.close && !t.resolved) await attempt("close", github.resolve(t.node));
    }
    return problems;
  }
}
