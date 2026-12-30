import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";

/** Where programs usually are. Torii opened from a menu, and not from a terminal, gets a PATH without some of these. */
const USUAL = [join(homedir(), ".local/bin"), "/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin"];
/** Never a relative one, such as ".": the AIs start in a folder with the code of strangers, and a program there would run. */
const folders = () => [...new Set([...(process.env.PATH ?? "").split(delimiter).filter(isAbsolute), ...USUAL])];

export const expand = (path: string) => (path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path);

async function runs(path: string) {
  try { await access(path, constants.X_OK); return (await stat(path)).isFile(); } catch { return false; }
}

/** The full path of a program, or null when it is not on this computer. `chosen` is a path the user typed, and nothing else is tried then. */
export async function find(name: string, chosen?: string): Promise<string | null> {
  if (chosen && !isAbsolute(expand(chosen))) return null;
  for (const path of chosen ? [expand(chosen)] : folders().map((f) => join(f, name))) if (await runs(path)) return path;
  return null;
}

/**
 * The environment of a program: only what it needs to work, and the variables in `more`. Torii may have been started
 * from a terminal full of secrets, and the AIs read code from strangers.
 */
export function environment(program: string, more: string[] = []): NodeJS.ProcessEnv {
  const names = ["HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS", ...more];
  return {
    ...Object.fromEntries(names.flatMap((n) => (process.env[n] ? [[n, process.env[n]]] : []))),
    // Some of them are scripts, which look for Node by name.
    PATH: [dirname(program), ...folders(), dirname(process.execPath)].join(delimiter),
  };
}

/** Runs a program to the end. Never fails: what went wrong is in the answer. */
export function ask(program: string, args: string[], env: NodeJS.ProcessEnv): Promise<{ ok: boolean; out: string }> {
  return new Promise((done) => {
    execFile(program, args, { env, timeout: 15_000, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => done({ ok: !error, out: `${stdout}${error ? stderr : ""}`.trim() })).stdin?.end();
  });
}

/** Starts a program that takes a while. `kill` also stops what it started. */
export function start(program: string, args: string[], { cwd, env }: { cwd: string; env: NodeJS.ProcessEnv }) {
  const child = spawn(program, args, { cwd, env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  const kill = () => { try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ } };
  return { child, kill };
}

/** Starts a program that goes on without Torii. False when it can't start. */
export function launch(program: string, args: string[]): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(program, args, { detached: true, stdio: "ignore" });
    child.once("error", () => done(false));
    child.once("spawn", () => { child.unref(); done(true); });
  });
}

/** Runs a program of the user's in their terminal, where they see what it says. True when it went well. */
export function show(program: string, args: string[]): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(program, args, { stdio: "inherit" });
    child.once("error", () => done(false));
    child.once("close", (code) => done(code === 0));
  });
}
