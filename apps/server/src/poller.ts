import type { Store } from "./db.ts";
import type { Accounts } from "./accounts.ts";
import { type Executor, Refused } from "./executor.ts";
import { GitHubError, type Installation } from "./github.ts";

/** GitHub's search can take a while to show a change. */
const SEARCH_DELAY_MS = 10 * 60_000;

/**
 * Watches for review requests. A PR leaves the search once reviewed and comes back when a review is
 * requested again, so "new in the list" is what starts a run.
 * Unless nothing happened to it since the last look: then it was already waiting and only became
 * visible now (the first sign-in, or an organization that just gave access). Those are only listed,
 * because reviewing a whole backlog could burn a quota.
 */
export class Poller {
  lastAt: number | null = null;
  error: string | null = null;
  /** Where the app is installed. Null until the first look. */
  installations: Installation[] | null = null;
  #store: Store;
  #executor: Executor;
  #accounts: Accounts;
  #teams: boolean;
  #busy: Promise<void> | null = null;

  constructor(store: Store, executor: Executor, accounts: Accounts, teams: boolean) {
    this.#store = store; this.#executor = executor; this.#accounts = accounts; this.#teams = teams;
  }

  poll(): Promise<void> {
    return (this.#busy ??= this.#poll().finally(() => { this.#busy = null; }));
  }

  async #poll() {
    try {
      const account = await this.#accounts.get();
      if (!account) return;
      this.installations = await account.github.installations();
      if (this.installations[0]) await this.#accounts.setSlug(this.installations[0].appSlug);
      const startedAt = Date.now();
      const { pulls, complete } = await account.github.reviewRequests(this.#teams);
      const known = new Set((await this.#store.pulls()).map((p) => `${p.repo}#${p.number}`));
      const last = await this.#store.setting("last_poll");
      const since = last ? Number(last) - SEARCH_DELAY_MS : Infinity;
      let failed: string | null = null;
      for (const p of pulls) {
        if (p.updatedAt > since && !known.has(`${p.repo}#${p.number}`)) {
          // On an error the PR stays unknown, so the next poll tries again.
          try { await this.#executor.start(await account.github.pull(p.repo, p.number)); }
          catch (e) { if (!(e instanceof Refused)) { failed = `${p.repo}#${p.number}: ${(e as Error).message}`; continue; } }
        }
        await this.#store.savePull(p);
      }
      if (complete) {
        const current = new Set(pulls.map((p) => `${p.repo}#${p.number}`));
        for (const p of await this.#store.pulls()) if (!current.has(`${p.repo}#${p.number}`)) await this.#store.removePull(p.repo, p.number);
        await this.#store.setSetting("last_poll", String(startedAt));
      }
      this.error = failed;
    } catch (e) {
      this.error = e instanceof GitHubError && e.status === 401 ? "GitHub no longer accepts this sign-in. Sign out and in again." : (e as Error).message;
    }
    this.lastAt = Date.now();
    this.#executor.emit("event", { type: "change", runId: null });
  }
}
