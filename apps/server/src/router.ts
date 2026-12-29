import { on } from "node:events";
import { authed, t } from "./api/trpc.ts";
import { enginesRouter } from "./engines/router.ts";
import { flowRouter } from "./flows/router.ts";
import type { Config } from "./platform/config.ts";
import type { ExecutorEvent } from "./reviews/executor.ts";
import { chatRouter, runRouter } from "./reviews/router.ts";
import { settingsRouter } from "./settings/router.ts";
import type { People } from "./users/people.ts";
import type { SessionRepository } from "./users/repository.ts";
import { createPeopleRouter } from "./users/router.ts";

/** The whole API: each domain has its own part, and here is only what crosses them. */
export function createRouter({ config, people, sessions }: { config: Config; people: People; sessions: SessionRepository }) {
  return t.router({
    /** Everything the panel shows outside a review. */
    state: authed.query(async ({ ctx: { me } }) => {
      const { runs, pulls, follows } = me.data;
      const { installations, lastAt, error } = me.poller;
      const list = await runs.list();
      const overview = await runs.overview(list.map((r) => r.id));
      return {
        login: await me.accounts.login(),
        /** Only the owner sees who else is here. */
        people: me.user.isOwner ? await people.list() : null,
        installations, installUrl: `${config.github.webUrl}/apps/${config.github.app.slug}/installations/new`,
        keys: await me.engines.keyHints(), chatgpt: await me.engines.chatgpt(), engines: await me.engines.status(),
        language: await me.preferences.language(), autopilot: await me.preferences.autopilot(), email: await me.notices.state(),
        flows: { review: await me.flows.state("review"), follow: await me.flows.state("follow") },
        pulls: await pulls.all(),
        follows: (await follows.all()).map(({ runId, state }) => ({ runId, open: state.count, auto: !!state.auto })),
        runs: list.map(({ flow, follow: _follow, pull: { body: _, ...pull }, ...run }) => {
          const { statuses, severities, threads } = overview.get(run.id)!;
          return { ...run, pull, severities, threads, steps: flow.nodes.map((n) => ({ label: n.label, status: statuses[n.id]! })) };
        }),
        poll: { lastAt, error },
      };
    }),
    checkNow: authed.mutation(({ ctx: { me } }) => { me.engines.checkAgain(); return me.poller.poll(); }),
    logout: authed.mutation(({ ctx }) => sessions.remove(ctx.session.hash)),

    run: runRouter,
    chat: chatRouter,
    flow: flowRouter,
    engines: enginesRouter,
    settings: settingsRouter,
    people: createPeopleRouter(people),

    /** Says what changed, not the new state: the browser asks for what it is showing. */
    events: authed.subscription(async function* ({ ctx: { me }, signal }) {
      for await (const [event] of on(me.executor, "event", { signal })) yield event as ExecutorEvent;
    }),
  });
}

export type AppRouter = ReturnType<typeof createRouter>;
