import { TOOLS } from "@torii/shared";
import { z } from "zod";
import { authed, t } from "../api/trpc.ts";

const name = z.enum(TOOLS);
/** One line, because it becomes an argument or a variable of a program. */
const line = z.string().max(500).regex(/^[^\0\r\n]*$/).optional();
/** A name that starts with "-" would be read as an option. */
const word = z.string().max(100).regex(/^\s*([\w][\w.:/@[\]-]*)?\s*$/, "That is not a valid name.").optional();

export const toolsRouter = t.router({
  configure: authed.input(z.object({ name, config: z.object({ path: line, folder: line, account: word, model: word }) }))
    .mutation(({ ctx: { me }, input }) => me.tools.configure(input.name, input.config)),
  /** Uses it for real, once. With an AI this spends a little of the user's usage, so only when they ask. */
  test: authed.input(z.object({ name })).mutation(async ({ ctx: { me }, input }) => ({ message: await me.test(input.name) })),
});
