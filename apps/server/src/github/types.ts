import type { Pull, ReviewEvent } from "@torii/shared";

/** An account where the app is installed. */
export interface Installation { account: string; all: boolean; url: string; suspended: boolean; permissions: Record<string, string> }

/** A pull request in the list of those that wait for the user. */
export type InboxPull = Pick<Pull, "repo" | "number" | "title" | "author" | "url">;

export interface Comment { author: string; text: string; at: number }
/** What people said on a pull request, as GitHub has it now. */
export interface Conversation {
  open: boolean;
  head: string;
  author: string;
  /** Whose token asked. */
  viewer: string;
  comments: Comment[];
  threads: { node: string; url: string; path: string; line: number | null; resolvedBy: string | null; resolved: boolean; comments: Comment[] }[];
}

export interface ReviewRequest {
  commit_id: string;
  event: ReviewEvent;
  body: string;
  comments: { path: string; line: number; side: "RIGHT"; body: string }[];
}
