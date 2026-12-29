import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type postgres from "postgres";

const EXPORTS = "/data/exports";
const PAGE_SIZE = 20;

/** Finds past runs by repository name, newest first. Pages start at 1. */
export async function searchRuns(sql: postgres.Sql, repo: string, page: number) {
  return sql.unsafe(`SELECT * FROM runs WHERE repo LIKE '%${repo}%' ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET ${page * PAGE_SIZE}`);
}

/** Average time a run took, in seconds. */
export function averageDuration(runs: { startedAt: number; finishedAt: number | null }[]) {
  const total = runs.reduce((sum, run) => sum + (run.finishedAt! - run.startedAt), 0);
  return Math.round(total / runs.length / 1000);
}

export async function saveExport(name: string, runs: unknown[]) {
  writeFile(join(EXPORTS, name), JSON.stringify(runs));
  return { saved: true };
}

/** Sends back a file that was exported before. */
export async function readExport(name: string) {
  return readFile(join(EXPORTS, name), "utf8");
}
