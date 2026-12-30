import { constants, accessSync, realpathSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { ask, find, show } from "./programs.ts";
import { Refused } from "./refused.ts";

const PACKAGE = "@sugomi-js/torii";
const INSTALL = `npm install -g ${PACKAGE}@latest`;

/** Whether `a` is a later version than `b`. */
export function isNewer(a: string, b: string) {
  const [x, y] = [a, b].map((v) => v.split(/[.-]/).map(Number)) as [number[], number[]];
  const at = [0, 1, 2].find((i) => x[i] !== y[i]);
  return at !== undefined && x[at]! > y[at]!;
}

/**
 * Where npm keeps the global packages with this one, given its folder. The npm of the terminal may be of another Node, and
 * would then install a second Torii instead of updating this one.
 */
export function prefixOf(folder: string): string {
  const end = join(sep, "lib/node_modules", PACKAGE);
  if (folder.includes("/_npx/")) throw new Refused(`npx already gets the newest one with: npx ${PACKAGE}@latest`);
  if (!folder.endsWith(end)) throw new Refused(`This Torii was not installed with npm install -g, so update it the same way you installed it. It is in ${folder}`);
  return folder.slice(0, -end.length) || sep;
}

/** Installs the newest version over the one in `folder`. Says which, or null when there is nothing newer. */
export async function update(folder: string, version: string): Promise<string | null> {
  const real = realpathSync(folder);
  const prefix = prefixOf(real);
  const npm = await find("npm");
  if (!npm) throw new Refused("npm was not found. It comes with Node.js.");
  // npm, and not its site: it knows the registry and the proxy of the user.
  const { ok, out } = await ask(npm, ["view", PACKAGE, "version"], process.env);
  const newest = out.split("\n").at(-1)!.trim();
  if (!ok || !/^\d+\.\d+\.\d+/.test(newest)) throw new Refused(`npm didn't say which version is the newest.${out ? `\n\n${out}` : ""}`);
  if (!isNewer(newest, version)) return null;
  try { accessSync(dirname(real), constants.W_OK); } catch { throw new Refused(`Torii ${newest} is out, but your user can't write in ${dirname(real)}. Install it with:\n\n  sudo ${INSTALL}\n\nand then run torii, which starts the new one.`); }

  console.log(`Updating Torii from ${version} to ${newest}.\n`);
  if (!(await show(npm, ["install", "-g", "--prefix", prefix, `${PACKAGE}@${newest}`]))) throw new Refused("\nnpm could not install it. What it said is above.");
  const now = await ask(process.execPath, [join(real, "app/torii.js"), "--version"], process.env);
  if (now.out !== newest) throw new Refused(`\nThe new version was installed, but doesn't start:\n\n${now.out}`);
  return newest;
}
