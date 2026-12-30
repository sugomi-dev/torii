import type { FollowRepository } from "../follows/repository.ts";
import { news, openThreads } from "../follows/rules.ts";
import type { Account } from "../github/account.ts";
import { type GitHub, GitHubError } from "../github/client.ts";
import { Refused } from "../platform/refused.ts";
import type { Executor } from "../reviews/executor.ts";
import type { RunRepository } from "../reviews/repository.ts";
import type { SettingsRepository } from "../settings/repository.ts";
import type { InboxPull } from "../github/types.ts";
import type { PullRepository } from "./repository.ts";

interface Deps {
  pulls: PullRepository; runs: RunRepository; follows: FollowRepository; settings: SettingsRepository; account: Account; executor: Executor;
  /** Also what was asked from the teams of the user. */
  teams: () => Promise<boolean>;
  /** How long a followed pull request has to be quiet before another round. */
  quietMs: number;
}

/** GitHub's search can take a while to show a change. */
const SEARCH_DELAY_MS = 10 * 60_000;

/**
 * Watches for review requests. A PR leaves the search once reviewed and comes back when a review is
 * requested again, so "new in the list" is what starts a run.
 * Unless nothing happened to it since the last look: then it was already waiting and only became
 * visible now (the first time, or a repository the user just got access to). Those are only listed,
 * because reviewing a whole backlog could burn a quota.
 */
export class Poller {
  lastAt: number | null = null;
  error: string | null = null;
  /** The open pull requests of the user, the ones that changed last first. They are only offered: nobody asked for them. */
  own: InboxPull[] = [];
  #d: Deps;
  #busy: Promise<void> | null = null;
  /** The last thing seen on each followed pull request, and when. People push and answer in bursts. */
  #news = new Map<string, { what: string; at: number }>();

  constructor(deps: Deps) { this.#d = deps; }

  poll(): Promise<void> {
    return (this.#busy ??= this.#poll().finally(() => { this.#busy = null; }));
  }

  async #poll() {
    try {
      const account = await this.#d.account.get();
      // Settings already says that gh is not signed in.
      if (!account) { this.error = null; this.own = []; return; }
      const startedAt = Date.now();
      const { pulls, complete } = await account.github.reviewRequests(await this.#d.teams());
      const known = new Set((await this.#d.pulls.all()).map((p) => `${p.repo}#${p.number}`));
      const last = await this.#d.settings.get("last_poll");
      const since = last ? Number(last) - SEARCH_DELAY_MS : Infinity;
      let failed: string | null = null;
      for (const p of pulls) {
        if (p.updatedAt > since && !known.has(`${p.repo}#${p.number}`)) {
          // On an error the PR stays unknown, so the next poll tries again.
          try { await this.#d.executor.start(await account.github.pull(p.repo, p.number)); }
          catch (e) { if (!(e instanceof Refused)) { failed = `${p.repo}#${p.number}: ${(e as Error).message}`; continue; } }
        }
        await this.#d.pulls.save(p);
      }
      if (complete) {
        const current = new Set(pulls.map((p) => `${p.repo}#${p.number}`));
        for (const p of await this.#d.pulls.all()) if (!current.has(`${p.repo}#${p.number}`)) await this.#d.pulls.remove(p.repo, p.number);
        await this.#d.settings.set("last_poll", String(startedAt));
      }
      try { this.own = (await account.github.own()).sort((a, b) => b.updatedAt - a.updatedAt); } catch (e) { failed = (e as Error).message; }
      failed = (await this.#endAll(account.github)) ?? failed;
      failed = (await this.#followAll(account.github)) ?? failed;
      this.error = failed;
    } catch (e) {
      this.error = e instanceof GitHubError && e.status === 401 ? "GitHub no longer accepts the sign-in of gh. Run: gh auth login" : (e as Error).message;
    }
    this.lastAt = Date.now();
    this.#d.executor.emit("event", { type: "change", runId: null });
  }

  /** Ends the reviews of pull requests that were merged or closed: nobody waits for them anymore. */
  async #endAll(github: GitHub): Promise<string | null> {
    let failed: string | null = null;
    await Promise.all((await this.#d.runs.open()).map(async ({ id, createdAt, pull: { repo, number } }) => {
      try {
        const end = await github.ended(repo, number);
        // One that had already ended when the review started was asked for by the user, with its link.
        if (end && end.at > createdAt) await this.#d.executor.cancel(id, end.how);
      } catch (e) { if (!(e instanceof Refused)) failed = `${repo}#${number}: ${(e as Error).message}`; }
    }));
    return failed;
  }

  /** Starts another round where the author answered or changed something, once they stop for a while. */
  async #followAll(github: GitHub): Promise<string | null> {
    let failed: string | null = null;
    const busy = new Set((await this.#d.runs.open()).map((r) => `${r.pull.repo}#${r.pull.number}`));
    for (const f of await this.#d.follows.all()) {
      const key = `${f.repo}#${f.number}`;
      // Its findings are being decided right now. What happened meanwhile starts a round after that.
      if (busy.has(key)) continue;
      try {
        const talk = await github.conversation(f.repo, f.number);
        const threads = talk.open ? openThreads(talk, f.state) : [];
        if (!threads.length) { await this.#d.follows.remove(f.repo, f.number); this.#news.delete(key); continue; }
        const what = news(talk, f.state, threads);
        const open = threads.flatMap((t) => t.node ?? []);
        if (threads.length !== f.state.count || String(open) !== String(f.state.open)) await this.#d.follows.patch(f.repo, f.number, { open, count: threads.length });
        if (!what) { this.#news.delete(key); continue; }
        if (this.#news.get(key)?.what !== what) this.#news.set(key, { what, at: Date.now() });
        if (Date.now() - this.#news.get(key)!.at < this.#d.quietMs) continue;
        await this.#d.executor.start(await github.pull(f.repo, f.number));
        this.#news.delete(key);
      } catch (e) { if (!(e instanceof Refused)) failed = `${key}: ${(e as Error).message}`; }
    }
    return failed;
  }
}
