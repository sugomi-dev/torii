import type { FollowState } from "./rules.ts";

export interface Follow { repo: string; number: number; runId: string; state: FollowState }

/** The pull requests of one user whose author has something to answer. */
export interface FollowRepository {
  all(): Promise<Follow[]>;
  get(repo: string, number: number): Promise<Follow | null>;
  save(follow: Follow): Promise<void>;
  /** Changes only these fields, because a round may be starting at the same time. */
  patch(repo: string, number: number, patch: Partial<FollowState>): Promise<void>;
  remove(repo: string, number: number): Promise<void>;
}
