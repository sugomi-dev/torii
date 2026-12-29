import type { Pull, ReviewEvent } from "@torii/shared";
import type { InboxPull } from "./db.ts";

/** GitHub answered, and the answer was no. */
export class GitHubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(`GitHub ${status}: ${message}`);
    this.status = status;
  }
}

export interface Installation { appSlug: string; account: string; all: boolean; url: string; suspended: boolean; permissions: Record<string, string> }

export interface ReviewRequest {
  commit_id: string;
  event: ReviewEvent;
  body: string;
  comments: { path: string; line: number; side: "RIGHT"; body: string }[];
}

export class GitHub {
  #api: string;
  #token: string | null;
  constructor(api: string, token: string | null = null) { this.#api = api; this.#token = token; }

  async #request(path: string, init: RequestInit = {}): Promise<any> {
    const response = await fetch(this.#api + path, {
      ...init,
      signal: AbortSignal.timeout(30_000),
      headers: {
        accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "torii",
        ...(this.#token ? { authorization: `Bearer ${this.#token}` } : {}), ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
    const text = await response.text();
    let body: any = null;
    try { body = JSON.parse(text); } catch { /* an HTML error page */ }
    if (!response.ok) {
      const details = (body?.errors ?? []).map((e: any) => (typeof e === "string" ? e : e.message)).filter(Boolean).join("; ");
      throw new GitHubError(response.status, [body?.message ?? response.statusText, details].filter(Boolean).join(": "));
    }
    return body;
  }

  async login(): Promise<string> { return (await this.#request("/user")).login; }

  async convertManifest(code: string): Promise<{ slug: string; client_id: string; client_secret: string; owner: { login: string } }> {
    return this.#request(`/app-manifests/${encodeURIComponent(code)}/conversions`, { method: "POST" });
  }

  /** The accounts where the app is installed and the user can see it. */
  async installations(): Promise<Installation[]> {
    const { installations } = await this.#request("/user/installations?per_page=100");
    return installations.map((i: any) => ({
      appSlug: i.app_slug, account: i.account.login ?? i.account.slug, all: i.repository_selection === "all", url: i.html_url, suspended: !!i.suspended_at, permissions: i.permissions,
    }));
  }

  /** Open PRs waiting for the user's review. `complete` is false when GitHub gave up early. */
  async reviewRequests(includeTeams: boolean): Promise<{ pulls: (InboxPull & { updatedAt: number })[]; complete: boolean }> {
    const q = `is:open is:pr archived:false ${includeTeams ? "review-requested" : "user-review-requested"}:@me`;
    const pulls: (InboxPull & { updatedAt: number })[] = [];
    for (let page = 1; page <= 10; page++) {
      const found = await this.#request(`/search/issues?${new URLSearchParams({ q, per_page: "100", page: String(page) })}`);
      for (const item of found.items) {
        pulls.push({
          repo: item.repository_url.split("/").slice(-2).join("/"),
          number: item.number, title: item.title, author: item.user?.login ?? "ghost", url: item.html_url,
          updatedAt: Date.parse(item.updated_at),
        });
      }
      if (found.incomplete_results) return { pulls, complete: false };
      if (found.items.length < 100) return { pulls, complete: true };
    }
    return { pulls, complete: false };
  }

  async pull(repo: string, number: number): Promise<Pull> {
    const pr = await this.#request(`/repos/${repo}/pulls/${number}`);
    return {
      repo, number, title: pr.title, body: pr.body ?? "", url: pr.html_url, author: pr.user?.login ?? "ghost",
      headSha: pr.head.sha, baseSha: pr.base.sha,
    };
  }

  async mergeBase(pull: Pull): Promise<string> {
    return (await this.#request(`/repos/${pull.repo}/compare/${pull.baseSha}...${pull.headSha}?per_page=1`)).merge_base_commit.sha;
  }

  async submitReview(pull: Pull, review: ReviewRequest): Promise<string> {
    const done = await this.#request(`/repos/${pull.repo}/pulls/${pull.number}/reviews`, { method: "POST", body: JSON.stringify(review) });
    return done.html_url;
  }
}
