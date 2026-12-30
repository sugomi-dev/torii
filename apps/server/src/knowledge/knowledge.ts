import type { Note } from "@torii/shared";
import { NOTE_LIMITS } from "@torii/shared";
import { Refused } from "../platform/refused.ts";
import type { KnowledgeRepository, Origin } from "./repository.ts";
import type { Lessons } from "./rules.ts";

/** Code changes, so what was read in it gets old. */
const STUDY_EVERY_MS = 30 * 24 * 3600_000;

/** What Torii knows about the repositories. It stays on this computer: nothing is written in them. */
export class Knowledge {
  #kept: KnowledgeRepository;
  #turns = new Map<string, Promise<unknown>>();
  constructor(kept: KnowledgeRepository) { this.#kept = kept; }

  /** One at a time in each repository, so that two reviews don't study it twice or undo what the other learned. */
  turn<T>(repo: string, work: () => Promise<T>): Promise<T> {
    const result = (this.#turns.get(repo) ?? Promise.resolve()).then(work);
    const tail = result.catch(() => {}).then(() => { if (this.#turns.get(repo) === tail) this.#turns.delete(repo); });
    this.#turns.set(repo, tail);
    return result;
  }

  /** It was never studied, or not for a while. */
  async due(repo: string) { return ((await this.#kept.studiedAt(repo)) ?? 0) < Date.now() - STUDY_EVERY_MS; }
  repos() { return this.#kept.repos(); }
  notes(repo: string): Promise<Note[]> { return this.#kept.notes(repo); }
  removed(repo: string) { return this.#kept.removed(repo); }
  saveStudy(repo: string, texts: string[], from: Origin) { return this.#kept.saveStudy(repo, texts, from); }
  saveLessons(repo: string, lessons: Lessons, from: Origin) { return this.#kept.saveLessons(repo, lessons, from); }

  async about(repo: string) {
    const studiedAt = await this.#kept.studiedAt(repo);
    // Zero is one the user asked to study again.
    return { notes: await this.notes(repo), studiedAt: studiedAt || null, due: await this.due(repo) };
  }
  studyAgain(repo: string) { return this.#kept.forgetStudy(repo); }
  async add(repo: string, text: string) {
    if ((await this.notes(repo)).length >= NOTE_LIMITS.notes) throw new Refused("There are too many notes. Remove one first.");
    await this.#kept.add(repo, text);
  }
  edit(id: number, text: string) { return this.#kept.edit(id, text); }
  remove(id: number) { return this.#kept.remove(id); }
}
