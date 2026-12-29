import { ApiKeys } from "../engines/api-keys.ts";
import { ChatGPT } from "../engines/chatgpt.ts";
import { Engines } from "../engines/engines.ts";
import { Runners } from "../engines/runners.ts";
import type { Slots } from "../engines/slots.ts";
import { Flows } from "../flows/flows.ts";
import { Accounts } from "../github/accounts.ts";
import type { SignIn } from "../github/sign-in.ts";
import { Poller } from "../inbox/poller.ts";
import type { Config } from "../platform/config.ts";
import type { SendMail } from "../platform/mail.ts";
import type { Repositories } from "../repositories.ts";
import { Executor } from "../reviews/executor.ts";
import type { Workspaces } from "../reviews/workspaces.ts";
import { Notices } from "../settings/notices.ts";
import { Preferences } from "../settings/preferences.ts";
import type { User } from "./repository.ts";

/** What everybody uses. */
export interface Shared { config: Config; signIn: SignIn; slots: Slots; workspaces: Workspaces; sendMail: SendMail | null }

/** One user with everything that is theirs: data, sign-ins, reviews in progress, and who is told about them. */
export class Person {
  readonly user: User;
  readonly data: Repositories;
  readonly accounts: Accounts;
  readonly preferences: Preferences;
  readonly notices: Notices;
  readonly flows: Flows;
  readonly runners: Runners;
  readonly engines: Engines;
  readonly executor: Executor;
  readonly poller: Poller;

  constructor(user: User, data: Repositories, { config, signIn, slots, workspaces, sendMail }: Shared) {
    const { settings, pulls, runs, logs, messages, follows } = data;
    this.user = user;
    this.data = data;
    this.accounts = new Accounts(config, settings, signIn);
    this.preferences = new Preferences(settings, config.language);
    this.notices = new Notices(settings, sendMail, config.publicUrl);
    this.flows = new Flows(settings);
    const keys = new ApiKeys(config, settings);
    const chatgpt = new ChatGPT(config, settings);
    this.runners = new Runners(config, keys, chatgpt, user.isOwner ? "owner" : `u${user.id}`);
    this.engines = new Engines(keys, chatgpt, this.runners, () => this.changed());
    this.executor = new Executor({
      runs, logs, messages, follows, preferences: this.preferences, flows: this.flows, accounts: this.accounts, runners: this.runners, workspaces,
      webUrl: config.github.webUrl, slot: (work) => slots.use(user.id, work), tell: (notice) => void this.notices.tell(notice),
    });
    this.executor.setMaxListeners(0);
    this.poller = new Poller({ pulls, runs, follows, settings, accounts: this.accounts, executor: this.executor, teams: config.includeTeams, quietMs: config.followQuietMs });
  }

  /** Tells their browsers that something outside a review is different. */
  changed() { this.executor.emit("event", { type: "change", runId: null }); }
  stop() { this.executor.stop(); }
}
