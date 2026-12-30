import assert from "node:assert/strict";
import { test } from "vitest";
import { excerpt, parseDiff } from "../src/reviews/diff.ts";
import { mergeFindings, normalize, toReview } from "../src/reviews/findings.ts";

const DIFF = `diff --git a/q.sql b/q.sql
--- a/q.sql
+++ b/q.sql
@@ -1,3 +1,3 @@ x
 one
--- old comment
+++ new
 three
\\ No newline at end of file
diff --git a/gone.js b/gone.js
--- a/gone.js
+++ /dev/null
@@ -1 +0,0 @@
-bye
`;

test("numbers new lines, and content that looks like a header stays content", () => {
  const d = parseDiff(DIFF);
  assert.deepEqual([...d.lines].map(([p, l]) => [p, [...l]]), [["q.sql", [1, 2, 3]]]);
  assert.deepEqual([d.additions, d.deletions], [1, 2]);
  assert.match(d.annotated, /^ {5}2 \+\+\+ new$/m);
});

test("the same line from two reviewers becomes one finding, the worst severity first", () => {
  const d = parseDiff(DIFF);
  const f = (source: string, severity: string, line: number | null = 2) => normalize({ path: "src/q.sql", line, severity, title: source, body: "b" }, source, d);
  const merged = mergeFindings([f("A", "low"), f("B", "high"), f("A", "low", null)]);
  assert.deepEqual(merged.map((m) => [m.id, m.source, m.severity, m.inline, m.path]), [["f1", "B, A", "high", true, "q.sql"], ["f2", "A", "low", false, "q.sql"]]);
  const review = toReview("sha", "COMMENT", "", merged);
  assert.equal(review.comments.length, 1);
  assert.match(review.body, /^`q\.sql` \*\*A\*\*/);
});

test("an excerpt has the lines around a finding, with what was removed where it was", () => {
  const { changes } = parseDiff(DIFF);
  const show = (line: number, around: number, source = "one\n++ new\nthree\n") => excerpt(source, changes.get("q.sql"), line, around)?.map((r) => `${r.kind} ${r.number} ${r.text}`);
  assert.deepEqual(show(2, 1), ["same 1 one", "removed null -- old comment", "added 2 ++ new", "same 3 three"]);
  assert.deepEqual(show(3, 0), ["same 3 three"]);
  assert.deepEqual([show(4, 5), show(0, 5)], [undefined, undefined], "the file has no such line");
  assert.deepEqual(show(1, 0, "a\r\nb"), ["same 1 a"]);
  const end = parseDiff("--- a/x\n+++ b/x\n@@ -1,2 +1 @@\n a\n-last\n").changes.get("x");
  assert.deepEqual(excerpt("a\n", end, 1, 3)?.map((r) => r.text), ["a", "last"], "removed at the end of the file");
  assert.equal(excerpt("x".repeat(9999), undefined, 1, 0)![0]!.text.length, 501);
});
