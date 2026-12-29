export interface ParsedDiff {
  /** Lines of the new version that appear in the diff, by path. GitHub only accepts comments there. */
  lines: Map<string, Set<number>>;
  /** The diff with the new line number before each line, so a model doesn't have to count. */
  annotated: string;
  additions: number;
  deletions: number;
}

export function parseDiff(diff: string): ParsedDiff {
  const lines = new Map<string, Set<number>>();
  const out: string[] = [];
  let current: Set<number> | null = null;
  let [oldLeft, newLeft, next, additions, deletions] = [0, 0, 0, 0, 0];

  for (const line of diff.split("\n")) {
    // Inside a hunk, only the counts say what is content: a removed "-- x" looks like a "--- x" header.
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) {
        current?.add(next); additions++; newLeft--;
        out.push(`${String(next++).padStart(6)} ${line}`);
        continue;
      }
      if (line.startsWith("-")) {
        deletions++; oldLeft--;
        out.push(`${" ".repeat(6)} ${line}`);
        continue;
      }
      if (!line.startsWith("\\")) {
        current?.add(next); oldLeft--; newLeft--;
        out.push(`${String(next++).padStart(6)} ${line}`);
        continue;
      }
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = Number(hunk[1] ?? 1); next = Number(hunk[2]); newLeft = Number(hunk[3] ?? 1);
    } else if (line.startsWith("+++ ")) {
      const path = line.slice(4).replace(/\t$/, "");
      current = path.startsWith("b/") ? new Set() : null;
      if (current) lines.set(path.slice(2), current);
    }
    out.push(line);
  }
  return { lines, annotated: out.join("\n"), additions, deletions };
}
