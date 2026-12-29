import assert from "node:assert/strict";
import { test } from "vitest";
import { parseDiff } from "../src/reviews/diff.ts";
import { mergeFindings, normalize, toReview } from "../src/reviews/findings.ts";
import { open, seal } from "../src/platform/secrets.ts";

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

test("sealed values open only with the same key", () => {
  const sealed = seal("k".repeat(32), "token");
  assert.equal(open("k".repeat(32), sealed), "token");
  assert.throws(() => open("x".repeat(32), sealed));
});
