import { ENGINES, type Engine } from "@torii/shared";
import type { ApiKeys } from "./api-keys.ts";
import type { ChatGPT } from "./chatgpt.ts";
import type { EngineStatus, Runners } from "./runners.ts";

/** The AIs one user connected, and how they did it. `changed` is called when that is different. */
export class Engines {
  #keys: ApiKeys;
  #chatgpt: ChatGPT;
  #runners: Runners;
  #changed: () => void;
  #status: { at: number; value: Promise<[Engine, EngineStatus][]> } | null = null;
  constructor(keys: ApiKeys, chatgpt: ChatGPT, runners: Runners, changed: () => void) { this.#keys = keys; this.#chatgpt = chatgpt; this.#runners = runners; this.#changed = changed; }

  async status(): Promise<Record<Engine, EngineStatus & { limited: string | null }>> {
    if (!this.#status || Date.now() - this.#status.at > 30_000) {
      this.#status = { at: Date.now(), value: Promise.all(ENGINES.map(async (e): Promise<[Engine, EngineStatus]> => [e, await this.#runners.status(e)])) };
    }
    // The limit is not kept with the rest: it changes in the middle of a review.
    return Object.fromEntries((await this.#status.value).map(([e, s]) => [e, { ...s, limited: s.ready ? this.#runners.limited(e) : null }])) as Awaited<ReturnType<Engines["status"]>>;
  }
  /** Looks again the next time somebody asks. */
  checkAgain() { this.#status = null; }

  /** Another account, so also another limit. */
  #accountChanged(engine: Engine) {
    this.checkAgain();
    this.#runners.forgetLimit(engine);
    this.#changed();
  }

  keyHints() { return this.#keys.hints(); }
  async saveKey(engine: Engine, key: string) { await this.#keys.save(engine, key); this.#accountChanged(engine); }
  async removeKey(engine: Engine) { await this.#keys.remove(engine); this.#accountChanged(engine); }

  chatgpt() { return this.#chatgpt.account(); }
  startChatGPT() { return this.#chatgpt.start(); }
  async finishChatGPT(address: string) { await this.#chatgpt.finish(address); this.#accountChanged("codex"); }
  async leaveChatGPT() { await this.#chatgpt.signOut(); this.#accountChanged("codex"); }
  async codexLogout() { await this.#runners.codexLogout(); this.#accountChanged("codex"); }
}
