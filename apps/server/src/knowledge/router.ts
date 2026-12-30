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
  studyAgain: authed.input(repo).mutation(async ({ ctx: { me }, input }) => { await me.knowledge.studyAgain(input.repo); me.changed(); }),
});
