import type { AutopilotStop, Change, Finding, ReviewEvent, Thread } from "@torii/shared";
import { randomUUID } from "node:crypto";
import { Refused } from "./runner-client.ts";

export interface Comment { author: string; text: string; at: number }
/** What people said on a pull request, as GitHub has it now. */
export interface Conversation {
  open: boolean;
  head: string;
  author: string;
  /** Whose token asked. */
  viewer: string;
  comments: Comment[];
  threads: { node: string; url: string; path: string; line: number | null; resolvedBy: string | null; resolved: boolean; comments: Comment[] }[];
}

/** What Torii remembers about a pull request between one review and the next. */
export interface FollowState {
  /** The commit of the last review that was published. */
  reviewedSha: string;
  /** What the last round already looked at, published or not. */
  seenSha: string;
  seenAt: number;
  /** Threads that were open the last time, by GitHub's id. One that somebody else resolves is still checked. */
  open: string[];
  resolvedSeen: string[];
  /** Closed by the user here. GitHub may not have let the app resolve them there. */
  closed: string[];
  /** Findings that went in the review's text, so they have no thread. */
  loose: Thread[];
  /** How many are open, for the panel. */
  count: number;
  /** The user lets Torii decide the next rounds. Missing in what was saved before this existed. */
  auto?: boolean;
  /** How many it decided in a row. */
  autoRounds?: number;
}

const undecided = { verdict: null, reason: "", reply: "", close: false } as const;

/** A finding as `toReview` posts it: the title in bold, then the text. */
function split(text: string): { title: string; body: string } {
  const posted = /^\*\*(.+?)\*\*(?:\n\n([^]*))?$/.exec(text.trim());
  if (posted) return { title: posted[1]!, body: posted[2] ?? "" };
  const [first = "", ...rest] = text.trim().split("\n");
  return first.length > 120 ? { title: `${first.slice(0, 117)}…`, body: text.trim() } : { title: first, body: rest.join("\n").trim() };
}

const looseThread = (f: Finding): Thread => ({ id: "", node: null, url: null, path: f.path, line: f.line, title: f.title, body: f.body, replies: [], resolved: false, ...undecided });

/** The user's threads that still need a decision. */
export function openThreads(c: Conversation, state: FollowState): Thread[] {
  const mine = c.threads.filter((t) => t.comments[0]?.author === c.viewer && !state.closed.includes(t.node)
    && (!t.resolved || (t.resolvedBy !== c.viewer && state.open.includes(t.node))));
  const threads: Thread[] = mine.map((t) => ({
    id: "", node: t.node, url: t.url, path: t.path, line: t.line, ...split(t.comments[0]!.text), resolved: t.resolved,
    replies: t.comments.slice(1).map((r) => ({ ...r, mine: r.author === c.viewer })), ...undecided,
  }));
  return [...threads, ...state.loose].map((t, i) => ({ ...t, id: `t${i + 1}` }));
}

const resolvedByOthers = (threads: Thread[]) => threads.filter((t) => t.resolved).map((t) => t.node!);

/**
 * What happened since the last round, as a text that only changes when something else happens. Null when nothing did.
 * The user's own comments don't count, and outside the threads only the author's do: bots talk a lot there.
 */
export function news(c: Conversation, state: FollowState, threads: Thread[]): string | null {
  const said = [...c.comments.filter((m) => m.author === c.author && m.author !== c.viewer), ...threads.flatMap((t) => t.replies.filter((r) => !r.mine))]
    .map((m) => m.at).filter((at) => at > state.seenAt);
  const resolved = resolvedByOthers(threads).filter((node) => !state.resolvedSeen.includes(node));
  if (c.head === state.seenSha && !said.length && !resolved.length) return null;
  return JSON.stringify([c.head, Math.max(0, ...said), resolved]);
}

/** After a round starts, so that the same news doesn't start another one. */
export function markSeen(c: Conversation, state: FollowState, threads: Thread[], headSha: string): Pick<FollowState, "seenSha" | "seenAt" | "resolvedSeen"> {
  const at = [...c.comments, ...c.threads.flatMap((t) => t.comments)].map((m) => m.at);
  return { seenSha: headSha, seenAt: Math.max(state.seenAt, ...at), resolvedSeen: resolvedByOthers(threads) };
}

