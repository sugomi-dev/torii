import { existsSync, readFileSync, readdirSync, statfsSync } from "node:fs";
import { homedir, release, userInfo } from "node:os";
import { join } from "node:path";
import { ENGINE_NAME, TOOLS, type ToolName } from "@torii/shared";
import { Account } from "../github/account.ts";
import type { Config } from "../platform/config.ts";
import { readDatabase } from "../platform/database.ts";
import { announced, linkOf } from "../platform/running.ts";
import { inWsl, isActive, missingIn, service, terminalOnly } from "../platform/service.ts";
import { type Repositories, repositoriesOf } from "../repositories.ts";
import { isNewer } from "../platform/update.ts";
import { Tools } from "../tools/tools.ts";
import { type Check, redact, reportOf } from "./report.ts";

const messageOf = (e: unknown) => (e instanceof Error ? `${e.message}${e.cause instanceof Error ? ` (${e.cause.message})` : ""}` : String(e));
/** No check may stop the others: something here is broken already. */
const attempt = async (name: string, work: () => Promise<Check[]>): Promise<Check[]> => { try { return await work(); } catch (e) { return [{ level: "fail", name, detail: messageOf(e) }]; } };

const SIGN_IN: Record<ToolName, string> = { git: "", gh: "gh auth login", claude: "claude auth login", codex: "codex login" };
const LOG_LINES = 40;

async function system(version: string): Promise<Check[]> {
  const newest = await fetch("https://registry.npmjs.org/@sugomi-js%2ftorii/latest", { signal: AbortSignal.timeout(8000) }).then(async (r) => ((await r.json()) as { version: string }).version, () => null);
  return [
    newest && isNewer(newest, version) ? { level: "warn", name: "Torii", detail: `${version}, and the newest is ${newest}`, fix: "torii update" } : { level: "ok", name: "Torii", detail: `${version}${newest ? "" : " (npm did not answer, so there may be a newer one)"}` },
    { level: "ok", name: "Node.js", detail: process.version },
    { level: "info", name: "System", detail: `${process.platform} ${process.arch} ${release()}${inWsl() ? ", in WSL" : ""}` },
  ];
}

async function data(config: Config, kept: Repositories | null, problem: string | null): Promise<Check[]> {
  const { bavail, bsize } = statfsSync(config.dataDir);
  const gb = (bavail * bsize) / 1e9;
  const folders = existsSync(config.workspacesDir) ? readdirSync(config.workspacesDir).length : 0;
  return [
    { level: "info", name: "Folder", detail: `${config.dataDir}, with the code of ${folders} reviews and discussions` },
    gb < 2 ? { level: "warn", name: "Free space", detail: `${gb.toFixed(1)} GB`, fix: "Each review downloads the repository. Free some space." } : { level: "ok", name: "Free space", detail: `${Math.round(gb)} GB` },
    problem ? { level: "fail", name: "Database", detail: problem, fix: "Don't delete it yet: send this report first." } : { level: "ok", name: "Database", detail: kept ? "Whole" : "None yet. Torii makes it when it starts." },
  ];
}

async function engine(config: Config, version: string): Promise<Check[]> {
  const running = announced(config);
  const answers = running && (await linkOf(config, running)) !== null;
  const system = service();
  const active = isActive(system);
  const checks: Check[] = [
    !running ? { level: active ? "fail" : "info", name: "Running", detail: "No", fix: active ? "torii --activate" : undefined }
      : !answers ? { level: "fail", name: "Running", detail: `Process ${running.pid} exists, but doesn't answer on port ${running.port}`, fix: active ? "torii --activate" : `Stop it (kill ${running.pid}), and run torii again.` }
      : { level: "ok", name: "Running", detail: `Version ${running.version ?? "older than this one"} on port ${running.port}, ${running.background ? "in the background" : "in a terminal"}` },
  ];
  if (running?.version && running.version !== version) checks.push({ level: "warn", name: "Version", detail: `${running.version} is running, and ${version} is installed`, fix: running.background ? "torii" : "Close it, and run torii again." });
  if (!running) {
    const taken = await fetch(`http://127.0.0.1:${config.port}/`, { signal: AbortSignal.timeout(2000) }).then(() => true, (e) => (e as { cause?: { code?: string } }).cause?.code !== "ECONNREFUSED");
    if (taken) checks.push({ level: "fail", name: "Port", detail: `${config.port} is being used by another program`, fix: "TORII_PORT=4118 torii, and the same with --activate" });
  }
  if (!active) return [...checks, { level: "info", name: "Background", detail: "Off. torii --activate turns it on." }];
  const missing = missingIn(system);
  return [...checks, missing.length ? { level: "fail", name: "Background", detail: `It starts with something that is gone: ${missing.join(", ")}`, fix: "torii --activate" }
    : { level: "ok", name: "Background", detail: `On. ${await system.status()}` }];
}

