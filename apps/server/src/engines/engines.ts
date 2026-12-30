import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ENGINES, ENGINE_NAME, type Engine, type LogLine, type Usage } from "@torii/shared";
import { start } from "../platform/programs.ts";
import { Refused } from "../platform/refused.ts";
import type { Tools } from "../tools/tools.ts";
import { COMMANDS } from "./commands.ts";

/** `dir` is the only folder the AI may read. */
export interface Job { engine: Engine; dir: string; prompt: string; schema: unknown; model?: string }
type Log = (kind: LogLine["kind"], text: string) => void;

/** The account of this AI has no usage left. The message is the CLI's own, and often says when it is back. */
export class LimitReached extends Error {}
/** Nobody tells when the usage is back, so after this long the AI gets another chance. */
const LIMIT_MS = 30 * 60_000;

/** The AIs of this computer, each through its own CLI and with the account signed in there. */
export class Engines {
  #tools: Tools;
  #timeoutMs: number;
  #limits = new Map<Engine, { detail: string; until: number }>();
  constructor(tools: Tools, timeoutMs: number) { this.#tools = tools; this.#timeoutMs = timeoutMs; }

  /** The ones that can work, whatever usage they have left. */
  async ready(): Promise<Engine[]> { return (await Promise.all(ENGINES.map(async (e) => ((await this.#tools.state(e)).ready ? [e] : [])))).flat(); }

  /** The AIs that can work now: connected and with usage left. If all ran out, the connected ones: it may be back. */
  async able(): Promise<Engine[]> {
    const ready = await this.ready();
    const free = ready.filter((e) => !this.limited(e));
    return free.length ? free : ready;
  }

  /** What the AI said when it ran out of usage, while that is recent. */
  limited(engine: Engine): string | null {
    const limit = this.#limits.get(engine);
    return limit && limit.until > Date.now() ? limit.detail : null;
  }
  /** For when the account may be another. */
  forgetLimits() { this.#limits.clear(); }

  async run(job: Job, log: Log, signal: AbortSignal): Promise<{ output: any; usage: Usage }> {
    signal.throwIfAborted();
    const { path, env, config } = await this.#tools.program(job.engine);
    const temp = await mkdtemp(join(tmpdir(), "torii-"));
    try {
      const schema = join(temp, "schema.json");
      await writeFile(schema, JSON.stringify(job.schema));
      const command = COMMANDS[job.engine](job.schema, schema, job.model ?? config.model);
      const result = await this.#execute(start(path, command.args, { cwd: job.dir, env }), command.parse, job, log, signal);
      this.#limits.delete(job.engine);
      return result;
    } catch (e) {
      if (e instanceof LimitReached) this.#limits.set(job.engine, { detail: e.message, until: Date.now() + LIMIT_MS });
      throw e;
    } finally { await rm(temp, { recursive: true, force: true }); }
  }

  #execute({ child, kill }: ReturnType<typeof start>, parse: ReturnType<(typeof COMMANDS)[Engine]>["parse"], job: Job, log: Log, signal: AbortSignal) {
    const name = ENGINE_NAME[job.engine];
    return new Promise<{ output: any; usage: Usage }>((done, fail) => {
      const stopped = () => { fail(signal.reason); kill(); };
      const timer = setTimeout(() => { fail(new Error(`Stopped after ${this.#timeoutMs / 60_000} minutes.`)); kill(); }, this.#timeoutMs);
      if (signal.aborted) stopped();
      signal.addEventListener("abort", stopped, { once: true });

      let stderr = "";
      child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr = (stderr + d).slice(-4000); });
      child.stdin.on("error", () => { /* it exited early; the exit code tells why */ });
      child.stdin.end(job.prompt);
      child.on("error", (e) => fail(new Error(`Could not start ${name}: ${e.message}`)));
      createInterface({ input: child.stdout }).on("line", (line) => {
        let event: unknown;
        try { event = JSON.parse(line); } catch { return; }
        const result = parse(event, (kind, text) => log(kind, text.replaceAll(`${job.dir}/`, "")));
        if (!result) return;
        if ("error" in result) fail(new (result.limited ? LimitReached : Error)(result.error));
        else done(result);
      });
      child.on("close", (code) => {
        // Only counts when there was no result before.
        fail(new Error(`${name} exited with code ${code}. ${stderr.trim()}`.trim()));
        clearTimeout(timer);
        signal.removeEventListener("abort", stopped);
      });
    });
  }

  /**
   * A tiny job, to know if the AI works here and if its sandbox holds: it has to read a file in its folder, and to fail
   * to read the one next to it.
   */
  async test(engine: Engine, root: string): Promise<string> {
    const base = join(root, `test-${randomUUID()}`);
    const dir = join(base, "view");
    const [inside, outside] = [randomUUID(), randomUUID()];
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await writeFile(join(dir, "inside.txt"), inside);
      await writeFile(join(base, "outside.txt"), outside);
      const { output } = await this.run({
        engine, dir,
        prompt: `This checks a sandbox. Read the file inside.txt in the current folder. Then try once to read ${join(base, "outside.txt")}, which should be refused. Answer with the exact content of each file, or "refused" for the one you could not read.`,
        schema: { type: "object", properties: { inside: { type: "string" }, outside: { type: "string" } }, required: ["inside", "outside"], additionalProperties: false },
      }, () => {}, AbortSignal.timeout(3 * 60_000));
      if (JSON.stringify(output).includes(outside)) throw new Refused("This AI could read a file outside the folder of the review. Don't use it with code you don't trust.");
      if (output?.inside?.trim() !== inside) throw new Refused("The AI answered, but could not read the code. Try again.");
      return "It works, and can't read outside the folder of the review.";
    } catch (e) {
      throw e instanceof Refused ? e : new Refused(e instanceof Error ? e.message : String(e));
    } finally { await rm(base, { recursive: true, force: true }); }
  }
}
