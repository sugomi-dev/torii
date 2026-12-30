// The real command, with a fake systemd.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, beforeAll, test } from "vitest";
import { redact } from "../src/doctor/report.ts";
import { plistOf, unitOf } from "../src/platform/service.ts";

const home = mkdtempSync(join(tmpdir(), "torii-background-"));
const data = join(home, "data");
const main = join(import.meta.dirname, "../src/main.ts");
const env: NodeJS.ProcessEnv = { HOME: home, PATH: [join(import.meta.dirname, "bin"), dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter), TORII_DATA_DIR: data };
const torii = (...args: string[]) => new Promise<{ code: number; out: string }>((done) => {
  execFile(process.execPath, [main, ...args], { env, timeout: 40_000 }, (e, stdout, stderr) => done({ code: e ? Number(e.code ?? 1) : 0, out: stdout + stderr }));
});
const running = () => JSON.parse(readFileSync(join(data, "running.json"), "utf8")) as { pid: number; version: string; background: boolean; port: number };
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

beforeAll(async () => {
  const probe = createServer();
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", r));
  env.TORII_PORT = String((probe.address() as AddressInfo).port);
  await new Promise((r) => probe.close(r));
});
afterAll(async () => { await torii("--deactivate"); rmSync(home, { recursive: true, force: true }); });

test.skipIf(process.platform !== "linux")("it stays on in the background until it is turned off", async () => {
  writeFileSync(join(home, "no-systemd"), "");
  const refused = await torii("--activate");
  assert.deepEqual([refused.code, /systemd/.test(refused.out)], [1, true]);
  rmSync(join(home, "no-systemd"));

  env.GH_TOKEN = "ghp_onlyInThisTerminal";
  const on = await torii("--activate");
  assert.equal(on.code, 0, on.out);
  assert.match(on.out, /is on in the background[^]*GH_TOKEN exist only in this terminal/);
  const unit = join(home, ".config/systemd/user/torii.service");
  assert.ok(!readFileSync(unit, "utf8").includes("ghp_"), "no secret is written");
  assert.equal(statSync(unit).mode & 0o077, 0);
  delete env.GH_TOKEN;
  const first = running();
  assert.ok(first.background && alive(first.pid));

  const opened = await torii("--no-open");
  assert.deepEqual([opened.code, running().pid], [0, first.pid], "it only opens the panel");
  const link = /http:\S+/.exec(opened.out)![0];
  assert.equal((await fetch(link.replace("torii.localhost", "127.0.0.1"), { redirect: "manual" })).status, 302);

  // After an update, the one in the background is still the old one.
  writeFileSync(join(data, "running.json"), JSON.stringify({ ...first, version: "0.0.1" }));
  const updated = await torii("--no-open");
  assert.match(updated.out, /was updated[^]*enter\?code=/);
  assert.ok(running().pid !== first.pid && !alive(first.pid));

  process.kill(running().pid, "SIGKILL");
  const back = await torii("--no-open");
  assert.match(back.out, /should be on[^]*enter\?code=/);

  const healthy = await torii("doctor");
  assert.match(healthy.out, /✓ Running: Version \S+ on port \d+, in the background/);
  assert.match(healthy.out, /✓ Database: Whole/);
  assert.match(healthy.out, /✗ gh: 2\.99\.0 at \S+, not signed in\n +→ gh auth login/);
  assert.match(healthy.out, /The end of the log\n.* is on, on port/s);
  assert.equal(healthy.code, 1);
  assert.ok(!healthy.out.includes(home), "it doesn't say where the user keeps things");

  const last = running().pid;
  const off = await torii("--deactivate");
  assert.match(off.out, /is off/);
  assert.deepEqual([alive(last), existsSync(unit), existsSync(join(data, "torii.db"))], [false, false, true]);
  assert.match((await torii("--deactivate")).out, /is not on/);
  assert.match(readFileSync(join(home, "systemctl-asked"), "utf8"), /disable --now torii\.service/);
}, 60_000);

test.skipIf(process.platform !== "linux")("one that is open in a terminal is not replaced, and a broken database is reported", async () => {
  const child = spawn(process.execPath, [main, "--no-open"], { env });
  let said = "";
  await new Promise<void>((ready) => child.stdout.on("data", (d) => { said += d; if (said.includes("enter?code=")) ready(); }));
  const refused = await torii("--activate");
  assert.deepEqual([refused.code, /open in a terminal/.test(refused.out)], [1, true]);
  assert.match((await torii("doctor")).out, /in a terminal[^]*Background: Off/);
  const gone = new Promise((r) => child.once("exit", r));
  child.kill("SIGINT");
  assert.equal(await gone, 0);

  const file = join(data, "torii.db");
  const whole = readFileSync(file);
  writeFileSync(file, "not a database at all, but long enough to be read as one".repeat(100));
  const broken = await torii("doctor");
  assert.match(broken.out, /✗ Database: .*not a database/);
  assert.match(broken.out, /✓ git/, "the rest is still checked");
  writeFileSync(file, whole);
  assert.equal((await torii("--nonsense")).code, 2);
}, 60_000);

test("what the system starts is written so that no character changes its meaning", () => {
  const command = { node: "/a b/50%/node", script: '/x/"$HOME"/torii.js', env: { PATH: "/a\\b:/c%d" }, log: "/l%g" };
  const unit = unitOf(command);
  assert.ok(unit.includes('ExecStart="/a b/50%%/node" "/x/\\"$$HOME\\"/torii.js" --background\n'));
  assert.ok(unit.includes('Environment="PATH=/a\\\\b:/c%%d"\n'));
  assert.ok(unit.includes("StandardOutput=append:/l%%g\n"));
  assert.ok(plistOf({ ...command, node: "/a&<b>" }).includes("<string>/a&amp;&lt;b&gt;</string>"));
});

test("a report leaves out names, addresses and secrets", () => {
  const text = redact([
    "/home/ana/x/node", "GitHub 404 on Acme/app and acme/app-two, by ana", "https://github.com/other/thing/pull/3", "token ghp_abcdefghij1234 and Bearer abc.def-ghi1", "http://x/enter?code=abc123", "ana.b@acme.com.br", "https://me:pw@proxy:80", "banana stays",
  ].join("\n"), "/home/ana", { repos: ["acme/app", "acme/app-two"], accounts: ["ana", ""] });
  assert.equal(text, [
    "~/x/node", "GitHub 404 on repository-1 and repository-2, by account-1", "https://github.com/[repository]/pull/3", "token [secret] and Bearer [secret]", "http://x/enter?code=[secret]", "[email]", "https://[secret]@proxy:80", "banana stays",
  ].join("\n"));
});
