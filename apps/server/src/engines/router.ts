import { z } from "zod";
import { authed, engine, ownerOnly, t } from "../api/trpc.ts";

export const enginesRouter = t.router({
  saveKey: authed.input(z.object({ engine, key: z.string().trim().regex(/^[\x21-\x7e]{1,500}$/, "That is not an API key.") }))
    .mutation(({ ctx: { me }, input }) => me.engines.saveKey(input.engine, input.key)),
  removeKey: authed.input(z.object({ engine })).mutation(({ ctx: { me }, input }) => me.engines.removeKey(input.engine)),
  // A ChatGPT plan may only be used where its owner controls the machine, so nobody else can bring theirs here.
  startChatGPT: ownerOnly.mutation(({ ctx: { me } }) => me.engines.startChatGPT()),
  finishChatGPT: ownerOnly.input(z.object({ address: z.url().max(8000) })).mutation(({ ctx: { me }, input }) => me.engines.finishChatGPT(input.address)),
  leaveChatGPT: ownerOnly.mutation(({ ctx: { me } }) => me.engines.leaveChatGPT()),
  // For who signed in to Codex itself, on the server.
  codexLogout: ownerOnly.mutation(({ ctx: { me } }) => me.engines.codexLogout()),
});
