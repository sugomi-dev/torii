// The only process with access to the AI accounts. It has no GitHub token, and answers only the server.
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { connect, createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { promisify, stripVTControlCharacters } from "node:util";
import { sameSecret } from "@torii/shared/same-secret";
import { ENGINES, type Engine, type RunnerEvent } from "@torii/shared";
import { COMMANDS, STATUS } from "./engines.ts";

// In Docker it comes in a file: other processes of this user can read a process's environment through
// /proc, and that includes the commands Codex runs in its sandbox.
const file = process.env.RUNNER_TOKEN_FILE;
const token = file ? readFileSync(file, "utf8").trim() : process.env.RUNNER_TOKEN;
if (!token) throw new Error("Missing environment variable RUNNER_TOKEN.");
const root = resolve(process.env.WORKSPACES_DIR ?? join(import.meta.dirname, "../../../data/workspaces"));
const enabled = (process.env.RUNNER_ENGINES ?? ENGINES.join(",")).split(",") as Engine[];
const timeoutMs = Number(process.env.REVIEW_TIMEOUT_MINUTES ?? 20) * 60_000;

// The CLIs get what they need and nothing else: not RUNNER_TOKEN, for one.
const PASS = ["PATH", "HOME", "LANG", "TMPDIR", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "HTTPS_PROXY", "NO_PROXY"];
const env = Object.fromEntries(PASS.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))) as NodeJS.ProcessEnv;

/** With the key from the panel, if there is one. It comes with each request and is not kept. */
function envFor(engine: Engine, req: IncomingMessage): NodeJS.ProcessEnv {
  const key = req.headers["x-claude-key"];
  return engine === "claude" && typeof key === "string" ? { ...env, ANTHROPIC_API_KEY: key } : env;
}

function status(engine: Engine, env: NodeJS.ProcessEnv): Promise<{ ready: boolean; detail: string }> {
  return new Promise((done) => {
    execFile(engine, STATUS[engine], { env, timeout: 12_000 }, (error) => {
      if (!error) done({ ready: true, detail: "Signed in" });
      else done({ ready: false, detail: (error as NodeJS.ErrnoException).code === "ENOENT" ? "Not installed" : "Not signed in" });
    });
  });
}

let signingIn: ChildProcess | null = null;
/** The port where Codex waits for the browser during a sign-in. Only reachable from inside. */
let codexPort = "1455";

/** Starts Codex's own "Sign in with ChatGPT" and returns the page to open. Codex waits and saves the account. */
async function codexLogin(): Promise<{ url: string }> {
  if (signingIn) {
    const closed = once(signingIn, "close");
    signingIn.kill("SIGKILL");
    await closed;
  }
  const child = spawn("codex", ["login"], { env, stdio: ["ignore", "pipe", "pipe"], timeout: 15 * 60_000 });
  signingIn = child;
  child.on("close", () => { if (signingIn === child) signingIn = null; });
  return new Promise((done, fail) => {
    let text = "";
    const read = (chunk: string) => {
      text = (text + chunk).slice(-10_000);
      const url = /(https:\/\/auth\.openai\.com\/\S+)\s/.exec(stripVTControlCharacters(text))?.[1];
      if (!url) return;
      codexPort = new URL(new URL(url).searchParams.get("redirect_uri") ?? "http://127.0.0.1:1455").port;
      done({ url });
    };
    child.stdout.setEncoding("utf8").on("data", read);
    child.stderr.setEncoding("utf8").on("data", read);
    child.on("error", fail);
    child.on("close", () => fail(new Error(`Codex did not start the sign-in. ${stripVTControlCharacters(text).trim().slice(-500)}`)));
  });
}

async function codexLogout() {
  signingIn?.kill("SIGKILL");
  await promisify(execFile)("codex", ["logout"], { env, timeout: 12_000 });
}

/** Hands Codex the address the browser ended at, when that browser is on another machine. */
async function finishCodexLogin(address: string) {
  const given = new URL(address);
  if (given.pathname !== "/auth/callback") throw new Error("That is not the address of the last page.");
  if (!signingIn) throw new Error("This sign-in expired. Start again.");
  // Only the query is the user's. Codex ends after its own success page, so follow it there and nowhere else.
  const codex = `http://127.0.0.1:${codexPort}`;
  let url = new URL(`/auth/callback${given.search}`, codex);
  for (let i = 0; i < 4; i++) {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (response.status >= 400) throw new Error(`Codex refused it: ${(await response.text()).slice(0, 300)}`);
    const next = response.headers.get("location");
    if (!next) return;
    const target = new URL(next, url);
    if (target.port !== url.port || !["localhost", "127.0.0.1"].includes(target.hostname)) return;
    url = new URL(target.pathname + target.search, codex);
  }
}

