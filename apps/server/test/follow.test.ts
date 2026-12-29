import assert from "node:assert/strict";
import { test } from "vitest";
import type { Finding, Thread, Verdict } from "@torii/shared";
import { autoDecision } from "../src/follows/rules.ts";

const thread = (id: string, verdict: Verdict | null, reply = "ok"): Thread => ({ id, node: id, url: null, path: "a", line: 1, title: id, body: "", replies: [], resolved: false, verdict, reason: "", reply, close: false });
const finding = (id: string, severity: Finding["severity"]): Finding => ({ id, path: "a", line: 1, severity, title: id, body: "", source: "x", inline: true });
const decide = (threads: Thread[], findings: Finding[] = [], extra = {}) => autoDecision({ threads, findings, missing: [], own: false, rounds: 0, ...extra });
const event = (d: ReturnType<typeof decide>) => (d && typeof d === "object" ? d.event : d);

test("the autopilot approves only when everything is solved", () => {
  const solved = [thread("t1", "fixed"), thread("t2", "not_a_problem")];
  assert.equal(event(decide(solved)), "APPROVE");
  assert.equal(event(decide(solved, [finding("f1", "low")])), "APPROVE", "a detail doesn't hold it");
  assert.equal(event(decide(solved, [finding("f1", "medium")])), "COMMENT");
  assert.equal(event(decide(solved, [finding("f1", "high")])), "REQUEST_CHANGES");
  assert.equal(event(decide([...solved, thread("t3", "open")])), "COMMENT");
  assert.equal(event(decide(solved, [], { own: true })), "COMMENT", "nobody approves their own");
});

test("the autopilot calls the user for what it can't decide", () => {
  assert.equal(decide([thread("t1", "fixed"), thread("t2", "accepted")]), "accepted");
  assert.equal(decide([thread("t1", null)]), "failed");
  assert.equal(decide([thread("t1", "fixed")], [], { missing: ["New problems"] }), "failed");
  assert.equal(decide([thread("t1", "fixed")], [], { rounds: 10 }), "limit");
});

test("half solved: closes that half, answers the rest, and leaves risks alone", () => {
  const d = decide([thread("t1", "fixed"), thread("t2", "open", "Still there."), thread("t3", "accepted")]);
  assert.deepEqual((d as { threads: unknown }).threads, [{ id: "t1", reply: "ok", close: true }, { id: "t2", reply: "Still there.", close: false }, { id: "t3", reply: "", close: false }]);
  assert.equal(decide([thread("t1", "open", "")]), null, "nothing to say");
});
