import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { ask, environment, find } from "./programs.ts";
import { Refused } from "./refused.ts";

/** What the system starts: this Node, with this Torii. */
export interface Command { node: string; script: string; env: Record<string, string>; log: string }

export interface Service {
  /** The file that tells the system about Torii. */
  file: string;
  /** Registers it, and starts it again if it was already running. Says when the system will start it. */
  install(command: Command): Promise<string>;
  restart(): Promise<void>;
  uninstall(): Promise<void>;
  /** In the words of the system. */
  status(): Promise<string>;
}

/** Without the variables that are secrets: this is written in a file. */
const KEEP = ["PATH", "LANG", "LC_ALL", "TORII_PORT", "TORII_DATA_DIR", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "GH_CONFIG_DIR", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS"];
/** Sign-ins that only exist in the terminal, so the background won't have them. */
export const terminalOnly = () => ["GH_TOKEN", "GITHUB_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"].filter((n) => process.env[n]);

export function commandOf(log: string): Command {
  const script = process.argv[1]!;
  if (script.includes("/_npx/")) throw new Refused("Install Torii first, because npx only keeps it for a while: npm install -g @sugomi-js/torii");
  // Version managers have a folder that follows the updates of Node. The one of this exact version goes away with it.
  const real = realpathSync(process.execPath);
  const node = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute).map((f) => join(f, "node"))
    .find((path) => { try { return realpathSync(path) === real; } catch { return false; } }) ?? process.execPath;
  return { node, script, log, env: Object.fromEntries(KEEP.flatMap((n) => (process.env[n] ? [[n, process.env[n]]] : []))) };
}

/** In a unit file, `%` and, in a command, `$` have a meaning of their own. */
const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replaceAll("%", "%%")}"`;
export const unitOf = ({ node, script, env, log }: Command) => `[Unit]
Description=Torii, reviews of pull requests
StartLimitIntervalSec=0

[Service]
ExecStart=${[node, script].map((p) => quoted(p).replaceAll("$", "$$$$")).join(" ")} --background
${Object.entries(env).map(([name, value]) => `Environment=${quoted(`${name}=${value}`)}`).join("\n")}
StandardOutput=append:${log.replaceAll("%", "%%")}
StandardError=inherit
Restart=always
RestartSec=10
TimeoutStopSec=10

[Install]
WantedBy=default.target
`;

const LABEL = "dev.sugomi.torii";
const xml = (text: string) => `<string>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</string>`;
export const plistOf = ({ node, script, env, log }: Command) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key>${xml(LABEL)}
  <key>ProgramArguments</key><array>${[node, script, "--background"].map(xml).join("")}</array>
  <key>EnvironmentVariables</key><dict>${Object.entries(env).map(([name, value]) => `<key>${name}</key>${xml(value)}`).join("")}</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key>${xml(log)}
  <key>StandardErrorPath</key>${xml(log)}
</dict></plist>
`;

export const inWsl = () => { try { return /microsoft/i.test(readFileSync("/proc/version", "utf8")); } catch { return false; } };
/** Only the user can read it: a proxy address can have a password. */
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); rmSync(file, { force: true }); writeFileSync(file, text, { mode: 0o600 }); };
export const isActive = ({ file }: Service) => existsSync(file);
/** The programs the service was told to use that are gone, such as a Node that was removed. */
export const missingIn = ({ file }: Service) => {
  const text = readFileSync(file, "utf8");
  const said = process.platform === "darwin" ? [...(/<array>(.*)<\/array>/.exec(text)?.[1] ?? "").matchAll(/<string>(.*?)<\/string>/g)].map((m) => m[1]!) : [...(/^ExecStart=(.*)$/m.exec(text)?.[1] ?? "").matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!.replace(/\\(.)/g, "$1").replaceAll("%%", "%").replaceAll("$$", "$"));
  return said.filter((path) => path.startsWith("/") && !existsSync(path));
};

class Systemd implements Service {
  file = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd/user/torii.service");

  async #run(name: string, args: string[]) {
    const path = await find(name);
    return path ? ask(path, args, environment(path)) : { ok: false, out: `${name} was not found.` };
  }
  async #ctl(...args: string[]) {
    const { ok, out } = await this.#run("systemctl", ["--user", ...args]);
    if (!ok) throw new Refused(`systemd refused: ${out}`);
  }
  async install(command: Command) {
    if (!(await this.#run("systemctl", ["--user", "show-environment"])).ok) {
      throw new Refused(inWsl() ? "This WSL doesn't have systemd on. Put these two lines in /etc/wsl.conf, run `wsl --shutdown` in Windows, and try again:\n\n  [boot]\n  systemd=true"
        : "Torii needs systemd to stay on in the background, and it doesn't answer here.");
    }
    write(this.file, unitOf(command));
    await this.#ctl("daemon-reload");
    await this.#ctl("enable", "torii.service");
    await this.#ctl("restart", "torii.service");
    // Without this, the services of a user only run while they are signed in.
    const user = userInfo().username;
    const lingers = async () => (await this.#run("loginctl", ["show-user", user, "--property=Linger", "--value"])).out === "yes";
    if (!(await lingers())) await this.#run("loginctl", ["enable-linger", user]);
    return inWsl() ? "whenever WSL starts" : (await lingers()) ? "with the computer" : "when you sign in";
  }
  restart() { return this.#ctl("restart", "torii.service"); }
  async uninstall() {
    await this.#ctl("disable", "--now", "torii.service");
    rmSync(this.file, { force: true });
    await this.#ctl("daemon-reload");
  }
  async status() { return (await this.#run("systemctl", ["--user", "show", "torii.service", "--property=ActiveState,SubState,UnitFileState,NRestarts,ExecMainStatus"])).out.replaceAll("\n", " "); }
}

class Launchd implements Service {
  file = join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`);
  #domain = `gui/${userInfo().uid}`;

  #run(...args: string[]) { return ask("/bin/launchctl", args, environment("/bin/launchctl")); }
  async install(command: Command) {
    await this.#run("bootout", `${this.#domain}/${LABEL}`);
    write(this.file, plistOf(command));
    // It takes a moment to let go of the one before.
    for (let i = 0; ; i++) {
      const { ok, out } = await this.#run("bootstrap", this.#domain, this.file);
      if (ok) return "when you sign in";
      if (i === 10) throw new Refused(`launchd refused: ${out}`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  async restart() {
    const { ok, out } = await this.#run("kickstart", "-k", `${this.#domain}/${LABEL}`);
    if (!ok) throw new Refused(`launchd refused: ${out}`);
  }
  async uninstall() {
    await this.#run("bootout", `${this.#domain}/${LABEL}`);
    rmSync(this.file, { force: true });
  }
  async status() { return (await this.#run("print", `${this.#domain}/${LABEL}`)).out.split("\n").map((l) => l.trim()).filter((l) => /^(state|runs|last exit code) =/.test(l)).join(", "); }
}

/** How this system keeps a program of the user running. */
export const service = (): Service => (process.platform === "darwin" ? new Launchd() : new Systemd());