// When Torii runs on the user's own computer, Docker publishes this and the browser comes back by itself.
if (process.env.CODEX_CALLBACK_PORT && enabled.includes("codex")) {
  createTcpServer((socket) => {
    const codex = connect(1455, "127.0.0.1");
    socket.on("error", () => codex.destroy());
    codex.on("error", () => socket.destroy());
    socket.pipe(codex).pipe(socket);
  }).listen(Number(process.env.CODEX_CALLBACK_PORT), "0.0.0.0");
}

async function readBody(req: IncomingMessage): Promise<any> {
  let raw = "";
  for await (const chunk of req.setEncoding("utf8")) raw += chunk;
  return JSON.parse(raw);
}

async function run(req: IncomingMessage, res: ServerResponse) {
  const job = await readBody(req);
  if (!enabled.includes(job.engine) || !/^[0-9a-f-]{36}$/.test(job.runId) || typeof job.prompt !== "string") {
    res.writeHead(400).end("Invalid job");
    return;
  }
  res.writeHead(200, { "content-type": "application/x-ndjson" });
  const send = (event: RunnerEvent) => { if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`); };
  // Keeps the connection alive while the model thinks.
  const ping = setInterval(() => send({ type: "ping" }), 15_000);

  const temp = await mkdtemp(join(tmpdir(), "torii-"));
  const schemaPath = join(temp, "schema.json");
  await writeFile(schemaPath, JSON.stringify(job.schema));
  const command = COMMANDS[job.engine as Engine](job.schema, schemaPath, job.model);
  const cwd = join(root, job.runId, "view");
  const child = spawn(command.bin, command.args, { cwd, env: envFor(job.engine, req), detached: true, stdio: ["pipe", "pipe", "pipe"] });
  // The CLIs start their own children, so stop the whole group.
  const kill = () => { try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ } };
  let settled = false;
  const finish = (event: RunnerEvent) => { if (!settled) { settled = true; send(event); } };
  const timer = setTimeout(() => { finish({ type: "error", message: `Stopped after ${timeoutMs / 60_000} minutes.` }); kill(); }, timeoutMs);
  res.on("close", kill);

  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr = (stderr + d).slice(-4000); });
  child.stdin.on("error", () => { /* it exited early; the exit code tells why */ });
  child.stdin.end(job.prompt);
  child.on("error", (e) => finish({ type: "error", message: `Could not start ${command.bin}: ${e.message}` }));
  createInterface({ input: child.stdout }).on("line", (line) => {
    let event: unknown;
    try { event = JSON.parse(line); } catch { return; }
    const result = command.parse(event, (kind, text) => send({ type: "log", kind, text: text.replaceAll(`${cwd}/`, "") }));
    if (result) finish("error" in result ? { type: "error", message: result.error, limited: result.limited } : { type: "result", ...result });
  });
  child.on("close", (code) => {
    finish({ type: "error", message: `${command.bin} exited with code ${code}. ${stderr.trim()}`.trim() });
    clearTimeout(timer);
    clearInterval(ping);
    res.end();
    void rm(temp, { recursive: true, force: true });
  });
}

const port = Number(process.env.RUNNER_PORT ?? 4000);
const server = createServer(async (req, res) => {
  if (!sameSecret(req.headers.authorization ?? "", `Bearer ${token}`)) { res.writeHead(401).end(); return; }
  const engine = /^\/status\/(\w+)$/.exec(req.url ?? "")?.[1] as Engine | undefined;
  try {
    if (req.method === "POST" && req.url === "/run") await run(req, res);
    else if (req.method === "POST" && /^\/(login|logout)\/codex/.test(req.url ?? "") && enabled.includes("codex")) {
      const work = req.url === "/login/codex/finish" ? readBody(req).then((b) => finishCodexLogin(b.address)).then(() => ({}))
        : req.url === "/logout/codex" ? codexLogout().then(() => ({})) : codexLogin();
      const answer = await work.catch((e: Error) => ({ error: e.message }));
      res.writeHead("error" in answer ? 502 : 200, { "content-type": "application/json" }).end(JSON.stringify(answer));
    } else if (engine && enabled.includes(engine)) res.setHeader("content-type", "application/json").end(JSON.stringify(await status(engine, envFor(engine, req))));
    else res.writeHead(404).end();
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(port, process.env.RUNNER_HOST ?? "127.0.0.1", () => console.log(`Runner for ${enabled.join(" and ")} on port ${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { server.closeAllConnections(); setTimeout(() => process.exit(0), 200); });
