import { on } from "node:events";
import { setTimeout } from "node:timers/promises";
import { TRPCError, initTRPC } from "@trpc/server";
import { z } from "zod";
import { ENGINES, type Engine } from "@torii/shared";
import type { Store } from "./db.ts";
import type { Accounts } from "./accounts.ts";
import type { Config } from "./config.ts";
import { type Executor, type ExecutorEvent, Refused } from "./executor.ts";
import { GitHubError } from "./github.ts";
import type { Poller } from "./poller.ts";
import type { EngineStatus, Runners } from "./runner-client.ts";

export interface Services {
  config: Config; store: Store; executor: Executor; poller: Poller; runners: Runners; accounts: Accounts;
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

export function createRouter({ config, store, executor, poller, runners, accounts }: Services) {
  let engines: { at: number; value: Promise<Record<Engine, EngineStatus>> } | null = null;
  const engineStatus = () => {
    if (!engines || Date.now() - engines.at > 30_000) {
      const all = Promise.all(ENGINES.map(async (e) => [e, await runners.status(e)] as const));
      engines = { at: Date.now(), value: all.then((list) => Object.fromEntries(list) as Record<Engine, EngineStatus>) };
    }
    return engines.value;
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
      engines = null;
      executor.emit("event", { type: "change", runId: null });
      return;
    }
  };

  return t.router({
    /** The only thing anyone can ask: what to show before the sign-in. */
    setup: t.procedure.query(async () => ((await accounts.app()) ? null : {
      owner: config.ownerLogin, action: `${config.github.webUrl}/settings/apps/new`, manifest: JSON.stringify(accounts.manifest()),
    })),
    state: authed.query(async () => ({
      login: await accounts.login(),
      installations: poller.installations,
      installUrl: `${config.github.webUrl}/apps/${(await accounts.app())?.slug}/installations/new`,
      engines: await engineStatus(),
      pulls: await store.pulls(),
      runs: (await store.runs()).map(({ flow: _, pull: { body: __, ...pull }, ...run }) => ({ ...run, pull })),
      poll: { lastAt: poller.lastAt, error: poller.error },
    })),
    checkNow: authed.mutation(async () => { engines = null; await poller.poll(); }),
    codexLogin: t.router({
      start: authed.mutation(async () => {
        const login = await runners.startCodexLogin();
        void watchCodex();
        return login;
      }),
      finish: authed.input(z.object({ address: z.url().max(8000) })).mutation(({ input }) => runners.finishCodexLogin(input.address)),
    }),
    logout: authed.mutation(({ ctx }) => store.removeSession(ctx.session)),

    run: t.router({
      get: authed.input(runId).query(async ({ input }) => {
        const run = await store.run(input.id);
        if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "No such review." });
        const [nodes, messages, own] = await Promise.all([store.nodes(run.id), store.messages(run.id), executor.isOwn(run)]);
        return { run, nodes, messages, own };
      }),
      logs: authed.input(runId.extend({ node: z.string() })).query(({ input }) => store.logs(input.id, input.node)),
      start: authed.input(z.object({ repo: z.string(), number: z.int() })).mutation(async ({ input: { repo, number } }) => {
        const known = [...(await store.pulls()), ...(await store.runs()).map((r) => r.pull)].some((p) => p.repo === repo && p.number === number);
        const github = (await accounts.get())?.github;
        if (!known || !github) throw new Refused("Unknown pull request.");
        return { id: await executor.start(await github.pull(repo, number)) };
      }),
      cancel: authed.input(runId).mutation(({ input }) => executor.cancel(input.id)),
      discard: authed.input(runId).mutation(({ input }) => executor.discard(input.id)),
      approve: authed.input(runId.extend({
        event: z.enum(["COMMENT", "REQUEST_CHANGES", "APPROVE"]), body: z.string().max(60_000), selected: z.array(z.string()),
      })).mutation(({ input: { id, ...decision } }) => executor.approve(id, decision)),
    }),

    chat: t.router({
      send: authed.input(runId.extend({ engine, text: z.string().trim().min(1).max(20_000) }))
        .mutation(({ input }) => executor.chat(input.id, input.engine, input.text)),
      stop: authed.input(runId).mutation(({ input }) => executor.stopChat(input.id)),
      settle: authed.input(runId.extend({ messageId: z.int(), proposalId: z.uuid(), accept: z.boolean() }))
        .mutation(({ input }) => executor.settleProposal(input.id, input.messageId, input.proposalId, input.accept)),
    }),

    /** Says what changed, not the new state: the browser asks for what it is showing. */
    events: authed.subscription(async function* ({ signal }) {
      for await (const [event] of on(executor, "event", { signal })) yield event as ExecutorEvent;
    }),
  });
}

export type AppRouter = ReturnType<typeof createRouter>;
