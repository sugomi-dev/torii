import type { Store } from "./db.ts";
import { news, openThreads } from "./follow.ts";
import type { Accounts } from "./accounts.ts";
import { type Executor, Refused } from "./executor.ts";
import { type GitHub, GitHubError, type Installation } from "./github.ts";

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
  #quietMs: number;
  #busy: Promise<void> | null = null;
  /** The last thing seen on each followed pull request, and when. People push and answer in bursts. */
  #news = new Map<string, { what: string; at: number }>();

  constructor(store: Store, executor: Executor, accounts: Accounts, teams: boolean, quietMs: number) {
    this.#store = store; this.#executor = executor; this.#accounts = accounts; this.#teams = teams; this.#quietMs = quietMs;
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
      failed = (await this.#followAll(account.github)) ?? failed;
      this.error = failed;
    } catch (e) {
      this.error = e instanceof GitHubError && e.status === 401 ? "GitHub no longer accepts this sign-in. Sign out and in again." : (e as Error).message;
    }
    this.lastAt = Date.now();
    this.#executor.emit("event", { type: "change", runId: null });
  }

  /** Starts another round where the author answered or changed something, once they stop for a while. */
  async #followAll(github: GitHub): Promise<string | null> {
    let failed: string | null = null;
    const busy = new Set((await this.#store.openRuns()).map((r) => `${r.pull.repo}#${r.pull.number}`));
    for (const f of await this.#store.follows()) {
      const key = `${f.repo}#${f.number}`;
      // Its findings are being decided right now. What happened meanwhile starts a round after that.
      if (busy.has(key)) continue;
      try {
        const talk = await github.conversation(f.repo, f.number);
        const threads = talk.open ? openThreads(talk, f.state) : [];
        if (!threads.length) { await this.#store.removeFollow(f.repo, f.number); this.#news.delete(key); continue; }
        const what = news(talk, f.state, threads);
        const open = threads.flatMap((t) => t.node ?? []);
        if (threads.length !== f.state.count || String(open) !== String(f.state.open)) await this.#store.patchFollow(f.repo, f.number, { open, count: threads.length });
        if (!what) { this.#news.delete(key); continue; }
        if (this.#news.get(key)?.what !== what) this.#news.set(key, { what, at: Date.now() });
        if (Date.now() - this.#news.get(key)!.at < this.#quietMs) continue;
        await this.#executor.start(await github.pull(f.repo, f.number));
        this.#news.delete(key);
      } catch (e) { if (!(e instanceof Refused)) failed = `${key}: ${(e as Error).message}`; }
    }
    return failed;
  }
}
