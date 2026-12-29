import type { Finding, ReviewEvent, Severity } from "@torii/shared";
import { SEVERITIES } from "@torii/shared";
import type { ParsedDiff } from "./diff.ts";
import type { ReviewRequest } from "./github.ts";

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

/** Joins the reviewers' findings. Two on the same line become one, keeping both explanations. */
export function mergeFindings(drafts: (Draft & { inline: boolean })[]): Finding[] {
  const merged: Omit<Finding, "id">[] = [];
  for (const draft of [...drafts].sort((a, b) => rank(a.severity) - rank(b.severity))) {
    const same = draft.line === null ? undefined
      : merged.find((f) => f.path === draft.path && f.line === draft.line && !f.source.split(", ").includes(draft.source));
    if (!same) { merged.push({ ...draft }); continue; }
    same.source += `, ${draft.source}`;
    same.body += `\n\nAlso reported as "${draft.title}":\n${draft.body}`;
  }
  return merged.map((f, i) => ({ ...f, id: `f${i + 1}` }));
}

export function nextId(findings: Finding[]): string {
  return `f${Math.max(0, ...findings.map((f) => Number(f.id.slice(1)))) + 1}`;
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
