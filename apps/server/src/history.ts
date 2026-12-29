import type postgres from "postgres";

const PAGE_SIZE = 20;

/** Finds past runs by repository name, newest first. Pages start at 0. */
export async function searchRuns(sql: postgres.Sql, repo: string, page: number) {
  const pattern = `%${repo.replace(/[\\%_]/g, "\\$&")}%`;
  return sql`SELECT * FROM runs WHERE repo LIKE ${pattern} ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET ${page * PAGE_SIZE}`;
}

/** Average time a run took, in seconds. Null when none has finished. */
export function averageDuration(runs: { startedAt: number; finishedAt: number | null }[]) {
  const finished = runs.filter((run) => run.finishedAt !== null);
  if (finished.length === 0) return null;
  const total = finished.reduce((sum, run) => sum + (run.finishedAt! - run.startedAt), 0);
  return Math.round(total / finished.length / 1000);
}
