import { LANGUAGES, type Language } from "@torii/shared";
import { z } from "zod";
import { authed, t } from "../api/trpc.ts";

export const settingsRouter = t.router({
  setLanguage: authed.input(z.object({ language: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]) })).mutation(async ({ ctx: { me }, input }) => {
    await me.preferences.setLanguage(input.language);
    me.changed();
  }),
  setAutopilot: authed.input(z.object({ on: z.boolean() })).mutation(async ({ ctx: { me }, input }) => {
    await me.preferences.setAutopilot(input.on);
    me.changed();
  }),
  setTeams: authed.input(z.object({ on: z.boolean() })).mutation(async ({ ctx: { me }, input }) => {
    await me.preferences.setTeams(input.on);
    me.changed();
    void me.poller.poll();
  }),
});
