import type { ChatMessage, Finding, Note, RuledOut } from "@torii/shared";
import { NOTE_LIMITS } from "@torii/shared";

/** What an AI wants to change in the notes after a review. */
export interface Lessons { add: string[]; update: { id: number; text: string }[]; remove: { id: number; text: string }[] }

/** One review should only teach a little. */
const PER_REVIEW = 5;
const PER_STUDY = 20;

/** One line, so that a note can't look like something else in a prompt or in the log. */
export const clean = (text: unknown) => (typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, NOTE_LIMITS.text) : "");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The notes of a study, without what is already known or was taken out by the user. */
export function studied(raw: unknown, known: Note[], removed: string[]): string[] {
  if (!Array.isArray(raw)) throw new Error("The AI's answer has no list of notes.");
  const taken = [...known.filter((n) => n.source !== "study").map((n) => n.text), ...removed];
  const found: string[] = [];
  for (const text of raw.map(clean)) if (text && ![...taken, ...found].some((t) => same(t, text))) found.push(text);
  return found.slice(0, PER_STUDY);
}

/** Only what may be changed: never a note of the user, and nothing that they took out comes back. */
export function lessonsOf(raw: unknown, notes: Note[], removed: string[]): Lessons {
  const lessons: Lessons = { add: [], update: [], remove: [] };
  const texts = [...notes.map((n) => n.text), ...removed];
  const touched = new Set<number>();
  for (const change of (Array.isArray(raw) ? raw : []).slice(0, PER_REVIEW)) {
    const text = clean(change?.text);
    if (change?.action === "add") {
      if (!text || texts.some((t) => same(t, text)) || notes.length + lessons.add.length - lessons.remove.length >= NOTE_LIMITS.notes) continue;
      lessons.add.push(text);
      texts.push(text);
      continue;
    }
    const note = notes.find((n) => n.id === change?.id && n.source !== "user");
    if (!note || touched.has(note.id)) continue;
    if (change.action === "remove") lessons.remove.push({ id: note.id, text: note.text });
    else if (change.action === "update" && text && !texts.some((t) => same(t, text))) { lessons.update.push({ id: note.id, text }); texts.push(text); }
    else continue;
    touched.add(note.id);
  }
  return lessons;
}

type Told = Pick<Finding, "path" | "severity" | "title">;
/** What the user did with a review, as far as it can teach something. */
export interface Decided {
  published: Told[];
  turnedDown: Told[];
  /** Ruled out by the check, and brought back by the user. */
  broughtBack: Told[];
  /** Only the words of the user and what changed because of them: the answers of the AI are not decisions. */
  conversation: ({ reviewer: string } | { changed: { action: string; before: Told | null; after: Told | null }[] })[];
}

const told = ({ path, severity, title }: Finding): Told => ({ path, severity, title });

/** Null when everything was published as it came, which teaches nothing. */
export function decidedIn(findings: Finding[], selected: string[], ruledOut: RuledOut[], messages: ChatMessage[]): Decided | null {
  const turnedDown = findings.filter((f) => !selected.includes(f.id)).map(told);
  const broughtBack = findings.filter((f) => ruledOut.some((r) => r.id === f.id)).map(told);
  const conversation = messages.flatMap((m): Decided["conversation"] => {
    if (m.role === "user") return [{ reviewer: m.text }];
    const changed = m.changes.flatMap((c) => (c.undone || c.action === "thread" ? [] : [{ action: c.action, before: c.before && told(c.before), after: c.after && told(c.after) }]));
    return changed.length ? [{ changed }] : [];
  });
  if (!turnedDown.length && !broughtBack.length && !conversation.length) return null;
  return { published: findings.filter((f) => selected.includes(f.id)).map(told), turnedDown, broughtBack, conversation };
}
