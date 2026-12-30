import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, test, vi } from "vitest";
import { isNewer, prefixOf, update } from "../src/platform/update.ts";

const home = realpathSync(mkdtempSync(join(tmpdir(), "torii-update-")));
const scope = join(home, "node/24.1.0/lib/node_modules/@sugomi-js");
const newest = (version: string) => writeFileSync(join(home, "npm-newest"), version);
beforeAll(() => {
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", [join(import.meta.dirname, "bin"), process.env.PATH].join(delimiter));
  mkdirSync(join(scope, "torii/app"), { recursive: true });
  symlinkSync("24.1.0", join(home, "node/24"));
});
afterAll(() => { vi.unstubAllEnvs(); rmSync(home, { recursive: true, force: true }); });

test("only a later version is newer", () => {
  assert.deepEqual([["0.10.0", "0.9.9"], ["1.0.0", "0.9.0"], ["0.4.0", "0.4.0"], ["0.4.0", "0.5.0"]].map(([a, b]) => isNewer(a!, b!)), [true, true, false, false]);
});

test("it updates the copy that is running, and no other", async () => {
  // Through the link that a version manager keeps.
  const folder = join(home, "node/24/lib/node_modules/@sugomi-js/torii");
  newest("0.4.0");
  assert.equal(await update(folder, "0.4.0"), null);
  assert.equal(await update(folder, "0.5.0"), null, "it never goes back");
  assert.ok(!existsSync(join(home, "npm-asked")), "nothing is installed");
  newest("0.6.0");
  assert.equal(await update(folder, "0.5.0"), "0.6.0");
  assert.equal(readFileSync(join(home, "npm-asked"), "utf8"), `install -g --prefix ${join(home, "node/24.1.0")} @sugomi-js/torii@0.6.0\n`);
  newest("9.9.9");
  await assert.rejects(update(folder, "0.6.0"), /doesn't start/);
  newest("npm error network");
  await assert.rejects(update(folder, "0.6.0"), /didn't say/);
});

test("it says what to do when it can't update", async () => {
  assert.throws(() => prefixOf("/home/ana/.npm/_npx/1a/node_modules/@sugomi-js/torii"), /npx @sugomi-js/);
  assert.throws(() => prefixOf("/home/ana/.local/share/pnpm/global/5/node_modules/@sugomi-js/torii"), /same way you installed/);
  newest("0.7.0");
  chmodSync(scope, 0o500);
  try { if (process.getuid!() !== 0) await assert.rejects(update(join(scope, "torii"), "0.6.0"), /sudo npm install -g/); } finally { chmodSync(scope, 0o700); }
});
