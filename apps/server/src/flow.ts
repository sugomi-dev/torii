import type { Engine, Flow } from "@torii/shared";

/** The built-in flow. The executor runs any acyclic graph of these nodes; an editor comes next. */
export const DEFAULT_FLOW: Flow = {
  name: "Default review",
  nodes: [
    { id: "checkout", type: "checkout", label: "Checkout", position: { x: 0, y: 90 } },
    {
      id: "bugs", type: "review", label: "Bugs", engine: "claude", position: { x: 260, y: 0 },
      prompt: "Look for correctness bugs: wrong logic, unhandled cases, broken contracts with callers, race conditions, data loss and error handling that hides failures.",
    },
    {
      id: "security", type: "review", label: "Security", engine: "codex", position: { x: 260, y: 180 },
      prompt: "Look for security problems: injection, missing authentication or authorization, leaked secrets or personal data, unsafe deserialization, SSRF, path traversal and unsafe dependencies.",
    },
    { id: "merge", type: "merge", label: "Merge findings", position: { x: 520, y: 90 } },
    { id: "approval", type: "approval", label: "Your decision", position: { x: 780, y: 90 } },
    { id: "publish", type: "publish", label: "Publish", position: { x: 1040, y: 90 } },
  ],
  edges: [
    { from: "checkout", to: "bugs" }, { from: "checkout", to: "security" },
    { from: "bugs", to: "merge" }, { from: "security", to: "merge" },
    { from: "merge", to: "approval" }, { from: "approval", to: "publish" },
  ],
};

/** The built-in flow with the engines the user chose. */
export function flowWith(chosen: Record<string, Engine>): Flow {
  return { ...DEFAULT_FLOW, nodes: DEFAULT_FLOW.nodes.map((n) => (n.type === "review" ? { ...n, engine: chosen[n.id] ?? n.engine } : n)) };
}
