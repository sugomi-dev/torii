import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Finding, Flow, Pull } from "@torii/shared";
import { afterAll, beforeAll, test } from "vitest";
import { openDatabase } from "../src/platform/database.ts";
import { type Repositories, repositoriesOf } from "../src/repositories.ts";
import { Workspaces } from "../src/reviews/workspaces.ts";

const dir = mkdtempSync(join(tmpdir(), "torii-database-"));
const open = () => openDatabase(join(dir, "torii.db"), join(import.meta.dirname, "../migrations"));
let database: Awaited<ReturnType<typeof open>>;
let data: Repositories;
beforeAll(async () => { database = await open(); data = repositoriesOf(database.db); });
afterAll(async () => { await database.close(); rmSync(dir, { recursive: true, force: true }); });

const pull = (number: number) => ({ repo: "o/r", number, title: "A title", body: "" }) as Pull;
const flow = { nodes: [{ id: "merge", type: "merge", label: "Merge" }, { id: "approval", type: "approval", label: "Approval" }], edges: [] } as unknown as Flow;
const finding = (title: string, line: number | null) => ({ id: randomUUID(), path: "a.ts", line, title, body: "", severity: "high" }) as unknown as Finding;

test("a pull request has one open review, and a refused one leaves nothing behind", async () => {
  const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
  assert.equal(await data.runs.create(first, pull(1), flow), true);
  assert.equal(await data.runs.create(second, pull(1), flow), false);
  assert.equal(await data.runs.get(second), null);
  assert.deepEqual(await data.runs.nodes(second), []);
  await data.runs.setStatus(first, "done");
  assert.equal(await data.runs.create(third, pull(1), flow), true);
});

test("a refused review doesn't undo what is written at the same time", async () => {
  assert.equal(await data.runs.create(randomUUID(), pull(2), flow), true);
  const [refused] = await Promise.all([
    data.runs.create(randomUUID(), pull(2), flow),
    ...Array.from({ length: 20 }, (_, i) => data.settings.set(`at-once-${i}`, "kept")),
  ]);
  assert.equal(refused, false);
  for (let i = 0; i < 20; i++) assert.equal(await data.settings.get(`at-once-${i}`), "kept");
});

test("what a review found is in its overview, and known once in the next ones", async () => {
  const id = randomUUID();
  await data.runs.create(id, pull(3), flow);
  assert.deepEqual((await data.runs.overview([id])).get(id), { statuses: { merge: "pending", approval: "pending" }, severities: [], threads: 0 });
  await data.runs.setNode(id, "merge", "done", { output: { findings: [finding("One", 3), finding("Two", null)] } });
  await data.runs.setNode(id, "approval", "done", { output: { findings: [finding("One", 3)], threads: [{}, {}] } });
  assert.deepEqual((await data.runs.overview([id])).get(id), { statuses: { merge: "done", approval: "done" }, severities: ["high"], threads: 2 });
  assert.deepEqual(await data.runs.known("o/r", 3), [], "not finished yet");
  await data.runs.setStatus(id, "done");
  assert.deepEqual(await data.runs.known("o/r", 3), [{ path: "a.ts", line: 3, title: "One" }, { path: "a.ts", line: null, title: "Two" }]);
  assert.equal((await data.runs.overview([])).size, 0);
});

test("a change to what is followed keeps the rest", async () => {
  const id = randomUUID();
  await data.runs.create(id, pull(4), flow);
  const state = { reviewedSha: "a", seenSha: "a", seenAt: 1, open: ["x", "y"], resolvedSeen: [], closed: [], loose: [], count: 2 };
  await data.follows.save({ repo: "o/r", number: 4, runId: id, state });
  await data.follows.patch("o/r", 4, { open: ["y"], count: 1, auto: false });
  assert.deepEqual((await data.follows.get("o/r", 4))?.state, { ...state, open: ["y"], count: 1, auto: false });
});

test("text of strangers is kept, without what SQLite can't", async () => {
  const id = randomUUID();
  await data.runs.create(id, { ...pull(5), title: "it's \"ok\"; DROP TABLE runs;\0 \ud800 ção 🎉" }, flow);
  assert.equal((await data.runs.get(id))?.pull.title, "it's \"ok\"; DROP TABLE runs; \ufffd ção 🎉");
});

test("everything is there after opening it again", async () => {
  const before = await data.runs.list();
  await database.close();
  database = await open();
  data = repositoriesOf(database.db);
  assert.deepEqual(await data.runs.list(), before);
  await assert.rejects(data.logs.add(randomUUID(), "merge", "info" as never, "of no review"));
});

test("only the folders of the open reviews stay, and only Torii's are removed", async () => {
  const root = join(dir, "workspaces");
  const [opened, old] = [randomUUID(), randomUUID()];
  for (const name of [opened, old, `test-${old}`, "notes"]) mkdirSync(join(root, name, "view"), { recursive: true });
  await new Workspaces(root, async () => "git").keepOnly([opened]);
  assert.deepEqual([opened, old, `test-${old}`, "notes"].map((name) => existsSync(join(root, name))), [true, false, false, true]);
});
