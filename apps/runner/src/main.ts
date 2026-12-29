// The only process with access to the AI accounts. It has no GitHub token, and answers only the server.
import { execFile, spawn } from "node:child_process";
import { chmodSync, readFileSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { sameSecret } from "@torii/shared/same-secret";
import { ENGINES, type Engine, type RunnerEvent } from "@torii/shared";
import { type Account, configOf, forget, homeOf, isAccount, jobFolder, prepare, separate, setUp, userOf } from "./accounts.ts";
import { COMMANDS, RELAY_PASSWORD, STATUS } from "./engines.ts";
import { CHATGPT, GEMINI, relay } from "./relay.ts";

// In Docker it comes in a file: other processes of this user can read a process's environment through
// /proc, and that includes the commands Codex runs in its sandbox.
const file = process.env.RUNNER_TOKEN_FILE;
const token = file ? readFileSync(file, "utf8").trim() : process.env.RUNNER_TOKEN;
if (!token) throw new Error("Missing environment variable RUNNER_TOKEN.");
// With it, what runs for one account could ask for a job in the name of another. Docker lets everyone read it.
if (file && separate && statSync(file).mode & 0o077) chmodSync(file, 0o400);
const root = resolve(process.env.WORKSPACES_DIR ?? join(import.meta.dirname, "../../../data/workspaces"));
const enabled = (process.env.RUNNER_ENGINES ?? ENGINES.join(",")).split(",") as Engine[];
const timeoutMs = Number(process.env.REVIEW_TIMEOUT_MINUTES ?? 20) * 60_000;

// The CLIs get what they need and nothing else: not RUNNER_TOKEN, for one.
const PASS = ["PATH", "LANG", "HTTPS_PROXY", "NO_PROXY"];
/** Credentials given to the container. They are of who runs this Torii, so nobody else may use them. */
const OWNER_ONLY = ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"];

/** Who asked, and with which key, if there is one in the panel. The key comes with each request and is not kept. */
interface Caller { account: Account; key: string | null; /** The key is of a ChatGPT plan. */ plan: boolean }
function callerOf(req: IncomingMessage): Caller | null {
  const account = req.headers["x-torii-account"];
  const key = req.headers["x-torii-key"];
  return isAccount(account) ? { account, key: typeof key === "string" ? key : null, plan: req.headers["x-torii-plan"] === "chatgpt" } : null;
}

/** How a CLI runs for someone: as their Linux user, in their folder. */
function as({ account, key }: Caller, engine: Engine) {
  const names = account === "owner" && engine === "claude" ? [...PASS, ...OWNER_ONLY] : PASS;
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(names.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))),
    HOME: homeOf(account), CLAUDE_CONFIG_DIR: configOf(account, "claude"), CODEX_HOME: configOf(account, "codex"),
    // The others take their key another way, in `ready`.
    ...(key && engine === "claude" ? { ANTHROPIC_API_KEY: key } : {}),
  };
  return { env, ...userOf(account) };
}

async function status(engine: Engine, caller: Caller): Promise<{ ready: boolean; detail: string }> {
  // It was checked when it was saved.
  if (engine !== "claude" && caller.key) return { ready: true, detail: caller.plan ? "Signed in" : "Using an API key" };
  if (engine === "gemini") return { ready: false, detail: "Not signed in" };
  await prepare(caller.account, engine);
  return new Promise((done) => {
    execFile(engine, STATUS[engine], { ...as(caller, engine), cwd: homeOf(caller.account), timeout: 12_000 }, (error) => {
      if (!error) done({ ready: true, detail: "Signed in" });
      else done({ ready: false, detail: (error as NodeJS.ErrnoException).code === "ENOENT" ? "Not installed" : "Not signed in" });
    });
  });
}

/** For who signed in to Codex itself, which was the way before Torii was an app in ChatGPT. */
async function codexLogout(caller: Caller) {
  await promisify(execFile)("codex", ["logout"], { ...as(caller, "codex"), timeout: 12_000 });
}

async function readBody(req: IncomingMessage): Promise<any> {
  let raw = "";
  for await (const chunk of req.setEncoding("utf8")) raw += chunk;
  return JSON.parse(raw);
}

function signInWithKey(user: ReturnType<typeof as>, key: string): Promise<void> {
  return new Promise((done, fail) => {
    const child = execFile("codex", ["login", "--with-api-key"], { ...user, timeout: 12_000 }, (error) => (error ? fail(new Error("Codex did not take the API key.")) : done()));
    child.stdin!.on("error", () => { /* the exit code tells why */ });
    child.stdin!.end(key);
  });
}

const SCHEMA = "schema.json";
/** How to run the CLI for one job. `failed` is for what only shows on the way to the AI. */
async function ready(caller: Caller, engine: Engine, temp: string, failed: (failure: { message: string; limited: boolean }) => void) {
  const user = as(caller, engine);
  user.env.TMPDIR = temp;
  const direct = { user, relay: null };
  if (engine === "claude") return direct;
  if (engine === "codex") {
    if (!caller.key) return direct;
    // Of this job only, so nothing is left behind and an account signed in to Codex keeps that.
    user.env.CODEX_HOME = temp;
    if (caller.plan) {
      const through = await relay(CHATGPT, caller.key, failed);
      user.env[RELAY_PASSWORD] = through.password;
      return { user, relay: through };
    }
    // In a file, because commands in Codex's sandbox can't read its folder, but could find a variable.
    await signInWithKey(user, caller.key);
    return direct;
  }
  if (!caller.key) throw new Error("Gemini needs an API key.");
  const through = await relay(GEMINI, caller.key, failed);
  // It keeps the conversation in its home, so that is the folder of this job.
  Object.assign(user.env, { GEMINI_API_KEY: through.password, GOOGLE_GEMINI_BASE_URL: through.url, HOME: temp, AGY_CLI_DISABLE_AUTO_UPDATE: "1", ANTIGRAVITY_DISABLE_TELEMETRY: "1" });
  return { user, relay: through };
}

