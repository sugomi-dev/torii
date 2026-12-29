import { z } from "zod";
import { ownerOnly, t } from "../api/trpc.ts";
import type { People } from "./people.ts";

export const createPeopleRouter = (people: People) => t.router({
  invite: ownerOnly.input(z.object({ login: z.string().trim().regex(/^[a-z\d](-?[a-z\d]){0,38}$/i, "That is not a GitHub user.") })).mutation(async ({ ctx: { me }, input }) => {
    await people.invite(me, input.login);
    me.changed();
  }),
  remove: ownerOnly.input(z.object({ id: z.int() })).mutation(async ({ ctx: { me }, input }) => {
    await people.remove(input.id);
    me.changed();
  }),
});
