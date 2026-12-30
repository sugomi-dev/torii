import { FLOW_KINDS, STEP_LIMITS } from "@torii/shared/flow";
import { z } from "zod";
import { authed, engine, t } from "../api/trpc.ts";

const kind = z.enum(FLOW_KINDS);
const step = z.object({ id: z.string().max(60), type: z.enum(["review", "recheck", "verify"]), label: z.string().max(STEP_LIMITS.label), engine, prompt: z.string().max(STEP_LIMITS.prompt) });

export const flowRouter = t.router({
  save: authed.input(z.object({ kind, steps: z.array(step).max(50) })).mutation(async ({ ctx: { me }, input }) => {
    await me.flows.save(input.kind, input.steps);
    me.changed();
  }),
  reset: authed.input(z.object({ kind })).mutation(async ({ ctx: { me }, input }) => {
    await me.flows.reset(input.kind);
    me.changed();
  }),
});
