export const ENGINES = ["claude", "codex"] as const;
export type Engine = (typeof ENGINES)[number];
export const ENGINE_NAME: Record<Engine, string> = { claude: "Claude Code", codex: "Codex" };

export type Severity = "critical" | "high" | "medium" | "low";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

export interface Finding {
  id: string;
  path: string;
  line: number | null;
  severity: Severity;
  title: string;
  body: string;
  /** Which reviewers reported it, or "discussion". */
  source: string;
  /** The line is part of the diff, so GitHub accepts a comment on it. */
  inline: boolean;
}

export type NodeType = "checkout" | "review" | "merge" | "approval" | "publish";

export interface FlowNode {
  id: string;
  type: NodeType;
  label: string;
  position: { x: number; y: number };
  engine?: Engine;
  model?: string;
  prompt?: string;
}

export interface Flow {
  name: string;
  nodes: FlowNode[];
  edges: { from: string; to: string }[];
}

export type NodeStatus = "pending" | "running" | "waiting" | "done" | "failed" | "skipped";
export type RunStatus = "running" | "waiting" | "done" | "failed" | "discarded" | "cancelled";

export interface NodeState {
  nodeId: string;
  status: NodeStatus;
  startedAt: number | null;
  finishedAt: number | null;
  output?: any;
  error: string | null;
}

export interface Pull {
  repo: string;
  number: number;
  title: string;
  body: string;
  url: string;
  author: string;
  headSha: string;
  baseSha: string;
}

export interface Run {
  id: string;
  pull: Pull;
  flow: Flow;
  status: RunStatus;
  createdAt: number;
  finishedAt: number | null;
}

export type ReviewEvent = "COMMENT" | "REQUEST_CHANGES" | "APPROVE";

/** A change the AI made to the findings during the discussion. The user can undo it. */
export interface Change {
  id: string;
  action: "add" | "update" | "remove";
  findingId: string;
  /** The finding before and after. `before` is null when added, `after` when removed. */
  before: Finding | null;
  after: Finding | null;
  undone: boolean;
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  engine: Engine;
  text: string;
  status: "running" | "done" | "failed";
  changes: Change[];
  createdAt: number;
}

export interface LogLine {
  id: number;
  runId: string;
  nodeId: string;
  at: number;
  kind: "info" | "tool" | "text" | "warn";
  text: string;
}

/** What a runner streams back, one JSON object per line. */
export type RunnerEvent =
  | { type: "ping" }
  | { type: "log"; kind: LogLine["kind"]; text: string }
  | { type: "result"; output: unknown; usage: Usage }
  | { type: "error"; message: string };

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

/** What the reviews can be written in, by the name the prompts use. "" is the language of the pull request. */
export const LANGUAGES = {
  "": "Same as the pull request", "Brazilian Portuguese": "Português (Brasil)", English: "English", Spanish: "Español",
  French: "Français", German: "Deutsch", Japanese: "日本語",
} as const;
export type Language = keyof typeof LANGUAGES;
