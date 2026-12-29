import type { Config } from "./config.ts";
import type { Store } from "./db.ts";
import { GitHub, GitHubError } from "./github.ts";
import { Refused } from "./refused.ts";
import { open, seal } from "./secrets.ts";

/** Only an app this installation created for itself has a secret. */
interface App { slug: string; clientId: string; clientSecret: string | null }
interface Grant { clientId: string; login: string; token: string; expiresAt: number | null; refreshToken: string | null }

export interface Account { login: string; token: string; github: GitHub }

/** Renewed this long before it expires, so a token handed out lasts long enough to be used. */
const MARGIN_MS = 10 * 60_000;
const SIGN_IN_AGAIN = "GitHub no longer accepts this sign-in. Sign out and in again.";

/** The GitHub App and the user's sign-in to it. Both are stored encrypted. */
export class Accounts {
  #config: Config;
  #store: Store;
  #renewing: Promise<Grant> | null = null;
  constructor(config: Config, store: Store) { this.#config = config; this.#store = store; }

  async #read<T>(key: string): Promise<T | null> {
    const sealed = await this.#store.setting(key);
    return sealed ? JSON.parse(open(this.#config.secretKey, sealed)) : null;
  }
  #seal(value: unknown) { return seal(this.#config.secretKey, JSON.stringify(value)); }

  /** The app this installation created for itself, if it did. */
  ownApp() { return this.#read<App>("app"); }
  async app(): Promise<App> { return (await this.ownApp()) ?? { ...this.#config.github.app, clientSecret: null }; }

  /** Renaming the app on GitHub changes its address. */
  async setSlug(slug: string) {
    const app = await this.ownApp();
    if (app && app.slug !== slug) await this.#store.setSetting("app", this.#seal({ ...app, slug }));
  }

  /** What GitHub shows for the user to confirm. These permissions are all Torii ever gets. */
  manifest() {
    const { publicUrl, ownerLogin } = this.#config;
    return {
      // App names are unique across GitHub, and have at most 34 characters.
      name: `Torii ${ownerLogin}`.slice(0, 34),
      url: publicUrl,
      description: "Self-hosted pull request reviews by Claude Code and Codex. You decide what gets posted under your name.",
      redirect_url: `${publicUrl}/auth/app`,
      callback_urls: [`${publicUrl}/auth/callback`],
      setup_url: `${publicUrl}/auth/installed`,
      setup_on_update: true,
      // A private app can't be installed on the organizations the user belongs to.
      public: true,
      default_permissions: { pull_requests: "write", contents: "read", metadata: "read" },
    };
  }

  /**
   * Finishes the creation of the app. Anyone can reach this, so what counts is who owns the app: nobody
   * else can create one that belongs to OWNER_LOGIN.
   */
  async createApp(code: string): Promise<"ok" | "owner"> {
    const made = await new GitHub(this.#config.github.apiUrl).convertManifest(code);
    if (made.owner.login.toLowerCase() !== this.#config.ownerLogin.toLowerCase()) return "owner";
    const app: App = { slug: made.slug, clientId: made.client_id, clientSecret: made.client_secret };
    await this.#store.addSetting("app", this.#seal(app));
    return "ok";
  }

  /** Null with the shared app: GitHub would want its secret, which can't be given to every installation. */
  async signInUrl(state: string): Promise<string | null> {
    const app = await this.ownApp();
    // offline_access asks for a token that expires, whatever the app's settings. It grants nothing else.
    return app && `${this.#config.github.webUrl}/login/oauth/authorize?${new URLSearchParams({
      client_id: app.clientId, redirect_uri: `${this.#config.publicUrl}/auth/callback`, scope: "offline_access", state, allow_signup: "false",
    })}`;
  }

  async signIn(code: string): Promise<"ok" | "owner" | "signin"> {
    const app = await this.ownApp();
    if (!app) return "signin";
    return this.#finish(app, await this.#token(app, { code, redirect_uri: `${this.#config.publicUrl}/auth/callback` }));
  }

  /**
   * The sign-in that needs no secret: the user types `code` on GitHub. `pending` is for the browser that
   * asked to keep, so only that one gets in.
   */
  async startCode() {
    const app = await this.app();
    const answer = await this.#post("/login/device/code", { client_id: app.clientId, scope: "offline_access" });
    if (!answer.device_code) throw new Error(`GitHub refused to start the sign-in: ${answer.error}`);
    return {
      code: String(answer.user_code), url: String(answer.verification_uri), interval: Number(answer.interval), expiresIn: Number(answer.expires_in),
      pending: this.#seal({ clientId: app.clientId, deviceCode: answer.device_code }),
    };
  }

  /** `interval`: GitHub wants this many seconds between questions from now on. */
  async checkCode(pending: string): Promise<{ result: "ok" | "owner" | "signin" | "pending"; interval?: number }> {
    const app = await this.app();
    let started: { clientId: string; deviceCode: string };
    try { started = JSON.parse(open(this.#config.secretKey, pending)); } catch { return { result: "signin" }; }
    if (started.clientId !== app.clientId) return { result: "signin" };
    const answer = await this.#token(app, { grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: started.deviceCode });
    if (answer.error === "authorization_pending") return { result: "pending" };
    if (answer.error === "slow_down") return { result: "pending", interval: Number(answer.interval) || 10 };
    return { result: await this.#finish(app, answer) };
  }

  async #finish(app: App, answer: any): Promise<"ok" | "owner" | "signin"> {
    if (!answer.access_token) return "signin";
    const login = await new GitHub(this.#config.github.apiUrl, answer.access_token).login();
    if (login.toLowerCase() !== this.#config.ownerLogin.toLowerCase()) return "owner";
    await this.#save(app, login, answer);
    return "ok";
  }

  async #grant(): Promise<Grant | null> {
    const [app, grant] = await Promise.all([this.app(), this.#read<Grant>("account")]);
    return grant && grant.clientId === app.clientId ? grant : null;
  }

  /** Who is signed in, whatever the state of the token. */
  async login(): Promise<string | null> { return (await this.#grant())?.login ?? null; }

  /** A token that works now. Null when nobody signed in. */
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
    const [app, grant] = [await this.app(), await this.#grant()];
    if (!grant) throw new Refused(SIGN_IN_AGAIN);
    // Another renewal may have finished between the caller's look and this one.
    if (grant.expiresAt === null || grant.expiresAt - Date.now() >= MARGIN_MS) return grant;
    if (!grant.refreshToken) throw new Refused(SIGN_IN_AGAIN);
    const answer = await this.#token(app, { grant_type: "refresh_token", refresh_token: grant.refreshToken });
    if (!answer.access_token) throw new Refused(SIGN_IN_AGAIN);
    return this.#save(app, grant.login, answer);
  }

  async #save(app: App, login: string, answer: any): Promise<Grant> {
    const grant: Grant = {
      clientId: app.clientId, login, token: answer.access_token, refreshToken: answer.refresh_token ?? null,
      expiresAt: answer.expires_in ? Date.now() + answer.expires_in * 1000 : null,
    };
    await this.#store.setSetting("account", this.#seal(grant));
    return grant;
  }

  /** GitHub answers 200 with an `error` when it refuses. Anything else is a failure worth retrying. */
  #token(app: App, body: Record<string, string>) {
    return this.#post("/login/oauth/access_token", { client_id: app.clientId, ...(app.clientSecret && { client_secret: app.clientSecret }), ...body });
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
