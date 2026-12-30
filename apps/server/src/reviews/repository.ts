import type { ChatMessage, Finding, Flow, FollowUp, LogLine, NodeState, NodeStatus, Pull, Run, RunStatus, Severity } from "@torii/shared";

/** What a list of reviews shows of each: the status of every step, and how serious the findings are. */
export interface Overview { statuses: Record<string, NodeStatus>; severities: Severity[]; threads: number }

/** The reviews, with the state of their steps. */
export interface RunRepository {
  /** False when the pull request already has an open run. */
  create(id: string, pull: Pull, flow: Flow, follow?: FollowUp | null): Promise<boolean>;
  get(id: string): Promise<Run | null>;
  /** The last ones, newest first. */
  list(): Promise<Run[]>;
  open(): Promise<Run[]>;
  setStatus(id: string, status: RunStatus): Promise<void>;
  setFlow(id: string, flow: Flow): Promise<void>;
  /** Every review of the same pull request, oldest first. */
  rounds(repo: string, number: number): Promise<Pick<Run, "id" | "status">[]>;
  /** What the finished reviews of a pull request found, taken out by the user or not. */
  known(repo: string, number: number): Promise<Pick<Finding, "path" | "line" | "title">[]>;
  /** The titles of what the user left out of the last reviews of a repository, newest first. */
  turnedDown(repo: string, except: string): Promise<string[]>;
  overview(ids: string[]): Promise<Map<string, Overview>>;

  nodes(id: string): Promise<NodeState[]>;
  setNode(id: string, nodeId: string, status: NodeStatus, patch?: { output?: unknown; error?: string }): Promise<void>;
  /** Skips every step that did not finish. */
  skipRest(id: string): Promise<void>;
}

/** What the AIs did in each step. */
export interface LogRepository {
  add(runId: string, nodeId: string, kind: LogLine["kind"], text: string): Promise<LogLine>;
  of(runId: string, nodeId: string): Promise<LogLine[]>;
}

/** The discussion of each review. */
export interface MessageRepository {
  add(runId: string, message: Pick<ChatMessage, "role" | "engine" | "text" | "status">): Promise<number>;
  of(runId: string): Promise<ChatMessage[]>;
  save(message: Pick<ChatMessage, "id" | "text" | "status" | "changes">): Promise<void>;
}