async function programs(tools: Tools): Promise<Check[]> {
  const found = await tools.all();
  const checks = TOOLS.map((name): Check => {
    const { path, version, ready, config } = found[name];
    const needed = name === "git" || name === "gh";
    if (!path) return { level: needed ? "fail" : "info", name, detail: config.path ? `Nothing at ${config.path}, the path in Settings` : "Not found", fix: needed ? "Install it, or tell where it is in Settings." : undefined };
    if (!ready) return { level: needed ? "fail" : "warn", name, detail: `${version ?? "Unknown version"} at ${path}, not signed in`, fix: SIGN_IN[name] };
    return { level: "ok", name, detail: `${version ?? "Unknown version"} at ${path}${config.model ? `, model ${config.model}` : ""}` };
  });
  if (!found.claude.ready && !found.codex.ready) checks.push({ level: "fail", name: "AIs", detail: "None can review", fix: `Sign in to ${ENGINE_NAME.claude} or ${ENGINE_NAME.codex}. One is enough.` });
  const lost = isActive(service()) ? terminalOnly() : [];
  if (lost.length) checks.push({ level: "warn", name: "Variables", detail: `${lost.join(", ")} exist only in this terminal, so the background doesn't have them`, fix: "Sign in with the program itself." });
  return checks;
}

async function github(config: Config, tools: Tools): Promise<Check[]> {
  const account = await new Account(tools, config.github.apiUrl).get();
  if (!account) return [{ level: "fail", name: "Access", detail: "gh has no sign-in", fix: SIGN_IN.gh }];
  await account.github.me();
  const { complete } = await account.github.reviewRequests(false);
  return [{ level: complete ? "ok" : "warn", name: "Access", detail: complete ? "It answers, and lists the review requests" : "It answers, but gave up listing the review requests" }];
}

/** The last steps that failed, without saying of which pull request. */
async function failures(kept: Repositories): Promise<Check[]> {
  const found: Check[] = [];
  for (const run of (await kept.runs.list()).slice(0, 30)) {
    for (const { nodeId, status, error, finishedAt } of await kept.runs.nodes(run.id)) {
      const node = run.flow.nodes.find((n) => n.id === nodeId);
      if (status === "failed" && node) found.push({ level: "warn", name: `${new Date(finishedAt ?? run.createdAt).toISOString()} ${node.type}${node.engine ? ` with ${node.engine}` : ""}`, detail: (error ?? "No reason was kept").slice(0, 600) });
    }
  }
  return found.length ? found.slice(0, 8) : [{ level: "ok", name: "Failed steps", detail: "None in the last reviews" }];
}

/** Looks at everything Torii depends on, and changes nothing. `healthy` is false when something keeps it from working. */
export async function examine(config: Config, version: string): Promise<{ report: string; healthy: boolean }> {
  let kept: Repositories | null = null;
  let problem: string | null = null;
  let close = () => {};
  const file = join(config.dataDir, "torii.db");
  if (existsSync(file)) {
    try {
      const database = readDatabase(file);
      close = database.close;
      kept = repositoriesOf(database.db);
      problem = database.problem;
    } catch (e) { problem = messageOf(e); }
  }
  // Without a database that can be read, the programs are looked for as if nothing was chosen in Settings.
  const none = { get: async () => null, set: async () => {}, remove: async () => {} };
  const settings = kept?.settings;
  const tools = new Tools(settings ? { ...none, get: (key) => settings.get(key).catch(() => null) } : none, () => {});
  try {
    const [forSystem, forData, forEngine, forPrograms, forGitHub, forFailures, state] = await Promise.all([
      attempt("System", () => system(version)), attempt("Data", () => data(config, kept, problem)), attempt("Running", () => engine(config, version)),
      attempt("Programs", () => programs(tools)), attempt("Access", () => github(config, tools)),
      kept ? attempt("Reviews", () => failures(kept!)) : [], tools.all().catch(() => null),
    ]);
    const sections = [
      { title: "This computer", checks: forSystem }, { title: "Data", checks: forData }, { title: "Engine", checks: forEngine },
      { title: "Programs", checks: forPrograms }, { title: "GitHub", checks: forGitHub }, { title: "Last reviews", checks: forFailures },
    ].filter((s) => s.checks.length);
    const log = existsSync(config.logFile) ? readFileSync(config.logFile, "utf8").trimEnd().split("\n").slice(-LOG_LINES).map((l) => l.slice(0, 500)) : [];
    const pulls = kept ? [...(await kept.runs.list().catch(() => [])).map((r) => r.pull), ...(await kept.pulls.all().catch(() => []))] : [];
    const names = {
      repos: [...new Set([...pulls.map((p) => p.repo), ...((await kept?.knowledge.repos().catch(() => [])) ?? []).map((r) => r.repo)])],
      accounts: [...new Set([userInfo().username, ...pulls.map((p) => p.author), ...(state ? TOOLS.flatMap((n) => [state[n].account ?? "", ...state[n].accounts]) : [])])],
    };
    return { report: redact(reportOf(sections, log), homedir(), names), healthy: !sections.some((s) => s.checks.some((c) => c.level === "fail")) };
  } finally { close(); }
}
