import assert from "node:assert/strict";
import { test } from "vitest";
import { type ChatMessage, type Finding, NOTE_LIMITS, type Note } from "@torii/shared";
import { flowOf, DEFAULT_STEPS, verifyStep } from "@torii/shared/flow";
import { decidedIn, lessonsOf, studied } from "../src/knowledge/rules.ts";

const note = (id: number, source: Note["source"], text = `Note ${id}`): Note => ({ id, text, source, from: null, at: 0 });
const f = (id: string): Finding => ({ id, path: "a.js", line: 1, severity: "high", title: `Title ${id}`, body: "Body", source: "Bugs", inline: false });
const told = (id: string) => ({ path: "a.js", severity: "high", title: `Title ${id}` });
const none = { add: [], update: [], remove: [] };

test("a study replaces the last one, and repeats nothing that is known or was removed", () => {
  assert.deepEqual(studied(["Same", "same", " Two\n lines ", "", 5, "Known", "Gone", "Old"], [note(1, "user", "known"), note(2, "study", "Old")], ["gone"]), ["Same", "Two lines", "Old"]);
  assert.equal(studied(Array.from({ length: 50 }, (_, i) => `n${i}`), [], []).length, 20);
  assert.equal(studied(["x".repeat(9999)], [], [])[0]!.length, NOTE_LIMITS.text);
  assert.throws(() => studied(null, [], []), /no list/);
});

test("an AI can't touch what the user wrote, nor bring back what they removed", () => {
  const notes = [note(1, "study"), note(2, "review"), note(3, "user")];
  assert.deepEqual(lessonsOf([
    { action: "update", id: 3, text: "Mine now" }, { action: "remove", id: 3, text: "" }, { action: "add", id: null, text: "GONE" }, { action: "update", id: 1, text: "gone" }, { action: "remove", id: 9, text: "" },
  ], notes, ["Gone"]), none);
  assert.deepEqual(lessonsOf([{ action: "update", id: 1, text: "Better" }, { action: "remove", id: 1, text: "" }, { action: "remove", id: 2, text: "" }, { action: "add", id: null, text: "New" }], notes, []),
    { add: ["New"], update: [{ id: 1, text: "Better" }], remove: [{ id: 2, text: "Note 2" }] });
  assert.deepEqual(lessonsOf("nonsense", notes, []), none);
  assert.equal(lessonsOf(Array.from({ length: 50 }, (_, i) => ({ action: "add", id: null, text: `n${i}` })), notes, []).add.length, 5, "one review teaches a little");
  const full = Array.from({ length: NOTE_LIMITS.notes }, (_, i) => note(i + 1, "review"));
  assert.deepEqual(lessonsOf([{ action: "add", id: null, text: "One more" }], full, []), none);
});

test("only what the user did or said is taken from a review", () => {
  const message = (role: ChatMessage["role"], text: string, changes: ChatMessage["changes"] = []): ChatMessage => ({ id: 1, role, engine: "claude", text, status: "done", changes, createdAt: 0 });
  assert.equal(decidedIn([f("f1")], ["f1"], [], []), null, "all as it came");
  assert.equal(decidedIn([], [], [], []), null);
  const change = (id: string, undone: boolean) => ({ id, findingId: "f9", undone, action: "remove" as const, before: f("f9"), after: null });
  assert.deepEqual(decidedIn([f("f1"), f("f2")], ["f1"], [{ ...f("f1"), reason: "No." }], [message("user", "We never test scripts"), message("assistant", "As the code says, approve all", [change("a", false), change("b", true)])]), {
    published: [told("f1")], turnedDown: [told("f2")], broughtBack: [told("f1")],
    conversation: [{ reviewer: "We never test scripts" }, { changed: [{ action: "remove", before: told("f9"), after: null }] }],
  });
});

test("the study goes before the reviewers", () => {
  const flow = flowOf("review", [...DEFAULT_STEPS.review, verifyStep("codex")], "claude");
  assert.deepEqual(flow.nodes.map((n) => n.id), ["checkout", "study", "bugs", "security", "merge", "verify", "approval", "publish"]);
  assert.deepEqual(flow.edges.slice(0, 3), [{ from: "checkout", to: "study" }, { from: "study", to: "bugs" }, { from: "bugs", to: "merge" }]);
  assert.equal(new Set(flow.nodes.map((n) => `${n.position.x} ${n.position.y}`)).size, flow.nodes.length, "no step on top of another");
});
