import type { Config } from "../platform/config.ts";
import { Refused } from "../platform/refused.ts";
import { open, seal } from "../platform/secrets.ts";
import type { SettingsRepository } from "../settings/repository.ts";
import { GitHub } from "./client.ts";
import type { SignIn, Tokens } from "./sign-in.ts";

interface Grant extends Tokens { clientId: string; login: string }

export interface Account { login: string; token: string; github: GitHub }

/** Renewed this long before it expires, so a token handed out lasts long enough to be used. */
const MARGIN_MS = 10 * 60_000;
const SIGN_IN_AGAIN = "GitHub no longer accepts this sign-in. Sign out and in again.";

/** One user's sign-in to the GitHub App, stored encrypted. */
export class Accounts {
  #config: Config;
  #settings: SettingsRepository;
  #signIn: SignIn;
  #renewing: Promise<Grant> | null = null;
  constructor(config: Config, settings: SettingsRepository, signIn: SignIn) { this.#config = config; this.#settings = settings; this.#signIn = signIn; }

  async #grant(): Promise<Grant | null> {
    const sealed = await this.#settings.get("account");
    const grant: Grant | null = sealed ? JSON.parse(open(this.#config.secretKey, sealed)) : null;
    return grant?.clientId === this.#config.github.app.clientId ? grant : null;
  }

  /** Who is signed in, whatever the state of the token. */
  async login(): Promise<string | null> { return (await this.#grant())?.login ?? null; }

  /** A token that works now. Null when they did not sign in. */
  async get(): Promise<Account | null> {
    let grant = await this.#grant();
    if (!grant) return null;
    if (grant.expiresAt !== null && grant.expiresAt - Date.now() < MARGIN_MS) {
      // GitHub kills the old pair on renewal, so two at once would lock the user out.
      grant = await (this.#renewing ??= this.#renew().finally(() => { this.#renewing = null; }));
    }
    return { login: grant.login, token: grant.token, github: new GitHub(this.#config.github.apiUrl, grant.token) };
  }

  async #renew(): Promise<Grant> {
    const grant = await this.#grant();
    if (!grant) throw new Refused(SIGN_IN_AGAIN);
    // Another renewal may have finished between the caller's look and this one.
    if (grant.expiresAt === null || grant.expiresAt - Date.now() >= MARGIN_MS) return grant;
    const tokens = grant.refreshToken && (await this.#signIn.renew(grant.refreshToken));
    if (!tokens) throw new Refused(SIGN_IN_AGAIN);
    return this.save(grant.login, tokens);
  }

  async save(login: string, tokens: Tokens): Promise<Grant> {
    const grant: Grant = { clientId: this.#config.github.app.clientId, login, ...tokens };
    await this.#settings.set("account", seal(this.#config.secretKey, JSON.stringify(grant)));
    return grant;
  }
}
