import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type { Pull } from "@torii/shared";
import { type ParsedDiff, type Row, excerpt, parseDiff } from "./diff.ts";

const exec = promisify(execFile);
/** Bigger ones are not written by hand. */
const FILE_BYTES = 2_000_000;
/** How long the main code of a repository waits for another question. */
const KEEP_MAIN_MS = 15 * 60_000;

const withToken = (webUrl: string, token: string) => ({ [`http.${webUrl}/.extraheader`]: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}` });

/**
 * One folder per run. Only `view/` is meant for the reviewers: the changed code in `src/` and the
 * diff beside it. `src/` is not a git checkout, and the GitHub token never touches the disk.
 */
export class Workspaces {
  #root: string;
  #mains = new Map<string, { dir: Promise<string>; timer?: NodeJS.Timeout }>();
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
    const own = /^((test-)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|learn-\w{6}|main-[0-9a-f-]{36})$/;
    const left = (await readdir(this.#root)).filter((name) => own.test(name) && !runIds.includes(name));
    await Promise.all(left.map((name) => this.remove(name)));
  }
  async diff(runId: string): Promise<ParsedDiff> { return parseDiff(await readFile(join(this.dir(runId), "raw.diff"), "utf8")); }

  /** The lines around a finding. Null when there is nothing to show: the path came from an AI, and the folder may be gone. */
  async excerpt(runId: string, path: string, line: number, around: number): Promise<Row[] | null> {
    const src = join(this.view(runId), "src");
    const file = resolve(src, path);
    if (!file.startsWith(src + sep)) return null;
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.size > FILE_BYTES) return null;
      const source = await readFile(file, "utf8");
      return source.includes("\0") ? null : excerpt(source, (await this.diff(runId)).changes.get(path), line, around);
    } catch { return null; }
  }

  /** Git with the settings and the folders of a run, and nothing of the user. */
  async #in(runId: string, signal: AbortSignal, config: Record<string, string> = {}) {
    const dir = this.dir(runId);
    const entries = Object.entries(config);
    const env = {
      PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_COUNT: String(entries.length),
      ...Object.fromEntries(entries.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])),
    };
    const program = await this.#git();
    // Symlinks become plain files: a PR must not be able to point a reviewer outside its folder.
    return (...args: string[]) =>
      exec(program, ["-c", "core.symlinks=false", "-c", "core.quotePath=false", "-c", "gc.auto=0", `--git-dir=${join(dir, "git")}`, ...args],
        { env, signal, maxBuffer: 256 * 1024 * 1024, timeout: 10 * 60_000 });
  }

  /** The code before the pull request, in `src/` of a folder that is only there meanwhile. */
  async withBase<T>(runId: string, mergeBase: string, signal: AbortSignal, work: (dir: string) => Promise<T>): Promise<T> {
    const dir = join(this.dir(runId), "study");
    const src = join(dir, "src");
    try {
      await rm(dir, { recursive: true, force: true });
      await mkdir(src, { recursive: true });
      const git = await this.#in(runId, signal);
      // An empty base has no files to ask for.
      if ((await git("ls-tree", "--name-only", mergeBase)).stdout.trim()) await git(`--work-tree=${src}`, "checkout", "-q", "--force", mergeBase, "--", ".");
      return await work(dir);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }

  /** A folder with the main code of a repository in `src/`. It stays for a while, because a discussion asks for it many times. */
  async main(repo: string, webUrl: string, token: string, signal: AbortSignal): Promise<string> {
    const kept = this.#mains.get(repo) ?? { dir: this.#fetchMain(repo, webUrl, token, signal) };
    this.#mains.set(repo, kept);
    try { return await kept.dir; } catch (e) { if (this.#mains.get(repo) === kept) this.#mains.delete(repo); throw e; } finally {
      clearTimeout(kept.timer);
      kept.timer = setTimeout(() => {
        if (this.#mains.get(repo) !== kept) return;
        this.#mains.delete(repo);
        kept.dir.then((dir) => rm(join(dir, ".."), { recursive: true, force: true })).catch((e) => console.error(`Could not remove the code of ${repo}:`, e));
      }, KEEP_MAIN_MS).unref();
    }
  }
  async #fetchMain(repo: string, webUrl: string, token: string, signal: AbortSignal): Promise<string> {
    const name = `main-${randomUUID()}`;
    const view = join(this.dir(name), "view");
    try {
      await mkdir(join(view, "src"), { recursive: true });
      const git = await this.#in(name, signal, withToken(webUrl, token));
      await git("init", "-q");
      await git("fetch", "-q", "--depth=1", "--no-tags", `${webUrl}/${repo}.git`, "HEAD");
      await git(`--work-tree=${join(view, "src")}`, "checkout", "-q", "--force", "FETCH_HEAD", "--", ".");
      return view;
    } catch (e) { await this.remove(name); throw e; }
  }

  /** For an AI that needs no code. */
  async withNothing<T>(work: (dir: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(this.#root, "learn-"));
    try { return await work(dir); } finally { await rm(dir, { recursive: true, force: true }); }
  }

  async checkout(runId: string, pull: Pull, mergeBase: string, webUrl: string, token: string, signal: AbortSignal, since: string | null = null) {
    for (const sha of [pull.headSha, mergeBase, ...(since ? [since] : [])]) if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error("GitHub returned an invalid commit id.");
    await this.remove(runId);
    const dir = this.dir(runId);
    const src = join(dir, "view", "src");
    await mkdir(src, { recursive: true });

    const git = await this.#in(runId, signal, withToken(webUrl, token));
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
    return { files: parsed.lines.size, additions: parsed.additions, deletions: parsed.deletions, compared, base: mergeBase };
  }
}
