import { setTimeout } from "node:timers/promises";
import { ENGINES, type Engine } from "@torii/shared";
import type { ApiKeys } from "./api-keys.ts";
import type { EngineStatus, Runners } from "./runners.ts";

/** The AIs one user connected, and how they did it. `changed` is called when that is different. */
export class Engines {
  #keys: ApiKeys;
  #runners: Runners;
  #changed: () => void;
  #status: { at: number; value: Promise<[Engine, EngineStatus][]> } | null = null;
  #watch: AbortController | null = null;
  constructor(keys: ApiKeys, runners: Runners, changed: () => void) { this.#keys = keys; this.#runners = runners; this.#changed = changed; }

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

  async startCodexLogin() {
    const login = await this.#runners.startCodexLogin();
    void this.#watchCodex();
    return login;
  }
  finishCodexLogin(address: string) { return this.#runners.finishCodexLogin(address); }
  async codexLogout() {
    this.stop();
    await this.#runners.codexLogout();
    this.#accountChanged("codex");
  }
  /** Codex tells nobody when the user finishes, so look until it is done or the sign-in expires. */
  async #watchCodex() {
    this.stop();
    const { signal } = (this.#watch = new AbortController());
    for (const end = Date.now() + 15 * 60_000; Date.now() < end;) {
      await setTimeout(2000, null, { ref: false });
      if (signal.aborted) return;
      if (!(await this.#runners.status("codex")).ready) continue;
      this.#accountChanged("codex");
      return;
    }
  }

  stop() { this.#watch?.abort(); }
}
