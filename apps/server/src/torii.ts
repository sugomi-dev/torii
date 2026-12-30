import type { ToolName } from "@torii/shared";
import { Engines } from "./engines/engines.ts";
import { Slots } from "./engines/slots.ts";
import { Flows } from "./flows/flows.ts";
import { Account } from "./github/account.ts";
import { Poller } from "./inbox/poller.ts";
import { Knowledge } from "./knowledge/knowledge.ts";
import { Talks } from "./knowledge/talks.ts";
import type { Config } from "./platform/config.ts";
import { Refused } from "./platform/refused.ts";
import type { Repositories } from "./repositories.ts";
import { Executor } from "./reviews/executor.ts";
import { Workspaces } from "./reviews/workspaces.ts";
import { Preferences } from "./settings/preferences.ts";
import { Tools } from "./tools/tools.ts";

/** Everything of the one user: what is kept, the programs of this computer, and the reviews in progress. */
export class Torii {
  readonly data: Repositories;
  readonly preferences: Preferences;
  readonly flows: Flows;
  readonly knowledge: Knowledge;
  readonly talks: Talks;
  readonly tools: Tools;
  readonly account: Account;
  readonly engines: Engines;
  readonly executor: Executor;
  readonly poller: Poller;
  readonly workspaces: Workspaces;
  #workspacesDir: string;

  constructor(data: Repositories, config: Config) {
    const { settings, pulls, runs, logs, messages, follows } = data;
    this.data = data;
    this.#workspacesDir = config.workspacesDir;
    this.preferences = new Preferences(settings);
    this.flows = new Flows(settings);
    this.knowledge = new Knowledge(data.knowledge);
    this.tools = new Tools(settings, () => { this.account.forget(); this.engines.forgetLimits(); this.changed(); });
    this.account = new Account(this.tools, config.github.apiUrl);
    this.engines = new Engines(this.tools, config.reviewTimeoutMs);
    const slots = new Slots(config.maxReviews);
    const workspaces = this.workspaces = new Workspaces(config.workspacesDir, async () => (await this.tools.program("git")).path);
    this.executor = new Executor({
      runs, logs, messages, follows, knowledge: this.knowledge, preferences: this.preferences, flows: this.flows, account: this.account, engines: this.engines,
      workspaces, webUrl: config.github.webUrl, slot: (work) => slots.use(work),
    });
    this.executor.setMaxListeners(0);
    this.talks = new Talks({
      kept: data.knowledge, engines: this.engines, changed: () => this.changed(),
      code: async (repo, signal) => {
        const account = await this.account.get();
        if (!account) throw new Refused("gh is not signed in. Run: gh auth login");
        return workspaces.main(repo, config.github.webUrl, account.token, signal);
      },
    });
    this.poller = new Poller({ pulls, runs, follows, settings, account: this.account, executor: this.executor, teams: () => this.preferences.teams(), quietMs: config.followQuietMs });
  }

  /** Looks at the programs again, and at GitHub. */
  checkNow() { this.tools.checkAgain(); this.account.forget(); return this.poller.poll(); }

  /** Uses a program for real. What it says is for the user. */
  async test(name: ToolName): Promise<string> {
    this.tools.checkAgain();
    const { path, ready } = await this.tools.state(name);
    if (!path) throw new Refused("It was not found on this computer.");
    if (!ready) throw new Refused("It is not signed in.");
    if (name === "git") return "It works.";
    if (name === "gh") {
      this.account.forget();
      const account = await this.account.get();
      if (!account) throw new Refused("It is not signed in.");
      return `It works, as ${(await account.github.me()).login}.`;
    }
    return this.engines.test(name, this.#workspacesDir);
  }

  /** Tells the panel that something outside a review is different. */
  changed() { this.executor.emit("event", { type: "change", runId: null }); }
  stop() { this.executor.stop(); this.talks.stop(); }
}
