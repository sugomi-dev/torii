import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { authed, engine, t } from "../api/trpc.ts";
import { GitHubError } from "../github/client.ts";
import { Refused } from "../platform/refused.ts";

const runId = z.object({ id: z.uuid() });
const decision = runId.extend({
  event: z.enum(["COMMENT", "REQUEST_CHANGES", "APPROVE"]), body: z.string().max(60_000), selected: z.array(z.string()),
  threads: z.array(z.object({ id: z.string(), reply: z.string().max(60_000), close: z.boolean() })).default([]),
});

export const runRouter = t.router({
  get: authed.input(runId).query(async ({ ctx: { me }, input }) => {
    const run = await me.data.runs.get(input.id);
    if (!run) throw new TRPCError({ code: "NOT_FOUND", message: "No such review." });
    const { repo, number } = run.pull;
    const [nodes, messages, own, rounds, follow] = await Promise.all([me.data.runs.nodes(run.id), me.data.messages.of(run.id), me.executor.isOwn(run), me.data.runs.rounds(repo, number), me.data.follows.get(repo, number)]);
    return { run, nodes, messages, own, rounds, openThreads: follow?.runId === run.id ? follow.state.count : 0, auto: follow ? !!follow.state.auto : null };
  }),
  logs: authed.input(runId.extend({ node: z.string() })).query(({ ctx: { me }, input }) => me.data.logs.of(input.id, input.node)),
  /** The code around a finding, while the review is open. */
  code: authed.input(runId.extend({ path: z.string().min(1).max(1000), line: z.int().positive(), around: z.int().min(0).max(50) }))
    .query(({ ctx: { me }, input: { id, path, line, around } }) => me.workspaces.excerpt(id, path, line, around)),
  start: authed.input(z.object({ repo: z.string(), number: z.int() })).mutation(async ({ ctx: { me }, input: { repo, number } }) => {
    const known = [...(await me.data.pulls.all()), ...me.poller.own, ...(await me.data.runs.list()).map((r) => r.pull)].some((p) => p.repo === repo && p.number === number);
    const github = (await me.account.get())?.github;
    if (!known || !github) throw new Refused("Unknown pull request.");
    return { id: await me.executor.start(await github.pull(repo, number)) };
  }),
  /** Any pull request the user points to, even one that nobody asked them to review. */
  startLink: authed.input(z.object({ link: z.string().max(500) })).mutation(async ({ ctx: { me }, input }) => {
    const [, repo, number] = /([\w-]+\/(?!\.\.?\/)[\w.-]+)\/pull\/(\d{1,9})(?:\D|$)/.exec(input.link) ?? [];
    if (!repo || !number) throw new Refused("That is not the link of a pull request.");
    const github = (await me.account.get())?.github;
    if (!github) throw new Refused("gh is not signed in. Run: gh auth login");
    const pull = await github.pull(repo, Number(number)).catch((e) => {
      if (e instanceof GitHubError && (e.status === 404 || e.status === 403)) throw new Refused("The account of gh can't see this pull request.");
      throw e;
    });
    return { id: await me.executor.start(pull) };
  }),
  /** Asked by the browser while a round waits, because asking GitHub takes a moment. */
  stale: authed.input(runId).query(async ({ ctx: { me }, input }) => {
    const run = await me.data.runs.get(input.id);
    return run?.status === "waiting" && (await me.executor.stale(run));
  }),
  refresh: authed.input(runId).mutation(async ({ ctx: { me }, input }) => ({ id: await me.executor.refresh(input.id) })),
  setAuto: authed.input(runId.extend({ on: z.boolean() })).mutation(async ({ ctx: { me }, input }) => {
    const run = await me.data.runs.get(input.id);
    if (run) await me.data.follows.patch(run.pull.repo, run.pull.number, { auto: input.on, autoRounds: 0 });
    me.executor.emit("event", { type: "change", runId: input.id });
  }),
  stopFollowing: authed.input(runId).mutation(async ({ ctx: { me }, input }) => {
    const run = await me.data.runs.get(input.id);
    if (run) await me.data.follows.remove(run.pull.repo, run.pull.number);
    me.executor.emit("event", { type: "change", runId: input.id });
  }),
  cancel: authed.input(runId).mutation(({ ctx: { me }, input }) => me.executor.cancel(input.id)),
  rerun: authed.input(runId.extend({ node: z.string(), engine })).mutation(({ ctx: { me }, input }) => me.executor.rerun(input.id, input.node, input.engine)),
  restore: authed.input(runId.extend({ finding: z.string() })).mutation(({ ctx: { me }, input }) => me.executor.restore(input.id, input.finding)),
  discard: authed.input(runId).mutation(({ ctx: { me }, input }) => me.executor.discard(input.id)),
  writeMessage: authed.input(decision).mutation(async ({ ctx: { me }, input: { id, ...rest } }) => ({ message: await me.executor.writeMessage(id, rest) })),
  approve: authed.input(decision.extend({
    auto: z.boolean().default(false), anyway: z.boolean().default(false),
  })).mutation(async ({ ctx: { me }, input: { id, auto, anyway, ...decision } }) => {
    const run = await me.data.runs.get(id);
    if (!anyway && run?.status === "waiting" && (await me.executor.stale(run))) return { stale: true };
    await me.executor.approve(id, decision, { on: auto, decided: false });
    return { stale: false };
  }),
});

/** The discussion of a review with the AIs. */
export const chatRouter = t.router({
  send: authed.input(runId.extend({ engine, text: z.string().trim().min(1).max(20_000) }))
    .mutation(({ ctx: { me }, input }) => me.executor.chat(input.id, input.engine, input.text)),
  stop: authed.input(runId).mutation(({ ctx: { me }, input }) => me.executor.stopChat(input.id)),
  undo: authed.input(runId.extend({ messageId: z.int(), changeId: z.uuid().optional() }))
    .mutation(({ ctx: { me }, input }) => me.executor.undo(input.id, input.messageId, input.changeId)),
});
