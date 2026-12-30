import type { ToolConfig, ToolName, ToolState } from "@torii/shared";
import { TOOLS } from "@torii/shared";
import { ask, environment, expand, find } from "../platform/programs.ts";
import { Refused } from "../platform/refused.ts";
import type { SettingsRepository } from "../settings/repository.ts";

/** The variable with the folder where each one keeps its settings and its sign-in. */
const FOLDER: Partial<Record<ToolName, string>> = { gh: "GH_CONFIG_DIR", claude: "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" };
/** What each one may get from the environment, besides the basics. Never anything of GitHub to an AI. */
const PASS: Record<ToolName, string[]> = {
  git: [], gh: ["GH_CONFIG_DIR", "GH_TOKEN", "GITHUB_TOKEN"], codex: ["CODEX_HOME"],
  claude: ["CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"],
};
const CHECK_MS = 30_000;

type SignIn = Pick<ToolState, "ready" | "detail" | "account" | "accounts">;
const signedIn = (account: string | null = null, accounts: string[] = []): SignIn => ({ ready: true, detail: "Signed in", account, accounts });
const signedOut = (accounts: string[] = []): SignIn => ({ ready: false, detail: "Not signed in", account: null, accounts });
const json = (text: string) => { try { return JSON.parse(text); } catch { return null; } };

/** The programs of this computer that Torii works with. It uses the sign-ins they already have, and never reads or changes their files. */
export class Tools {
  #settings: SettingsRepository;
  #changed: () => void;
  #known = new Map<ToolName, { at: number; state: Promise<ToolState> }>();
  /** `changed`: the user chose something else for one of them. */
  constructor(settings: SettingsRepository, changed: () => void) { this.#settings = settings; this.#changed = changed; }

  async config(name: ToolName): Promise<ToolConfig> { return JSON.parse((await this.#settings.get(`tool_${name}`)) ?? "{}"); }

  async configure(name: ToolName, sent: ToolConfig) {
    const config = Object.fromEntries(Object.entries(sent).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v)) as ToolConfig;
    if (config.path && !(await find(name, config.path))) throw new Refused("There is no program at this path.");
    if (Object.keys(config).length) await this.#settings.set(`tool_${name}`, JSON.stringify(config));
    else await this.#settings.remove(`tool_${name}`);
    this.checkAgain();
    this.#changed();
  }

  /** How it is now. Looks again only after a while, because the panel asks all the time. */
  state(name: ToolName): Promise<ToolState> {
    const known = this.#known.get(name);
    if (known && Date.now() - known.at < CHECK_MS) return known.state;
    const state = this.#look(name);
    this.#known.set(name, { at: Date.now(), state });
    return state;
  }
  async all(): Promise<Record<ToolName, ToolState>> {
    return Object.fromEntries(await Promise.all(TOOLS.map(async (n) => [n, await this.state(n)]))) as Record<ToolName, ToolState>;
  }
  checkAgain() { this.#known.clear(); }

  /** What is needed to run one. */
  async program(name: ToolName): Promise<{ path: string; env: NodeJS.ProcessEnv; config: ToolConfig }> {
    const { path } = await this.state(name);
    if (!path) throw new Refused(`${name} was not found on this computer. See Settings.`);
    const config = await this.config(name);
    return { path, config, env: this.#env(name, path, config) };
  }

  #env(name: ToolName, path: string, { folder }: ToolConfig) {
    return { ...environment(path, PASS[name]), ...(folder && FOLDER[name] ? { [FOLDER[name]]: expand(folder) } : {}) };
  }

  /** The token of gh, straight from it, so it is never kept here. */
  async githubToken(): Promise<string | null> {
    const { ready, path } = await this.state("gh");
    if (!ready || !path) return null;
    const config = await this.config("gh");
    const { ok, out } = await ask(path, ["auth", "token", "--hostname", "github.com", ...(config.account ? ["--user", config.account] : [])], this.#env("gh", path, config));
    return ok && out ? out : null;
  }

  async #look(name: ToolName): Promise<ToolState> {
    const config = await this.config(name);
    const path = await find(name, config.path);
    if (!path) return { name, config, path, version: null, ready: false, detail: "Not installed", account: null, accounts: [] };
    const env = this.#env(name, path, config);
    const [version, signIn] = await Promise.all([ask(path, ["--version"], env), this.#signIn(name, path, env, config)]);
    return { name, config, path, version: /\d+\.\d+[\w.-]*/.exec(version.out)?.[0] ?? null, ...signIn };
  }

  async #signIn(name: ToolName, path: string, env: NodeJS.ProcessEnv, config: ToolConfig): Promise<SignIn> {
    if (name === "git") return { ready: true, detail: "Ready", account: null, accounts: [] };
    if (name === "codex") return (await ask(path, ["login", "status"], env)).ok ? signedIn() : signedOut();
    if (name === "claude") {
      const { ok, out } = await ask(path, ["auth", "status"], env);
      return ok ? signedIn(json(out)?.email ?? null) : signedOut();
    }
    const { out } = await ask(path, ["auth", "status", "--hostname", "github.com", "--json", "hosts"], env);
    const hosts = json(out)?.hosts;
    // An older gh has no JSON here, but it says if there is a token.
    if (!hosts) return (await ask(path, ["auth", "token", "--hostname", "github.com"], env)).ok ? signedIn() : signedOut();
    const list: { login: string; active: boolean; state: string }[] = hosts["github.com"] ?? [];
    const used = list.find((a) => (config.account ? a.login === config.account : a.active));
    // Without a network gh can't tell if the sign-in is good, and GitHub will say it soon enough.
    return used && used.state !== "error" ? signedIn(used.login, list.map((a) => a.login)) : signedOut(list.map((a) => a.login));
  }
}
