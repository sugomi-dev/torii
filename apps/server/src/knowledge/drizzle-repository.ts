import { and, asc, count, eq, ne } from "drizzle-orm";
import type { Db } from "../platform/database.ts";
import type { KnowledgeRepository, Origin } from "./repository.ts";
import type { Lessons } from "./rules.ts";
import { notes, studies } from "./schema.ts";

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
    const rows = await this.#db.select().from(notes).where(this.#of(repo)).orderBy(asc(notes.id));
    return rows.map(({ id, text, source, runId, number, at }) => ({ id, text, source, from: runId && number ? { id: runId, number } : null, at: at.getTime() }));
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
    await this.#db.update(notes).set({ text, source: "user", runId: null, number: null, at: new Date() }).where(and(eq(notes.id, id), eq(notes.removed, false)));
  }
  async remove(id: number) { await this.#db.update(notes).set({ removed: true }).where(eq(notes.id, id)); }
}
