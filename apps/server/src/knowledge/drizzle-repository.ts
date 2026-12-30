import { and, asc, count, eq, ne } from "drizzle-orm";
import type { Note, NoteMessage, NoteSource } from "@torii/shared";
import type { Db } from "../platform/database.ts";
import type { KnowledgeRepository, Origin } from "./repository.ts";
import type { Lessons } from "./rules.ts";
import { noteMessages, notes, studies } from "./schema.ts";

const toNote = ({ id, text, source, runId, number, at }: typeof notes.$inferSelect): Note => ({ id, text, source, from: runId && number ? { id: runId, number } : null, at: at.getTime() });

export class DrizzleKnowledgeRepository implements KnowledgeRepository {
  #db: Db;
  constructor(db: Db) { this.#db = db; }
  #of(repo: string, removed = false) { return and(eq(notes.repo, repo), eq(notes.removed, removed)); }
  #learned(id: number) { return and(eq(notes.id, id), ne(notes.source, "user"), eq(notes.removed, false)); }

  async repos() {
    const known = new Map((await this.#db.select({ repo: studies.repo }).from(studies)).map((s) => [s.repo, 0]));
    for (const { repo, n } of await this.#db.select({ repo: notes.repo, n: count() }).from(notes).where(eq(notes.removed, false)).groupBy(notes.repo)) known.set(repo, n);
    return [...known].map(([repo, n]) => ({ repo, notes: n })).sort((a, b) => a.repo.localeCompare(b.repo));
  }
  async studiedAt(repo: string) {
    const [study] = await this.#db.select().from(studies).where(eq(studies.repo, repo));
    return study?.studiedAt.getTime() ?? null;
  }
  async notes(repo: string) {
    return (await this.#db.select().from(notes).where(this.#of(repo)).orderBy(asc(notes.id))).map(toNote);
  }
  async removed(repo: string) { return (await this.#db.select({ text: notes.text }).from(notes).where(this.#of(repo, true)).orderBy(asc(notes.id))).map((n) => n.text); }

  async saveStudy(repo: string, texts: string[], { id: runId, number }: Origin) {
    const at = new Date();
    await this.#db.batch([
      this.#db.delete(notes).where(and(this.#of(repo), eq(notes.source, "study"))),
      this.#db.insert(studies).values({ repo, studiedAt: at }).onConflictDoUpdate({ target: studies.repo, set: { studiedAt: at } }),
      ...texts.map((text) => this.#db.insert(notes).values({ repo, text, source: "study", runId, number, at, removed: false })),
    ]);
  }
  async saveLessons(repo: string, { add, update, remove }: Lessons, { id: runId, number }: Origin) {
    const at = new Date();
    const from = { source: "review" as const, runId, number, at };
    const [first, ...rest] = [
      ...remove.map(({ id }) => this.#db.delete(notes).where(this.#learned(id))),
      ...update.map(({ id, text }) => this.#db.update(notes).set({ text, ...from }).where(this.#learned(id))),
      ...add.map((text) => this.#db.insert(notes).values({ repo, text, ...from, removed: false })),
    ];
    if (first) await this.#db.batch([first, ...rest]);
  }
  async forgetStudy(repo: string) { await this.#db.update(studies).set({ studiedAt: new Date(0) }).where(eq(studies.repo, repo)); }

  async add(repo: string, text: string) { await this.#db.insert(notes).values({ repo, text, source: "user", at: new Date(), removed: false }); }
  async edit(id: number, text: string) {
    await this.#db.update(notes).set({ text, source: "user", at: new Date() }).where(and(eq(notes.id, id), eq(notes.removed, false)));
  }
  async remove(id: number) { await this.#db.update(notes).set({ removed: true }).where(eq(notes.id, id)); }

  async note(id: number) {
    const [row] = await this.#db.select().from(notes).where(and(eq(notes.id, id), eq(notes.removed, false)));
    return row ? { repo: row.repo, note: toNote(row) } : null;
  }
  async replace(id: number, before: string, after: string, source: NoteSource) {
    const done = await this.#db.update(notes).set({ text: after, source, at: new Date() })
      .where(and(eq(notes.id, id), eq(notes.text, before), eq(notes.removed, false))).returning({ id: notes.id });
    return done.length > 0;
  }
  async talk(noteId: number) {
    return (await this.#db.select().from(noteMessages).where(eq(noteMessages.noteId, noteId)).orderBy(asc(noteMessages.id))).map(({ noteId: _, ...m }) => m);
  }
  async say(noteId: number, { role, engine, text, status }: Pick<NoteMessage, "role" | "engine" | "text" | "status">) {
    const [made] = await this.#db.insert(noteMessages).values({ noteId, role, engine, text, status }).returning({ id: noteMessages.id });
    return made!.id;
  }
  async settle(messageId: number, message: Partial<Pick<NoteMessage, "engine" | "text" | "status" | "change">>) {
    await this.#db.update(noteMessages).set(message).where(eq(noteMessages.id, messageId));
  }
  async failTalks(text: string) { await this.#db.update(noteMessages).set({ status: "failed", text }).where(eq(noteMessages.status, "running")); }
}
