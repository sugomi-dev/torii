import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, relative } from "node:path";
import { test } from "vitest";
import { environment, find } from "../src/platform/programs.ts";

test("a program is never taken from a relative folder, which could be the code of a pull request", async () => {
  const dir = mkdtempSync(join(tmpdir(), "torii-path-"));
  const before = process.env.PATH;
  try {
    writeFileSync(join(dir, "torii-planted"), "#!/bin/sh\n", { mode: 0o755 });
    const here = relative(process.cwd(), dir);
    process.env.PATH = [here, ".", "", before].join(delimiter);
    assert.equal(await find("torii-planted"), null);
    assert.equal(await find("x", join(here, "torii-planted")), null);
    assert.equal(await find("x", join(dir, "torii-planted")), join(dir, "torii-planted"));
    assert.ok(environment("/usr/bin/x").PATH!.split(delimiter).every(isAbsolute));
  } finally { process.env.PATH = before; rmSync(dir, { recursive: true, force: true }); }
});
