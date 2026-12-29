import type { Pull } from "@torii/shared";
import type { Conversation, InboxPull, Installation, ReviewRequest } from "./types.ts";

/** GitHub answered, and the answer was no. */
export class GitHubError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(`GitHub ${status}: ${message}`);
    this.status = status;
  }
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

  /** Who the token belongs to. */
  async me(): Promise<{ id: number; login: string }> { const { id, login } = await this.#request("/user"); return { id, login }; }
  /** Null when there is no such person. */
  async person(login: string): Promise<{ id: number; login: string } | null> {
    try {
      const { id, login: name, type } = await this.#request(`/users/${encodeURIComponent(login)}`);
      return type === "User" ? { id, login: name } : null;
    } catch (e) { if (e instanceof GitHubError && e.status === 404) return null; throw e; }
  }

  /** The accounts where the app is installed and the user can see it. */
  async installations(): Promise<Installation[]> {
    const { installations } = await this.#request("/user/installations?per_page=100");
    return installations.map((i: any) => ({
      account: i.account.login ?? i.account.slug, all: i.repository_selection === "all", url: i.html_url, suspended: !!i.suspended_at, permissions: i.permissions,
    }));
  }

  /** Whether the app is installed in the repository. Without it a public one can be read, but GitHub takes no review. */
  async installedIn(repo: string): Promise<boolean> {
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const { installations } = await this.#request("/user/installations?per_page=100");
    const found = installations.find((i: any) => same(i.account.login ?? i.account.slug, repo.split("/")[0]!));
    if (!found || found.suspended_at) return false;
    if (found.repository_selection === "all") return true;
    for (let page = 1; ; page++) {
      const { repositories } = await this.#request(`/user/installations/${found.id}/repositories?per_page=100&page=${page}`);
      if (repositories.some((r: any) => same(r.full_name, repo))) return true;
      if (repositories.length < 100) return false;
    }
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
      // As GitHub writes it: whoever typed it may not have cared about capitals.
      repo: pr.base.repo?.full_name ?? repo, number, title: pr.title, body: pr.body ?? "", url: pr.html_url, author: pr.user?.login ?? "ghost",
      headSha: pr.head.sha, baseSha: pr.base.sha,
    };
  }

  async mergeBase(pull: Pull): Promise<string> {
    return (await this.#request(`/repos/${pull.repo}/compare/${pull.baseSha}...${pull.headSha}?per_page=1`)).merge_base_commit.sha;
  }

  async #graphql(query: string, variables: Record<string, unknown>): Promise<any> {
    const { data, errors } = await this.#request("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
    if (errors?.length) throw new GitHubError(errors[0].type === "FORBIDDEN" ? 403 : errors[0].type === "NOT_FOUND" ? 404 : 422, errors.map((e: any) => e.message).join("; "));
    return data;
  }

  /** The review threads and comments. Only GraphQL says which threads are resolved. */
  async conversation(repo: string, number: number): Promise<Conversation> {
    const [owner, name] = repo.split("/");
    const comment = (c: any) => ({ author: c.author?.login ?? "ghost", text: c.body, at: Date.parse(c.createdAt) });
    const threads: Conversation["threads"] = [];
    for (let after: string | null = null; ;) {
      const { viewer, repository } = await this.#graphql(`query($owner: String!, $name: String!, $number: Int!, $after: String) {
        viewer { login }
        repository(owner: $owner, name: $name) { pullRequest(number: $number) {
          state headRefOid author { login }
          comments(last: 50) { nodes { author { login } body createdAt } }
          reviewThreads(first: 50, after: $after) { pageInfo { hasNextPage endCursor } nodes {
            id path line isResolved resolvedBy { login }
            comments(first: 50) { nodes { author { login } body createdAt url } }
          } }
        } }
      }`, { owner, name, number, after });
      const pr = repository.pullRequest;
      for (const t of pr.reviewThreads.nodes) {
        threads.push({
          node: t.id, url: t.comments.nodes[0]?.url ?? "", path: t.path, line: t.line, resolved: t.isResolved, resolvedBy: t.resolvedBy?.login ?? null,
          comments: t.comments.nodes.map(comment),
        });
      }
      if (pr.reviewThreads.pageInfo.hasNextPage) { after = pr.reviewThreads.pageInfo.endCursor; continue; }
      return { open: pr.state === "OPEN", head: pr.headRefOid, author: pr.author?.login ?? "ghost", viewer: viewer.login, comments: pr.comments.nodes.map(comment), threads };
    }
  }

  async replyTo(thread: string, body: string) {
    await this.#graphql("mutation($thread: ID!, $body: String!) { addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $thread, body: $body }) { comment { id } } }", { thread, body });
  }
  async resolve(thread: string) {
    await this.#graphql("mutation($thread: ID!) { resolveReviewThread(input: { threadId: $thread }) { thread { id } } }", { thread });
  }

  async submitReview(pull: Pull, review: ReviewRequest): Promise<string> {
    const done = await this.#request(`/repos/${pull.repo}/pulls/${pull.number}/reviews`, { method: "POST", body: JSON.stringify(review) });
    return done.html_url;
  }
}
