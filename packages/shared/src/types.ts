export const ENGINES = ["claude", "codex"] as const;
export type Engine = (typeof ENGINES)[number];
export const ENGINE_NAME: Record<Engine, string> = { claude: "Claude Code", codex: "Codex" };

/** The programs of the user's computer that Torii works with. */
export const TOOLS = ["git", "gh", ...ENGINES] as const;
export type ToolName = (typeof TOOLS)[number];

/** What the user chose for one of them. What is missing is found by Torii, or left to the program. */
export interface ToolConfig {
  path?: string;
  /** Where it keeps its settings and its sign-in. */
  folder?: string;
  /** Which of the accounts of gh. */
  account?: string;
  /** For the AIs. */
  model?: string;
}

export interface ToolState {
  name: ToolName;
  config: ToolConfig;
  /** Null when it is not on this computer. */
  path: string | null;
  version: string | null;
  ready: boolean;
  detail: string;
  /** Who is signed in, when the program says it. */
  account: string | null;
  accounts: string[];
}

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
  /** The check of the findings changed its severity. */
  adjusted?: { from: Severity; reason: string };
}

/** A finding that the check says is not a real problem. The user can bring it back. */
export interface RuledOut extends Finding { reason: string }

/** study: read in the code. review: learned from what the user decided. user: written or corrected by the user, so only they change it. */
export type NoteSource = "study" | "review" | "user";
/** Something Torii knows about a repository. */
export interface Note {
  id: number;
  text: string;
  source: NoteSource;
  /** The review it came from. */
  from: { id: string; number: number } | null;
  at: number;
}
/** What was said about one note. */
export interface NoteMessage {
  id: number;
  role: "user" | "assistant";
  engine: Engine;
  text: string;
  status: "running" | "done" | "failed";
  /** What the answer did to the note. `source` is what it was before. */
  change: { before: string; after: string; source: NoteSource; undone: boolean } | null;
}
export const NOTE_LIMITS = { notes: 40, text: 400 };

export type NodeType = "checkout" | "study" | "review" | "recheck" | "merge" | "verify" | "approval" | "publish";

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
/** How a pull request ended on GitHub, which also ends its review. */
export type PullEnd = "merged" | "closed";
export type RunStatus = "running" | "waiting" | "done" | "failed" | "discarded" | "cancelled" | PullEnd;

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
  /** Null in the first review of a pull request. */
  follow: FollowUp | null;
  status: RunStatus;
  createdAt: number;
  finishedAt: number | null;
}

export type ReviewEvent = "COMMENT" | "REQUEST_CHANGES" | "APPROVE";

/** A change the AI made during the discussion. The user can undo it. */
export type Change = { id: string; findingId: string; undone: boolean } & (
  /** `before` is null when added, `after` when removed. */
  | { action: "add" | "update" | "remove"; before: Finding | null; after: Finding | null }
  | { action: "thread"; before: Thread; after: Thread }
);

/**
 * fixed: the new code solves it. not_a_problem: it never was one. accepted: real, but the author takes the risk.
 * open: not solved, or only in part.
 */
export type Verdict = "fixed" | "not_a_problem" | "accepted" | "open";

/** Something the user already posted on the pull request, and what to do about it now. */
export interface Thread {
  id: string;
  /** GitHub's id. Null when it was posted in the review's text, where nobody can answer or close it. */
  node: string | null;
  url: string | null;
  path: string;
  line: number | null;
  title: string;
  body: string;
  replies: { author: string; mine: boolean; text: string; at: number }[];
  /** Somebody else already closed it on GitHub. */
  resolved: boolean;
  /** Null until it is checked. */
  verdict: Verdict | null;
  /** For the user. Not posted. */
  reason: string;
  /** Posted as an answer. "" posts nothing. */
  reply: string;
  close: boolean;
}

/** Why the autopilot left a round for the user. */
export type AutopilotStop = "accepted" | "failed" | "limit";

/** What a second look at a pull request starts from. */
export interface FollowUp {
  /** The commit of the last review. */
  sha: string;
  threads: Thread[];
  /** What the author wrote outside the threads. */
  comments: { author: string; text: string }[];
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
