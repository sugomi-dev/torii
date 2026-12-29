import type postgres from "postgres";

/** How many reviews each repository had since a date, the busiest first. */
export async function reviewsByRepo(sql: postgres.Sql, since: string, sort: string) {
  return sql.unsafe(`SELECT repo, count(*)::integer AS reviews FROM runs WHERE created_at > '${since}' GROUP BY repo ORDER BY ${sort} DESC`);
}

/** The share of finished reviews, from 0 to 100. */
export function successRate(runs: { status: "done" | "failed" | "canceled" }[]) {
  const done = runs.filter((run) => run.status === "done").length;
  return Math.round((done / runs.length) * 100);
}

/** The last `count` days, oldest first, as YYYY-MM-DD. */
export function lastDays(count: number, today = new Date()) {
  const days: string[] = [];
  for (let i = count; i > 0; i--) {
    today.setDate(today.getDate() - i);
    days.push(today.toISOString().slice(0, 10));
  }
  return days;
}
