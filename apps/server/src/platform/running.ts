import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "./config.ts";

/** What a Torii that is running leaves for the others: where it answers, and what it is. */
export interface Running { port: number; pid: number; version: string; background: boolean }

const fileOf = (config: Config) => join(config.dataDir, "running.json");
export const announce = (config: Config, running: Running) => writeFileSync(fileOf(config), JSON.stringify(running));
export const leave = (config: Config) => rmSync(fileOf(config), { force: true });

/** What the file says, if that process still exists. */
export function announced(config: Config): Running | null {
  try {
    const running: Running = JSON.parse(readFileSync(fileOf(config), "utf8"));
    process.kill(running.pid, 0);
    return running;
  } catch { return null; }
}

/** A link of the Torii that already runs with these files, or null when none answers. */
export async function linkOf(config: Config, running = announced(config)): Promise<string | null> {
  if (!running) return null;
  try {
    const response = await fetch(`http://127.0.0.1:${running.port}/link`, { method: "POST", headers: { authorization: `Bearer ${config.key}` }, signal: AbortSignal.timeout(5000) });
    return response.ok ? (await response.json() as { url: string }).url : null;
  } catch { return null; }
}

/** Waits for one that is starting. */
export async function whenReady(config: Config, ms = 20_000): Promise<string | null> {
  for (const until = Date.now() + ms; Date.now() < until; await new Promise((r) => setTimeout(r, 250))) {
    const link = await linkOf(config);
    if (link) return link;
  }
  return null;
}
