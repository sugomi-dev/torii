import { on } from "node:events";
import { setTimeout } from "node:timers/promises";
import { TRPCError, initTRPC } from "@trpc/server";
import { z } from "zod";
import { ENGINES, LANGUAGES, type Language, type Engine } from "@torii/shared";
import { FLOW_KINDS, type FlowKind, STEP_LIMITS } from "@torii/shared/flow";
import type { Store } from "./db.ts";
import type { Accounts } from "./accounts.ts";
import type { ClaudeKey } from "./claude-key.ts";
import type { Config } from "./config.ts";
import { type Executor, type ExecutorEvent, Refused } from "./executor.ts";
import { checkSteps } from "./flow.ts";
import { GitHubError } from "./github.ts";
import type { Poller } from "./poller.ts";
import type { EngineStatus, Runners } from "./runner-client.ts";

export interface Services {
  config: Config; store: Store; executor: Executor; poller: Poller; runners: Runners; accounts: Accounts; claudeKey: ClaudeKey;
}
/** `session` is the hash of a valid session, or null. */
export interface Context { session: string | null }

const t = initTRPC.context<Context>().create({ sse: { ping: { enabled: true, intervalMs: 15_000 } } });

const authed = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session) throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in first." });
  const result = await next({ ctx: { session: ctx.session } });
  if (result.ok) return result;
  const { cause } = result.error;
  if (cause instanceof Refused) throw new TRPCError({ code: "CONFLICT", message: cause.message });
  if (cause instanceof GitHubError) throw new TRPCError({ code: "BAD_GATEWAY", message: cause.message });
  if (result.error.code !== "INTERNAL_SERVER_ERROR") return result;
  console.error(cause ?? result.error);
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Something went wrong. See the server's log." });
});

const runId = z.object({ id: z.uuid() });
const engine = z.enum(ENGINES);
const step = z.object({ id: z.string().max(60), type: z.enum(["review", "recheck"]), label: z.string().max(STEP_LIMITS.label), engine, prompt: z.string().max(STEP_LIMITS.prompt) });

