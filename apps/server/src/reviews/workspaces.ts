import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Pull } from "@torii/shared";
import { type ParsedDiff, parseDiff } from "./diff.ts";

const exec = promisify(execFile);

/**
 * One folder per run. Only `view/` is meant for the reviewers: the changed code in `src/` and the
 * diff beside it. `src/` is not a git checkout, and the GitHub token never touches the disk.
 */
export class Workspaces {
  #root: string;
  #git: () => Promise<string>;
  /** `git`: where the program is. */
  constructor(root: string, git: () => Promise<string>) {
    this.#root = resolve(root);
    this.#git = git;
    mkdirSync(this.#root, { recursive: true, mode: 0o700 });
  }

  dir(runId: string) { return join(this.#root, runId); }
  /** What the reviewers of a run may read. */
  view(runId: string) { return join(this.dir(runId), "view"); }
  async remove(runId: string) { await rm(this.dir(runId), { recursive: true, force: true }); }
  /** Removes the folders of every other review: one that is not open anymore, or that is not in the database. */
  async keepOnly(runIds: string[]) {
    // Only the names Torii gives.
    const own = /^(test-)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    const left = (await readdir(this.#root)).filter((name) => own.test(name) && !runIds.includes(name));
    await Promise.all(left.map((name) => this.remove(name)));
  }
  async diff(runId: string): Promise<ParsedDiff> { return parseDiff(await readFile(join(this.dir(runId), "raw.diff"), "utf8")); }

  async checkout(runId: string, pull: Pull, mergeBase: string, webUrl: string, token: string, signal: AbortSignal, since: string | null = null) {
    for (const sha of [pull.headSha, mergeBase, ...(since ? [since] : [])]) if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error("GitHub returned an invalid commit id.");
    await this.remove(runId);
    const dir = this.dir(runId);
    const src = join(dir, "view", "src");
    await mkdir(src, { recursive: true });

    const env = {
      PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `http.${webUrl}/.extraheader`,
      GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
    };
    // Symlinks become plain files: a PR must not be able to point a reviewer outside its folder.
    const program = await this.#git();
    const git = (...args: string[]) =>
      exec(program, ["-c", "core.symlinks=false", "-c", "core.quotePath=false", "-c", "gc.auto=0", `--git-dir=${join(dir, "git")}`, ...args],
        { env, signal, maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60_000 });

    await git("init", "-q");
    await git("fetch", "-q", "--depth=1", "--no-tags", `${webUrl}/${pull.repo}.git`, pull.headSha, mergeBase);
    await git(`--work-tree=${src}`, "checkout", "-q", "--force", pull.headSha, "--", ".");
    const { stdout } = await git("diff", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", mergeBase, pull.headSha);
    const parsed = parseDiff(stdout);
    await writeFile(join(dir, "raw.diff"), stdout);
    await writeFile(join(dir, "view", "diff.patch"), parsed.annotated);
    let compared = false;
    if (since) {
      // After a force push, GitHub may no longer have it.
      compared = await git("fetch", "-q", "--depth=1", "--no-tags", `${webUrl}/${pull.repo}.git`, since).then(() => true, (e) => { signal.throwIfAborted(); console.warn("Could not fetch the last reviewed commit:", e.message); return false; });
      const changed = compared ? (await git("diff", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", since, pull.headSha)).stdout : stdout;
      await writeFile(join(dir, "view", "since.patch"), parseDiff(changed).annotated);
    }
    return { files: parsed.lines.size, additions: parsed.additions, deletions: parsed.deletions, compared };
  }
}
