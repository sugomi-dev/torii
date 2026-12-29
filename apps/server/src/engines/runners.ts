import type { ApiKeys } from "./api-keys.ts";
import type { ChatGPT } from "./chatgpt.ts";
import type { Config } from "../platform/config.ts";
import { Refused } from "../platform/refused.ts";
import { ENGINES, type Engine, type LogLine, type RunnerEvent, type Usage } from "@torii/shared";

export interface Job { engine: Engine; runId: string; prompt: string; schema: unknown; model?: string }
export interface EngineStatus { ready: boolean; detail: string }

/** The account of this AI has no usage left. The message is the CLI's own, and often says when it is back. */
export class LimitReached extends Error {}
/** Nobody tells when the usage is back, so after this long the AI gets another chance. */
const LIMIT_MS = 30 * 60_000;

/** The runners, in the name of one user: with their folder and their keys. */
export class Runners {
  #limits = new Map<Engine, { detail: string; until: number }>();
  #config: Config;
  #keys: ApiKeys;
  #chatgpt: ChatGPT;
  #account: string;
  constructor(config: Config, keys: ApiKeys, chatgpt: ChatGPT, account: string) { this.#config = config; this.#keys = keys; this.#chatgpt = chatgpt; this.#account = account; }

  async #fetch(engine: Engine, path: string, init: RequestInit, credential?: { token: string } | null) {
    const key = credential ? null : await this.#keys.get(engine);
    return fetch(this.#config.runners[engine] + path, {
      ...init, headers: {
        authorization: `Bearer ${this.#config.runnerToken}`, "x-torii-account": this.#account,
        ...(credential ? { "x-torii-key": credential.token, "x-torii-plan": "chatgpt" } : key ? { "x-torii-key": key } : {}),
      },
    });
  }

  /** An API key comes first, then the plan. Without them, Codex uses its own sign-in, if there is one. */
  async #plan(engine: Engine) { return engine === "codex" && !(await this.#keys.get(engine)) ? this.#chatgpt : null; }

  async status(engine: Engine): Promise<EngineStatus> {
    try {
      // Only to know if there is one: the token goes with the reviews.
      const plan = await (await this.#plan(engine))?.account();
      const response = await this.#fetch(engine, `/status/${engine}`, { signal: AbortSignal.timeout(15_000) }, plan && { token: "-" });
      if (!response.ok) return { ready: false, detail: `Runner answered ${response.status}` };
      return (await response.json()) as EngineStatus;
    } catch { return { ready: false, detail: "Runner unreachable" }; }
  }

  /** What the AI said when it ran out of usage, while that is recent. */
  limited(engine: Engine): string | null {
    const limit = this.#limits.get(engine);
    return limit && limit.until > Date.now() ? limit.detail : null;
  }
  /** For when the account changes. */
  forgetLimit(engine: Engine) { this.#limits.delete(engine); }

  async codexLogout() {
    const response = await this.#fetch("codex", "/logout/codex", { method: "POST", signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (!response?.ok) throw new Refused("A runner is unreachable. Try again.");
  }

  /** Deletes the folders of this user, and stops what was running for them. */
  async forget() {
    for (const engine of ENGINES) {
      const response = await this.#fetch(engine, "/forget", { method: "POST", signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (!response?.ok) throw new Refused("A runner is unreachable. Try again.");
    }
  }

  async run(job: Job, log: (kind: LogLine["kind"], text: string) => void, signal: AbortSignal): Promise<{ output: any; usage: Usage }> {
    const plan = await (await this.#plan(job.engine))?.credential();
    // Codex's own default may not be in the plan.
    const body = JSON.stringify({ ...job, model: job.model ?? plan?.model ?? undefined });
    const response = await this.#fetch(job.engine, "/run", { method: "POST", body, signal }, plan);
    if (!response.ok || !response.body) throw new Error(`The ${job.engine} runner answered ${response.status}: ${await response.text()}`);
    let pending = "";
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as RunnerEvent;
        if (event.type === "log") log(event.kind, event.text);
        else if (event.type === "error") {
          if (!event.limited) throw new Error(event.message);
          this.#limits.set(job.engine, { detail: event.message, until: Date.now() + LIMIT_MS });
          throw new LimitReached(event.message);
        } else if (event.type === "result") {
          this.#limits.delete(job.engine);
          return event;
        }
      }
    }
    throw new Error(`The ${job.engine} runner stopped before finishing.`);
  }
}
