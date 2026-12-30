import { randomUUID } from "node:crypto";
import type { Change, Finding, ReviewEvent, RuledOut, Severity } from "@torii/shared";
import { SEVERITIES } from "@torii/shared";
import type { ParsedDiff } from "./diff.ts";
import type { ReviewRequest } from "../github/types.ts";
import { Refused } from "../platform/refused.ts";

/** A review, as GitHub takes it. */
type Draft = Omit<Finding, "id" | "inline">;
const rank = (s: Severity) => SEVERITIES.indexOf(s);

/** Checks what a model or the browser sent. Models get the shape right almost always, not always. */
export function normalize(raw: any, source: string, diff: ParsedDiff): Omit<Finding, "id"> {
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const path = text(raw?.path, 1000).replace(/^(?:\.\/)?src\/(?=.)/, (prefix) => (diff.lines.has(text(raw.path, 1000)) ? prefix : ""));
  const line = Number.isInteger(raw?.line) && raw.line > 0 ? (raw.line as number) : null;
  const title = text(raw?.title, 300);
  if (!title) throw new Error("A finding needs a title.");
  return {
    path, line, title, body: text(raw?.body, 10_000), source,
    severity: SEVERITIES.includes(raw?.severity) ? raw.severity : "medium",
    inline: line !== null && !!diff.lines.get(path)?.has(line),
  };
}

/** Between two explanations of the same line. No words, because it is posted and the review can be in any language. */
const JOIN = "\n\n---\n\n";

/**
 * Joins the reviewers' findings. Two on the same line become one, keeping both explanations.
 * `kept` are findings the user already saw: they keep their ids, and new ones never take an id from `seen`.
 */
export function mergeFindings(drafts: (Draft & { inline: boolean })[], kept: Finding[] = [], seen = kept): Finding[] {
  const merged: (Omit<Finding, "id"> & { id?: string })[] = kept.map((f) => ({ ...f }));
  for (const draft of [...drafts].sort((a, b) => rank(a.severity) - rank(b.severity))) {
    const same = draft.line === null ? undefined
      : merged.find((f) => f.path === draft.path && f.line === draft.line && !f.source.split(", ").includes(draft.source));
    if (!same) { merged.push({ ...draft }); continue; }
    same.source += `, ${draft.source}`;
    same.body += `${JOIN}**${draft.title}**\n\n${draft.body}`;
  }
  let next = Number(nextId(seen).slice(1));
  return bySeverity(merged.map((f) => ({ ...f, id: f.id ?? `f${next++}` })));
}

/** Takes out what one reviewer said, before it runs again. Null when nobody else reported it. */
export function withoutSource(f: Finding, source: string): Finding | null {
  const sources = f.source.split(", ");
  const at = sources.indexOf(source);
  if (at < 0) return f;
  if (sources.length === 1) return null;
  // The inverse of the join above: title, body, title, body…
  const parts = [f.title, ...f.body.split(/\n\n---\n\n\*\*(.*)\*\*\n\n/)];
  // Rewritten in the discussion: there is no telling who said what, so it stays whole.
  if (parts.length !== sources.length * 2) return f;
  parts.splice(at * 2, 2);
  sources.splice(at, 1);
  const [title, body, ...others] = parts as [string, string, ...string[]];
  const rest = others.flatMap((text, i) => (i % 2 ? [] : [`${JOIN}**${text}**\n\n${others[i + 1]}`]));
  return { ...f, title, body: body + rest.join(""), source: sources.join(", ") };
}

/**
 * Applies what the check concluded. A finding only leaves the list with a reason: one the AI forgot, or
 * turned down without saying why, stays as it was.
 */
export function checkFindings(findings: Finding[], raw: unknown): { findings: Finding[]; ruledOut: RuledOut[] } {
  if (!Array.isArray(raw)) throw new Error("The reviewer's answer has no list of conclusions.");
  const ruledOut: RuledOut[] = [];
  const kept = findings.flatMap(({ adjusted: _, ...f }): Finding[] => {
    const said = raw.find((r) => r?.id === f.id);
    const reason = typeof said?.reason === "string" ? said.reason.trim().slice(0, 4000) : "";
    if (!reason) return [f];
    if (said.verdict === "refuted") { ruledOut.push({ ...f, reason }); return []; }
    if (!SEVERITIES.includes(said.severity) || said.severity === f.severity) return [f];
    return [{ ...f, severity: said.severity, adjusted: { from: f.severity, reason } }];
  });
  return { findings: bySeverity(kept), ruledOut };
}

export function nextId(findings: Finding[]): string {
  return `f${Math.max(0, ...findings.map((f) => Number(f.id.slice(1)))) + 1}`;
}

type FindingChange = Exclude<Change, { action: "thread" }>;
export const bySeverity = (findings: Finding[]) => [...findings].sort((a, b) => rank(a.severity) - rank(b.severity));
const sameText = (a: Finding, b: Finding) => (["path", "line", "severity", "title", "body"] as const).every((k) => a[k] === b[k]);

/**
 * Applies what the AI asked for, in order. A change to a finding that doesn't exist, or that changes nothing, is left out.
 * `used` are findings that are gone but can come back, so their ids are not given to new ones.
 */
export function applyChanges(findings: Finding[], raw: unknown, source: string, diff: ParsedDiff, used: Finding[]): { findings: Finding[]; changes: FindingChange[] } {
  const changes: FindingChange[] = [];
  let list = findings;
  for (const { action, findingId, finding } of Array.isArray(raw) ? raw : []) {
    const before = action === "add" ? null : list.find((f) => f.id === findingId);
    if (before === undefined || (action !== "remove" && !finding)) continue;
    const after: Finding | null = action === "remove" ? null
      : { ...normalize(finding, before?.source ?? source, diff), id: before?.id ?? nextId([...list, ...used, ...changes.flatMap((c) => c.before ?? [])]) };
    if (before && after && sameText(before, after)) continue;
    list = before ? list.flatMap((f) => (f.id !== before.id ? f : after ?? [])) : [...list, after!];
    changes.push({ id: randomUUID(), action, findingId: (before ?? after)!.id, before, after, undone: false });
  }
  return { findings: bySeverity(list), changes };
}

/** Puts back what was there before the changes, the last one first. */
export function undoChanges(findings: Finding[], changes: Change[]): Finding[] {
  let list = findings;
  for (const change of [...changes].reverse()) {
    if (change.action === "thread") continue;
    const { before, after, findingId } = change;
    const now = list.find((f) => f.id === findingId);
    // Undoing would silently drop whatever came after.
    if (after && (!now || !sameText(now, after))) throw new Refused("This finding changed again after that. Undo the later change first.");
    list = after ? list.flatMap((f) => (f.id !== findingId ? f : before ?? [])) : [...list, now ? { ...before!, id: nextId(list) } : before!];
  }
  return bySeverity(list);
}

export function toReview(headSha: string, event: ReviewEvent, body: string, findings: Finding[]): ReviewRequest {
  const text = (f: Finding) => `**${f.title}**${f.body ? `\n\n${f.body}` : ""}`;
  const loose = findings.filter((f) => !f.inline)
    .map((f) => `${f.path ? `\`${f.path}${f.line ? `:${f.line}` : ""}\` ` : ""}${text(f)}`);
  return {
    commit_id: headSha, event, body: [body.trim(), ...loose].filter(Boolean).join("\n\n"),
    comments: findings.filter((f) => f.inline).map((f) => ({ path: f.path, line: f.line!, side: "RIGHT", body: text(f) })),
  };
}
