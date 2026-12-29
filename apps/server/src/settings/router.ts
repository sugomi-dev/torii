import { LANGUAGES, type Language } from "@torii/shared";
import { z } from "zod";
import { authed, t } from "../api/trpc.ts";
import { LETTER_LOCALES } from "./letters.ts";

export const settingsRouter = t.router({
  setLanguage: authed.input(z.object({ language: z.enum(Object.keys(LANGUAGES) as [Language, ...Language[]]) })).mutation(async ({ ctx: { me }, input }) => {
    await me.preferences.setLanguage(input.language);
    me.changed();
  }),
  setAutopilot: authed.input(z.object({ on: z.boolean() })).mutation(async ({ ctx: { me }, input }) => {
    await me.preferences.setAutopilot(input.on);
    me.changed();
  }),
  askEmail: authed.input(z.object({ address: z.email().max(254), locale: z.enum(LETTER_LOCALES) })).mutation(async ({ ctx: { me }, input }) => {
    await me.notices.ask(input.address, input.locale);
    me.changed();
  }),
  confirmEmail: authed.input(z.object({ code: z.string().trim().max(20) })).mutation(async ({ ctx: { me }, input }) => {
    await me.notices.confirm(input.code);
    me.changed();
  }),
  stopEmail: authed.mutation(async ({ ctx: { me } }) => {
    await me.notices.stop();
    me.changed();
  }),
});
