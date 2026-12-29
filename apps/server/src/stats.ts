import type postgres from "postgres";
import type { Run } from "@torii/shared";

const SORTS = ["reviews", "repo"] as const;

/** How many reviews each repository had since a date, sorted by one of the columns (the busiest first by default). */
export async function reviewsByRepo(sql: postgres.Sql, since: Date, sort: string = "reviews") {
  const column = SORTS.find((s) => s === sort) ?? "reviews";
  return sql`SELECT repo, count(*)::integer AS reviews FROM runs WHERE created_at > ${since} GROUP BY repo ORDER BY ${sql(column)} DESC`;
}

/** The share of ended reviews that were completed, from 0 to 100. Null when none has ended. */
export function successRate(runs: Pick<Run, "status">[]) {
  const ended = runs.filter((run) => run.status !== "running" && run.status !== "waiting");
  if (ended.length === 0) return null;
  return Math.round((ended.filter((run) => run.status === "done").length / ended.length) * 100);
}

/** The last `count` days in UTC, today included, oldest first, as YYYY-MM-DD. */
export function lastDays(count: number, today = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - (count - 1 - i));
    return day.toISOString().slice(0, 10);
  });
}
