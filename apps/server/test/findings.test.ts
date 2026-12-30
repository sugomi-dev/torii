import assert from "node:assert/strict";
import { test } from "vitest";
import type { Finding } from "@torii/shared";
import { applyChanges, checkFindings, undoChanges } from "../src/reviews/findings.ts";

const diff = { lines: new Map() } as unknown as Parameters<typeof applyChanges>[3];
const f = (id: string, extra: Partial<Finding> = {}): Finding => ({ id, path: "a.js", line: 1, severity: "high", title: `Title ${id}`, body: "Body", source: "Bugs", inline: false, ...extra });
const update = (findingId: string, finding: Partial<Finding>) => ({ action: "update", findingId, finding: { ...f(findingId), ...finding } });

test("one answer can translate, remove and add, and all of it can be undone", () => {
  const start = [f("f1"), f("f2"), f("f3")];
  const raw = [update("f1", { title: "Título" }), { action: "remove", findingId: "f3", finding: null }, { action: "add", findingId: null, finding: f("x", { severity: "critical" }) }, update("f2", {}), update("f9", {})];
  const { findings, changes } = applyChanges(start, raw, "Chat", diff, []);
  assert.deepEqual(findings.map((x) => [x.id, x.title, x.source]), [["f4", "Title x", "Chat"], ["f1", "Título", "Bugs"], ["f2", "Title f2", "Bugs"]]);
  assert.equal(changes.length, 3, "what changes nothing is left out");
  assert.deepEqual(undoChanges(findings, changes), start);
});

test("a finding only leaves the list with a reason", () => {
  const all = [f("f1"), f("f2"), f("f3"), f("f4", { severity: "low" })];
  const { findings, ruledOut } = checkFindings(all, [
    { id: "f1", verdict: "refuted", severity: "high", reason: "Checked in b.js:3." }, { id: "f2", verdict: "refuted", severity: "low", reason: " " },
    { id: "f4", verdict: "confirmed", severity: "critical", reason: "It loses data." }, { id: "f9", verdict: "refuted", severity: "low", reason: "Unknown." }]);
  assert.deepEqual(ruledOut, [{ ...all[0], reason: "Checked in b.js:3." }]);
  assert.deepEqual(findings, [{ ...all[3], severity: "critical", adjusted: { from: "low", reason: "It loses data." } }, all[1], all[2]]);
  assert.throws(() => checkFindings(all, null), /no list/);
});

test("undoing never drops a later change", () => {
  const first = applyChanges([f("f1")], [update("f1", { title: "A" })], "Chat", diff, []);
  const second = applyChanges(first.findings, [update("f1", { title: "A", severity: "low" })], "Chat", diff, []);
  assert.throws(() => undoChanges(second.findings, first.changes), /later change/);
  assert.deepEqual(undoChanges(undoChanges(second.findings, second.changes), first.changes), [f("f1")]);
});

test("a removed finding comes back even if its id was taken", () => {
  const { changes } = applyChanges([f("f1")], [{ action: "remove", findingId: "f1", finding: null }], "Chat", diff, []);
  assert.deepEqual(undoChanges([f("f1", { title: "New" })], changes).map((x) => [x.id, x.title]), [["f1", "New"], ["f2", "Title f1"]]);
});
