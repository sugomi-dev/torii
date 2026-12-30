import type { Tools } from "../tools/tools.ts";
import { GitHub } from "./client.ts";

/** A token is asked again after this, in case the user changed the account of gh. */
const KEEP_MS = 60_000;

/** The user's GitHub, through the sign-in of gh. The token only stays in memory. */
export class Account {
  #tools: Tools;
  #api: string;
  #kept: { at: number; token: string } | null = null;
  #names = new Map<string, Promise<string | null>>();
  constructor(tools: Tools, api: string) { this.#tools = tools; this.#api = api; }

  /** Null when gh is not signed in. */
  async get(): Promise<{ token: string; github: GitHub } | null> {
    if (!this.#kept || Date.now() - this.#kept.at > KEEP_MS) {
      const token = await this.#tools.githubToken();
      this.#kept = token ? { at: Date.now(), token } : null;
    }
    return this.#kept && { token: this.#kept.token, github: new GitHub(this.#api, this.#kept.token) };
  }
  /** For when the user chose another account. */
  forget() { this.#kept = null; }

  async login(): Promise<string | null> {
    const { account } = await this.#tools.state("gh");
    if (account) return account;
    const found = await this.get();
    if (!found) return null;
    // An older gh doesn't say who it is.
    const known = this.#names.get(found.token) ?? found.github.me().then((me) => me.login, () => { this.#names.delete(found.token); return null; });
    this.#names.set(found.token, known);
    return known;
  }
}