/** What is running for each account. */
const running = new Map<Account, Set<() => void>>();

async function run(caller: Caller, req: IncomingMessage, res: ServerResponse) {
  const job = await readBody(req);
  if (!enabled.includes(job.engine) || !/^[0-9a-f-]{36}$/.test(job.runId) || typeof job.prompt !== "string") {
    res.writeHead(400).end("Invalid job");
    return;
  }
  const engine = job.engine as Engine;
  // A plan is for whoever pays it, on a machine only they control. Everyone else brings an API key.
  if (caller.plan && caller.account !== "owner") { res.writeHead(403).end("Only the owner"); return; }
  const temp = await prepare(caller.account, engine).then(() => jobFolder(caller.account, SCHEMA, JSON.stringify(job.schema)));
  // It may hold a key, and what the CLI started can still be writing in it.
  const clean = () => void rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((e) => console.error("Could not remove the folder of a job:", e));
  let fail = (_failure: { message: string; limited: boolean }) => {};
  let setup: Awaited<ReturnType<typeof ready>>;
  try { setup = await ready(caller, engine, temp, (failure) => fail(failure)); } catch (e) { clean(); throw e; }
  const { user, relay: through } = setup;
  // The server gave up meanwhile.
  if (res.destroyed) { through?.close(); clean(); return; }

  res.writeHead(200, { "content-type": "application/x-ndjson" });
  const send = (event: RunnerEvent) => { if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`); };
  // Keeps the connection alive while the model thinks.
  const ping = setInterval(() => send({ type: "ping" }), 15_000);
  const command = COMMANDS[engine](job.schema, join(temp, SCHEMA), job.model, through?.url);
  const cwd = join(root, job.runId, "view");
  const child = spawn(command.bin, command.args, { cwd, ...user, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  // The CLIs start their own children, so stop the whole group.
  const kill = () => { try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ } };
  const mine = running.get(caller.account) ?? new Set();
  running.set(caller.account, mine.add(kill));
  let settled = false;
  const finish = (event: RunnerEvent) => { if (!settled) { settled = true; send(event); } };
  const timer = setTimeout(() => { finish({ type: "error", message: `Stopped after ${timeoutMs / 60_000} minutes.` }); kill(); }, timeoutMs);
  res.on("close", kill);
  fail = (failure) => { finish({ type: "error", ...failure }); kill(); };

  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr = (stderr + d).slice(-4000); });
  child.stdin.on("error", () => { /* it exited early; the exit code tells why */ });
  child.stdin.end(command.input?.(job.prompt) ?? job.prompt);
  child.on("error", (e) => finish({ type: "error", message: `Could not start ${command.bin}: ${e.message}` }));
  createInterface({ input: child.stdout }).on("line", (line) => {
    let event: unknown;
    try { event = JSON.parse(line); } catch { return; }
    const result = command.parse(event, (kind, text) => send({ type: "log", kind, text: text.replaceAll(`${cwd}/`, "") }));
    if (result) finish("error" in result ? { type: "error", message: result.error, limited: result.limited } : { type: "result", ...result });
  });
  child.on("close", (code) => {
    finish({ type: "error", message: `${command.bin} exited with code ${code}. ${stderr.trim()}`.trim() });
    mine.delete(kill);
    clearTimeout(timer);
    clearInterval(ping);
    res.end();
    through?.close();
    clean();
  });
}

await setUp(enabled);
const port = Number(process.env.RUNNER_PORT ?? 4000);
const server = createServer(async (req, res) => {
  if (!sameSecret(req.headers.authorization ?? "", `Bearer ${token}`)) { res.writeHead(401).end(); return; }
  const caller = callerOf(req);
  if (!caller) { res.writeHead(400).end("No account"); return; }
  const engine = /^\/status\/(\w+)$/.exec(req.url ?? "")?.[1] as Engine | undefined;
  try {
    if (req.method === "POST" && req.url === "/run") await run(caller, req, res);
    else if (req.method === "POST" && req.url === "/forget") {
      for (const kill of running.get(caller.account) ?? []) kill();
      await forget(caller.account);
      res.end();
    }
    else if (req.method === "POST" && req.url === "/logout/codex" && enabled.includes("codex")) {
      if (caller.account !== "owner") { res.writeHead(403).end("Only the owner"); return; }
      await codexLogout(caller);
      res.end();
    } else if (engine && enabled.includes(engine)) res.setHeader("content-type", "application/json").end(JSON.stringify(await status(engine, caller)));
    else res.writeHead(404).end();
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(port, process.env.RUNNER_HOST ?? "127.0.0.1", () => console.log(`Runner for ${enabled.join(" and ")} on port ${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { server.closeAllConnections(); setTimeout(() => process.exit(0), 200); });