/** After publishing. Null when there is nothing left to follow. */
export function afterReview(before: FollowState | null, run: { headSha: string; startedAt: number }, posted: Finding[], threads: Thread[], auto: { on: boolean; decided: boolean }): FollowState | null {
  const [closed, kept] = [threads.filter((t) => t.close), threads.filter((t) => !t.close)];
  const loose = [...kept.filter((t) => !t.node).map((t) => ({ ...t, ...undecided })), ...posted.filter((f) => !f.inline).map(looseThread)];
  const nodes = (list: Thread[]) => list.flatMap((t) => t.node ?? []);
  const count = kept.length + posted.length;
  return count ? {
    reviewedSha: run.headSha, seenSha: before?.seenSha ?? run.headSha, seenAt: before?.seenAt ?? run.startedAt,
    open: nodes(kept), resolvedSeen: before?.resolvedSeen ?? [], closed: [...(before?.closed ?? []), ...nodes(closed)], loose, count,
    auto: auto.on, autoRounds: auto.decided ? (before?.autoRounds ?? 0) + 1 : 0,
  } : null;
}

/** An author and an AI could go on forever. */
const MAX_AUTO_ROUNDS = 10;

export interface Decision { event: ReviewEvent; body: string; selected: string[]; threads: Pick<Thread, "id" | "reply" | "close">[] }

/**
 * What the autopilot does with a round: publish something, nothing (null), or leave it for the user.
 * It approves only when everything was checked, everything is closed and nothing new came up. Accepting a risk is never up to it.
 */
export function autoDecision(round: { threads: Thread[]; findings: Finding[]; missing: string[]; own: boolean; rounds: number }): Decision | AutopilotStop | null {
  const { threads, findings } = round;
  if (round.missing.length || threads.some((t) => !t.verdict)) return "failed";
  if (round.rounds >= MAX_AUTO_ROUNDS) return "limit";
  const posted = findings.filter((f) => f.severity !== "low");
  const solved = (t: Thread) => t.verdict === "fixed" || t.verdict === "not_a_problem";
  const decisions = threads.map((t) => ({ id: t.id, reply: t.verdict === "accepted" ? "" : t.reply, close: solved(t) }));
  const base = { body: "", selected: posted.map((f) => f.id), threads: decisions };
  if (!posted.length && threads.every((t) => t.verdict !== "open")) {
    if (!threads.every(solved)) return "accepted";
    return { ...base, event: round.own ? "COMMENT" : "APPROVE" };
  }
  if (!posted.length && !decisions.some((d) => d.reply || d.close)) return null;
  const serious = posted.some((f) => f.severity === "critical" || f.severity === "high");
  return { ...base, event: serious && !round.own ? "REQUEST_CHANGES" : "COMMENT" };
}

const VERDICTS = ["fixed", "not_a_problem", "accepted", "open"] as const;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const verdictOf = (raw: any, before: Thread): Thread => {
  const verdict = VERDICTS.includes(raw?.verdict) ? (raw.verdict as Thread["verdict"]) : before.verdict;
  return { ...before, verdict, reason: text(raw?.reason, 4000), reply: text(raw?.reply, 10_000), close: raw?.close === true };
};

/** Joins the open threads with what the AI concluded. Accepting a risk is up to the user, so that one is not closed by default. */
export function withVerdicts(threads: Thread[], raw: unknown): Thread[] {
  if (!Array.isArray(raw)) throw new Error("The reviewer's answer has no list of conclusions.");
  return threads.map((t) => {
    const found = raw.find((r) => r?.id === t.id);
    return found ? verdictOf({ ...found, close: found.verdict === "fixed" || found.verdict === "not_a_problem" }, t) : t;
  });
}

const sameDecision = (a: Thread, b: Thread) => (["verdict", "reason", "reply", "close"] as const).every((k) => a[k] === b[k]);

export function applyThreadChanges(threads: Thread[], raw: unknown): { threads: Thread[]; changes: Change[] } {
  const changes: Change[] = [];
  let list = threads;
  for (const r of Array.isArray(raw) ? raw : []) {
    const before = list.find((t) => t.id === r?.id);
    if (!before) continue;
    const after = verdictOf(r, before);
    if (sameDecision(before, after)) continue;
    list = list.map((t) => (t.id === after.id ? after : t));
    changes.push({ id: randomUUID(), action: "thread", findingId: after.id, before, after, undone: false });
  }
  return { threads: list, changes };
}

export function undoThreadChanges(threads: Thread[], changes: Change[]): Thread[] {
  let list = threads;
  for (const c of [...changes].reverse()) {
    if (c.action !== "thread") continue;
    const now = list.find((t) => t.id === c.findingId);
    if (!now || !sameDecision(now, c.after)) throw new Refused("This finding changed again after that. Undo the later change first.");
    list = list.map((t) => (t.id === c.findingId ? c.before : t));
  }
  return list;
}
