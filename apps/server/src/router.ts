import { on } from "node:events";
import { authed, t } from "./api/trpc.ts";
import { flowRouter } from "./flows/router.ts";
import { knowledgeRouter } from "./knowledge/router.ts";
import type { ExecutorEvent } from "./reviews/executor.ts";
import { chatRouter, runRouter } from "./reviews/router.ts";
import { settingsRouter } from "./settings/router.ts";
import { toolsRouter } from "./tools/router.ts";
import type { Torii } from "./torii.ts";

/** Everything the panel shows outside a review. */
async function stateOf({ data: { runs, pulls, follows }, account, tools, engines, preferences, flows, poller }: Torii) {
  const { lastAt, error, own } = poller;
  const requested = await pulls.all();
  const list = await runs.list();
  const overview = await runs.overview(list.map((r) => r.id));
  const found = await tools.all();
  const ai = (name: "claude" | "codex") => ({ ready: found[name].ready, detail: found[name].detail, limited: found[name].ready ? engines.limited(name) : null });
  return {
    login: await account.login(), tools: found, engines: { claude: ai("claude"), codex: ai("codex") },
    language: await preferences.language(), autopilot: await preferences.autopilot(), teams: await preferences.teams(),
    flows: { review: await flows.state("review"), follow: await flows.state("follow") },
    pulls: requested,
    // One of them can also be a request, through a team.
    own: own.filter((p) => !requested.some((r) => r.repo === p.repo && r.number === p.number)),
    follows: (await follows.all()).map(({ runId, state }) => ({ runId, open: state.count, auto: !!state.auto })),
    runs: list.map(({ flow, follow: _follow, pull: { body: _, ...pull }, ...run }) => {
      const { statuses, severities, threads } = overview.get(run.id)!;
      return { ...run, pull, severities, threads, steps: flow.nodes.map((n) => ({ label: n.label, status: statuses[n.id]! })) };
    }),
    poll: { lastAt, error },
  };
}

/** The whole API: each domain has its own part, and here is only what crosses them. */
export const router = t.router({
  state: authed.query(({ ctx: { me } }) => stateOf(me)),
  checkNow: authed.mutation(({ ctx: { me } }) => me.checkNow()),

  run: runRouter,
  chat: chatRouter,
  flow: flowRouter,
  knowledge: knowledgeRouter,
  tools: toolsRouter,
  settings: settingsRouter,

  /** Says what changed, not the new state: the browser asks for what it is showing. */
  events: authed.subscription(async function* ({ ctx: { me }, signal }) {
    for await (const [event] of on(me.executor, "event", { signal })) yield event as ExecutorEvent;
  }),
});

export type AppRouter = typeof router;
