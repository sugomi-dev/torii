import type { InboxPull } from "../github/types.ts";

/** The pull requests waiting for the user's review, as GitHub listed them the last time. */
export interface PullRepository {
  /** The ones where something happened last come first. */
  all(): Promise<InboxPull[]>;
  save(pull: InboxPull): Promise<void>;
  remove(repo: string, number: number): Promise<void>;
}
