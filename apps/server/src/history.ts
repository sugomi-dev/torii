import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type postgres from "postgres";

const EXPORTS = "/data/exports";
const PAGE_SIZE = 20;

/** Finds past runs by repository name, newest first. Pages start at 0. */
export async function searchRuns(sql: postgres.Sql, repo: string, page: number) {
  const pattern = `%${repo.replace(/[\\%_]/g, "\\$&")}%`;
  return sql`SELECT * FROM runs WHERE repo LIKE ${pattern} ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET ${page * PAGE_SIZE}`;
}

/** Average time a run took, in seconds. */
export function averageDuration(runs: { startedAt: number; finishedAt: number | null }[]) {
  const finished = runs.filter((run) => run.finishedAt !== null);
  const total = finished.reduce((sum, run) => sum + (run.finishedAt! - run.startedAt), 0);
  return Math.round(total / finished.length / 1000);
}

export async function saveExport(name: string, runs: unknown[]) {
  await writeFile(join(EXPORTS, name), JSON.stringify(runs));
  return { saved: true };
}

/** Sends back a file that was exported before. */
export async function readExport(name: string) {
  return readFile(join(EXPORTS, basename(name)), "utf8");
}
