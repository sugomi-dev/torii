import { randomUUID } from "node:crypto";
import { chmod, chown, lchown, lstat, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Engine } from "@torii/shared";

/** Who a request is for: whoever runs this Torii, or "u" and the number of another user. */
export type Account = string;
export const isAccount = (name: unknown): name is Account => typeof name === "string" && /^(owner|u[1-9]\d{0,8})$/.test(name);

const root = resolve(process.env.ACCOUNTS_DIR ?? join(import.meta.dirname, "../../../data/accounts"));
/** What each job needs while it runs. Outside the homes, where only root can add or rename. */
const jobs = join(root, ".jobs");
const FOLDER: Record<Engine, string> = { claude: ".claude", codex: ".codex", gemini: ".gemini" };
/** Away from the ids the system and the image use. */
const FIRST_UID = 20_000;

/**
 * Each account is another Linux user, so what runs for one can't open the files of another. That needs root,
 * which is how it runs in Docker. Without it (tests, or Node straight on a computer) only the folders are separate.
 */
export const separate = process.getuid?.() === 0;
export function userOf(account: Account): { uid?: number; gid?: number } {
  if (!separate) return {};
  const id = FIRST_UID + (account === "owner" ? 0 : Number(account.slice(1)));
  return { uid: id, gid: id };
}

export const homeOf = (account: Account) => join(root, account);
export const configOf = (account: Account, engine: Engine) => join(homeOf(account), FOLDER[engine]);

/** Gives the owner what root wrote in their folder: a sign-in made in the terminal. Never what is another account's. */
async function own(path: string, uid: number): Promise<void> {
  const info = await lstat(path);
  if (info.uid !== uid) {
    if (info.uid >= FIRST_UID) throw new Error(`${path} belongs to another account.`);
    await lchown(path, uid, uid);
  }
  if (info.isDirectory()) for (const name of await readdir(path)) await own(join(path, name), uid).catch((e) => { if (e.code !== "ENOENT") throw e; });
}

let last: Promise<unknown> = Promise.resolve();
/** The folder of an account, made on its first use. One at a time, so nobody finds it half made. */
export function prepare(account: Account, engine: Engine): Promise<void> {
  const work = last.then(async () => {
    const config = configOf(account, engine);
    const made = await mkdir(config, { recursive: true, mode: 0o700 });
    const { uid } = userOf(account);
    if (uid === undefined) return;
    if (account === "owner") return own(homeOf(account), uid);
    if (made) await chown(config, uid, uid);
    if (made === homeOf(account)) await chown(made, uid, uid);
  });
  last = work.catch(() => {});
  return work;
}

/** A folder for one job, with a file in it. Whoever made it takes it away. */
export async function jobFolder(account: Account, name: string, content: string) {
  const dir = join(jobs, randomUUID());
  await mkdir(dir, { mode: 0o700 });
  await writeFile(join(dir, name), content);
  const { uid } = userOf(account);
  if (uid !== undefined) for (const path of [join(dir, name), dir]) await chown(path, uid, uid);
  return dir;
}

export const forget = (account: Account) => rm(homeOf(account), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

/** Before anything runs. A version with a single user kept its sign-in at the top: that one is the owner's. */
export async function setUp(engines: Engine[]) {
  await mkdir(root, { recursive: true, mode: 0o711 });
  await rm(jobs, { recursive: true, force: true });
  if (separate) {
    // The volume may come from that version, where it belonged to another user.
    await chown(root, 0, 0);
    // Enough to reach their own folder, not to see which others there are.
    await chmod(root, 0o711);
  }
  const old = (await readdir(root)).filter((name) => !isAccount(name) && name !== "lost+found");
  if (old.length && engines.length === 1) {
    const target = configOf("owner", engines[0]!);
    await mkdir(target, { recursive: true, mode: 0o700 });
    for (const name of old) await rename(join(root, name), join(target, name));
    console.log("Moved the sign-in of a previous version to the owner's folder.");
  }
  await mkdir(jobs, { mode: 0o711 });
  for (const engine of engines) await prepare("owner", engine);
}
