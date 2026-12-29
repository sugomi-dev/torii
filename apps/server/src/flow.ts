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

/** When something happened after a review was published: checks what was open, and looks for problems in what changed. */
export const FOLLOW_FLOW: Flow = {
  name: "Follow-up",
  nodes: [
    { id: "checkout", type: "checkout", label: "Checkout", position: { x: 0, y: 90 } },
    { id: "recheck", type: "recheck", label: "Open findings", engine: "claude", position: { x: 260, y: 0 } },
    {
      id: "changes", type: "review", label: "New problems", engine: "codex", position: { x: 260, y: 180 },
      prompt: "Look for correctness bugs and security problems in what changed since the last review.",
    },
    { id: "merge", type: "merge", label: "Merge findings", position: { x: 520, y: 90 } },
    { id: "approval", type: "approval", label: "Your decision", position: { x: 780, y: 90 } },
    { id: "publish", type: "publish", label: "Publish", position: { x: 1040, y: 90 } },
  ],
  edges: [
    { from: "checkout", to: "recheck" }, { from: "checkout", to: "changes" },
    { from: "recheck", to: "merge" }, { from: "changes", to: "merge" },
    { from: "merge", to: "approval" }, { from: "approval", to: "publish" },
  ],
};

/** Every step an AI does. */
export const REVIEWERS = [...DEFAULT_FLOW.nodes, ...FOLLOW_FLOW.nodes].filter((n) => n.engine);

/** A built-in flow with the engines the user chose. */
export function flowWith(chosen: Record<string, Engine>, flow = DEFAULT_FLOW): Flow {
  return { ...flow, nodes: flow.nodes.map((n) => (n.engine ? { ...n, engine: chosen[n.id] ?? n.engine } : n)) };
}

/** With another AI in one step. The model goes, because it belongs to the AI that left. */
export function withEngine(flow: Flow, nodeId: string, engine: Engine): Flow {
  return { ...flow, nodes: flow.nodes.map((n) => (n.id !== nodeId || n.engine === engine ? n : { ...n, engine, model: undefined })) };
}
