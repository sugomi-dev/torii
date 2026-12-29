import type { Config } from "../platform/config.ts";
import { open, seal } from "../platform/secrets.ts";
import { GitHub, GitHubError } from "./client.ts";

/** What GitHub hands over for a signed-in user. */
export interface Tokens { token: string; expiresAt: number | null; refreshToken: string | null }
const tokensOf = (answer: any): Tokens => ({
  token: answer.access_token, refreshToken: answer.refresh_token ?? null,
  expiresAt: answer.expires_in ? Date.now() + answer.expires_in * 1000 : null,
});

/** Signing in with the GitHub App, before Torii knows who it is. */
export class SignIn {
  #config: Config;
  constructor(config: Config) { this.#config = config; }

  /**
   * The sign-in that needs no secret: the user types `code` on GitHub. `pending` is for the browser that
   * asked to keep, so only that one gets in.
   */
  async start() {
    const { clientId } = this.#config.github.app;
    const answer = await this.#post("/login/device/code", { client_id: clientId, scope: "offline_access" });
    if (!answer.device_code) throw new Error(`GitHub refused to start the sign-in: ${answer.error}`);
    return {
      code: String(answer.user_code), url: String(answer.verification_uri), interval: Number(answer.interval), expiresIn: Number(answer.expires_in),
      pending: seal(this.#config.secretKey, JSON.stringify({ clientId, deviceCode: answer.device_code })),
    };
  }

  /** `interval`: GitHub wants this many seconds between questions from now on. */
  async check(pending: string): Promise<{ result: "signin" } | { result: "pending"; interval?: number } | { result: "ok"; id: number; login: string; tokens: Tokens }> {
    const { clientId } = this.#config.github.app;
    let started: { clientId: string; deviceCode: string };
    try { started = JSON.parse(open(this.#config.secretKey, pending)); } catch { return { result: "signin" }; }
    if (started.clientId !== clientId) return { result: "signin" };
    const answer = await this.#token({ grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: started.deviceCode });
    if (answer.error === "authorization_pending") return { result: "pending" };
    if (answer.error === "slow_down") return { result: "pending", interval: Number(answer.interval) || 10 };
    if (!answer.access_token) return { result: "signin" };
    return { result: "ok", ...(await new GitHub(this.#config.github.apiUrl, answer.access_token).me()), tokens: tokensOf(answer) };
  }

  /** Null when GitHub no longer takes it. */
  async renew(refreshToken: string): Promise<Tokens | null> {
    const answer = await this.#token({ grant_type: "refresh_token", refresh_token: refreshToken });
    return answer.access_token ? tokensOf(answer) : null;
  }

  /** GitHub answers 200 with an `error` when it refuses. Anything else is a failure worth retrying. */
  #token(body: Record<string, string>) {
    return this.#post("/login/oauth/access_token", { client_id: this.#config.github.app.clientId, ...body });
  }
  async #post(path: string, body: Record<string, string>): Promise<any> {
    const response = await fetch(`${this.#config.github.webUrl}${path}`, {
      method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, signal: AbortSignal.timeout(30_000),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new GitHubError(response.status, "the sign-in service failed");
    return response.json();
  }
}
