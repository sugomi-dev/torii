import type { ClaudeKey } from "./claude-key.ts";
import type { Config } from "./config.ts";
import type { Engine, LogLine, RunnerEvent, Usage } from "@torii/shared";

/** The request makes no sense in the current state. The message is for the user. */
export class Refused extends Error {}

export interface Job { engine: Engine; runId: string; prompt: string; schema: unknown; model?: string }
export interface EngineStatus { ready: boolean; detail: string }

export class Runners {
  #config: Config;
  #claudeKey: ClaudeKey;
  constructor(config: Config, claudeKey: ClaudeKey) { this.#config = config; this.#claudeKey = claudeKey; }

  async #fetch(engine: Engine, path: string, init: RequestInit) {
    const key = engine === "claude" ? await this.#claudeKey.get() : null;
    return fetch(this.#config.runners[engine] + path, { ...init, headers: { authorization: `Bearer ${this.#config.runnerToken}`, ...(key ? { "x-claude-key": key } : {}) } });
  }

  async status(engine: Engine): Promise<EngineStatus> {
    try {
      const response = await this.#fetch(engine, `/status/${engine}`, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return { ready: false, detail: `Runner answered ${response.status}` };
      return (await response.json()) as EngineStatus;
    } catch { return { ready: false, detail: "Runner unreachable" }; }
  }

  async #codex(path: string, body?: unknown): Promise<any> {
    const response = await this.#fetch("codex", path, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!response) throw new Refused("The Codex runner is unreachable.");
    const answer = (await response.json()) as { error?: string };
    if (answer.error) throw new Refused(answer.error);
    return answer;
  }
  startCodexLogin(): Promise<{ url: string }> { return this.#codex("/login/codex"); }
  async finishCodexLogin(address: string) { await this.#codex("/login/codex/finish", { address }); }
  async codexLogout() { await this.#codex("/logout/codex"); }

  async run(job: Job, log: (kind: LogLine["kind"], text: string) => void, signal: AbortSignal): Promise<{ output: any; usage: Usage }> {
    const response = await this.#fetch(job.engine, "/run", { method: "POST", body: JSON.stringify(job), signal });
    if (!response.ok || !response.body) throw new Error(`The ${job.engine} runner answered ${response.status}: ${await response.text()}`);
    let pending = "";
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as RunnerEvent;
        if (event.type === "log") log(event.kind, event.text);
        else if (event.type === "error") throw new Error(event.message);
        else if (event.type === "result") return event;
      }
    }
    throw new Error(`The ${job.engine} runner stopped before finishing.`);
  }
}
