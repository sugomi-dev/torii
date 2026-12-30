/** What the diff did to the lines of a file. The removed ones are by the new line they were before. */
interface Changes { added: Set<number>; removed: Map<number, string[]> }

export interface ParsedDiff {
  /** Lines of the new version that appear in the diff, by path. GitHub only accepts comments there. */
  lines: Map<string, Set<number>>;
  /** The diff with the new line number before each line, so a model doesn't have to count. */
  annotated: string;
  changes: Map<string, Changes>;
  additions: number;
  deletions: number;
}

export function parseDiff(diff: string): ParsedDiff {
  const lines = new Map<string, Set<number>>();
  const changes = new Map<string, Changes>();
  const out: string[] = [];
  let current: Set<number> | null = null;
  let change: Changes | null = null;
  let [oldLeft, newLeft, next, additions, deletions] = [0, 0, 0, 0, 0];

  for (const line of diff.split("\n")) {
    // Inside a hunk, only the counts say what is content: a removed "-- x" looks like a "--- x" header.
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) {
        current?.add(next); change?.added.add(next); additions++; newLeft--;
        out.push(`${String(next++).padStart(6)} ${line}`);
        continue;
      }
      if (line.startsWith("-")) {
        change?.removed.set(next, [...(change.removed.get(next) ?? []), line.slice(1)]);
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
      change = current && { added: new Set(), removed: new Map() };
      if (current) { lines.set(path.slice(2), current); changes.set(path.slice(2), change!); }
    }
    out.push(line);
  }
  return { lines, changes, annotated: out.join("\n"), additions, deletions };
}

/** One line of an excerpt. A removed one has no number, because it is not in the new version. */
export interface Row { kind: "same" | "added" | "removed"; number: number | null; text: string }
const WIDEST = 500;

/** The lines around one of the new version, with what was removed between them. Null when the file has no such line. */
export function excerpt(source: string, changes: Changes | undefined, line: number, around: number): Row[] | null {
  const lines = source.split(/\r?\n/);
  // What comes after the last line break is not a line.
  if (lines.at(-1) === "") lines.pop();
  if (line < 1 || line > lines.length) return null;
  const rows: Row[] = [];
  const cut = (text: string) => (text.length > WIDEST ? `${text.slice(0, WIDEST)}…` : text);
  const removedBefore = (n: number) => rows.push(...(changes?.removed.get(n) ?? []).map((text): Row => ({ kind: "removed", number: null, text: cut(text) })));
  const last = Math.min(lines.length, line + around);
  for (let n = Math.max(1, line - around); n <= last; n++) {
    removedBefore(n);
    rows.push({ kind: changes?.added.has(n) ? "added" : "same", number: n, text: cut(lines[n - 1]!) });
  }
  if (last === lines.length) removedBefore(last + 1);
  return rows;
}
