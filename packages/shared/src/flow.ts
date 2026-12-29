import type { Engine, Flow, FlowNode } from "./types.ts";

/** The first review of a pull request, and the rounds after something was published. */
export const FLOW_KINDS = ["review", "follow"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];

/** A step an AI does: what the user edits. The rest of the flow is always the same, and follows from these. */
export interface Step { id: string; type: "review" | "recheck"; label: string; engine: Engine; prompt: string }

export const STEP_LIMITS = { steps: 8, label: 40, prompt: 4000 };

export const DEFAULT_STEPS: Record<FlowKind, Step[]> = {
  review: [
    {
      id: "bugs", type: "review", label: "Bugs", engine: "claude",
      prompt: "Look for correctness bugs: wrong logic, unhandled cases, broken contracts with callers, race conditions, data loss and error handling that hides failures.",
    },
    {
      id: "security", type: "review", label: "Security", engine: "codex",
      prompt: "Look for security problems: injection, missing authentication or authorization, leaked secrets or personal data, unsafe deserialization, SSRF, path traversal and unsafe dependencies.",
    },
  ],
  follow: [
    { id: "recheck", type: "recheck", label: "Open findings", engine: "claude", prompt: "" },
    { id: "changes", type: "review", label: "New problems", engine: "codex", prompt: "Look for correctness bugs and security problems in what changed since the last review." },
  ],
};

/** The steps that are always there, before and after the reviewers. */
export const FIXED_LABELS = ["Checkout", "Merge findings", "Your decision", "Publish"];

const COLUMN = 260;
/** Between the tops of two reviewers. */
const ROW = 110;

/** The whole flow around these steps: they run side by side, and what they find is joined for the user to decide. */
export function flowOf(kind: FlowKind, steps: Step[]): Flow {
  const middle = ((steps.length - 1) * ROW) / 2;
  const fixed = (id: string, type: FlowNode["type"], label: string, column: number): FlowNode => ({ id, type, label, position: { x: column * COLUMN, y: middle } });
  return {
    name: kind === "review" ? "Default review" : "Follow-up",
    nodes: [
      fixed("checkout", "checkout", FIXED_LABELS[0]!, 0),
      ...steps.map((s, i): FlowNode => ({ id: s.id, type: s.type, label: s.label, engine: s.engine, ...(s.prompt ? { prompt: s.prompt } : {}), position: { x: COLUMN, y: i * ROW } })),
      fixed("merge", "merge", FIXED_LABELS[1]!, 2), fixed("approval", "approval", FIXED_LABELS[2]!, 3), fixed("publish", "publish", FIXED_LABELS[3]!, 4),
    ],
    edges: [
      ...steps.flatMap((s) => [{ from: "checkout", to: s.id }, { from: s.id, to: "merge" }]),
      { from: "merge", to: "approval" }, { from: "approval", to: "publish" },
    ],
  };
}