export function createRouter({ config, store, executor, poller, runners, accounts, claudeKey }: Services) {
  let engines: { at: number; value: Promise<Record<Engine, EngineStatus>> } | null = null;
  const engineStatus = async () => {
    if (!engines || Date.now() - engines.at > 30_000) {
      const all = Promise.all(ENGINES.map(async (e) => [e, await runners.status(e)] as const));
      engines = { at: Date.now(), value: all.then((list) => Object.fromEntries(list) as Record<Engine, EngineStatus>) };
    }
    const value = await engines.value;
    // Not kept with the rest: it changes in the middle of a review.
    return Object.fromEntries(ENGINES.map((e) => [e, { ...value[e], limited: value[e].ready ? runners.limited(e) : null }])) as Record<Engine, EngineStatus & { limited: string | null }>;
  };

  const flowState = async (kind: FlowKind) => ({ steps: await executor.steps(kind), custom: (await store.steps(kind)) !== null });

  /** Another account, so also another limit. */
  const accountChanged = (engine: Engine) => {
    engines = null;
    runners.forgetLimit(engine);
    executor.emit("event", { type: "change", runId: null });
  };

  // Codex tells nobody when the user finishes, so look until it is done or the sign-in expires.
  let watch: AbortController | null = null;
  const watchCodex = async () => {
    watch?.abort();
    const { signal } = (watch = new AbortController());
    for (const end = Date.now() + 15 * 60_000; Date.now() < end;) {
      await setTimeout(2000, null, { ref: false });
      if (signal.aborted) return;
      if (!(await runners.status("codex")).ready) continue;
      accountChanged("codex");
      return;
    }
  };

  const decision = runId.extend({
    event: z.enum(["COMMENT", "REQUEST_CHANGES", "APPROVE"]), body: z.string().max(60_000), selected: z.array(z.string()),
    threads: z.array(z.object({ id: z.string(), reply: z.string().max(60_000), close: z.boolean() })).default([]),
  });

  return t.router({
    /** The only thing anyone can ask: who may sign in. */
    owner: t.procedure.query(() => config.ownerLogin),
    state: authed.query(async () => {
      const runs = await store.runs();
      const overview = await store.overview(runs.map((r) => r.id));
      return {
        login: await accounts.login(),
        installations: poller.installations,
        installUrl: `${config.github.webUrl}/apps/${config.github.app.slug}/installations/new`,
        claudeKeyHint: await claudeKey.hint(),
        engines: await engineStatus(),
        language: await executor.language(),
        flows: { review: await flowState("review"), follow: await flowState("follow") },
        pulls: await store.pulls(),
        follows: (await store.follows()).map(({ runId, state }) => ({ runId, open: state.count, auto: !!state.auto })),
        autopilot: (await store.setting("autopilot")) === "on",
        runs: runs.map(({ flow, follow: _follow, pull: { body: _, ...pull }, ...run }) => {
          const { statuses, severities, threads } = overview.get(run.id)!;
          return { ...run, pull, severities, threads, steps: flow.nodes.map((n) => ({ label: n.label, status: statuses[n.id]! })) };
        }),
        poll: { lastAt: poller.lastAt, error: poller.error },
      };
    }),
    checkNow: authed.mutation(async () => { engines = null; await poller.poll(); }),
    codexLogin: t.router({
      start: authed.mutation(async () => {
        const login = await runners.startCodexLogin();
        void watchCodex();
        return login;
      }),
      finish: authed.input(z.object({ address: z.url().max(8000) })).mutation(({ input }) => runners.finishCodexLogin(input.address)),
      logout: authed.mutation(async () => {
        watch?.abort();
        await runners.codexLogout();
        accountChanged("codex");
      }),
    }),
    setLanguage: authed.input(z.object({ language: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]) })).mutation(async ({ input }) => {
      await store.setSetting("language", input.language);
      executor.emit("event", { type: "change", runId: null });
    }),
    setAutopilot: authed.input(z.object({ on: z.boolean() })).mutation(async ({ input }) => {
      await store.setSetting("autopilot", input.on ? "on" : "off");
      executor.emit("event", { type: "change", runId: null });
    }),
    flow: t.router({
      save: authed.input(z.object({ kind: z.enum(FLOW_KINDS), steps: z.array(step).max(50) })).mutation(async ({ input: { kind, steps } }) => {
        await store.setSteps(kind, checkSteps(kind, steps, await executor.steps(kind)));
        executor.emit("event", { type: "change", runId: null });
      }),
      reset: authed.input(z.object({ kind: z.enum(FLOW_KINDS) })).mutation(async ({ input }) => {
        await store.setSteps(input.kind, null);
        executor.emit("event", { type: "change", runId: null });
      }),
    }),
    claudeKey: t.router({
      save: authed.input(z.object({ key: z.string().trim().regex(/^[\x21-\x7e]{1,500}$/, "That is not an API key.") })).mutation(async ({ input }) => {
        await claudeKey.save(input.key);
        accountChanged("claude");
      }),
      remove: authed.mutation(async () => { await claudeKey.remove(); accountChanged("claude"); }),
    }),
    logout: authed.mutation(({ ctx }) => store.removeSession(ctx.session)),

    run: t.router({
      get: authed.input(runId).query(async ({ input }) => {
        const run = await store.run(input.id);
        if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "No such review." });
        const { repo, number } = run.pull;
        const [nodes, messages, own, rounds, follow] = await Promise.all([store.nodes(run.id), store.messages(run.id), executor.isOwn(run), store.rounds(repo, number), store.follow(repo, number)]);
        return { run, nodes, messages, own, rounds, openThreads: follow?.runId === run.id ? follow.state.count : 0, auto: follow ? !!follow.state.auto : null };
      }),
      logs: authed.input(runId.extend({ node: z.string() })).query(({ input }) => store.logs(input.id, input.node)),
      start: authed.input(z.object({ repo: z.string(), number: z.int() })).mutation(async ({ input: { repo, number } }) => {
        const known = [...(await store.pulls()), ...(await store.runs()).map((r) => r.pull)].some((p) => p.repo === repo && p.number === number);
        const github = (await accounts.get())?.github;
        if (!known || !github) throw new Refused("Unknown pull request.");
        return { id: await executor.start(await github.pull(repo, number)) };
      }),
      /** Asked by the browser while a round waits, because asking GitHub takes a moment. */
      stale: authed.input(runId).query(async ({ input }) => {
        const run = await store.run(input.id);
        return run?.status === "waiting" && (await executor.stale(run));
      }),
      refresh: authed.input(runId).mutation(async ({ input }) => ({ id: await executor.refresh(input.id) })),
      setAuto: authed.input(runId.extend({ on: z.boolean() })).mutation(async ({ input }) => {
        const run = await store.run(input.id);
        if (run) await store.patchFollow(run.pull.repo, run.pull.number, { auto: input.on, autoRounds: 0 });
        executor.emit("event", { type: "change", runId: input.id });
      }),
      stopFollowing: authed.input(runId).mutation(async ({ input }) => {
        const run = await store.run(input.id);
        if (run) await store.removeFollow(run.pull.repo, run.pull.number);
        executor.emit("event", { type: "change", runId: input.id });
      }),
      cancel: authed.input(runId).mutation(({ input }) => executor.cancel(input.id)),
      rerun: authed.input(runId.extend({ node: z.string(), engine })).mutation(({ input }) => executor.rerun(input.id, input.node, input.engine)),
      discard: authed.input(runId).mutation(({ input }) => executor.discard(input.id)),
      writeMessage: authed.input(decision).mutation(async ({ input: { id, ...rest } }) => ({ message: await executor.writeMessage(id, rest) })),
      approve: authed.input(decision.extend({
        auto: z.boolean().default(false), anyway: z.boolean().default(false),
      })).mutation(async ({ input: { id, auto, anyway, ...decision } }) => {
        const run = await store.run(id);
        if (!anyway && run?.status === "waiting" && (await executor.stale(run))) return { stale: true };
        await executor.approve(id, decision, { on: auto, decided: false });
        return { stale: false };
      }),
    }),

    chat: t.router({
      send: authed.input(runId.extend({ engine, text: z.string().trim().min(1).max(20_000) }))
        .mutation(({ input }) => executor.chat(input.id, input.engine, input.text)),
      stop: authed.input(runId).mutation(({ input }) => executor.stopChat(input.id)),
      undo: authed.input(runId.extend({ messageId: z.int(), changeId: z.uuid().optional() }))
        .mutation(({ input }) => executor.undo(input.id, input.messageId, input.changeId)),
    }),

    /** Says what changed, not the new state: the browser asks for what it is showing. */
    events: authed.subscription(async function* ({ signal }) {
      for await (const [event] of on(executor, "event", { signal })) yield event as ExecutorEvent;
    }),
  });
}

export type AppRouter = ReturnType<typeof createRouter>;
