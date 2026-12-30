import type { Note, NoteMessage, NoteSource } from "@torii/shared";
import type { Lessons } from "./rules.ts";

/** The review something was learned in. */
export interface Origin { id: string; number: number }

/** What Torii knows about each repository. */
export interface KnowledgeRepository {
  /** Every repository with something known, by name. */
  repos(): Promise<{ repo: string; notes: number }[]>;
  studiedAt(repo: string): Promise<number | null>;
  /** Oldest first. */
  notes(repo: string): Promise<Note[]>;
  /** The texts the user took out. */
  removed(repo: string): Promise<string[]>;
  /** Puts these in the place of what the last study found. */
  saveStudy(repo: string, texts: string[], from: Origin): Promise<void>;
  /** What the user wrote is never changed here. */
  saveLessons(repo: string, lessons: Lessons, from: Origin): Promise<void>;
  forgetStudy(repo: string): Promise<void>;

  /** By the user. */
  add(repo: string, text: string): Promise<void>;
  edit(id: number, text: string): Promise<void>;
  remove(id: number): Promise<void>;

  /** Null when it is gone. */
  note(id: number): Promise<{ repo: string; note: Note } | null>;
  /** False when the note no longer says `before`. */
  replace(id: number, before: string, after: string, source: NoteSource): Promise<boolean>;
  /** Oldest first. */
  talk(noteId: number): Promise<NoteMessage[]>;
  say(noteId: number, message: Pick<NoteMessage, "role" | "engine" | "text" | "status">): Promise<number>;
  settle(messageId: number, message: Partial<Pick<NoteMessage, "engine" | "text" | "status" | "change">>): Promise<void>;
  /** Ends the answers that were still being written. */
  failTalks(text: string): Promise<void>;
}
