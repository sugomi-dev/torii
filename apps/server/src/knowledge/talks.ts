import type { Note } from "@torii/shared";
import { type Engines, LimitReached } from "../engines/engines.ts";
import { Refused } from "../platform/refused.ts";
import { TALK_SCHEMA, talkPrompt } from "./prompts.ts";
import type { KnowledgeRepository } from "./repository.ts";
import { clean } from "./rules.ts";

const ANSWER_MS = 5 * 60_000;

interface Deps {
  kept: KnowledgeRepository; engines: Engines;
  /** A folder with the main code of a repository. */
  code: (repo: string, signal: AbortSignal) => Promise<string>;
  changed: () => void;
}

/** The discussions of the user with an AI about one note. */
export class Talks {
  #d: Deps;
  #open = new Map<number, AbortController>();
  #stopped = false;
  constructor(deps: Deps) { this.#d = deps; }

  /** After a restart, nobody is answering anymore. */
  resume() { return this.#d.kept.failTalks("Interrupted by a restart. Ask again."); }
  stop() { this.#stopped = true; for (const abort of this.#open.values()) abort.abort(); }
  stopOne(noteId: number) { this.#open.get(noteId)?.abort(); }

  of(noteId: number) { return this.#d.kept.talk(noteId); }

  async send(noteId: number, text: string) {
    const { kept, engines, changed } = this.#d;
    if (this.#open.has(noteId)) throw new Refused("Wait for the current answer.");
    const abort = new AbortController();
    this.#open.set(noteId, abort);
    try {
      const found = await kept.note(noteId);
      if (!found) throw new Refused("This note is gone.");
      const [engine] = await engines.able();
      if (!engine) throw new Refused("No AI is connected.");
      await kept.say(noteId, { role: "user", engine, text, status: "done" });
      const id = await kept.say(noteId, { role: "assistant", engine, text: "", status: "running" });
      void this.#answer(found.repo, found.note, id, abort).catch((e) => console.error("Could not save an answer:", e))
        .finally(() => { this.#open.delete(noteId); changed(); });
    } catch (e) { this.#open.delete(noteId); throw e; }
    changed();
  }

  async #answer(repo: string, note: Note, id: number, abort: AbortController) {
    const { kept, engines, code } = this.#d;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(ANSWER_MS)]);
    try {
      const dir = await code(repo, signal);
      const others = (await kept.notes(repo)).filter((n) => n.id !== note.id);
      const prompt = talkPrompt(repo, note, others, await kept.talk(note.id));
      let tired: unknown = new Error("No AI is connected.");
      for (const engine of await engines.able()) {
        try {
          const { output } = await engines.run({ engine, dir, prompt, schema: TALK_SCHEMA }, () => {}, signal);
          const after = clean(output?.note);
          const change = after && after !== note.text ? { before: note.text, after, source: note.source, undone: false } : null;
          // Edited by the user meanwhile: what the AI answered is about another text.
          if (change && !(await kept.replace(note.id, note.text, after, "user"))) throw new Refused("This note changed meanwhile. Ask again.");
          return await kept.settle(id, { engine, text: String(output?.reply ?? ""), status: "done", change });
        } catch (e) {
          if (!(e instanceof LimitReached)) throw e;
          tired = e;
        }
      }
      throw tired;
    } catch (e) {
      if (this.#stopped) return;
      await kept.settle(id, { text: abort.signal.aborted ? "Stopped." : e instanceof Error ? e.message : String(e), status: "failed" });
    }
  }

  /** Puts back the text from before an answer. */
  async undo(noteId: number, messageId: number) {
    const { kept } = this.#d;
    if (this.#open.has(noteId)) throw new Refused("Wait for the current answer.");
    const change = (await kept.talk(noteId)).find((m) => m.id === messageId)?.change;
    if (!change || change.undone) throw new Refused("This change was already undone.");
    if (!(await kept.replace(noteId, change.after, change.before, change.source))) throw new Refused("This note changed again after that.");
    await kept.settle(messageId, { change: { ...change, undone: true } });
  }
}
