import { NOTE_LIMITS } from "@torii/shared";
import { z } from "zod";
import { authed, t } from "../api/trpc.ts";

const repo = z.object({ repo: z.string().regex(/^[\w-]+\/[\w.-]+$/).max(200) });
const note = z.object({ id: z.int() });
const text = z.object({ text: z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(NOTE_LIMITS.text)) });

export const knowledgeRouter = t.router({
  repos: authed.query(({ ctx: { me } }) => me.knowledge.repos()),
  about: authed.input(repo).query(({ ctx: { me }, input }) => me.knowledge.about(input.repo)),
  add: authed.input(repo.extend(text.shape)).mutation(async ({ ctx: { me }, input }) => { await me.knowledge.add(input.repo, input.text); me.changed(); }),
  edit: authed.input(note.extend(text.shape)).mutation(async ({ ctx: { me }, input }) => { await me.knowledge.edit(input.id, input.text); me.changed(); }),
  remove: authed.input(note).mutation(async ({ ctx: { me }, input }) => { await me.knowledge.remove(input.id); me.changed(); }),
  talk: authed.input(note).query(({ ctx: { me }, input }) => me.talks.of(input.id)),
  say: authed.input(note.extend({ text: z.string().trim().min(1).max(20_000) })).mutation(({ ctx: { me }, input }) => me.talks.send(input.id, input.text)),
  stop: authed.input(note).mutation(({ ctx: { me }, input }) => me.talks.stopOne(input.id)),
  undo: authed.input(note.extend({ message: z.int() })).mutation(async ({ ctx: { me }, input }) => { await me.talks.undo(input.id, input.message); me.changed(); }),
  studyAgain: authed.input(repo).mutation(async ({ ctx: { me }, input }) => { await me.knowledge.studyAgain(input.repo); me.changed(); }),
});
