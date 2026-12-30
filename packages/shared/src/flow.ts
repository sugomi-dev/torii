import type { Engine, Finding, Flow, FlowNode, NodeState, RuledOut } from "./types.ts";

/** The first review of a pull request, and the rounds after something was published. */
export const FLOW_KINDS = ["review", "follow"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];

/** A step an AI does: what the user edits. The rest of the flow is always the same, and follows from these. */
export interface Step { id: string; type: "review" | "recheck" | "verify"; label: string; engine: Engine; prompt: string }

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

/** Optional, and only in the first review: later the autopilot can approve, and that can't depend on an AI ruling out a finding. */
export const verifyStep = (engine: Engine): Step => ({ id: "verify", type: "verify", label: "Check findings", engine, prompt: "" });

/** The steps that look at the code side by side. */
export const isReviewer = ({ type }: { type: FlowNode["type"] }) => type === "review" || type === "recheck";

/** The steps that are always there, before and after the reviewers. */
export const FIXED_LABELS = ["Checkout", "Merge findings", "Your decision", "Publish", "Study the repository"];

const COLUMN = 260;
/** Between the tops of two reviewers. */
const ROW = 110;

/**
 * The whole flow around these steps: they run side by side, and what they find is joined, checked if the user wants, and left for them to decide.
 * `study`: who studies the repository before them, when Torii doesn't know it yet.
 */
export function flowOf(kind: FlowKind, steps: Step[], study?: Engine): Flow {
  const reviewers = steps.filter(isReviewer);
  const verify = steps.find((s) => s.type === "verify");
  const middle = ((reviewers.length - 1) * ROW) / 2;
  const first = study ? 2 : 1;
  const last = first + (verify ? 3 : 2);
  const before = study ? "study" : "checkout";
  const fixed = (id: string, type: FlowNode["type"], label: string, column: number): FlowNode => ({ id, type, label, position: { x: column * COLUMN, y: middle } });
  return {
    name: kind === "review" ? "Default review" : "Follow-up",
    nodes: [
      fixed("checkout", "checkout", FIXED_LABELS[0]!, 0), ...(study ? [{ ...fixed("study", "study", FIXED_LABELS[4]!, 1), engine: study }] : []),
      ...reviewers.map((s, i): FlowNode => ({ id: s.id, type: s.type, label: s.label, engine: s.engine, ...(s.prompt ? { prompt: s.prompt } : {}), position: { x: first * COLUMN, y: i * ROW } })),
      fixed("merge", "merge", FIXED_LABELS[1]!, first + 1), ...(verify ? [{ ...fixed(verify.id, "verify", verify.label, first + 2), engine: verify.engine }] : []),
      fixed("approval", "approval", FIXED_LABELS[2]!, last), fixed("publish", "publish", FIXED_LABELS[3]!, last + 1),
    ],
    edges: [
      ...(study ? [{ from: "checkout", to: "study" }] : []),
      ...reviewers.flatMap((s) => [{ from: before, to: s.id }, { from: s.id, to: "merge" }]),
      ...(verify ? [{ from: "merge", to: verify.id }, { from: verify.id, to: "approval" }] : [{ from: "merge", to: "approval" }]), { from: "approval", to: "publish" },
    ],
  };
}

/** What the check ruled out and the user did not bring back. */
export function ruledOut(flow: Flow, nodes: NodeState[]): RuledOut[] {
  const output = (type: FlowNode["type"]) => nodes.find((s) => s.nodeId === flow.nodes.find((n) => n.type === type)?.id)?.output;
  const listed = new Set((output("approval")?.findings ?? []).map((f: Finding) => f.id));
  // While the check runs again, or if it failed, what it said before waits in the merge.
  const all: RuledOut[] = output("verify")?.ruledOut ?? output("merge")?.checked?.ruledOut ?? [];
  return all.filter((f) => !listed.has(f.id));
}
